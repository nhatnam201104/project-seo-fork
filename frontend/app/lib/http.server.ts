import { createHash } from "node:crypto";
import type { AppLoadContext } from "react-router";
import {
  createApiClient,
  type AxiosInstance,
  type ForwardedClient,
  type RefreshedTokens,
} from "~/core/api";
import { serverEnv } from "~/core/config/env.server";
import * as authApi from "~/features/auth/api/auth.api";
import type { AuthUser } from "~/features/auth/api/auth.types";
import {
  commitSession,
  destroySession,
  getSessionFromRequest,
} from "./session.server";

const REFRESH_GRACE_WINDOW_MS = 8_000;

type RefreshFlightEntry =
  | {
      status: "in-flight";
      scopeKey: string | null;
      promise: Promise<RefreshedTokens>;
    }
  | {
      status: "completed";
      scopeKey: string | null;
      tokens: RefreshedTokens;
      expiresAt: number;
    };

const refreshFlightCache = new Map<string, RefreshFlightEntry>();

function buildRefreshScopeKey(scope: {
  baseURL: string;
  userId?: string | null;
  deviceId?: string | null;
}): string | null {
  if (!scope.userId && !scope.deviceId) {
    return null;
  }
  return createHash("sha256")
    .update(`${scope.baseURL}\0${scope.userId ?? ""}\0${scope.deviceId ?? ""}`)
    .digest("hex");
}

function buildRefreshCacheKey(scope: {
  baseURL: string;
  userId?: string | null;
  deviceId?: string | null;
  refreshToken: string;
}): string {
  return createHash("sha256")
    .update(
      `${scope.baseURL}\0${scope.userId ?? ""}\0${scope.deviceId ?? ""}\0${scope.refreshToken}`,
    )
    .digest("hex");
}

function pruneExpiredRefreshEntries(now: number): void {
  for (const [entryKey, entry] of refreshFlightCache) {
    if (entry.status === "completed" && entry.expiresAt <= now) {
      refreshFlightCache.delete(entryKey);
    }
  }
}

export function invalidateRefreshSingleFlight(scope: {
  refreshToken?: string | null;
  userId?: string | null;
  deviceId?: string | null;
  baseURL?: string;
}): void {
  const baseURL = scope.baseURL ?? serverEnv.apiBaseUrl;
  const scopeKey = buildRefreshScopeKey({
    baseURL,
    userId: scope.userId,
    deviceId: scope.deviceId,
  });
  if (scope.refreshToken) {
    const cacheKey = buildRefreshCacheKey({
      baseURL,
      userId: scope.userId,
      deviceId: scope.deviceId,
      refreshToken: scope.refreshToken,
    });
    refreshFlightCache.delete(cacheKey);
  }
  if (scopeKey) {
    for (const [entryKey, entry] of refreshFlightCache) {
      if (entry.scopeKey === scopeKey) {
        refreshFlightCache.delete(entryKey);
      }
    }
  }
}

export function clearRefreshSingleFlightCache(): void {
  refreshFlightCache.clear();
}

export function getRefreshSingleFlightKeysForTest(): string[] {
  return [...refreshFlightCache.keys()];
}

/**
 * Danh tính trình duyệt gửi kèm mọi lời gọi API của request SSR này. Không có bí
 * mật dùng chung → không gửi gì (backend sẽ không tin header chuyển tiếp).
 */
function forwardedClient(
  request: Request,
  context: AppLoadContext,
): ForwardedClient | undefined {
  const secret = serverEnv.internalProxySecret;
  if (!secret) return undefined;
  return {
    secret,
    clientIp: context.clientIp,
    userAgent: request.headers.get("User-Agent") ?? undefined,
  };
}

/**
 * Client công khai (không auth) cho MỘT request SSR — dùng cho endpoint PUBLIC và
 * cho chính lời gọi /auth/refresh (tránh đệ quy interceptor refresh).
 *
 * Không dùng singleton: rate limit của backend tính theo IP trình duyệt, nên mỗi
 * request phải mang danh tính của đúng người dùng đó.
 */
export function createPublicServerApi(
  request: Request,
  context: AppLoadContext,
  cartToken?: string | null,
): AxiosInstance {
  return createApiClient({
    baseURL: serverEnv.apiBaseUrl,
    timeoutMs: serverEnv.apiTimeoutMs,
    request: {
      cartToken: cartToken ?? undefined,
      forwarded: forwardedClient(request, context),
    },
  });
}

export function createAuthedServerApi(
  accessToken: string,
  request: Request,
  context: AppLoadContext,
  options?: {
    cartToken?: string | null;
    timeoutMs?: number;
  },
): AxiosInstance {
  return createApiClient({
    baseURL: serverEnv.apiBaseUrl,
    timeoutMs: options?.timeoutMs ?? serverEnv.apiTimeoutMs,
    request: {
      getAccessToken: () => accessToken,
      cartToken: options?.cartToken ?? undefined,
      forwarded: forwardedClient(request, context),
    },
  });
}

