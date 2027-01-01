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
        ...(scenario === 'echo_freeze' ? { tailEnvelope: [0, 1, 2, 3, 4].map(index => ({
          elapsedSec: 0.9 + index * 0.7,
          rms: amplitude * scale * Math.pow(0.5, index + 1),
        })) } : {}),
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
  b.results = b.results.filter(row => !(row.scenario === 'lowpass' && row.frequencyHz === 4000 && row.repetition === 2));
  assert.throws(() => compareCaptureReports(a, b), /result matrix is incomplete/);
});

test('rejects duplicate scenario-frequency-repetition rows', () => {
  const a = report('a', '1'.repeat(40), 1, 2, ['flat', 'lowpass']);
  const b = report('b', '2'.repeat(40), 1, 2, ['flat', 'lowpass']);
  a.results.push({ ...a.results[0] });
  assert.throws(() => compareCaptureReports(a, b), /duplicate result/);
});


test('compares time-aligned echo tail RMS envelopes without choosing a winner', () => {
  const a = report('a', '1'.repeat(40), 0.9, 2, ['flat', 'echo_freeze']);
  const b = report('b', '2'.repeat(40), 0.9, 2, ['flat', 'echo_freeze']);
  const result = compareCaptureReports(a, b);
  const echo = result.rows.find(row => row.scenario === 'echo_freeze');
  assert.equal(echo.tailWindowComparisons.length, 5);
  assert.equal(echo.tailWindowComparisons[0].elapsedSec, 0.9);
  assert.ok(Math.abs(result.summary.maxEchoTailRmsDifferenceDb) < 1e-12);
  b.results.find(row => row.scenario === 'echo_freeze').tailEnvelope[2].elapsedSec = 9;
  assert.throws(() => compareCaptureReports(a, b), /time-mismatched/);
});

test('rejects missing or invalid echo tail windows', () => {
  const a = report('a', '1'.repeat(40), 1, 1, ['flat', 'echo_freeze']);
  const b = report('b', '2'.repeat(40), 1, 1, ['flat', 'echo_freeze']);
  delete a.results.find(row => row.scenario === 'echo_freeze').tailEnvelope;
  assert.throws(() => compareCaptureReports(a, b), /tail envelope windows are missing/);
  a.results = report('a', '1'.repeat(40), 1, 1, ['flat', 'echo_freeze']).results;
  a.results.find(row => row.scenario === 'echo_freeze').tailEnvelope[0].rms = -1;
  assert.throws(() => compareCaptureReports(a, b), /invalid or time-mismatched/);
});
