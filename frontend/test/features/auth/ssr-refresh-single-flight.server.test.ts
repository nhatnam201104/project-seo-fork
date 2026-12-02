import axios, {
  AxiosError,
  type AxiosAdapter,
  type InternalAxiosRequestConfig,
} from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.API_BASE_URL = "http://localhost:8081/api/v1";
  process.env.SESSION_SECRET = "test-session-secret-at-least-32-characters";
});

import { isAbortError, mapAxiosError } from "~/core/api";
import * as authApi from "~/features/auth/api/auth.api";
import { requireAdmin } from "~/lib/auth.server";
import { createServerApi } from "~/lib/http.server";
import {
  getRefreshSingleFlightSnapshot,
  resetRefreshSingleFlightForTest,
} from "~/lib/refresh-single-flight.server";
import { commitSession, getSession } from "~/lib/session.server";
import { loader as adminBrandsLoader } from "~/routes/admin.brands";
import { loader as adminCategoriesLoader } from "~/routes/admin.categories";
import { loader as adminProductsLoader } from "~/routes/admin.products";

const adminUser = {
  id: "f9f72790-5713-4f56-a931-99c08b747f5f",
  email: "admin@projectsale.vn",
  full_name: "Quản trị viên",
  phone: null,
  role: "ADMIN" as const,
};

const originalAdapter = axios.defaults.adapter;

async function buildSessionCookie(accessToken: string, refreshToken: string) {
  const session = await getSession();
  session.set("accessToken", accessToken);
  session.set("refreshToken", refreshToken);
  session.set("deviceId", "device-1");
  session.set("remember", true);
  session.set("user", adminUser);
  return (await commitSession(session)).split(";")[0]!;
}

function makeErrorResponse(
  config: InternalAxiosRequestConfig,
  status: number,
  message: string,
) {
  return new AxiosError(message, undefined, config, null, {
    status,
    statusText: String(status),
    data: { error: { message }, data: null, pagination: null },
    headers: {},
    config,
  });
}

beforeEach(() => {
  resetRefreshSingleFlightForTest();
});

