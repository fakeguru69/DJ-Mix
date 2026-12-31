/** Small, dependency-free PCM measurement primitives for regression tests.
 * Samples are expected to be finite Float32/Float64 values in [-1, 1] when
 * measuring normalized audio. These are not LUFS or true-peak implementations.
 */
export function peakLinear(samples) {
  if (!samples || samples.length === 0) throw new RangeError("samples must not be empty");
  let peak = 0;
  for (const sample of samples) {
    if (!Number.isFinite(sample)) throw new TypeError("samples must be finite");
    peak = Math.max(peak, Math.abs(sample));
  }
  return peak;
}

export function rmsLinear(samples) {
  if (!samples || samples.length === 0) throw new RangeError("samples must not be empty");
  let sum = 0;
  for (const sample of samples) {
    if (!Number.isFinite(sample)) throw new TypeError("samples must be finite");
    sum += sample * sample;
  }
  return Math.sqrt(sum / samples.length);
}

export function linearToDb(value, floorDb = -120) {
  if (!Number.isFinite(value) || value < 0) throw new RangeError("value must be finite and non-negative");
  if (!Number.isFinite(floorDb) || floorDb >= 0) throw new RangeError("floorDb must be finite and below 0");
  return value === 0 ? floorDb : Math.max(floorDb, 20 * Math.log10(value));
}

export function peakDbfs(samples, floorDb = -120) {
  return linearToDb(peakLinear(samples), floorDb);
}

export function rmsDbfs(samples, floorDb = -120) {
  return linearToDb(rmsLinear(samples), floorDb);
}

export function correlation(left, right) {
  if (!left || !right || left.length === 0 || left.length !== right.length) {
    throw new RangeError("channels must be non-empty and have equal length");
  }
  let meanL = 0, meanR = 0;
  for (let i = 0; i < left.length; i++) {
    if (!Number.isFinite(left[i]) || !Number.isFinite(right[i])) throw new TypeError("samples must be finite");
    meanL += left[i]; meanR += right[i];
  }
  meanL /= left.length; meanR /= right.length;
  let covariance = 0, varianceL = 0, varianceR = 0;
  for (let i = 0; i < left.length; i++) {
    const l = left[i] - meanL, r = right[i] - meanR;
    covariance += l * r; varianceL += l * l; varianceR += r * r;
  }
  if (varianceL === 0 || varianceR === 0) return null;
  return covariance / Math.sqrt(varianceL * varianceR);
}

export function windowedRms(samples, windowSize, hopSize = windowSize) {
  if (!samples || samples.length === 0) throw new RangeError("samples must not be empty");
  if (!Number.isInteger(windowSize) || windowSize < 1) throw new RangeError("windowSize must be a positive integer");
  if (!Number.isInteger(hopSize) || hopSize < 1) throw new RangeError("hopSize must be a positive integer");
  const result = [];
  for (let start = 0; start + windowSize <= samples.length; start += hopSize) {
    result.push({ start, end: start + windowSize, rms: rmsLinear(samples.subarray ? samples.subarray(start, start + windowSize) : samples.slice(start, start + windowSize)) });
  }
  return result;
}
