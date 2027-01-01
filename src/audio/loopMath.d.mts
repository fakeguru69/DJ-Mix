export declare function findBestLoopOffset(
  channels: readonly Float32Array[],
  sampleRate: number,
  fromSec: number,
  lengthSec: number,
  maxShiftSec?: number,
): number;
