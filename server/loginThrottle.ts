export const SHORT_COOLDOWN_ATTEMPTS = 3;
export const SHORT_COOLDOWN_MS = 60 * 1000;
export const LOCKOUT_MAX_ATTEMPTS = 5;
export const LOCKOUT_DURATION_MS = 15 * 60 * 1000;

export interface FailureRecord {
  count: number;
  lockedUntil: number;
}

export interface FailureStore {
  getLoginFailure: (key: string) => FailureRecord | null | undefined;
  upsertLoginFailure: (key: string, count: number, lockedUntil: number) => void;
  clearLoginFailure: (key: string) => void;
}

export interface FailureResult {
  count: number;
  lockedSeconds: number;
  attemptsLeft: number;
  isFullLockout: boolean;
  isShortCooldown: boolean;
}

/**
 * Returns remaining lockout/cooldown seconds for a key.
 * When a full 15-minute lockout has expired, clears the record completely.
 * When only the 60-second short cooldown (after 3 tries) has expired,
 * preserves `count` so subsequent failures still escalate to the 5-try lockout.
 */
export function getRemainingCooldownSeconds(
  store: FailureStore,
  key: string,
  nowMs = Date.now(),
  maxAttempts = LOCKOUT_MAX_ATTEMPTS
): number {
  const entry = store.getLoginFailure(key);
  if (!entry) return 0;
  if (entry.lockedUntil <= 0) return 0;
  const remaining = entry.lockedUntil - nowMs;
  if (remaining <= 0) {
    if (entry.count >= maxAttempts) {
      store.clearLoginFailure(key);
    } else {
      store.upsertLoginFailure(key, entry.count, 0);
    }
    return 0;
  }
  return Math.ceil(remaining / 1000);
}

/**
 * Records a failed authentication attempt using progressive throttling:
 * - Tries 1–2: no lock (returns 401)
 * - Try 3: 60-second short cooldown (returns 429 + Retry-After)
 * - Try 4 (after cooldown expires): no lock (returns 401, 1 attempt left)
 * - Try 5: 15-minute full lockout (returns 429 + Retry-After)
 */
export function recordThrottledFailure(
  store: FailureStore,
  key: string,
  options: {
    nowMs?: number;
    shortCooldownAttempts?: number;
    shortCooldownMs?: number;
    maxAttempts?: number;
    lockoutMs?: number;
  } = {}
): FailureResult {
  const nowMs = options.nowMs ?? Date.now();
  const shortCooldownAttempts = options.shortCooldownAttempts ?? SHORT_COOLDOWN_ATTEMPTS;
  const shortCooldownMs = options.shortCooldownMs ?? SHORT_COOLDOWN_MS;
  const maxAttempts = options.maxAttempts ?? LOCKOUT_MAX_ATTEMPTS;
  const lockoutMs = options.lockoutMs ?? LOCKOUT_DURATION_MS;

  const existing = store.getLoginFailure(key);
  const baseCount =
    existing && existing.count >= maxAttempts && existing.lockedUntil > 0 && existing.lockedUntil <= nowMs
      ? 0
      : existing?.count || 0;
  const nextCount = baseCount + 1;

  if (nextCount >= maxAttempts) {
    const lockedUntil = nowMs + lockoutMs;
    store.upsertLoginFailure(key, nextCount, lockedUntil);
    return {
      count: nextCount,
      lockedSeconds: Math.ceil(lockoutMs / 1000),
      attemptsLeft: 0,
      isFullLockout: true,
      isShortCooldown: false,
    };
  }

  if (shortCooldownAttempts > 0 && nextCount === shortCooldownAttempts) {
    const lockedUntil = nowMs + shortCooldownMs;
    store.upsertLoginFailure(key, nextCount, lockedUntil);
    return {
      count: nextCount,
      lockedSeconds: Math.ceil(shortCooldownMs / 1000),
      attemptsLeft: maxAttempts - nextCount,
      isFullLockout: false,
      isShortCooldown: true,
    };
  }

  store.upsertLoginFailure(key, nextCount, 0);
  return {
    count: nextCount,
    lockedSeconds: 0,
    attemptsLeft: Math.max(0, maxAttempts - nextCount),
    isFullLockout: false,
    isShortCooldown: false,
  };
}
