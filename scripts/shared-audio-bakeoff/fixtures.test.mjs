import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createToneFixture, createImpulseFixture, createNoiseFixture, createStereoFixture, cloneFixture } from './fixtures.mjs';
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
    tone: (params) => createToneFixture({ id: 'runner-tone-1k', ...params }),
    impulse: (params) => createImpulseFixture({ id: 'impulse', ...params }),
    noise: (params) => createNoiseFixture({ id: 'noise-seeded-1', ...params }),
    stereo: (params) => createStereoFixture({ id: 'stereo-anti-phase', ...params }),
  };
  assert.equal(FROZEN_FIXTURE_REGISTRY.length, 4);
  for (const entry of FROZEN_FIXTURE_REGISTRY) {
    const build = builders[entry.kind];
    assert.equal(typeof build, 'function', 'registry kind must have a fixture builder');
    const fixture = build(entry.params);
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
