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


/**
 * Estimate the fundamental sine amplitude at a requested frequency using a
 * Hann-windowed single-bin projection. This is a measurement primitive for
 * frequency-response sweeps, not a standards-certified analyser.
 */
export function measureToneAmplitude(audio, frequencyHz) {
  const frames = validatePcm(audio);
  const { samples, sampleRate, channels } = audio;
  if (!Number.isFinite(frequencyHz) || frequencyHz <= 0 || frequencyHz >= sampleRate / 2) {
    throw new RangeError('frequencyHz must be between 0 and Nyquist');
  }
  if (frames < 8) throw new RangeError('at least 8 frames are required for tone analysis');
  const windowSum = Array(channels).fill(0);
  const real = Array(channels).fill(0);
  const imag = Array(channels).fill(0);
  for (let frame = 0; frame < frames; frame += 1) {
    const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * frame / (frames - 1));
    const angle = 2 * Math.PI * frequencyHz * frame / sampleRate;
    const cs = Math.cos(angle), sn = Math.sin(angle);
    for (let ch = 0; ch < channels; ch += 1) {
      const x = samples[frame * channels + ch];
      if (!Number.isFinite(x)) throw new RangeError('non-finite sample at frame ' + frame + ', channel ' + ch);
      windowSum[ch] += w;
      real[ch] += x * w * cs;
      imag[ch] -= x * w * sn;
    }
  }
  const amplitudes = real.map((v, ch) => 2 * Math.hypot(v, imag[ch]) / windowSum[ch]);
  return {
    frequencyHz,
    channelAmplitude: amplitudes,
    meanAmplitude: amplitudes.reduce((a, b) => a + b, 0) / channels,
    channelDbfs: amplitudes.map(v => v > 0 ? 20 * Math.log10(v) : -Infinity),
  };
}

export function measureResponseErrorDb(measuredAmplitude, referenceAmplitude) {
  if (!Number.isFinite(measuredAmplitude) || measuredAmplitude < 0 ||
      !Number.isFinite(referenceAmplitude) || referenceAmplitude <= 0) {
    throw new RangeError('amplitudes must be finite; reference must be positive');
  }
  if (measuredAmplitude === 0) return -Infinity;
  return 20 * Math.log10(measuredAmplitude / referenceAmplitude);
}


/**
 * Measure a captured signal as consecutive, non-overlapping RMS/peak windows.
 * This exposes an FX tail envelope without claiming a standards-based loudness
 * measure. The final partial window is retained and reports its exact duration.
 */
export function measureRmsEnvelope(audio, { windowFrames = 4096, startFrame = 0, endFrame } = {}) {
  const totalFrames = validatePcm(audio);
  if (!Number.isInteger(windowFrames) || windowFrames < 1) throw new RangeError('windowFrames must be a positive integer');
  if (!Number.isInteger(startFrame) || startFrame < 0 || startFrame >= totalFrames) throw new RangeError('startFrame is outside PCM');
  const stopFrame = endFrame === undefined ? totalFrames : endFrame;
  if (!Number.isInteger(stopFrame) || stopFrame <= startFrame || stopFrame > totalFrames) throw new RangeError('endFrame must be after startFrame and within PCM');
  const { samples, sampleRate, channels } = audio;
  const windows = [];
  for (let from = startFrame; from < stopFrame; from += windowFrames) {
    const to = Math.min(from + windowFrames, stopFrame);
    let sumSquares = 0, peak = 0;
    const channelSquares = Array(channels).fill(0);
    for (let frame = from; frame < to; frame += 1) {
      for (let ch = 0; ch < channels; ch += 1) {
        const value = samples[frame * channels + ch];
        if (!Number.isFinite(value)) throw new RangeError('non-finite sample at frame ' + frame + ', channel ' + ch);
        sumSquares += value * value;
        channelSquares[ch] += value * value;
        peak = Math.max(peak, Math.abs(value));
      }
    }
    const count = to - from;
    const rms = Math.sqrt(sumSquares / (count * channels));
    windows.push({
      startFrame: from,
      endFrame: to,
      startSec: from / sampleRate,
      endSec: to / sampleRate,
      durationSec: count / sampleRate,
      rms,
      rmsDbfs: rms > 0 ? 20 * Math.log10(rms) : -Infinity,
      peak,
      peakDbfs: peak > 0 ? 20 * Math.log10(peak) : -Infinity,
      channelRms: channelSquares.map(value => Math.sqrt(value / count)),
    });
  }
  return windows;
}
