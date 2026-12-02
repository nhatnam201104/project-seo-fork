import axios, { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.API_BASE_URL = "http://localhost:8081/api/v1";
  process.env.SESSION_SECRET = "test-session-secret-at-least-32-characters";
});

import * as authServer from "~/lib/auth.server";
import * as httpServer from "~/lib/http.server";
import { getSession } from "~/lib/session.server";
import { action as logoutAction } from "~/routes/logout";

const adminUser = {
  id: "a1b2c3d4-5713-4f56-a931-99c08b747f5f",
  email: "admin@projectsale.vn",
  full_name: "Quản trị viên",
  phone: "0909999999",
  role: "ADMIN" as const,
};

const originalAdapter = axios.defaults.adapter;

function makeAxiosError(
  config: InternalAxiosRequestConfig,
  status: number,
  message = "Unauthorized",
) {
  return new AxiosError(message, undefined, config, null, {
    status,
    statusText: String(status),
    data: { error: { message }, data: null, pagination: null },
    headers: {},
    config,
  });
}

async function createSessionCookie(
  accessToken: string,
  refreshToken: string,
): Promise<string> {
  const res = await authServer.createUserSession({
    accessToken,
    refreshToken,
    user: adminUser,
    deviceId: adminUser.id,
    redirectTo: "/admin",
  });
  return res.headers.get("Set-Cookie")!.split(";")[0]!;
}

beforeEach(() => {
  httpServer.clearRefreshSingleFlightCache();
});

