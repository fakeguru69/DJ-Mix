export type PlaybackRateCurve = 'linear' | 'exponential';

export interface PlaybackRateSegment {
  startAt: number;
  endAt: number;
  startRate: number;
  endRate: number;
  curve: PlaybackRateCurve;
}

function validateRate(rate: number): void {
  if (!Number.isFinite(rate) || rate <= 0) throw new RangeError('playback rates must be positive and finite');
}

export function rateWithinSegment(segment: PlaybackRateSegment, at: number): number {
  const duration = segment.endAt - segment.startAt;
  if (!(duration > 0)) throw new RangeError('rate segment duration must be positive');
  const x = Math.max(0, Math.min(1, (at - segment.startAt) / duration));
  if (segment.curve === 'linear') return segment.startRate + (segment.endRate - segment.startRate) * x;
  return segment.startRate * Math.pow(segment.endRate / segment.startRate, x);
}

function integrateSegment(segment: PlaybackRateSegment, from: number, to: number): number {
  const duration = segment.endAt - segment.startAt;
  const x0 = Math.max(0, from - segment.startAt);
  const x1 = Math.min(duration, to - segment.startAt);
  if (x1 <= x0) return 0;
  if (segment.curve === 'linear') {
    const slope = (segment.endRate - segment.startRate) / duration;
    return segment.startRate * (x1 - x0) + slope * (x1 * x1 - x0 * x0) / 2;
  }
  const k = Math.log(segment.endRate / segment.startRate) / duration;
  if (Math.abs(k) < 1e-10) return segment.startRate * (x1 - x0);
  return segment.startRate * (Math.exp(k * x1) - Math.exp(k * x0)) / k;
}

export function playbackRateAt(
  baseRate: number,
  segments: readonly PlaybackRateSegment[],
  at: number,
): number {
  validateRate(baseRate);
  let rate = baseRate;
  for (const segment of segments) {
    if (at < segment.startAt) break;
    if (at < segment.endAt) return rateWithinSegment(segment, at);
    rate = segment.endRate;
  }
  return rate;
}

export function integratePlaybackRate(
  baseRate: number,
  segments: readonly PlaybackRateSegment[],
  fromAt: number,
  toAt: number,
): number {
  validateRate(baseRate);
  if (!Number.isFinite(fromAt) || !Number.isFinite(toAt) || toAt < fromAt) {
    throw new RangeError('playback integration interval must be finite and ordered');
  }
  let cursor = fromAt;
  let rate = playbackRateAt(baseRate, segments, cursor);
  let total = 0;
  for (const segment of segments) {
    if (segment.endAt <= cursor) continue;
    if (segment.startAt >= toAt) break;
    if (cursor < segment.startAt) {
      const constantEnd = Math.min(toAt, segment.startAt);
      total += rate * (constantEnd - cursor);
      cursor = constantEnd;
      if (cursor >= toAt) break;
      rate = segment.startRate;
    }
    const rampStart = Math.max(cursor, segment.startAt);
    const rampEnd = Math.min(toAt, segment.endAt);
    if (rampEnd > rampStart) {
      total += integrateSegment(segment, rampStart, rampEnd);
      cursor = rampEnd;
      rate = segment.endRate;
    }
    if (cursor >= toAt) break;
  }
  if (cursor < toAt) total += rate * (toAt - cursor);
  return total;
}

/** Keep the already-rendered history and replace all scheduled rate changes from at onward. */
export function replacePlaybackRateSegments(
  existing: readonly PlaybackRateSegment[],
  at: number,
  replacements: readonly PlaybackRateSegment[],
): PlaybackRateSegment[] {
  const kept: PlaybackRateSegment[] = [];
  for (const segment of existing) {
    if (segment.endAt <= at) {
      kept.push(segment);
    } else if (segment.startAt < at) {
      kept.push({ ...segment, endAt: at, endRate: rateWithinSegment(segment, at) });
    }
  }
  for (const segment of replacements) {
    validateRate(segment.startRate);
    validateRate(segment.endRate);
    if (!Number.isFinite(segment.startAt) || !Number.isFinite(segment.endAt) || segment.endAt <= segment.startAt) {
      throw new RangeError('rate segment times must be finite and increasing');
    }
    const previous = kept[kept.length - 1];
    if (previous && segment.startAt < previous.endAt - 1e-9) throw new RangeError('playback rate segments must not overlap');
    kept.push({ ...segment });
  }
  return kept;
}

export function remainingPlaybackRateSegments(
  segments: readonly PlaybackRateSegment[],
  at: number,
): PlaybackRateSegment[] {
  return segments.flatMap(segment => {
    if (segment.endAt <= at) return [];
    if (segment.startAt >= at) return [{ ...segment }];
    return [{
      ...segment,
      startAt: at,
      startRate: rateWithinSegment(segment, at),
    }];
  });
}