afterEach(() => {
  axios.defaults.adapter = originalAdapter;
  resetRefreshSingleFlightForTest();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("SSR AbortError handling across api-error, auth.server, and admin loaders", () => {
  it("classifies axios cancel, ERR_CANCELED, and DOMException AbortError as aborted while leaving ECONNABORTED as timeout", () => {
    const cancelMapped = mapAxiosError(new axios.CanceledError("canceled"));
    expect(cancelMapped).toMatchObject({ status: 0, aborted: true });
    expect(isAbortError(cancelMapped)).toBe(true);

    const errCanceledMapped = mapAxiosError(
      new AxiosError("canceled", "ERR_CANCELED"),
    );
    expect(errCanceledMapped).toMatchObject({ status: 0, aborted: true });
    expect(isAbortError(errCanceledMapped)).toBe(true);

    const domAbortMapped = mapAxiosError(
      new DOMException("The operation was aborted", "AbortError"),
    );
    expect(domAbortMapped).toMatchObject({ status: 0, aborted: true });
    expect(isAbortError(domAbortMapped)).toBe(true);

    const timeoutMapped = mapAxiosError(
      new AxiosError("timeout", "ECONNABORTED"),
    );
    expect(timeoutMapped).toMatchObject({ status: 0 });
    expect(timeoutMapped.aborted).toBeUndefined();
    expect(isAbortError(timeoutMapped)).toBe(false);
  });

  it("throws AbortError instead of 503 Response when requireAdmin is aborted, while keeping 503 for genuine failures", async () => {
    const cookie = await buildSessionCookie("valid-access", "valid-refresh");

    const controller = new AbortController();
    axios.defaults.adapter = async (config) => {
      controller.abort();
      throw new axios.CanceledError("aborted", config);
    };

    const abortedReq = new Request("http://localhost/admin/brands", {
      headers: { Cookie: cookie },
      signal: controller.signal,
    });

    let caughtAbort: unknown;
    try {
      await requireAdmin(abortedReq, {});
    } catch (error) {
      caughtAbort = error;
    }
    expect(caughtAbort).toBeInstanceOf(DOMException);
    expect((caughtAbort as DOMException).name).toBe("AbortError");
    expect(caughtAbort).not.toBeInstanceOf(Response);

    axios.defaults.adapter = async (config) => {
      throw makeErrorResponse(config, 503, "Backend unavailable");
    };
    const failingReq = new Request("http://localhost/admin/brands", {
      headers: { Cookie: cookie },
    });
    await expect(requireAdmin(failingReq, {})).rejects.toMatchObject({
      status: 503,
    });
  });

  it("rethrows AbortError in admin.brands, admin.categories, and admin.products loaders instead of surfacing loadError", async () => {
    const cookie = await buildSessionCookie("valid-access", "valid-refresh");

    for (const [pathname, runLoader] of [
      ["/admin/brands", adminBrandsLoader],
      ["/admin/categories", adminCategoriesLoader],
      ["/admin/products", adminProductsLoader],
    ] as const) {
      const controller = new AbortController();
      axios.defaults.adapter = async (config) => {
        if (config.url === "/auth/me") {
          return {
            status: 200,
            statusText: "OK",
            headers: {},
            config,
            data: { error: null, data: adminUser, pagination: null },
          };
        }
        controller.abort();
        throw new axios.CanceledError("aborted", config);
      };

      const request = new Request(`http://localhost${pathname}`, {
        headers: { Cookie: cookie },
        signal: controller.signal,
      });

      let caught: unknown;
      try {
        await runLoader({
          request,
          params: {},
          context: {},
          unstable_pattern: pathname,
        } as never);
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(DOMException);
      expect((caught as DOMException).name).toBe("AbortError");
    }
  });
});

describe("SSR process-wide single-flight refresh token with SHA-256 keys and grace window", () => {
  it("coalesces concurrent expired SSR requests into a single /auth/refresh call and updates all session cookies", async () => {
    const rawRefresh = "rt-concurrent-secret-1";
    const cookie = await buildSessionCookie("at-expired", rawRefresh);
    let refreshCount = 0;
    let meCallsWithNewToken = 0;

    const adapter: AxiosAdapter = async (config) => {
      if (config.url === "/auth/refresh") {
        refreshCount += 1;
        await new Promise((resolve) => setTimeout(resolve, 15));
        const body = JSON.parse(String(config.data ?? "{}")) as {
          refresh_token?: string;
        };
        if (body.refresh_token !== rawRefresh || refreshCount > 1) {
          throw makeErrorResponse(config, 401, "Rotated refresh token reused");
        }
        return {
          status: 200,
          statusText: "OK",
          headers: {},
          config,
          data: {
            error: null,
            data: {
              access_token: "at-fresh-2",
              refresh_token: "rt-fresh-2",
            },
            pagination: null,
          },
        };
      }

      if (config.url === "/auth/me") {
        const authHeader = config.headers.get("Authorization");
        if (authHeader === "Bearer at-expired") {
          throw makeErrorResponse(config, 401, "Access token expired");
        }
        if (authHeader === "Bearer at-fresh-2") {
          meCallsWithNewToken += 1;
          return {
            status: 200,
            statusText: "OK",
            headers: {},
            config,
            data: { error: null, data: adminUser, pagination: null },
          };
        }
      }

      throw makeErrorResponse(config, 500, "Unexpected request");
    };
    axios.defaults.adapter = adapter;

    const apis = await Promise.all(
      Array.from({ length: 4 }, (_, idx) =>
        createServerApi(
          new Request(`http://localhost/admin/route-${idx}`, {
            headers: { Cookie: cookie },
          }),
          {},
        ),
      ),
    );

    const users = await Promise.all(apis.map((api) => authApi.getMe(api.client)));
    expect(users).toHaveLength(4);
    for (const user of users) {
      expect(user.email).toBe(adminUser.email);
    }
    expect(refreshCount).toBe(1);
    expect(meCallsWithNewToken).toBe(4);

    const cookies = await Promise.all(apis.map((api) => api.commit()));
    for (const setCookieHeader of cookies) {
      expect(setCookieHeader).toContain("__ps_session=");
      const updated = await getSession(setCookieHeader);
      expect(updated.get("accessToken")).toBe("at-fresh-2");
      expect(updated.get("refreshToken")).toBe("rt-fresh-2");
    }

    const snapshot = getRefreshSingleFlightSnapshot();
    expect(snapshot.inFlightKeys).toEqual([]);
    expect(snapshot.recentKeys).toHaveLength(1);
    expect(snapshot.recentKeys[0]).toMatch(/^[a-f0-9]{64}$/);
    expect(snapshot.recentKeys[0]).not.toBe(rawRefresh);
  });

  it("serves follow-up requests within the grace window using rotated tokens and expires entries after TTL", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-02T14:00:00Z"));

    const staleCookie = await buildSessionCookie("at-expired", "rt-grace-1");
    let refreshCount = 0;

    axios.defaults.adapter = async (config) => {
      if (config.url === "/auth/refresh") {
        refreshCount += 1;
        return {
          status: 200,
          statusText: "OK",
          headers: {},
          config,
          data: {
            error: null,
            data: {
              access_token: `at-fresh-${refreshCount}`,
              refresh_token: `rt-fresh-${refreshCount}`,
            },
            pagination: null,
          },
        };
      }
      if (config.url === "/auth/me") {
        if (config.headers.get("Authorization") === "Bearer at-expired") {
          throw makeErrorResponse(config, 401, "Access token expired");
        }
        return {
          status: 200,
          statusText: "OK",
          headers: {},
          config,
          data: { error: null, data: adminUser, pagination: null },
        };
      }
      throw makeErrorResponse(config, 500, "Unexpected");
    };

    const firstApi = await createServerApi(
      new Request("http://localhost/admin", { headers: { Cookie: staleCookie } }),
      {},
    );
    await authApi.getMe(firstApi.client);
    expect(refreshCount).toBe(1);

    vi.advanceTimersByTime(3_000);
    const secondApi = await createServerApi(
      new Request("http://localhost/admin/orders", {
        headers: { Cookie: staleCookie },
      }),
      {},
    );
    const secondUser = await authApi.getMe(secondApi.client);
    expect(secondUser.id).toBe(adminUser.id);
    expect(refreshCount).toBe(1);
    const secondSetCookie = await secondApi.commit();
    expect((await getSession(secondSetCookie)).get("refreshToken")).toBe("rt-fresh-1");

    vi.advanceTimersByTime(6_000);
    expect(getRefreshSingleFlightSnapshot().recentKeys).toEqual([]);

    const thirdApi = await createServerApi(
      new Request("http://localhost/admin/brands", {
        headers: { Cookie: staleCookie },
      }),
      {},
    );
    await authApi.getMe(thirdApi.client);
    expect(refreshCount).toBe(2);
  });

  it("isolates distinct refresh tokens and evicts entries immediately when refresh fails", async () => {
    const cookieA = await buildSessionCookie("at-expired-a", "rt-user-a");
    const cookieB = await buildSessionCookie("at-expired-b", "rt-user-b");
    const refreshedFor = new Map<string, number>();
    let failUserB = true;

    axios.defaults.adapter = async (config) => {
      if (config.url === "/auth/refresh") {
        const body = JSON.parse(String(config.data ?? "{}")) as {
          refresh_token: string;
        };
        const count = (refreshedFor.get(body.refresh_token) ?? 0) + 1;
        refreshedFor.set(body.refresh_token, count);

        if (body.refresh_token === "rt-user-b" && failUserB) {
          throw makeErrorResponse(config, 401, "Refresh token revoked");
        }
        return {
          status: 200,
          statusText: "OK",
          headers: {},
          config,
          data: {
            error: null,
            data: {
              access_token: `fresh-${body.refresh_token}`,
              refresh_token: `rotated-${body.refresh_token}`,
            },
            pagination: null,
          },
        };
      }
      if (config.url === "/auth/me") {
        const auth = String(config.headers.get("Authorization") ?? "");
        if (auth.startsWith("Bearer at-expired")) {
          throw makeErrorResponse(config, 401, "Expired");
        }
        return {
          status: 200,
          statusText: "OK",
          headers: {},
          config,
          data: { error: null, data: adminUser, pagination: null },
        };
      }
      throw makeErrorResponse(config, 500, "Unexpected");
    };

    const apiA1 = await createServerApi(
      new Request("http://localhost/admin", { headers: { Cookie: cookieA } }),
      {},
    );
    const apiA2 = await createServerApi(
      new Request("http://localhost/admin/orders", { headers: { Cookie: cookieA } }),
      {},
    );
    const apiB = await createServerApi(
      new Request("http://localhost/admin/brands", { headers: { Cookie: cookieB } }),
      {},
    );

    const [resA1, resA2, resB] = await Promise.allSettled([
      authApi.getMe(apiA1.client),
      authApi.getMe(apiA2.client),
      authApi.getMe(apiB.client),
    ]);

    expect(resA1.status).toBe("fulfilled");
    expect(resA2.status).toBe("fulfilled");
    expect(resB.status).toBe("rejected");
    expect(refreshedFor.get("rt-user-a")).toBe(1);
    expect(refreshedFor.get("rt-user-b")).toBe(1);

    const destroyedCookieB = await apiB.commit();
    expect((await getSession(destroyedCookieB)).get("refreshToken")).toBeUndefined();

    const snapshot = getRefreshSingleFlightSnapshot();
    expect(snapshot.inFlightKeys).toEqual([]);
    expect(snapshot.recentKeys).toHaveLength(1);

    failUserB = false;
    const apiBRetry = await createServerApi(
      new Request("http://localhost/admin/brands", { headers: { Cookie: cookieB } }),
      {},
    );
    await expect(authApi.getMe(apiBRetry.client)).resolves.toMatchObject({
      email: adminUser.email,
    });
    expect(refreshedFor.get("rt-user-b")).toBe(2);
  });
});
