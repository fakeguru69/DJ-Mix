/**
 * Estimate inter-sample peak by 4x windowed-sinc interpolation.
 *
 * This is a practical diagnostic estimate, not a certified ITU-R BS.1770
 * true-peak meter: the short 12-tap Hann-windowed sinc is intentionally
 * bounded for real-time use on mobile devices.
 */
export function estimatePeak4x(samples) {
  if (!samples || samples.length === 0) return 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));

  // Interpolate three equally spaced points between each adjacent sample.
  // The 12-tap kernel spans offsets [-6, +6] around the target point.
  for (let i = 6; i < samples.length - 7; i++) {
    for (let phase = 1; phase <= 3; phase++) {
      const fraction = phase * 0.25;
      let value = 0;
      let weightSum = 0;
      for (let tap = -5; tap <= 6; tap++) {
        const offset = tap - fraction;
        if (Math.abs(offset) >= 6) continue;
        const sinc = Math.abs(offset) < 1e-12
          ? 1
          : Math.sin(Math.PI * offset) / (Math.PI * offset);
        const window = 0.5 + 0.5 * Math.cos((Math.PI * offset) / 6);
        const weight = sinc * window;
        value += samples[i + tap] * weight;
        weightSum += weight;
      }
      if (Math.abs(weightSum) > 1e-12) peak = Math.max(peak, Math.abs(value / weightSum));
    }
  }
  return peak;
}
