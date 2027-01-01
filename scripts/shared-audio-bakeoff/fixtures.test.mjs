import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createToneFixture, createImpulseFixture, createNoiseFixture, createStereoFixture, cloneFixture, encodeFloat32Wav } from './fixtures.mjs';
import { measurePcm } from './audio-metrics.mjs';
import { FROZEN_FIXTURE_REGISTRY } from './fixture-registry.mjs';
const hash = (f) => createHash('sha256').update(Buffer.from(f.samples.buffer, f.samples.byteOffset, f.samples.byteLength)).digest('hex');

test('fixture generation is deterministic and metadata matches PCM', () => {
  const a = createNoiseFixture(), b = createNoiseFixture();
  assert.equal(hash(a), hash(b));
  assert.equal(a.frames * a.channels, a.samples.length);
  assert.equal(a.durationSec, a.frames / a.sampleRate);
  assert.match(hash(a), /^[a-f0-9]{64}$/);
});
test('tone fixture has expected RMS and peak', () => {
  const m = measurePcm(createToneFixture({ frequencyHz: 1000, amplitude: 0.5, durationSec: 1 }));
  assert.ok(Math.abs(m.rms - Math.SQRT1_2 * 0.5) < 0.001);
  assert.ok(Math.abs(m.peak - 0.5) < 0.001);
});
test('impulse fixture has one non-zero sample per channel', () => {
  const f = createImpulseFixture({ channels: 2 });
  assert.ok(Math.abs(f.samples[0] - 0.8) < 1e-6); assert.ok(Math.abs(f.samples[1] - 0.8) < 1e-6);
  assert.equal(f.samples.slice(2).every(x => x === 0), true);
});
test('stereo fixtures encode correlation cases', () => {
  assert.ok(measurePcm(createStereoFixture({ mode: 'anti-phase' })).stereoCorrelation < -0.999);
  assert.ok(measurePcm(createStereoFixture({ mode: 'correlated' })).stereoCorrelation > 0.999);
  assert.equal(measurePcm(createStereoFixture({ mode: 'right-only' })).channelRms[0], 0);
});
test('fixture generators reject invalid specifications', () => {
  assert.throws(() => createToneFixture({ frequencyHz: 24000 }), RangeError);
  assert.throws(() => createNoiseFixture({ seed: -1 }), RangeError);
  assert.throws(() => createStereoFixture({ mode: 'surround' }), RangeError);
});


test('frozen fixture registry hashes match exact Float32 PCM bytes', () => {
  const builders = {
    tone: (params, id) => createToneFixture({ id, ...params }),
    impulse: (params, id) => createImpulseFixture({ id, ...params }),
    noise: (params, id) => createNoiseFixture({ id, ...params }),
    stereo: (params, id) => createStereoFixture({ id, ...params }),
  };
  assert.equal(FROZEN_FIXTURE_REGISTRY.length, 14);
  for (const entry of FROZEN_FIXTURE_REGISTRY) {
    const build = builders[entry.kind];
    assert.equal(typeof build, 'function', 'registry kind must have a fixture builder');
    const fixture = build(entry.params, entry.id);
    assert.equal(fixture.id, entry.id);
    assert.equal(hash(fixture), entry.sha256, 'frozen PCM hash changed for ' + entry.id);
  }
});


test('candidate fixture copies cannot mutate canonical PCM or another copy', () => {
  const canonical = createToneFixture({ id: 'isolated-tone', durationSec: 0.02 });
  const first = cloneFixture(canonical);
  const second = cloneFixture(canonical);
  const originalHash = hash(canonical);
  first.samples.fill(0);
  assert.equal(hash(canonical), originalHash);
  assert.equal(hash(second), originalHash);
  assert.notEqual(first.samples, canonical.samples);
  assert.notEqual(second.samples, canonical.samples);
  assert.notEqual(first.samples, second.samples);
});


test('Float32 WAV transport preserves every fixture sample and declares correct layout', () => {
  const fixture = createStereoFixture({ mode: 'anti-phase', durationSec: 0.025, sampleRate: 48000 });
  const wav = encodeFloat32Wav(fixture);
  const view = new DataView(wav);
  const ascii = (offset, length) => String.fromCharCode(...new Uint8Array(wav, offset, length));
  assert.equal(ascii(0, 4), 'RIFF');
  assert.equal(ascii(8, 4), 'WAVE');
  assert.equal(ascii(12, 4), 'fmt ');
  assert.equal(view.getUint16(20, true), 3, 'WAV encoding is IEEE float, not lossy PCM16');
  assert.equal(view.getUint16(22, true), fixture.channels);
  assert.equal(view.getUint32(24, true), fixture.sampleRate);
  assert.equal(view.getUint16(34, true), 32);
  assert.equal(ascii(36, 4), 'data');
  assert.equal(view.getUint32(40, true), fixture.samples.length * 4);
  for (let i = 0; i < fixture.samples.length; i += 1) {
    assert.equal(view.getFloat32(44 + i * 4, true), fixture.samples[i]);
  }
});

test('Float32 WAV encoder rejects invalid PCM', () => {
  assert.throws(() => encodeFloat32Wav({ samples: new Float32Array(0), sampleRate: 48000, channels: 1 }), /PCM length/);
  assert.throws(() => encodeFloat32Wav({ samples: new Float32Array([0, 1, 2]), sampleRate: 48000, channels: 2 }), /PCM length/);
  assert.throws(() => encodeFloat32Wav({ samples: new Float32Array([NaN]), sampleRate: 48000, channels: 1 }), /non-finite/);
});


test('v2 browser tone fixtures are long enough for complete filter and FX capture windows', () => {
  const entries = FROZEN_FIXTURE_REGISTRY.filter(entry => entry.id.endsWith('-v2'));
  assert.equal(entries.length, 5);
  for (const entry of entries) {
    assert.equal(entry.params.durationSec, 8);
    const fixture = createToneFixture({ id: entry.id, ...entry.params });
    assert.equal(fixture.durationSec, 8);
    assert.equal(hash(fixture), entry.sha256);
  }
});
