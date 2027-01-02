import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateSineAmplitude } from './sineAmplitude.ts';

const makeTone = (sampleRate: number, frequency: number, amplitude: number, phase: number, frames: number, dc = 0) =>
  Float32Array.from({ length: frames }, (_, index) =>
    dc + amplitude * Math.sin(2 * Math.PI * frequency * index / sampleRate + phase));

test('recovers peak amplitude across phases, frequencies, sample rates and window lengths', () => {
  for (const sampleRate of [44100, 48000]) {
    for (const frequency of [80, 1000, 10000]) {
      for (const phase of [0, 0.37, 1.91, 4.72]) {
        for (const duration of [0.12, 0.37, 0.83]) {
          const samples = makeTone(sampleRate, frequency, 0.035, phase, Math.floor(sampleRate * duration));
          const measured = estimateSineAmplitude(samples, sampleRate, frequency);
          assert.ok(Math.abs(measured - 0.035) < 2e-6,
            `rate=${sampleRate}, f=${frequency}, phase=${phase}, duration=${duration}, measured=${measured}`);
        }
      }
    }
  }
});

test('handles DC offset and deterministic low-level noise', () => {
  const sampleRate = 48000;
  const frequency = 1000;
  const samples = makeTone(sampleRate, frequency, 0.03, 1.13, sampleRate * 2, 0.17);
  for (let i = 0; i < samples.length; i++) {
    samples[i] += (((i * 48271) % 997) / 997 - 0.5) * 0.00002;
  }
  const measured = estimateSineAmplitude(samples, sampleRate, frequency);
  assert.ok(Math.abs(measured - 0.03) < 2e-5, `measured=${measured}`);
});

test('supports interleaved stereo and absolute frame/time origins', () => {
  const sampleRate = 44100;
  const frequency = 80;
  const armFrame = 12345;
  const sourceStart = 0.42;
  const frames = 30000;
  const interleaved = new Float32Array(frames * 2);
  for (let frame = 0; frame < frames; frame++) {
    const time = (armFrame + frame) / sampleRate - sourceStart;
    interleaved[frame * 2] = 0.035 * Math.sin(2 * Math.PI * frequency * time + 0.6);
    interleaved[frame * 2 + 1] = 0.035 * Math.sin(2 * Math.PI * frequency * time - 0.8);
  }
  for (const channelOffset of [0, 1]) {
    const measured = estimateSineAmplitude(interleaved, sampleRate, frequency, {
      frameStride: 2, channelOffset, frameOffset: armFrame, timeOriginSeconds: sourceStart,
    });
    assert.ok(Math.abs(measured - 0.035) < 2e-6, `channel=${channelOffset}, measured=${measured}`);
  }
});

test('returns zero for silence and agrees with the pure-sine peak/RMS identity', () => {
  const sampleRate = 48000;
  assert.equal(estimateSineAmplitude(new Float32Array(8192), sampleRate, 1000), 0);
  const samples = makeTone(sampleRate, 1000, 0.025, 0.91, sampleRate);
  const peakEstimate = estimateSineAmplitude(samples, sampleRate, 1000);
  const rms = Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);
  assert.ok(Math.abs(peakEstimate - 0.025) < 2e-6);
  assert.ok(Math.abs(peakEstimate / (Math.SQRT2 * rms) - 1) < 2e-5);
});

test('rejects invalid frequencies and sample windows', () => {
  const samples = new Float32Array(1024);
  assert.throws(() => estimateSineAmplitude(samples, 48000, 0), RangeError);
  assert.throws(() => estimateSineAmplitude(samples, 48000, 24000), RangeError);
  assert.throws(() => estimateSineAmplitude(samples, 48000, 1000, { firstFrame: 900, lastFrame: 1100 }), RangeError);
});
