import test from "node:test";
import assert from "node:assert/strict";
import { correlation, linearToDb, peakDbfs, rmsDbfs, windowedRms, oversampledPeakLinear, oversampledPeakDbfs } from "./dsp-metrics.mjs";

test("peak and RMS measurements use normalized PCM amplitude", () => {
  assert.equal(peakDbfs(Float32Array.from([0, 0.5, -1])), 0);
  assert.ok(Math.abs(rmsDbfs(Float32Array.from([1, -1])) - 0) < 1e-12);
  assert.ok(Math.abs(rmsDbfs(Float32Array.from([0.5, -0.5])) + 6.020599913) < 1e-8);
});

test("silence uses a finite reporting floor", () => {
  assert.equal(peakDbfs(new Float32Array(8)), -120);
  assert.equal(linearToDb(0, -90), -90);
});

test("stereo correlation distinguishes in-phase and polarity-inverted signals", () => {
  const left = Float64Array.from([0.1, 0.4, -0.2, 0.7, -0.5]);
  const same = Float64Array.from(left);
  const inverted = Float64Array.from(left, x => -x);
  assert.ok(Math.abs(correlation(left, same) - 1) < 1e-12);
  assert.ok(Math.abs(correlation(left, inverted) + 1) < 1e-12);
});

test("constant channels have undefined correlation rather than a fabricated zero", () => {
  assert.equal(correlation(new Float32Array([0, 0, 0]), new Float32Array([1, 1, 1])), null);
});

test("windowed RMS returns deterministic windows and offsets", () => {
  const result = windowedRms(Float32Array.from([1, 1, 0, 0, -1, -1]), 2, 2);
  assert.deepEqual(result.map(x => [x.start, x.end]), [[0, 2], [2, 4], [4, 6]]);
  assert.deepEqual(result.map(x => x.rms), [1, 0, 1]);
});

test("invalid measurement inputs fail loudly", () => {
  assert.throws(() => peakDbfs(new Float32Array()), RangeError);
  assert.throws(() => peakDbfs([NaN]), TypeError);
  assert.throws(() => windowedRms([1, 2], 0), RangeError);
});


test("4x oversampling detects an inter-sample peak missed by sample peak", () => {
  const sampleRate = 48000;
  const frequency = sampleRate / 4;
  const samples = Float64Array.from({ length: 256 }, (_, i) =>
    Math.sin(2 * Math.PI * frequency * i / sampleRate + Math.PI / 4)
  );
  const samplePeak = Math.max(...samples.map(Math.abs));
  const estimatedTruePeak = oversampledPeakLinear(samples);
  assert.ok(Math.abs(samplePeak - Math.SQRT1_2) < 1e-12);
  assert.ok(estimatedTruePeak > 0.98, "inter-sample peak should approach 1.0, got " + estimatedTruePeak);
  assert.ok(estimatedTruePeak > samplePeak + 0.25);
  assert.ok(oversampledPeakDbfs(samples) > -0.2);
});

test("oversampled peak preserves DC and validates its controls", () => {
  assert.ok(Math.abs(oversampledPeakLinear(new Float32Array(64).fill(0.25)) - 0.25) < 1e-12);
  assert.throws(() => oversampledPeakLinear([]), RangeError);
  assert.throws(() => oversampledPeakLinear([NaN]), TypeError);
  assert.throws(() => oversampledPeakLinear([0, 1], 1), RangeError);
  assert.throws(() => oversampledPeakLinear([0, 1], 4, 2), RangeError);
});
