/** Prevent repeated expensive key-lock renders after a deterministic failure. */
export const KEY_LOCK_RETRY_COOLDOWN_MS = 5000;

export function isKeyLockRetryBlocked(failure, key, nowMs) {
  return Boolean(
    failure &&
    typeof key === 'string' &&
    failure.key === key &&
    Number.isFinite(failure.retryAt) &&
    Number.isFinite(nowMs) &&
    nowMs < failure.retryAt
  );
}

export function createKeyLockFailure(key, trackId, nowMs, cooldownMs = KEY_LOCK_RETRY_COOLDOWN_MS) {
  if (typeof key !== 'string' || !key ||
      typeof trackId !== 'string' || !trackId ||
      !Number.isFinite(nowMs) || !Number.isFinite(cooldownMs) || cooldownMs <= 0) {
    return null;
  }
  return { key, trackId, retryAt: nowMs + cooldownMs };
}
