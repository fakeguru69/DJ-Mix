/**
 * Find a tiny common offset for a loop's start/end so their sample values and
 * local slopes match as closely as possible. The loop length is unchanged.
 */
export function findBestLoopOffset(
  channels,
  sampleRate,
  fromSec,
  lengthSec,
  maxShiftSec = 0.005,
) {
  if (!channels?.length || !Number.isFinite(sampleRate) || sampleRate <= 0 ||
      !Number.isFinite(fromSec) || !Number.isFinite(lengthSec) || lengthSec <= 0) return 0;
  const sampleCount = Math.min(...channels.map((channel) => channel.length));
  const baseStart = Math.round(fromSec * sampleRate);
  const loopSamples = Math.round(lengthSec * sampleRate);
  if (loopSamples < 2) return 0;
  const maxShift = Math.max(0, Math.floor(maxShiftSec * sampleRate));
  let bestShift = 0;
  let bestScore = Infinity;

  for (let shift = -maxShift; shift <= maxShift; shift++) {
    const start = baseStart + shift;
    const end = start + loopSamples;
    if (start < 1 || end >= sampleCount || start + 1 >= sampleCount) continue;
    let score = 0;
    for (const channel of channels) {
      const startValue = channel[start];
      const endValue = channel[end - 1];
      const startSlope = channel[start + 1] - startValue;
      const endSlope = endValue - channel[end - 2];
      const valueDelta = startValue - endValue;
      const slopeDelta = startSlope - endSlope;
      score += valueDelta * valueDelta + 0.25 * slopeDelta * slopeDelta;
    }
    if (score < bestScore) {
      bestScore = score;
      bestShift = shift;
    }
  }
  return bestShift / sampleRate;
}
