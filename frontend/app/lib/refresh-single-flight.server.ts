import { createHash } from "node:crypto";
import type { RefreshedTokens } from "~/core/api";

export const REFRESH_GRACE_WINDOW_MS = 8_000;

interface CachedRefreshEntry {
  readonly tokens: RefreshedTokens;
  readonly targetHash: string;
  readonly expiresAt: number;
  readonly timer?: ReturnType<typeof setTimeout>;
}

const inFlightRefreshes = new Map<string, Promise<RefreshedTokens>>();
const recentRefreshes = new Map<string, CachedRefreshEntry>();

function hashRefreshToken(refreshToken: string): string {
  return createHash("sha256").update(refreshToken).digest("hex");
}

function clearGraceEntry(key: string): void {
  const existing = recentRefreshes.get(key);
  if (!existing) {
    return;
  }
  if (existing.timer) {
    clearTimeout(existing.timer);
  }
  recentRefreshes.delete(key);
}

function pruneExpiredRefreshes(now = Date.now()): void {
  for (const [key, entry] of recentRefreshes) {
    if (entry.expiresAt <= now) {
      clearGraceEntry(key);
    }
  }
}

export function peekRecentRefresh(refreshToken: string | null | undefined): RefreshedTokens | null {
  if (!refreshToken) {
    return null;
  }
  const now = Date.now();
  pruneExpiredRefreshes(now);
  const key = hashRefreshToken(refreshToken);
  const entry = recentRefreshes.get(key);
  if (!entry || entry.expiresAt <= now) {
    return null;
  }
  return entry.tokens;
}

export function evictRefreshTokens(refreshToken: string | null | undefined): void {
  if (!refreshToken) {
    return;
  }
  const key = hashRefreshToken(refreshToken);
  clearGraceEntry(key);
  for (const [entryKey, entry] of recentRefreshes) {
    if (entry.targetHash === key) {
      clearGraceEntry(entryKey);
    }
  }
}

export async function runSingleFlightRefresh(
  refreshToken: string,
  perform: () => Promise<RefreshedTokens>,
  graceWindowMs = REFRESH_GRACE_WINDOW_MS,
): Promise<RefreshedTokens> {
  const now = Date.now();
  pruneExpiredRefreshes(now);

  const key = hashRefreshToken(refreshToken);
  const cached = recentRefreshes.get(key);
  if (cached && cached.expiresAt > now) {
    return cached.tokens;
  }

  const existingInFlight = inFlightRefreshes.get(key);
  if (existingInFlight) {
    return existingInFlight;
  }

  const refreshPromise = perform()
    .then((tokens) => {
      const targetHash = hashRefreshToken(tokens.refreshToken);
      clearGraceEntry(key);
      if (graceWindowMs > 0) {
        const expiresAt = Date.now() + graceWindowMs;
        const timer = setTimeout(() => {
          const current = recentRefreshes.get(key);
          if (current && current.expiresAt <= Date.now()) {
            clearGraceEntry(key);
          }
        }, graceWindowMs);
        timer.unref?.();
        recentRefreshes.set(key, {
          tokens,
          targetHash,
          expiresAt,
          timer,
        });
      }
      return tokens;
    })
    .catch((error: unknown) => {
      evictRefreshTokens(refreshToken);
      throw error;
    })
    .finally(() => {
      if (inFlightRefreshes.get(key) === refreshPromise) {
        inFlightRefreshes.delete(key);
      }
    });

  inFlightRefreshes.set(key, refreshPromise);
  return refreshPromise;
}

export function getRefreshSingleFlightSnapshot(): {
  inFlightKeys: string[];
  recentKeys: string[];
} {
  pruneExpiredRefreshes();
  return {
    inFlightKeys: Array.from(inFlightRefreshes.keys()),
    recentKeys: Array.from(recentRefreshes.keys()),
  };
}

export function resetRefreshSingleFlightForTest(): void {
  for (const key of Array.from(recentRefreshes.keys())) {
    clearGraceEntry(key);
  }
  inFlightRefreshes.clear();
}
