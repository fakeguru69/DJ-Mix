/**
 * MixRecorder is driven by a wall-clock interval, but its timestamps come from
 * AudioContext.currentTime. While the context is suspended that clock is flat.
 * Do not append repeated (or regressing) timestamps: they contain no new audio
 * and otherwise let the sample buffer grow without bound during suspension.
 */
export function shouldAppendMixSample(lastSampleTime, currentTime) {
  if (!Number.isFinite(currentTime)) return false;
  return lastSampleTime === null || currentTime > lastSampleTime;
}
