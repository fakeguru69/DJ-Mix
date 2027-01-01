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
  for (const field of ['sampleRate', 'durationSec', 'amplitude', 'repetitionCount']) {
    if (a.fixture?.[field] !== b.fixture?.[field]) throw new Error('fixture ' + field + ' mismatch');
  }
  const frequencies = [...(a.fixture?.frequencies ?? [])].sort((x, y) => x - y);
  const otherFrequencies = [...(b.fixture?.frequencies ?? [])].sort((x, y) => x - y);
  if (!frequencies.length || JSON.stringify(frequencies) !== JSON.stringify(otherFrequencies)) {
    throw new Error('fixture frequency sets differ or are empty');
  }
  const scenarios = [...(a.fixture?.scenarios ?? ['flat'])].sort();
  const otherScenarios = [...(b.fixture?.scenarios ?? ['flat'])].sort();
  if (!scenarios.length || JSON.stringify(scenarios) !== JSON.stringify(otherScenarios)) {
    throw new Error('fixture scenario sets differ or are empty');
  }
  if (!scenarios.includes('flat')) throw new Error('fixture scenarios must include flat');
  const repetitions = Number(a.fixture.repetitionCount ?? 1);
  if (!Number.isInteger(repetitions) || repetitions < 1) throw new Error('invalid fixture repetition count');
  const keyOf = row => [row.scenario ?? 'flat', Number(row.frequencyHz), Number(row.repetition ?? 1)].join(':');
  const expected = new Set();
  for (const scenario of scenarios) for (const frequencyHz of frequencies) {
    for (let repetition = 1; repetition <= repetitions; repetition++) {
      expected.add([scenario, frequencyHz, repetition].join(':'));
    }
  }
  const index = (report, label) => {
    const map = new Map();
    for (const row of report.results ?? []) {
      const key = keyOf(row);
      if (map.has(key)) throw new Error(label + ' has duplicate result ' + key);
      map.set(key, row);
    }
    if (map.size !== expected.size) throw new Error(label + ' result matrix is incomplete or has extra rows');
    for (const key of expected) if (!map.has(key)) throw new Error(label + ' missing result ' + key);
    for (const key of map.keys()) if (!expected.has(key)) throw new Error(label + ' unexpected result ' + key);
    return map;
  };
  const left = index(a, 'first candidate');
  const right = index(b, 'second candidate');
  for (const key of expected) {
    const x = left.get(key), y = right.get(key);
    if (x.inputSha256 !== y.inputSha256) throw new Error('input fixture hash mismatch at ' + key);
    if (x.sampleRate !== y.sampleRate || x.channels !== y.channels) throw new Error('captured PCM format mismatch at ' + key);
    finitePositive(x.tone?.meanAmplitude, 'first candidate amplitude at ' + key);
    finitePositive(y.tone?.meanAmplitude, 'second candidate amplitude at ' + key);
  }
  for (const scenario of scenarios) for (let repetition = 1; repetition <= repetitions; repetition++) {
    const refKey = [scenario, 1000, repetition].join(':');
    if (!expected.has(refKey)) throw new Error('fixture matrix must include 1 kHz for every scenario and repetition');
  }
  const keys = [...expected].sort((x, y) => {
    const [xs, xf, xr] = x.split(':'), [ys, yf, yr] = y.split(':');
    return xs.localeCompare(ys) || Number(xf) - Number(yf) || Number(xr) - Number(yr);
  });
  const rows = keys.map(key => {
    const x = left.get(key), y = right.get(key);
    const [scenario, , repetitionText] = key.split(':');
    const repetition = Number(repetitionText);
    const refA = left.get([scenario, 1000, repetition].join(':')).tone.meanAmplitude;
    const refB = right.get([scenario, 1000, repetition].join(':')).tone.meanAmplitude;
    const aRelativeTo1kDb = 20 * Math.log10(x.tone.meanAmplitude / refA);
    const bRelativeTo1kDb = 20 * Math.log10(y.tone.meanAmplitude / refB);
    return {
      scenario,
      frequencyHz: x.frequencyHz,
      repetition,
      firstAbsoluteGainErrorDb: 20 * Math.log10(x.tone.meanAmplitude / a.fixture.amplitude),
      secondAbsoluteGainErrorDb: 20 * Math.log10(y.tone.meanAmplitude / b.fixture.amplitude),
      absoluteGainDifferenceDb: 20 * Math.log10(x.tone.meanAmplitude / y.tone.meanAmplitude),
      firstRelativeTo1kDb: aRelativeTo1kDb,
      secondRelativeTo1kDb: bRelativeTo1kDb,
      responseCurveDifferenceDb: aRelativeTo1kDb - bRelativeTo1kDb,
      firstCapturePositionSec: x.capturePositionSec ?? null,
      secondCapturePositionSec: y.capturePositionSec ?? null,
    };
  });
  const responseSpans = (prefix, scenario) => Array.from({ length: repetitions }, (_, i) => {
    const values = rows.filter(row => row.scenario === scenario && row.repetition === i + 1).map(row => row[prefix]);
    return Math.max(...values) - Math.min(...values);
  });
  const spanSummary = (prefix) => Object.fromEntries(scenarios.map(scenario => {
    const spans = responseSpans(prefix, scenario);
    return [scenario, { byRepetition: spans, meanDb: spans.reduce((sum, value) => sum + value, 0) / repetitions }];
  }));
  const pcmMetricNames = [
    'rms', 'rmsDbfs', 'peak', 'peakDbfs', 'truePeak4x', 'truePeak4xDbfs',
    'dc', 'dcDbfs', 'stereoCorrelation', 'maxAdjacentStep', 'meanAdjacentStep',
  ];
  const metricSummary = values => {
    const sorted = [...values].sort((x, y) => x - y);
    const sum = sorted.reduce((total, value) => total + value, 0);
    return {
      count: sorted.length,
      min: sorted[0],
      median: sorted[Math.floor((sorted.length - 1) / 2)],
      mean: sum / sorted.length,
      p95: sorted[Math.ceil(sorted.length * 0.95) - 1],
      max: sorted[sorted.length - 1],
    };
  };
  const pcmMetricsAvailable = keys.every(key => {
    const firstMetrics = left.get(key)?.metrics;
    const secondMetrics = right.get(key)?.metrics;
    return firstMetrics && secondMetrics && pcmMetricNames.every(name =>
      Number.isFinite(firstMetrics[name]) && Number.isFinite(secondMetrics[name]));
  });
  const pcmMetrics = pcmMetricsAvailable ? Object.fromEntries(scenarios.map(scenario => {
    const rowsForScenario = keys.filter(key => key.startsWith(scenario + ':'));
    const byMetric = Object.fromEntries(pcmMetricNames.map(name => {
      const firstValues = rowsForScenario.map(key => left.get(key).metrics[name]);
      const secondValues = rowsForScenario.map(key => right.get(key).metrics[name]);
      const deltas = rowsForScenario.map(key => left.get(key).metrics[name] - right.get(key).metrics[name]);
      return [name, {
        first: metricSummary(firstValues),
        second: metricSummary(secondValues),
        signedDelta: metricSummary(deltas),
        absoluteDelta: metricSummary(deltas.map(Math.abs)),
      }];
    }));
    return [scenario, byMetric];
  })) : null;
  return {
    schemaVersion: '1.1',
    judgement: 'MEASUREMENT_ONLY_NO_WINNER_OR_QUALITY_THRESHOLD',
    harnessCommit: a.harness.commit,
    firstCandidate: a.candidate,
    secondCandidate: b.candidate,
    fixture: a.fixture,
    rows,
    summary: {
      scenarioCount: scenarios.length,
      repetitionCount: repetitions,
      resultCount: rows.length,
      maxAbsoluteGainDifferenceDb: Math.max(...rows.map(row => Math.abs(row.absoluteGainDifferenceDb))),
      maxResponseCurveDifferenceDb: Math.max(...rows.map(row => Math.abs(row.responseCurveDifferenceDb))),
      pcmMetricsAvailable,
      pcmMetrics,
      firstResponseSpanDbByScenario: spanSummary('firstRelativeTo1kDb'),
      secondResponseSpanDbByScenario: spanSummary('secondRelativeTo1kDb'),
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
