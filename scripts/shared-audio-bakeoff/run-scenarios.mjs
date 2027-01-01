/**
 * Candidate-neutral scenario runner.
 * Usage: node scripts/shared-audio-bakeoff/run-scenarios.mjs ./path/to/adapter.mjs --harness-sha <40-char-sha> [--json result.json]
 * Adapter module must export createAdapter() or default an AudioBakeoffAdapter object.
 */
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { createToneFixture, createImpulseFixture, createNoiseFixture, createStereoFixture, cloneFixture } from './fixtures.mjs';
import { measurePcm } from './audio-metrics.mjs';

const arg = (name) => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : undefined; };
const adapterPath = process.argv[2];
const harnessSha = arg('--harness-sha');
if (!adapterPath || !/^[a-f0-9]{40}$/i.test(harnessSha ?? '')) {
  process.stderr.write('Usage: node scripts/shared-audio-bakeoff/run-scenarios.mjs <adapter-module> --harness-sha <40-char-sha> [--json result.json]\n');
  process.exitCode = 2;
} else {
  const startedAt = new Date().toISOString();
  const module = await import(pathToFileURL(resolve(adapterPath)).href);
  const adapter = typeof module.createAdapter === 'function' ? await module.createAdapter() : (module.default ?? module.adapter);
  if (!adapter || typeof adapter.create !== 'function' || !adapter.candidate) throw new TypeError('Adapter must expose candidate metadata and create(options)');
  for (const key of ['name', 'branch', 'commit', 'adapterVersion']) {
    if (typeof adapter.candidate[key] !== 'string' || !adapter.candidate[key].trim()) {
      throw new TypeError('Candidate metadata requires a non-empty ' + key);
    }
  }
  if (!/^[a-f0-9]{40}$/i.test(adapter.candidate.commit)) {
    throw new TypeError('Candidate commit must be a full 40-character Git SHA');
  }
  const fixture = createToneFixture({ id: 'runner-tone-1k', frequencyHz: 1000, amplitude: 0.35, durationSec: 2 });
  const results = [];
  const record = async (id, fn) => {
    const t0 = performance.now();
    try { const details = await fn(); results.push({ scenarioId: id, status: 'PASS', durationMs: performance.now() - t0, details: details ?? null }); }
    catch (error) {
      const code = error?.code;
      const status = code === 'UNSUPPORTED' ? 'UNSUPPORTED' : code === 'INCONCLUSIVE' ? 'INCONCLUSIVE' : 'FAIL';
      results.push({ scenarioId: id, status, durationMs: performance.now() - t0,
        error: { name: error?.name ?? 'Error', code: code ?? null, message: String(error?.message ?? error) } });
    }
  };
  let engine;
  await record('adapter.create-dispose', async () => {
    engine = await adapter.create({ sampleRate: 48000, channels: 2 });
    if (!engine || typeof engine.dispose !== 'function' || typeof engine.snapshot !== 'function') throw new Error('create() returned an invalid EngineHandle');
    return { created: true };
  });
  if (engine) {
    await record('transport.load-play-pause-resume-seek', async () => {
      await engine.loadTrack('A', cloneFixture(fixture));
      await engine.play('A');
      let s = await engine.snapshot();
      if (s.transportState && !['playing', 'transitioning'].includes(s.transportState)) throw new Error('play did not enter a playing state: ' + s.transportState);
      await engine.pause();
      s = await engine.snapshot();
      if (s.transportState && !['paused', 'stopped'].includes(s.transportState)) throw new Error('pause did not enter paused/stopped state: ' + s.transportState);
      await engine.resume();
      await engine.seek('A', 0.5);
      return await engine.snapshot();
    });
    await record('render.valid-pcm', async () => {
      if (typeof engine.render !== 'function') {
        const error = new Error('candidate does not expose render()');
        error.code = 'UNSUPPORTED';
        throw error;
      }
      const audio = await engine.render({ fixture: cloneFixture(fixture) });
      const metrics = measurePcm(audio);
      return { sampleRate: audio.sampleRate, channels: audio.channels, ...metrics };
    });
    await record('transport.dispose-idempotence', async () => {
      await engine.dispose();
      await engine.dispose();
      return { disposedTwice: true };
    });
  }
  const report = { schemaVersion: '1.1', startedAt, finishedAt: new Date().toISOString(),
    candidate: adapter.candidate, harness: { name: 'shared-audio-bakeoff', version: '0.1.0', commit: harnessSha },
    environment: { node: process.version, platform: process.platform, arch: process.arch },
    fixtureIds: [fixture.id, createImpulseFixture().id, createNoiseFixture().id, createStereoFixture().id],
    summary: { pass: results.filter(x => x.status === 'PASS').length, fail: results.filter(x => x.status === 'FAIL').length, unsupported: results.filter(x => x.status === 'UNSUPPORTED').length, inconclusive: results.filter(x => x.status === 'INCONCLUSIVE').length },
    results };
  const json = JSON.stringify(report, null, 2) + '\n';
  const output = arg('--json');
  if (output) await writeFile(resolve(output), json);
  process.stdout.write(json);
  if (report.summary.fail) process.exitCode = 1;
}
