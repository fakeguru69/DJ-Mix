import test from 'node:test';
import assert from 'node:assert/strict';
import { measurePcm, dbDifference } from './audio-metrics.mjs';

function tone(frequency, seconds, sampleRate = 48000, channels = 1, amplitude = 0.5, phaseR = 0) {
  const frames = Math.floor(seconds * sampleRate), samples = new Float32Array(frames * channels);
  for (let i = 0; i < frames; i += 1) {
    samples[i * channels] = amplitude * Math.sin(2 * Math.PI * frequency * i / sampleRate);
    if (channels === 2) samples[i * 2 + 1] = amplitude * Math.sin(2 * Math.PI * frequency * i / sampleRate + phaseR);
  }
  return { samples, sampleRate, channels };
}

test('measures sine RMS, peak and duration', () => {
  const m = measurePcm(tone(1000, 1));
  assert.equal(m.frames, 48000); assert.equal(m.durationSec, 1);
  assert.ok(Math.abs(m.rms - Math.SQRT1_2 * 0.5) < 0.0001);
  assert.ok(Math.abs(m.peak - 0.5) < 0.0001);
});
test('reports correlated and anti-phase stereo', () => {
  assert.ok(Math.abs(measurePcm(tone(440, 0.2, 48000, 2, 0.5, 0)).stereoCorrelation - 1) < 1e-5);
  assert.ok(Math.abs(measurePcm(tone(440, 0.2, 48000, 2, 0.5, Math.PI)).stereoCorrelation + 1) < 1e-5);
});
test('reports DC offset and discontinuity', () => {
  const m = measurePcm({ samples: new Float32Array([0,0,0,0,0.9,0.9,0.9,0.9]), sampleRate: 48000, channels: 1 });
  assert.ok(Math.abs(m.dc - 0.45) < 1e-6); assert.ok(Math.abs(m.maxAdjacentStep - 0.9) < 1e-6);
});
test('rejects non-finite samples and malformed layouts', () => {
  assert.throws(() => measurePcm({ samples: new Float32Array([0, NaN]), sampleRate: 48000, channels: 1 }), /non-finite/);
  assert.throws(() => measurePcm({ samples: new Float32Array([0,1,2]), sampleRate: 48000, channels: 2 }), /PCM length/);
});
test('calculates dB difference', () => assert.ok(Math.abs(dbDifference(0.5, 1) + 6.0206) < 0.001));
