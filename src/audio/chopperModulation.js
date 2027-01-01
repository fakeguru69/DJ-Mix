/** Audio-clock parameters for a tempo-synchronised 1/16 chopper gate. */
export function resolveChopperModulation(beatSec, highGain = 1, lowGain = 0.04) {
  if (!Number.isFinite(beatSec) || beatSec <= 0 ||
      !Number.isFinite(highGain) || !Number.isFinite(lowGain) ||
      lowGain < 0 || highGain <= lowGain || highGain > 1) return null;
  const stepSec = beatSec / 4;
  const frequencyHz = 1 / (2 * stepSec);
  if (!Number.isFinite(frequencyHz) || frequencyHz <= 0) return null;
  return Object.freeze({
    frequencyHz,
    offset: (highGain + lowGain) / 2,
    depth: (highGain - lowGain) / 2,
    highGain,
    lowGain,
    stepSec,
  });
}
