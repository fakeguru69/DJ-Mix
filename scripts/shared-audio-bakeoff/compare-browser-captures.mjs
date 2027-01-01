#!/usr/bin/env node
/** Candidate-neutral comparison of two browser-capture reports. Measurements only. */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

function finitePositive(value, label) {
  if (!Number.isFinite(value) || value <= 0) throw new Error(label + ' must be finite and positive');
}

export function compareCaptureReports(a, b) {
  if (!a?.candidate?.commit || !b?.candidate?.commit || !a?.harness?.commit || !b?.harness?.commit) {
    throw new Error('both reports must include candidate and harness commit pins');
  }
  if (a.harness.commit !== b.harness.commit) throw new Error('harness commit mismatch');
  if (a.candidate.commit === b.candidate.commit) throw new Error('candidate commits must be distinct');
  for (const field of ['sampleRate', 'durationSec', 'amplitude']) {
    if (a.fixture?.[field] !== b.fixture?.[field]) throw new Error('fixture ' + field + ' mismatch');
  }
  if (a.fixture?.repetitionCount !== b.fixture?.repetitionCount) throw new Error('fixture repetition count mismatch');
  const byKey = (report) => new Map((report.results ?? []).map(row => [String(row.frequencyHz) + ':' + String(row.repetition ?? 1), row]));
  const left = byKey(a), right = byKey(b);
  if (left.size === 0 || left.size !== right.size) throw new Error('candidate frequency/repetition sets differ or are empty');
  const keys = [...left.keys()].sort((x, y) => {
    const [xf, xr] = x.split(':').map(Number), [yf, yr] = y.split(':').map(Number);
    return xf - yf || xr - yr;
  });
  for (const key of keys) {
    const x = left.get(key), y = right.get(key);
    if (!y || x.inputSha256 !== y.inputSha256) throw new Error('input fixture hash mismatch at ' + key);
    if (x.sampleRate !== y.sampleRate || x.channels !== y.channels) throw new Error('captured PCM format mismatch at ' + key);
    finitePositive(x.tone?.meanAmplitude, 'first candidate amplitude at ' + key);
    finitePositive(y.tone?.meanAmplitude, 'second candidate amplitude at ' + key);
  }
  const repetitions = Number(a.fixture.repetitionCount ?? 1);
  if (!Number.isInteger(repetitions) || repetitions < 1) throw new Error('invalid fixture repetition count');
  for (let repetition = 1; repetition <= repetitions; repetition += 1) {
    if (!left.has('1000:' + repetition)) throw new Error('both reports must include a 1 kHz reference for repetition ' + repetition);
  }
  const rows = keys.map(key => {
    const x = left.get(key), y = right.get(key);
    const repetition = x.repetition ?? 1;
    const refA = left.get('1000:' + repetition).tone.meanAmplitude;
    const refB = right.get('1000:' + repetition).tone.meanAmplitude;
    const aAbsoluteDb = 20 * Math.log10(x.tone.meanAmplitude / a.fixture.amplitude);
    const bAbsoluteDb = 20 * Math.log10(y.tone.meanAmplitude / b.fixture.amplitude);
    const aRelativeTo1kDb = 20 * Math.log10(x.tone.meanAmplitude / refA);
    const bRelativeTo1kDb = 20 * Math.log10(y.tone.meanAmplitude / refB);
    return {
      frequencyHz: x.frequencyHz,
      repetition,
      firstAbsoluteGainErrorDb: aAbsoluteDb,
      secondAbsoluteGainErrorDb: bAbsoluteDb,
      absoluteGainDifferenceDb: 20 * Math.log10(x.tone.meanAmplitude / y.tone.meanAmplitude),
      firstRelativeTo1kDb: aRelativeTo1kDb,
      secondRelativeTo1kDb: bRelativeTo1kDb,
      responseCurveDifferenceDb: aRelativeTo1kDb - bRelativeTo1kDb,
      firstCapturePositionSec: x.capturePositionSec ?? null,
      secondCapturePositionSec: y.capturePositionSec ?? null,
    };
  });
  const responseSpans = (prefix) => Array.from({ length: repetitions }, (_, i) => {
    const values = rows.filter(row => row.repetition === i + 1).map(row => row[prefix]);
    return Math.max(...values) - Math.min(...values);
  });
  return {
    schemaVersion: '1.0',
    judgement: 'MEASUREMENT_ONLY_NO_WINNER_OR_QUALITY_THRESHOLD',
    harnessCommit: a.harness.commit,
    firstCandidate: a.candidate,
    secondCandidate: b.candidate,
    fixture: a.fixture,
    rows,
    summary: {
      repetitionCount: repetitions,
      maxAbsoluteGainDifferenceDb: Math.max(...rows.map(row => Math.abs(row.absoluteGainDifferenceDb))),
      maxResponseCurveDifferenceDb: Math.max(...rows.map(row => Math.abs(row.responseCurveDifferenceDb))),
      firstResponseSpanDbByRepetition: responseSpans('firstRelativeTo1kDb'),
      secondResponseSpanDbByRepetition: responseSpans('secondRelativeTo1kDb'),
      firstMeanResponseSpanDb: responseSpans('firstRelativeTo1kDb').reduce((sum, value) => sum + value, 0) / repetitions,
      secondMeanResponseSpanDb: responseSpans('secondRelativeTo1kDb').reduce((sum, value) => sum + value, 0) / repetitions,
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [firstPath, secondPath, outputPath] = process.argv.slice(2);
  if (!firstPath || !secondPath) {
    process.stderr.write('Usage: node compare-browser-captures.mjs <first-report.json> <second-report.json> [output.json]\\n');
    process.exit(2);
  }
  const first = JSON.parse(readFileSync(firstPath, 'utf8'));
  const second = JSON.parse(readFileSync(secondPath, 'utf8'));
  const result = compareCaptureReports(first, second);
  const json = JSON.stringify(result, null, 2) + String.fromCharCode(10);
  if (outputPath) writeFileSync(outputPath, json);
  process.stdout.write(json);
}
