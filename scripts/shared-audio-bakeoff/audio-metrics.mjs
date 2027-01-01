/** Candidate-neutral PCM metrics. Input is interleaved Float32 PCM. */
export function validatePcm({ samples, sampleRate, channels }) {
  if (!(samples instanceof Float32Array)) throw new TypeError('samples must be Float32Array');
  if (!Number.isInteger(sampleRate) || sampleRate < 8000) throw new RangeError('invalid sampleRate');
  if (![1, 2].includes(channels)) throw new RangeError('channels must be 1 or 2');
  if (samples.length === 0 || samples.length % channels !== 0) throw new RangeError('invalid PCM length');
  return samples.length / channels;
}

export function measurePcm(audio) {
  const frames = validatePcm(audio);
  const { samples, channels, sampleRate } = audio;
  let sumSquares = 0, peak = 0, dcSum = 0, maxStep = 0, stepSum = 0, stepCount = 0;
  const channelSquares = Array(channels).fill(0);
  let truePeakLinear = 0;
  const previous = Array(channels).fill(0);
  for (let frame = 0; frame < frames; frame += 1) {
    for (let ch = 0; ch < channels; ch += 1) {
      const x = samples[frame * channels + ch];
      if (!Number.isFinite(x)) throw new RangeError('non-finite sample at frame ' + frame + ', channel ' + ch);
      const ax = Math.abs(x);
      sumSquares += x * x; channelSquares[ch] += x * x; dcSum += x; peak = Math.max(peak, ax);
      // Reproducible 4x linear-interpolation peak estimate, not BS.1770 true peak.
      if (frame > 0) {
        const delta = x - previous[ch];
        maxStep = Math.max(maxStep, Math.abs(delta)); stepSum += Math.abs(delta); stepCount += 1;
        for (let k = 1; k <= 4; k += 1) truePeakLinear = Math.max(truePeakLinear, Math.abs(previous[ch] + delta * k / 4));
      } else truePeakLinear = Math.max(truePeakLinear, ax);
      previous[ch] = x;
    }
  }
  const rms = Math.sqrt(sumSquares / (frames * channels));
  const toDb = (v) => v > 0 ? 20 * Math.log10(v) : -Infinity;
  const channelRms = channelSquares.map((v) => Math.sqrt(v / frames));
  let correlation = null;
  if (channels === 2) {
    let cross = 0, left = 0, right = 0;
    for (let i = 0; i < frames; i += 1) {
      const l = samples[i * 2], r = samples[i * 2 + 1];
      cross += l * r; left += l * l; right += r * r;
    }
    correlation = left > 0 && right > 0 ? cross / Math.sqrt(left * right) : null;
  }
  const dc = dcSum / (frames * channels);
  return {
    frames, durationSec: frames / sampleRate, rms, rmsDbfs: toDb(rms),
    peak, peakDbfs: toDb(peak), truePeak4x: truePeakLinear,
    truePeak4xDbfs: toDb(truePeakLinear), dc, dcDbfs: toDb(Math.abs(dc)),
    channelRms, channelRmsDbfs: channelRms.map(toDb),
    stereoCorrelation: correlation, maxAdjacentStep: maxStep,
    meanAdjacentStep: stepCount ? stepSum / stepCount : 0,
  };
}

export function dbDifference(a, b) {
  if (a <= 0 || b <= 0) return a === b ? 0 : Infinity;
  return 20 * Math.log10(a / b);
}