export type ServerApiContext = {
  /** Client đã gắn Bearer token của user cho request hiện tại. */
  client: AxiosInstance;
  /** Ảnh chụp user trong session (null nếu chưa đăng nhập). */
  user: AuthUser | null;
  isAuthenticated: boolean;
  getTokens: () => { accessToken: string | null; refreshToken: string | null };
  /**
   * Ghi lại thay đổi session (sau khi refresh token) → trả Set-Cookie để route
   * đính vào response. Trả null nếu session không đổi.
   * Nếu refresh thất bại → session bị huỷ (Set-Cookie xoá cookie).
   */
  commit: () => Promise<string | null>;
};

/**
 * Tạo ngữ cảnh API cho MỘT request SSR. Token được đọc từ session cookie httpOnly,
 * gắn Bearer per-request, và tự refresh khi 401 (single-flight, retry 1 lần).
 */
export async function createServerApi(
  request: Request,
  context: AppLoadContext,
): Promise<ServerApiContext> {
  const session = await getSessionFromRequest(request);

  const tokens = {
    accessToken: session.get("accessToken") ?? null,
    refreshToken: session.get("refreshToken") ?? null,
  };
  const user = session.get("user") ?? null;
  const deviceId = session.get("deviceId") ?? null;
  const initialRefreshToken = tokens.refreshToken;
  const forwarded = forwardedClient(request, context);
  const refreshApi = createPublicServerApi(request, context);

  let dirty = false;
  let invalid = false;

  const client = createApiClient({
    baseURL: serverEnv.apiBaseUrl,
    timeoutMs: serverEnv.apiTimeoutMs,
    request: {
      getAccessToken: () => tokens.accessToken,
      forwarded,
    },
    refresh: {
      getRefreshToken: () => tokens.refreshToken,
      performRefresh: async (refreshToken) => {
        const now = Date.now();
        pruneExpiredRefreshEntries(now);
        const cacheKey = buildRefreshCacheKey({
          baseURL: serverEnv.apiBaseUrl,
          userId: user?.id,
          deviceId,
          refreshToken,
        });
        const scopeKey = buildRefreshScopeKey({
          baseURL: serverEnv.apiBaseUrl,
          userId: user?.id,
          deviceId,
        });
        const existing = refreshFlightCache.get(cacheKey);
        if (existing) {
          if (existing.status === "in-flight") {
            return existing.promise;
          }
          if (existing.expiresAt > now) {
            return existing.tokens;
          }
          refreshFlightCache.delete(cacheKey);
        }

        const promise = authApi
          .refresh(refreshApi, {
            refresh_token: refreshToken,
          })
          .then((res) => {
            const nextTokens: RefreshedTokens = {
              accessToken: res.access_token,
              refreshToken: res.refresh_token,
            };
            const current = refreshFlightCache.get(cacheKey);
            if (current?.status === "in-flight" && current.promise === promise) {
              refreshFlightCache.set(cacheKey, {
                status: "completed",
                scopeKey,
                tokens: nextTokens,
                expiresAt: Date.now() + REFRESH_GRACE_WINDOW_MS,
              });
            }
            return nextTokens;
          })
          .catch((error) => {
            const current = refreshFlightCache.get(cacheKey);
            if (current?.status === "in-flight" && current.promise === promise) {
              refreshFlightCache.delete(cacheKey);
            }
            throw error;
          });

        refreshFlightCache.set(cacheKey, {
          status: "in-flight",
          scopeKey,
          promise,
        });
        return promise;
      },
      onTokensRefreshed: ({ accessToken, refreshToken }) => {
        tokens.accessToken = accessToken;
        tokens.refreshToken = refreshToken;
        dirty = true;
      },
      onRefreshFailed: () => {
        invalid = true;
        invalidateRefreshSingleFlight({
          refreshToken: initialRefreshToken,
          userId: user?.id,
          deviceId,
        });
        if (tokens.refreshToken && tokens.refreshToken !== initialRefreshToken) {
          invalidateRefreshSingleFlight({
            refreshToken: tokens.refreshToken,
            userId: user?.id,
            deviceId,
          });
        }
      },
    },
  });

  return {
    client,
    user,
    isAuthenticated: Boolean(tokens.accessToken),
    getTokens: () => ({ ...tokens }),
    commit: async () => {
      if (invalid) {
        return destroySession(session);
      }
      if (dirty && tokens.accessToken && tokens.refreshToken) {
        session.set("accessToken", tokens.accessToken);
        session.set("refreshToken", tokens.refreshToken);
        return commitSession(session, {
          maxAge: session.get("remember") ? 60 * 60 * 24 * 7 : undefined,
        });
      }
      return null;
    },
  };
}
