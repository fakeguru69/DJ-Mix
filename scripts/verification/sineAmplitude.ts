export interface SineAmplitudeOptions {
  firstFrame?: number;
  lastFrame?: number;
  frameStride?: number;
  channelOffset?: number;
  frameOffset?: number;
  timeOriginSeconds?: number;
}

/**
 * Least-squares fit of a sinusoid's sine and cosine bases.
 * The fitted coefficients are already peak-amplitude coefficients. Their
 * Euclidean magnitude is the peak amplitude; do not apply a DFT 2/N scale
 * after solving the normal equations.
 */
export function estimateSineAmplitude(
  samples: ArrayLike<number>,
  sampleRate: number,
  frequency: number,
  options: SineAmplitudeOptions = {},
): number {
  const first = options.firstFrame ?? 0;
  const stride = options.frameStride ?? 1;
  const channelOffset = options.channelOffset ?? 0;
  const last = options.lastFrame ?? Math.floor((samples.length - channelOffset - 1) / stride) + 1;
  const frameOffset = options.frameOffset ?? 0;
  const timeOriginSeconds = options.timeOriginSeconds ?? 0;

  if (!Number.isFinite(sampleRate) || sampleRate <= 0 ||
      !Number.isFinite(frequency) || frequency <= 0 || frequency >= sampleRate / 2) {
    throw new RangeError('Sine estimator requires a valid sample rate and sub-Nyquist frequency');
  }
  if (!Number.isInteger(first) || !Number.isInteger(last) || !Number.isInteger(stride) ||
      !Number.isInteger(channelOffset) || !Number.isInteger(frameOffset) ||
      first < 0 || last <= first || stride < 1 || channelOffset < 0 ||
      (last - 1) * stride + channelOffset >= samples.length) {
    throw new RangeError('Sine estimator received an invalid sample window or channel layout');
  }

  let sinProjection = 0;
  let cosProjection = 0;
  let sinEnergy = 0;
  let cosEnergy = 0;
  let sinCos = 0;
  for (let frame = first; frame < last; frame += 1) {
    const time = (frame + frameOffset) / sampleRate - timeOriginSeconds;
    const phase = 2 * Math.PI * frequency * time;
    const sin = Math.sin(phase);
    const cos = Math.cos(phase);
    const sample = samples[frame * stride + channelOffset];
    if (!Number.isFinite(sample)) throw new RangeError('Sine estimator samples must be finite');
    sinProjection += sample * sin;
    cosProjection += sample * cos;
    sinEnergy += sin * sin;
    cosEnergy += cos * cos;
    sinCos += sin * cos;
  }

  const determinant = sinEnergy * cosEnergy - sinCos * sinCos;
  if (!Number.isFinite(determinant) || determinant <= Number.EPSILON) {
    throw new RangeError('Sine estimator sample window is singular');
  }
  const re = (sinProjection * cosEnergy - cosProjection * sinCos) / determinant;
  const im = (cosProjection * sinEnergy - sinProjection * sinCos) / determinant;
  return Math.hypot(re, im);
}
