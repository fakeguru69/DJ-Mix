import assert from 'node:assert/strict';
import { createReverbImpulse } from '../../src/audio/reverbImpulse';

function fakeContext(sampleRate: number): BaseAudioContext {
  return {
    sampleRate,
    createBuffer(channels: number, length: number, rate: number) {
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      return {
        numberOfChannels: channels,
        length,
        sampleRate: rate,
        getChannelData(channel: number) { return data[channel]; },
      } as unknown as AudioBuffer;
    },
  } as unknown as BaseAudioContext;
}

const ctx = fakeContext(8000);
const a = createReverbImpulse(ctx, 0.25, 2.8, 12345);
const b = createReverbImpulse(ctx, 0.25, 2.8, 12345);
const c = createReverbImpulse(ctx, 0.25, 2.8, 54321);
assert.equal(a.length, 2000);
assert.equal(a.numberOfChannels, 2);

for (let channel = 0; channel < 2; channel++) {
  const ad = a.getChannelData(channel);
  const bd = b.getChannelData(channel);
  const cd = c.getChannelData(channel);
  let differentSeedSamples = 0;
  for (let i = 0; i < ad.length; i++) {
    assert.equal(ad[i], bd[i], 'same seed must produce byte-identical impulse samples');
    assert.ok(Number.isFinite(ad[i]) && Math.abs(ad[i]) <= 1, 'impulse samples must remain finite and bounded');
    if (ad[i] !== cd[i]) differentSeedSamples++;
  }
  assert.ok(differentSeedSamples > ad.length * 0.95, 'different seeds should produce different noise');
  assert.ok(Math.abs(ad[ad.length - 1]) < Math.abs(ad[0]), 'envelope must decay over the impulse');
}

assert.throws(() => createReverbImpulse(ctx, 0, 2.8), RangeError);
assert.throws(() => createReverbImpulse(ctx, 1, 0), RangeError);
console.log('Reverb determinism checks OK: seeded repeatability, bounded samples and decay envelope.');
