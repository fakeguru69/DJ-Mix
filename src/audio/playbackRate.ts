/** Schedule a tempo-normalization glide against the audio clock, not a UI timer. */
export function schedulePlaybackRateGlide(
  playbackRate: AudioParam,
  startRate: number,
  startAt: number,
  duration: number,
  endRate = 1,
): { startAt: number; endAt: number; startRate: number; endRate: number } {
  if (!Number.isFinite(startRate) || startRate <= 0 || !Number.isFinite(endRate) || endRate <= 0) {
    throw new RangeError('playback rates must be positive and finite');
  }
  if (!Number.isFinite(startAt) || !Number.isFinite(duration) || duration <= 0) {
    throw new RangeError('glide start must be finite and duration positive');
  }
  const endAt = startAt + duration;
  playbackRate.cancelScheduledValues(startAt);
  playbackRate.setValueAtTime(startRate, startAt);
  playbackRate.linearRampToValueAtTime(endRate, endAt);
  return { startAt, endAt, startRate, endRate };
}
