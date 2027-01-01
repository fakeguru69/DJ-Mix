/**
 * Integrates a playback-rate timeline in AudioContext seconds.
 * Segments must be sorted and non-overlapping.
 */
export function integrateRateSegments(baseRate, startedAtCtx, segments, now) {
  let cursor = startedAtCtx;
  let position = 0;
  let rate = baseRate;
  for (const segment of segments) {
    if (now < segment.startCtx) return position + Math.max(0, now - cursor) * rate;
    const start = Math.max(cursor, segment.startCtx);
    if (start > cursor) position += (start - cursor) * rate;
    const end = Math.min(now, segment.endCtx);
    if (end > start) {
      const duration = segment.endCtx - segment.startCtx;
      const u0 = (start - segment.startCtx) / duration;
      const u1 = (end - segment.startCtx) / duration;
      if (segment.curve === 'exponential' && segment.from > 0 && segment.to > 0) {
        const k = Math.log(segment.to / segment.from);
        position += Math.abs(k) < 1e-8
          ? segment.from * (end - start)
          : (segment.from * duration / k) * (Math.exp(k * u1) - Math.exp(k * u0));
      } else {
        position += segment.from * (end - start) + ((segment.to - segment.from) * duration * (u1 * u1 - u0 * u0)) / 2;
      }
    }
    if (now <= segment.endCtx) return position;
    cursor = segment.endCtx;
    rate = segment.to;
  }
  return position + Math.max(0, now - cursor) * rate;
}

/** Returns the instantaneous playback rate at an AudioContext time. */
export function rateAtSegments(baseRate, segments, now) {
  let rate = baseRate;
  for (const segment of segments) {
    if (now < segment.startCtx) return rate;
    if (now <= segment.endCtx) {
      const p = (now - segment.startCtx) / (segment.endCtx - segment.startCtx);
      return segment.curve === 'exponential' && segment.from > 0 && segment.to > 0
        ? segment.from * Math.pow(segment.to / segment.from, p)
        : segment.from + (segment.to - segment.from) * p;
    }
    rate = segment.to;
  }
  return rate;
}
/** Wraps an absolute source position into a loop while preserving its phase. */
export function wrapLoopPosition(rawPosition, loopStart, loopLength) {
  if (!Number.isFinite(loopLength) || loopLength <= 0) return rawPosition;
  const offset = ((rawPosition - loopStart) % loopLength + loopLength) % loopLength;
  return loopStart + offset;
}
