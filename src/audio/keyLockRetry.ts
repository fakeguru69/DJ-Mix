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


export interface KeyLockCopyJob<T> extends KeyLockRequestIdentity {
  buffer: T | null;
}

/** Own the asynchronous copy lifecycle so failure/retry and stale-job behaviour are testable. */
export function startKeyLockCopyJob<T, TJob extends KeyLockCopyJob<T>>(
  job: TJob,
  request: KeyLockRequestIdentity,
  copy: Promise<T>,
  getCurrentJob: () => TJob | null,
  setCurrentJob: (job: TJob | null) => void,
  setFailure: (failure: KeyLockFailure | null) => void,
  nowMs: () => number = Date.now,
  cooldownMs = 5000,
  onError: (error: unknown) => void = () => undefined,
): void {
  setCurrentJob(job);
  setFailure(null);
  void copy.then(
    (buffer) => {
      job.buffer = buffer;
      if (getCurrentJob() === job) setFailure(null);
    },
    (error) => {
      if (getCurrentJob() === job) {
        setCurrentJob(null);
        setFailure({ ...request, retryAt: nowMs() + cooldownMs });
      }
      onError(error);
    },
  );
}
