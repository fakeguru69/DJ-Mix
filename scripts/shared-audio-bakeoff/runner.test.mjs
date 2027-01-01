import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

test('runner produces versioned PASS/FAIL JSON using a public adapter surface', () => {
  const dir = mkdtempSync(join(tmpdir(), 'audio-bakeoff-'));
  try {
    const adapter = join(dir, 'adapter.mjs');
    writeFileSync(adapter, `export default { candidate:{name:'fixture-adapter',branch:'test',commit:'abc',adapterVersion:'1'}, async create(){ let state='stopped'; return { async loadTrack(){}, async play(){state='playing'}, async pause(){state='paused'}, async resume(){state='playing'}, async seek(){}, async snapshot(){return {transportState:state}}, async dispose(){state='disposed'} }; } };`);
    const run = spawnSync(process.execPath, [resolve('scripts/shared-audio-bakeoff/run-scenarios.mjs'), adapter], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr + run.stdout);
    const report = JSON.parse(run.stdout);
    assert.equal(report.schemaVersion, '1.0');
    assert.equal(report.summary.pass, 3);
    assert.equal(report.summary.fail, 0);
    assert.equal(report.results.every(r => r.status === 'PASS'), true);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
