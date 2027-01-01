/**
 * Return a bounded wall-clock recheck delay for an AudioContext-clock event.
 * Timers may fire while an AudioContext is suspended; callers must re-read
 * currentTime and defer cleanup until the audio clock actually reaches target.
 * Invalid clock readings fail closed: they defer cleanup rather than treating
 * an unknown clock value as proof that the audio event has completed.
 */
export function resolveAudioClockDelayMs(targetTimeSec, currentTimeSec, minimumPollMs = 25) {
  const pollMs = Number.isFinite(minimumPollMs) && minimumPollMs > 0 ? minimumPollMs : 25;
  if (![targetTimeSec, currentTimeSec].every(Number.isFinite) ||
      targetTimeSec < 0 || currentTimeSec < 0) return pollMs;
  const remainingMs = (targetTimeSec - currentTimeSec) * 1000;
  return remainingMs > 0 ? Math.max(pollMs, Math.ceil(remainingMs)) : 0;
}


/** Schedule completion against AudioContext time, with injectable timers for deterministic tests. */
export function scheduleAudioClockTask(targetTimeSec, readCurrentTime, callback, schedule, clear, minimumPollMs = 25) {
  let timer = null;
  let cancelled = false;
  const pollMs = Number.isFinite(minimumPollMs) && minimumPollMs > 0 ? minimumPollMs : 25;
  const check = () => {
    timer = null;
    if (cancelled) return;
    let currentTime;
    try { currentTime = readCurrentTime(); } catch { currentTime = Number.NaN; }
    const delayMs = resolveAudioClockDelayMs(targetTimeSec, currentTime, pollMs);
    if (delayMs > 0) {
      timer = schedule(check, delayMs);
      return;
    }
    cancelled = true;
    callback();
  };
  let initialTime;
  try { initialTime = readCurrentTime(); } catch { initialTime = Number.NaN; }
  timer = schedule(check, resolveAudioClockDelayMs(targetTimeSec, initialTime, pollMs));
  return {
    cancel() {
      if (cancelled) return;
      cancelled = true;
      if (timer !== null) clear(timer);
      timer = null;
    },
  };
}
