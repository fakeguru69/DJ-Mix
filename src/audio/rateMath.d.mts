export interface RateSegment {
  startCtx: number;
  endCtx: number;
  from: number;
  to: number;
  curve: 'linear' | 'exponential';
}

export declare function integrateRateSegments(
  baseRate: number,
  startedAtCtx: number,
  segments: readonly RateSegment[],
  now: number,
): number;

export declare function rateAtSegments(
  baseRate: number,
  segments: readonly RateSegment[],
  now: number,
): number;
export declare function wrapLoopPosition(
  rawPosition: number,
  loopStart: number,
  loopLength: number,
): number;
