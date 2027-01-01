import test from 'node:test';
import assert from 'node:assert/strict';
import { compareCaptureReports } from './compare-browser-captures.mjs';

const scenarios = ['flat', 'lowpass', 'highpass', 'echo_freeze_t0_9s', 'echo_freeze_t1_8s', 'echo_freeze_t3_0s'];
const frequencies = [80, 250, 1000, 4000, 10000];

function report(candidate, offset = 0, includeMetrics = true) {
  const results = [];
  for (const scenario of scenarios) for (const frequencyHz of frequencies) {
    for (let repetition = 1; repetition <= 3; repetition++) {
      const metricOffset = offset + frequencyHz / 100000 + repetition / 10000;
      const metrics = {
        rms: 0.1 + metricOffset,
        rmsDbfs: -20 + metricOffset,
        peak: 0.2 + metricOffset,
        peakDbfs: -14 + metricOffset,
        truePeak4x: 0.21 + metricOffset,
        truePeak4xDbfs: -13.5 + metricOffset,
        dc: 0.001 + metricOffset / 100,
        dcDbfs: -60 + metricOffset,
        stereoCorrelation: 0.9 + metricOffset / 10,
        maxAdjacentStep: 0.01 + metricOffset,
        meanAdjacentStep: 0.001 + metricOffset / 10,
      };
      results.push({
        scenario, frequencyHz, repetition,
        inputSha256: 'a'.repeat(64), sampleRate: 44100, channels: 2,
        tone: { meanAmplitude: 0.08 + frequencyHz / 1000000 + repetition / 100000 },
        metrics: includeMetrics ? metrics : undefined,
      });
    }
  }
  return {
    candidate: { name: candidate, commit: candidate === 'a' ? '1'.repeat(40) : '2'.repeat(40) },
    harness: { commit: '3'.repeat(40) },
    fixture: { sampleRate: 48000, durationSec: 8, amplitude: 0.08, frequencies, scenarios, repetitionCount: 3 },
    results,
  };
}

test('comparison exposes per-scenario PCM metric distributions and pairwise deltas', () => {
  const result = compareCaptureReports(report('a'), report('b', 0.01));
  assert.equal(result.judgement, 'MEASUREMENT_ONLY_NO_WINNER_OR_QUALITY_THRESHOLD');
  assert.equal(result.summary.pcmMetricsAvailable, true);
  const flat = result.summary.pcmMetrics.flat;
  assert.equal(flat.peak.first.count, 15);
  assert.ok(flat.peak.second.mean > flat.peak.first.mean);
  assert.ok(flat.peak.absoluteDelta.max > 0);
  assert.ok(Number.isFinite(flat.stereoCorrelation.signedDelta.mean));
});

test('older reports without PCM metrics remain comparable but explicitly report unavailable metrics', () => {
  const result = compareCaptureReports(report('a', 0, false), report('b', 0.01, false));
  assert.equal(result.summary.pcmMetricsAvailable, false);
  assert.equal(result.summary.pcmMetrics, null);
  assert.equal(result.judgement, 'MEASUREMENT_ONLY_NO_WINNER_OR_QUALITY_THRESHOLD');
});
