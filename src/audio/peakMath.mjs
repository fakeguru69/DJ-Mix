/**
 * Estimate inter-sample peak by 4x windowed-sinc interpolation.
 *
 * This is a practical diagnostic estimate, not a certified ITU-R BS.1770
 * true-peak meter: the short 12-tap Hann-windowed sinc is intentionally
 * bounded for real-time use on mobile devices. Coefficients are precomputed
 * once so the audio sampling path performs multiply-adds, not per-sample trig.
 */
const PHASE_TAPS = [0.25, 0.5, 0.75].map((fraction) => {
  const taps = [];
  let weightSum = 0;
  for (let tap = -5; tap <= 6; tap++) {
    const offset = tap - fraction;
    if (Math.abs(offset) >= 6) continue;
    const sinc = Math.abs(offset) < 1e-12
      ? 1
      : Math.sin(Math.PI * offset) / (Math.PI * offset);
    const window = 0.5 + 0.5 * Math.cos((Math.PI * offset) / 6);
    const weight = sinc * window;
    taps.push({ offset: tap, weight });
    weightSum += weight;
  }
  return taps.map(({ offset, weight }) => ({ offset, weight: weight / weightSum }));
});

export function estimatePeak4x(samples) {
  if (!samples || samples.length === 0) return 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));

  // Interpolate three equally spaced points between each adjacent sample.
  for (let i = 6; i < samples.length - 7; i++) {
    for (const phase of PHASE_TAPS) {
      let value = 0;
      for (const tap of phase) value += samples[i + tap.offset] * tap.weight;
      peak = Math.max(peak, Math.abs(value));
    }
  }
  return peak;
}