afterEach(() => {
  axios.defaults.adapter = originalAdapter;
  httpServer.clearRefreshSingleFlightCache();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("SSR single-flight refresh token coordinator", () => {
  it("coalesces parallel SSR requests sharing the same refresh token into a single /auth/refresh call and retries cleanly", async () => {
    const cookie = await createSessionCookie("expired-access-1", "refresh-secret-token-1");
    let refreshCalls = 0;
    let meCalls = 0;

    const adapter: AxiosAdapter = async (config) => {
      if (config.url === "/auth/refresh") {
        refreshCalls += 1;
        await new Promise((resolve) => setTimeout(resolve, 25));
        const body = JSON.parse(String(config.data ?? "{}"));
        if (body.refresh_token !== "refresh-secret-token-1") {
          throw makeAxiosError(config, 401, "Refresh token rotated");
        }
        return {
          status: 200,
          statusText: "OK",
          data: {
            error: null,
            data: {
              access_token: "fresh-access-1",
              refresh_token: "fresh-refresh-1",
            },
            pagination: null,
          },
          headers: {},
          config,
        };
      }
      if (config.url === "/auth/me") {
        meCalls += 1;
        if (config.headers.get("Authorization") === "Bearer fresh-access-1") {
          return {
            status: 200,
            statusText: "OK",
            data: { error: null, data: adminUser, pagination: null },
            headers: {},
            config,
          };
        }
        throw makeAxiosError(config, 401, "Access token expired");
      }
      throw makeAxiosError(config, 404, "Not found");
    };
    axios.defaults.adapter = adapter;

    const results = await Promise.all([
      authServer.requireAdmin(
        new Request("http://localhost/admin/products", { headers: { Cookie: cookie } }),
        { clientIp: "127.0.0.1" },
      ),
      authServer.requireAdmin(
        new Request("http://localhost/admin/brands", { headers: { Cookie: cookie } }),
        { clientIp: "127.0.0.1" },
      ),
      authServer.requireAdmin(
        new Request("http://localhost/admin/categories", { headers: { Cookie: cookie } }),
        { clientIp: "127.0.0.1" },
      ),
    ]);

    expect(refreshCalls).toBe(1);
    expect(meCalls).toBe(6);

    for (const auth of results) {
      expect(auth.user).toEqual(adminUser);
      const setCookie = await auth.commit();
      expect(setCookie).toBeTruthy();
      const restored = await getSession(setCookie);
      expect(restored.get("accessToken")).toBe("fresh-access-1");
      expect(restored.get("refreshToken")).toBe("fresh-refresh-1");
    }

    const cacheKeys = httpServer.getRefreshSingleFlightKeysForTest();
    expect(cacheKeys).toHaveLength(1);
    expect(cacheKeys[0]).toMatch(/^[a-f0-9]{64}$/);
    expect(cacheKeys[0]).not.toContain("refresh-secret-token-1");
  });

  it("serves near-concurrent requests within the grace window without re-calling /auth/refresh and expires after TTL", async () => {
    vi.useFakeTimers();
    const cookie = await createSessionCookie("expired-access-2", "refresh-secret-token-2");
    let refreshCalls = 0;

    axios.defaults.adapter = async (config) => {
      if (config.url === "/auth/refresh") {
        refreshCalls += 1;
        return {
          status: 200,
          statusText: "OK",
          data: {
            error: null,
            data: {
              access_token: `fresh-access-v${refreshCalls}`,
              refresh_token: `fresh-refresh-v${refreshCalls}`,
            },
            pagination: null,
          },
          headers: {},
          config,
        };
      }
      if (config.url === "/auth/me") {
        const header = String(config.headers.get("Authorization") ?? "");
        if (header.startsWith("Bearer fresh-access-v")) {
          return {
            status: 200,
            statusText: "OK",
            data: { error: null, data: adminUser, pagination: null },
            headers: {},
            config,
          };
        }
        throw makeAxiosError(config, 401, "Expired");
      }
      throw makeAxiosError(config, 404, "Not found");
    };

    const first = await authServer.requireAdmin(
      new Request("http://localhost/admin/products", { headers: { Cookie: cookie } }),
      {},
    );
    expect(first.user).toEqual(adminUser);
    expect(refreshCalls).toBe(1);

    await vi.advanceTimersByTimeAsync(2000);

    const second = await authServer.requireAdmin(
      new Request("http://localhost/admin/brands", { headers: { Cookie: cookie } }),
      {},
    );
    expect(second.user).toEqual(adminUser);
    expect(refreshCalls).toBe(1);

    await vi.advanceTimersByTimeAsync(10000);

    const third = await authServer.requireAdmin(
      new Request("http://localhost/admin/categories", { headers: { Cookie: cookie } }),
      {},
    );
    expect(third.user).toEqual(adminUser);
    expect(refreshCalls).toBe(2);
  });

  it("evicts the single-flight entry immediately when refresh fails", async () => {
    const cookie = await createSessionCookie("expired-access-3", "refresh-secret-token-3");
    let shouldFail = true;
    let refreshCalls = 0;

    axios.defaults.adapter = async (config) => {
      if (config.url === "/auth/refresh") {
        refreshCalls += 1;
        await new Promise((resolve) => setTimeout(resolve, 20));
        if (shouldFail) {
          throw makeAxiosError(config, 401, "Revoked");
        }
        return {
          status: 200,
          statusText: "OK",
          data: {
            error: null,
            data: {
              access_token: "recovered-access",
              refresh_token: "recovered-refresh",
            },
            pagination: null,
          },
          headers: {},
          config,
        };
      }
      if (config.url === "/auth/me") {
        if (config.headers.get("Authorization") === "Bearer recovered-access") {
          return {
            status: 200,
            statusText: "OK",
            data: { error: null, data: adminUser, pagination: null },
            headers: {},
            config,
          };
        }
        throw makeAxiosError(config, 401, "Expired");
      }
      throw makeAxiosError(config, 404, "Not found");
    };

    const [r1, r2] = await Promise.all([
      authServer
        .requireAdmin(
          new Request("http://localhost/admin/products", { headers: { Cookie: cookie } }),
          {},
        )
        .catch((err: Response) => err),
      authServer
        .requireAdmin(
          new Request("http://localhost/admin/brands", { headers: { Cookie: cookie } }),
          {},
        )
        .catch((err: Response) => err),
    ]);

    expect(r1).toBeInstanceOf(Response);
    expect((r1 as Response).status).toBe(302);
    expect((r2 as Response).status).toBe(302);
    expect(refreshCalls).toBe(1);
    expect(httpServer.getRefreshSingleFlightKeysForTest()).toHaveLength(0);

    shouldFail = false;
    const recovered = await authServer.requireAdmin(
      new Request("http://localhost/admin/categories", { headers: { Cookie: cookie } }),
      {},
    );
    expect(recovered.user).toEqual(adminUser);
    expect(refreshCalls).toBe(2);
  });

  it("clears grace-window entry on logout so stale cookies cannot reuse cached tokens", async () => {
    const cookie = await createSessionCookie("expired-access-4", "refresh-secret-token-4");
    let refreshCalls = 0;

    axios.defaults.adapter = async (config) => {
      if (config.url === "/auth/refresh") {
        refreshCalls += 1;
        return {
          status: 200,
          statusText: "OK",
          data: {
            error: null,
            data: {
              access_token: "fresh-access-4",
              refresh_token: "fresh-refresh-4",
            },
            pagination: null,
          },
          headers: {},
          config,
        };
      }
      if (config.url === "/auth/me") {
        if (config.headers.get("Authorization") === "Bearer fresh-access-4") {
          return {
            status: 200,
            statusText: "OK",
            data: { error: null, data: adminUser, pagination: null },
            headers: {},
            config,
          };
        }
        throw makeAxiosError(config, 401, "Expired");
      }
      if (config.url === "/auth/logout") {
        return {
          status: 200,
          statusText: "OK",
          data: { error: null, data: null, pagination: null },
          headers: {},
          config,
        };
      }
      throw makeAxiosError(config, 404, "Not found");
    };

    await authServer.requireAdmin(
      new Request("http://localhost/admin", { headers: { Cookie: cookie } }),
      {},
    );
    expect(httpServer.getRefreshSingleFlightKeysForTest()).toHaveLength(1);

    await logoutAction({
      request: new Request("http://localhost/logout", {
        method: "POST",
        headers: { Cookie: cookie },
      }),
      params: {},
      context: {},
    } as never);

    expect(httpServer.getRefreshSingleFlightKeysForTest()).toHaveLength(0);
    expect(refreshCalls).toBe(1);
  });

  it("evicts prior rotated grace-window entries when logout runs with the newly rotated cookie", async () => {
    const initialCookie = await createSessionCookie(
      "expired-access-5",
      "refresh-secret-token-5",
    );
    let refreshCalls = 0;

    axios.defaults.adapter = async (config) => {
      if (config.url === "/auth/refresh") {
        refreshCalls += 1;
        return {
          status: 200,
          statusText: "OK",
          data: {
            error: null,
            data: {
              access_token: `fresh-access-5-${refreshCalls}`,
              refresh_token: `fresh-refresh-5-${refreshCalls}`,
            },
            pagination: null,
          },
          headers: {},
          config,
        };
      }
      if (config.url === "/auth/me") {
        const authHeader = String(config.headers.get("Authorization") ?? "");
        if (authHeader.startsWith("Bearer fresh-access-5-")) {
          return {
            status: 200,
            statusText: "OK",
            data: { error: null, data: adminUser, pagination: null },
            headers: {},
            config,
          };
        }
        throw makeAxiosError(config, 401, "Expired");
      }
      if (config.url === "/auth/logout") {
        return {
          status: 200,
          statusText: "OK",
          data: { error: null, data: null, pagination: null },
          headers: {},
          config,
        };
      }
      throw makeAxiosError(config, 404, "Not found");
    };

    const first = await authServer.requireAdmin(
      new Request("http://localhost/admin", { headers: { Cookie: initialCookie } }),
      {},
    );
    const rotatedCookie = (await first.commit())!.split(";")[0]!;
    expect(httpServer.getRefreshSingleFlightKeysForTest()).toHaveLength(1);

    await logoutAction({
      request: new Request("http://localhost/logout", {
        method: "POST",
        headers: { Cookie: rotatedCookie },
      }),
      params: {},
      context: {},
    } as never);

    expect(httpServer.getRefreshSingleFlightKeysForTest()).toHaveLength(0);
    expect(refreshCalls).toBe(1);
  });
});
