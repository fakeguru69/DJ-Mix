import test from 'node:test';
import assert from 'node:assert/strict';
import { compareCaptureReports } from './compare-browser-captures.mjs';

function report(name, commit, scale = 1, repetitions = 1, scenarios = ['flat']) {
  const amplitude = 0.08;
  const frequencies = [80, 1000, 4000];
  return {
    schemaVersion: '1.4',
    candidate: { name, branch: 'frozen/' + name, commit },
    harness: { commit: 'a'.repeat(40) },
    fixture: { sampleRate: 48000, durationSec: 2, amplitude, frequencies, scenarios, repetitionCount: repetitions },
    results: Array.from({ length: repetitions }, (_, index) => {
      const repetition = index + 1;
      return scenarios.flatMap(scenario => frequencies.map(frequencyHz => ({
        scenario,
        frequencyHz,
        repetition,
        inputSha256: 'f'.repeat(64),
        sampleRate: 44100,
        channels: 2,
        capturePositionSec: 1.26,
        tone: { meanAmplitude: amplitude * scale * (frequencyHz === 4000 ? 0.99 : 1)
          * (scenario === 'lowpass' && frequencyHz === 4000 ? 0.5 : 1)
          * (scenario === 'highpass' && frequencyHz === 80 ? 0.5 : 1)
          * (repetition === 2 ? 1.001 : 1) },
      })));
    }).flat(),
  };
}

test('compares only pinned candidates with identical fixture bytes and capture format', () => {
  const a = report('a', '1'.repeat(40), 0.9);
  const b = report('b', '2'.repeat(40), 0.9);
  const result = compareCaptureReports(a, b);
  assert.equal(result.judgement, 'MEASUREMENT_ONLY_NO_WINNER_OR_QUALITY_THRESHOLD');
  assert.equal(result.rows.length, 3);
  assert.ok(Math.abs(result.summary.maxAbsoluteGainDifferenceDb) < 1e-12);
  assert.ok(Math.abs(result.summary.maxResponseCurveDifferenceDb) < 1e-12);
  assert.ok(Math.abs(result.rows.find(row => row.frequencyHz === 4000).firstRelativeTo1kDb + 0.087296) < 0.001);
});

test('reports absolute gain and response-curve differences separately', () => {
  const result = compareCaptureReports(report('a', '1'.repeat(40), 0.9), report('b', '2'.repeat(40), 0.8));
  assert.ok(result.summary.maxAbsoluteGainDifferenceDb > 0.9);
  assert.ok(Math.abs(result.summary.maxResponseCurveDifferenceDb) < 1e-12);
});

test('rejects mismatched harness, fixture bytes, sample rate and candidate pins', () => {
  const a = report('a', '1'.repeat(40));
  const b = report('b', '2'.repeat(40));
  b.harness.commit = 'b'.repeat(40);
  assert.throws(() => compareCaptureReports(a, b), /harness commit mismatch/);
  b.harness.commit = a.harness.commit;
  b.results[0].inputSha256 = '0'.repeat(64);
  assert.throws(() => compareCaptureReports(a, b), /input fixture hash mismatch/);
  b.results[0].inputSha256 = a.results[0].inputSha256;
  b.results[1].sampleRate = 48000;
  assert.throws(() => compareCaptureReports(a, b), /captured PCM format mismatch/);
  b.results[1].sampleRate = 44100;
  b.candidate.commit = a.candidate.commit;
  assert.throws(() => compareCaptureReports(a, b), /candidate commits must be distinct/);
});

test('rejects missing reference frequency and invalid measured amplitude', () => {
  const a = report('a', '1'.repeat(40));
  const b = report('b', '2'.repeat(40));
  a.results = a.results.filter(row => row.frequencyHz !== 1000);
  b.results = b.results.filter(row => row.frequencyHz !== 1000);
  assert.throws(() => compareCaptureReports(a, b), /result matrix is incomplete/);
  a.results = report('a', '1'.repeat(40)).results;
  b.results = report('b', '2'.repeat(40)).results;
  a.results[0].tone.meanAmplitude = 0;
  assert.throws(() => compareCaptureReports(a, b), /must be finite and positive/);
});


