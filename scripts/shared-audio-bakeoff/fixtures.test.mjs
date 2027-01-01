import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createToneFixture, createImpulseFixture, createNoiseFixture, createStereoFixture } from './fixtures.mjs';
import { measurePcm } from './audio-metrics.mjs';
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
