export interface KeyLockCacheEntry {
  trackId: string;
  rate: number;
  mixInSec: number;
  bars: number;
  holdSec: number;
  glideSec: number;
  buffer: AudioBuffer | null;
}

export interface KeyLockCacheRequest {
  trackId: string;
  rate: number;
  mixInSec: number;
  bars: number;
  holdSec: number;
  glideSec: number;
}

/**
 * A pitch-corrected copy is valid only for the same track and the same
 * processing window. The small rate tolerance allows the live beat fitter's
 * bounded correction, but position, bar count and timing must match exactly.
 */
export function matchesKeyLockCache(
  entry: KeyLockCacheEntry | null,
  request: KeyLockCacheRequest
): entry is KeyLockCacheEntry & { buffer: AudioBuffer } {
  return Boolean(
    entry?.buffer &&
    entry.trackId === request.trackId &&
    Math.abs(entry.rate - request.rate) < 0.012 &&
    Math.abs(entry.mixInSec - request.mixInSec) <= 0.035 &&
    entry.bars === request.bars &&
    Math.abs(entry.holdSec - request.holdSec) < 0.001 &&
    Math.abs(entry.glideSec - request.glideSec) < 0.001
  );
}
