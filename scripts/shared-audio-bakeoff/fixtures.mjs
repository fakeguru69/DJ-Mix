/** Deterministic candidate-neutral PCM fixtures. No candidate code is imported. */
function validateSpec({ sampleRate, durationSec, channels = 1 }) {
  if (!Number.isInteger(sampleRate) || sampleRate < 8000) throw new RangeError('invalid sampleRate');
  if (!Number.isFinite(durationSec) || durationSec <= 0) throw new RangeError('invalid durationSec');
  if (![1, 2].includes(channels)) throw new RangeError('channels must be 1 or 2');
  return { sampleRate, frames: Math.round(sampleRate * durationSec), channels };
}
function packageFixture(id, label, spec, samples, tags = []) {
  return Object.freeze({ id, label, sampleRate: spec.sampleRate, channels: spec.channels,
    frames: spec.frames, durationSec: spec.frames / spec.sampleRate, samples, tags: Object.freeze([...tags]) });
}
export function createToneFixture({ id = 'tone-1k', frequencyHz = 1000, amplitude = 0.5,
  sampleRate = 48000, durationSec = 1, channels = 1 } = {}) {
  const spec = validateSpec({ sampleRate, durationSec, channels });
  if (!Number.isFinite(frequencyHz) || frequencyHz <= 0 || frequencyHz >= sampleRate / 2) throw new RangeError('invalid frequencyHz');
  if (!Number.isFinite(amplitude) || amplitude < 0 || amplitude > 1) throw new RangeError('invalid amplitude');
  const samples = new Float32Array(spec.frames * channels);
  for (let f = 0; f < spec.frames; f++) {
    const v = amplitude * Math.sin(2 * Math.PI * frequencyHz * f / sampleRate);
    for (let ch = 0; ch < channels; ch++) samples[f * channels + ch] = v;
  }
  return packageFixture(id, 'Steady sine tone', spec, samples, ['tone', 'steady-state']);
}
export function createImpulseFixture({ id = 'impulse', amplitude = 0.8, sampleRate = 48000, durationSec = 1, channels = 1 } = {}) {
  const spec = validateSpec({ sampleRate, durationSec, channels });
  if (!Number.isFinite(amplitude) || Math.abs(amplitude) > 1) throw new RangeError('invalid amplitude');
  const samples = new Float32Array(spec.frames * channels);
  for (let ch = 0; ch < channels; ch++) samples[ch] = amplitude;
  return packageFixture(id, 'Single-sample impulse', spec, samples, ['impulse', 'transient']);
}
export function createNoiseFixture({ id = 'noise-seeded-1', seed = 0x12345678, amplitude = 0.25,
  sampleRate = 48000, durationSec = 1, channels = 2 } = {}) {
  const spec = validateSpec({ sampleRate, durationSec, channels });
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new RangeError('invalid seed');
  if (!Number.isFinite(amplitude) || amplitude < 0 || amplitude > 1) throw new RangeError('invalid amplitude');
  let state = seed >>> 0;
  const next = () => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return ((state >>> 0) / 0xffffffff) * 2 - 1; };
  const samples = new Float32Array(spec.frames * channels);
  for (let i = 0; i < samples.length; i++) samples[i] = next() * amplitude;
  return packageFixture(id, 'Seeded broadband noise', spec, samples, ['noise', 'seeded', String(seed)]);
}
export function createStereoFixture({ id = 'stereo-anti-phase', mode = 'anti-phase', frequencyHz = 220,
  amplitude = 0.5, sampleRate = 48000, durationSec = 1 } = {}) {
  if (!['mono', 'correlated', 'anti-phase', 'right-only'].includes(mode)) throw new RangeError('invalid stereo mode');
  const spec = validateSpec({ sampleRate, durationSec, channels: 2 });
  if (!Number.isFinite(frequencyHz) || frequencyHz <= 0 || frequencyHz >= sampleRate / 2) throw new RangeError('invalid frequencyHz');
  if (!Number.isFinite(amplitude) || amplitude < 0 || amplitude > 1) throw new RangeError('invalid amplitude');
  const samples = new Float32Array(spec.frames * 2);
  for (let f = 0; f < spec.frames; f++) {
    const v = amplitude * Math.sin(2 * Math.PI * frequencyHz * f / sampleRate);
    samples[f * 2] = mode === 'right-only' ? 0 : v;
    samples[f * 2 + 1] = mode === 'mono' || mode === 'correlated' ? v : mode === 'anti-phase' ? -v : v;
  }
  return packageFixture(id, 'Stereo ' + mode, spec, samples, ['stereo', mode]);
}

/**
 * Give each candidate/scenario an isolated PCM buffer. Typed arrays cannot be
 * frozen portably; copying prevents an adapter from mutating the canonical
 * fixture bytes used by later measurements or candidate runs.
 */
export function cloneFixture(fixture) {
  if (!fixture || !(fixture.samples instanceof Float32Array)) throw new TypeError('invalid audio fixture');
  return Object.freeze({
    ...fixture,
    samples: fixture.samples.slice(),
    tags: Object.freeze([...fixture.tags]),
  });
}


/** Encode frozen interleaved Float32 PCM as a little-endian IEEE-float WAV. */
export function encodeFloat32Wav(fixture) {
  const { samples, sampleRate, channels } = fixture ?? {};
  if (!(samples instanceof Float32Array)) throw new TypeError('samples must be Float32Array');
  if (!Number.isInteger(sampleRate) || sampleRate < 8000) throw new RangeError('invalid sampleRate');
  if (![1, 2].includes(channels)) throw new RangeError('channels must be 1 or 2');
  if (samples.length === 0 || samples.length % channels !== 0) throw new RangeError('invalid PCM length');
  for (let i = 0; i < samples.length; i += 1) {
    if (!Number.isFinite(samples[i])) throw new RangeError('non-finite sample at index ' + i);
  }
  const dataBytes = samples.length * 4;
  const bytes = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(bytes);
  const ascii = (offset, value) => {
    for (let i = 0; i < value.length; i += 1) view.setUint8(offset + i, value.charCodeAt(i));
  };
  ascii(0, 'RIFF'); view.setUint32(4, 36 + dataBytes, true);
  ascii(8, 'WAVE'); ascii(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 3, true);
  view.setUint16(22, channels, true); view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * 4, true);
  view.setUint16(32, channels * 4, true); view.setUint16(34, 32, true);
  ascii(36, 'data'); view.setUint32(40, dataBytes, true);
  for (let i = 0; i < samples.length; i += 1) view.setFloat32(44 + i * 4, samples[i], true);
  return bytes;
}