test('compares repeated captures by frequency and repetition with per-run 1 kHz references', () => {
  const a = report('a', '1'.repeat(40), 0.9, 3);
  const b = report('b', '2'.repeat(40), 0.9, 3);
  const result = compareCaptureReports(a, b);
  assert.equal(result.rows.length, 9);
  assert.equal(result.summary.repetitionCount, 3);
  assert.deepEqual(result.summary.firstResponseSpanDbByRepetition, result.summary.secondResponseSpanDbByRepetition);
  assert.ok(result.rows.every(row => row.repetition >= 1 && row.repetition <= 3));
});

test('rejects different repetition counts', () => {
  assert.throws(
    () => compareCaptureReports(report('a', '1'.repeat(40), 1, 2), report('b', '2'.repeat(40), 1, 3)),
    /fixture repetitionCount mismatch/,
  );
});


test('requires the complete frequency by scenario by repetition matrix', () => {
  const a = report('a', '1'.repeat(40), 1, 3, ['flat', 'lowpass', 'highpass', 'echo_freeze']);
  const b = report('b', '2'.repeat(40), 1, 3, ['flat', 'lowpass', 'highpass', 'echo_freeze']);
  const result = compareCaptureReports(a, b);
  assert.equal(result.rows.length, 36);
  assert.equal(result.summary.scenarioCount, 4);
  assert.equal(result.summary.repetitionCount, 3);
  assert.equal(result.summary.firstResponseSpanDbByScenario.lowpass.byRepetition.length, 3);
  a.results = a.results.filter(row => !(row.scenario === 'lowpass' && row.frequencyHz === 4000 && row.repetition === 2));
  b.results = b.results.filter(row => !(row.scenario === 'lowpass' && row.frequencyHz === 250 && row.repetition === 2));
  assert.throws(() => compareCaptureReports(a, b), /result matrix is incomplete/);
});

test('rejects duplicate scenario-frequency-repetition rows', () => {
  const a = report('a', '1'.repeat(40), 1, 2, ['flat', 'lowpass']);
  const b = report('b', '2'.repeat(40), 1, 2, ['flat', 'lowpass']);
  a.results.push({ ...a.results[0] });
  assert.throws(() => compareCaptureReports(a, b), /duplicate result/);
});

test('exposes per-scenario PCM metric distributions and pairwise deltas', () => {
  const makeMetricReport = (name, commit, offset = 0) => {
    const base = report(name, commit, 1, 3, ['flat', 'lowpass']);
    for (const row of base.results) {
      const n = offset + row.frequencyHz / 100000 + row.repetition / 10000;
      row.metrics = {
        rms: 0.1 + n, rmsDbfs: -20 + n,
        peak: 0.2 + n, peakDbfs: -14 + n,
        truePeak4x: 0.21 + n, truePeak4xDbfs: -13.5 + n,
        dc: 0.001 + n / 100, dcDbfs: -60 + n,
        stereoCorrelation: 0.9 + n / 10,
        maxAdjacentStep: 0.01 + n, meanAdjacentStep: 0.001 + n / 10,
      };
    }
    return base;
  };
  const result = compareCaptureReports(
    makeMetricReport('a', '1'.repeat(40)),
    makeMetricReport('b', '2'.repeat(40), 0.01),
  );
  assert.equal(result.summary.pcmMetricsAvailable, true);
  assert.equal(result.summary.pcmMetrics.flat.peak.first.count, 9);
  assert.ok(result.summary.pcmMetrics.flat.peak.second.mean > result.summary.pcmMetrics.flat.peak.first.mean);
  assert.ok(result.summary.pcmMetrics.flat.peak.absoluteDelta.max > 0);
  assert.ok(Number.isFinite(result.summary.pcmMetrics.flat.stereoCorrelation.signedDelta.mean));
  assert.equal(result.judgement, 'MEASUREMENT_ONLY_NO_WINNER_OR_QUALITY_THRESHOLD');
});

test('keeps old capture reports comparable when PCM metrics are absent', () => {
  const a = report('a', '1'.repeat(40));
  const b = report('b', '2'.repeat(40));
  const result = compareCaptureReports(a, b);
  assert.equal(result.summary.pcmMetricsAvailable, false);
  assert.equal(result.summary.pcmMetrics, null);
});
