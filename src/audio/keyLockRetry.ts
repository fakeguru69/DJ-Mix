export interface KeyLockRequestIdentity {
  trackId: string;
  rate: number;
  mixInSec: number;
  bars: number;
  holdSec: number;
  glideSec: number;
}

export interface KeyLockFailure extends KeyLockRequestIdentity {
  retryAt: number;
}

export function isKeyLockRetryBlocked(
  failure: KeyLockFailure | null,
  request: KeyLockRequestIdentity,
  nowMs: number,
): boolean {
  return Boolean(
    failure &&
    failure.trackId === request.trackId &&
    failure.rate === request.rate &&
    failure.mixInSec === request.mixInSec &&
    failure.bars === request.bars &&
    failure.holdSec === request.holdSec &&
    failure.glideSec === request.glideSec &&
    nowMs < failure.retryAt
  );
}
