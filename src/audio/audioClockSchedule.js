/**
 * Return a bounded wall-clock recheck delay for an AudioContext-clock event.
 * Timers may fire while an AudioContext is suspended; callers must re-read
 * currentTime and defer cleanup until the audio clock actually reaches target.
 */
export function resolveAudioClockDelayMs(targetTimeSec, currentTimeSec, minimumPollMs = 25) {
  if (![targetTimeSec, currentTimeSec, minimumPollMs].every(Number.isFinite) ||
      targetTimeSec < 0 || currentTimeSec < 0 || minimumPollMs <= 0) return 0;
  const remainingMs = (targetTimeSec - currentTimeSec) * 1000;
  return remainingMs > 0 ? Math.max(minimumPollMs, Math.ceil(remainingMs)) : 0;
}
