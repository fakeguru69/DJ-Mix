import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const TEST_HARNESS_SHA = 'a'.repeat(40);
const TEST_CANDIDATE_SHA = 'b'.repeat(40);

test('runner produces versioned PASS/FAIL JSON using a public adapter surface', () => {
  const dir = mkdtempSync(join(tmpdir(), 'audio-bakeoff-'));
  try {
    const adapter = join(dir, 'adapter.mjs');
    writeFileSync(adapter, `export default { candidate:{name:'fixture-adapter',branch:'test',commit:'${TEST_CANDIDATE_SHA}',adapterVersion:'1'}, async create(){ let state='stopped'; return { async loadTrack(){}, async play(){state='playing'}, async pause(){state='paused'}, async resume(){state='playing'}, async seek(){}, async render({fixture}){return fixture}, async snapshot(){return {transportState:state}}, async dispose(){state='disposed'} }; } };`);
    const run = spawnSync(process.execPath, [resolve('scripts/shared-audio-bakeoff/run-scenarios.mjs'), adapter, '--harness-sha', TEST_HARNESS_SHA], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr + run.stdout);
    const report = JSON.parse(run.stdout);
    assert.equal(report.schemaVersion, '1.1');
    assert.equal(report.harness.commit, TEST_HARNESS_SHA);
    assert.equal(report.candidate.commit, TEST_CANDIDATE_SHA);
    assert.equal(report.summary.pass, 4);
    assert.equal(report.summary.fail, 0);
    assert.equal(report.results.every(r => r.status === 'PASS'), true);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});


test('runner preserves UNSUPPORTED separately from FAIL', () => {
  const dir = mkdtempSync(join(tmpdir(), 'audio-bakeoff-unsupported-'));
  try {
    const adapter = join(dir, 'adapter.mjs');
    writeFileSync(adapter, `export default { candidate:{name:'unsupported-adapter',branch:'test',commit:'${TEST_CANDIDATE_SHA}',adapterVersion:'1'}, async create(){ let state='stopped'; return { async loadTrack(){}, async play(){state='playing'}, async pause(){state='paused'}, async resume(){ const e=new Error('resume not exposed'); e.code='UNSUPPORTED'; throw e; }, async seek(){}, async snapshot(){return {transportState:state}}, async dispose(){} }; } };`);
    const run = spawnSync(process.execPath, [resolve('scripts/shared-audio-bakeoff/run-scenarios.mjs'), adapter, '--harness-sha', TEST_HARNESS_SHA], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr + run.stdout);
    const report = JSON.parse(run.stdout);
    assert.equal(report.summary.unsupported, 2);
    assert.equal(report.summary.fail, 0);
    assert.equal(report.results.find(r => r.status === 'UNSUPPORTED').error.code, 'UNSUPPORTED');
    assert.equal(report.results.find(r => r.scenarioId === 'render.valid-pcm').status, 'UNSUPPORTED');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('runner preserves INCONCLUSIVE separately from FAIL', () => {
  const dir = mkdtempSync(join(tmpdir(), 'audio-bakeoff-inconclusive-'));
  try {
    const adapter = join(dir, 'adapter.mjs');
    writeFileSync(adapter, `export default { candidate:{name:'inconclusive-adapter',branch:'test',commit:'${TEST_CANDIDATE_SHA}',adapterVersion:'1'}, async create(){ let state='stopped'; return { async loadTrack(){}, async play(){state='playing'}, async pause(){state='paused'}, async resume(){ const e=new Error('browser clock unavailable'); e.code='INCONCLUSIVE'; throw e; }, async seek(){}, async snapshot(){return {transportState:state}}, async dispose(){} }; } };`);
    const run = spawnSync(process.execPath, [resolve('scripts/shared-audio-bakeoff/run-scenarios.mjs'), adapter, '--harness-sha', TEST_HARNESS_SHA], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr + run.stdout);
    const report = JSON.parse(run.stdout);
    assert.equal(report.summary.inconclusive, 1);
    assert.equal(report.summary.fail, 0);
    assert.equal(report.results.find(r => r.status === 'INCONCLUSIVE').error.code, 'INCONCLUSIVE');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});


test('runner exits non-zero for a genuine candidate FAIL', () => {
  const dir = mkdtempSync(join(tmpdir(), 'audio-bakeoff-fail-'));
  try {
    const adapter = join(dir, 'adapter.mjs');
    writeFileSync(adapter, `export default { candidate:{name:'failing-adapter',branch:'test',commit:'${TEST_CANDIDATE_SHA}',adapterVersion:'1'}, async create(){ let state='stopped'; return { async loadTrack(){}, async play(){state='playing'}, async pause(){state='paused'}, async resume(){ const e=new Error('candidate resume defect'); e.code='ENGINE_DEFECT'; throw e; }, async seek(){}, async snapshot(){return {transportState:state}}, async dispose(){} }; } };`);
    const run = spawnSync(process.execPath, [resolve('scripts/shared-audio-bakeoff/run-scenarios.mjs'), adapter, '--harness-sha', TEST_HARNESS_SHA], { encoding: 'utf8' });
    assert.equal(run.status, 1, run.stderr + run.stdout);
    const report = JSON.parse(run.stdout);
    assert.equal(report.summary.fail, 1);
    assert.equal(report.summary.unsupported, 1);
    assert.equal(report.summary.inconclusive, 0);
    assert.equal(report.results.find(r => r.status === 'FAIL').error.code, 'ENGINE_DEFECT');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});


test('runner rejects missing or malformed harness SHA', () => {
  const dir = mkdtempSync(join(tmpdir(), 'audio-bakeoff-unpinned-'));
  try {
    const adapter = join(dir, 'adapter.mjs');
    writeFileSync(adapter, `export default { candidate:{name:'unpinned',branch:'test',commit:'${TEST_CANDIDATE_SHA}',adapterVersion:'1'}, async create(){ throw new Error('must not create'); } };`);
    const missing = spawnSync(process.execPath, [resolve('scripts/shared-audio-bakeoff/run-scenarios.mjs'), adapter], { encoding: 'utf8' });
    assert.equal(missing.status, 2);
    const malformed = spawnSync(process.execPath, [resolve('scripts/shared-audio-bakeoff/run-scenarios.mjs'), adapter, '--harness-sha', 'abc'], { encoding: 'utf8' });
    assert.equal(malformed.status, 2);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('runner rejects a candidate without a full commit SHA', () => {
  const dir = mkdtempSync(join(tmpdir(), 'audio-bakeoff-bad-candidate-sha-'));
  try {
    const adapter = join(dir, 'adapter.mjs');
    writeFileSync(adapter, `export default { candidate:{name:'bad-sha',branch:'test',commit:'abc',adapterVersion:'1'}, async create(){ throw new Error('must not create'); } };`);
    const run = spawnSync(process.execPath, [resolve('scripts/shared-audio-bakeoff/run-scenarios.mjs'), adapter, '--harness-sha', TEST_HARNESS_SHA], { encoding: 'utf8' });
    assert.notEqual(run.status, 0);
    assert.match(run.stderr, /full 40-character Git SHA/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});


test('runner rejects malformed candidate render PCM as a genuine FAIL', () => {
  const dir = mkdtempSync(join(tmpdir(), 'audio-bakeoff-invalid-render-'));
  try {
    const adapter = join(dir, 'adapter.mjs');
    writeFileSync(adapter, `export default { candidate:{name:'invalid-render',branch:'test',commit:'${TEST_CANDIDATE_SHA}',adapterVersion:'1'}, async create(){ let state='stopped'; return { async loadTrack(){}, async play(){state='playing'}, async pause(){state='paused'}, async resume(){state='playing'}, async seek(){}, async render(){return {samples:new Float32Array(0),sampleRate:48000,channels:2}}, async snapshot(){return {transportState:state}}, async dispose(){} }; } };`);
    const run = spawnSync(process.execPath, [resolve('scripts/shared-audio-bakeoff/run-scenarios.mjs'), adapter, '--harness-sha', TEST_HARNESS_SHA], { encoding: 'utf8' });
    assert.equal(run.status, 1, run.stderr + run.stdout);
    const report = JSON.parse(run.stdout);
    assert.equal(report.summary.fail, 1);
    assert.equal(report.results.find(r => r.scenarioId === 'render.valid-pcm').status, 'FAIL');
    assert.match(report.results.find(r => r.scenarioId === 'render.valid-pcm').error.message, /invalid PCM length/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});


test('browser candidate runner requires exact candidate and harness pins before launch', () => {
  const run = spawnSync(process.execPath, [resolve('scripts/shared-audio-bakeoff/run-browser-candidate.mjs')], { encoding: 'utf8' });
  assert.equal(run.status, 2);
  assert.match(run.stderr, /candidate-source-sha/);
});
