#!/usr/bin/env node
/**
 * Runs the same frozen Float32 WAV fixtures through one frozen candidate in Chromium.
 * The candidate checkout is supplied separately; this script is owned by the harness.
 */
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createToneFixture, encodeFloat32Wav } from './fixtures.mjs';
import { FROZEN_FIXTURE_REGISTRY } from './fixture-registry.mjs';
import { measurePcm, measureToneAmplitude, measureResponseErrorDb, measureRmsEnvelope } from './audio-metrics.mjs';

const arg = (name) => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : undefined; };
const sha = (value) => /^[a-f0-9]{40}$/i.test(value ?? '');
const candidateRoot = resolve(arg('--candidate-root') ?? '');
const candidateName = arg('--candidate-name') ?? 'candidate';
const candidateBranch = arg('--candidate-branch') ?? 'unknown';
const candidateSourceSha = arg('--candidate-source-sha');
const candidateCheckoutSha = arg('--candidate-checkout-sha');
const harnessSha = arg('--harness-sha');
const outputDir = resolve(arg('--output-dir') ?? './shared-audio-results');
const playwrightPath = process.env.PLAYWRIGHT_MODULE_PATH;
if (!arg('--candidate-root') || !sha(candidateSourceSha) || !sha(candidateCheckoutSha) || !sha(harnessSha) || !playwrightPath) {
  process.stderr.write('Usage: node run-browser-candidate.mjs --candidate-root <path> --candidate-name <name> --candidate-branch <branch> --candidate-source-sha <40-char-sha> --candidate-checkout-sha <40-char-sha> --harness-sha <40-char-sha> [--output-dir <path>]\n');
  process.exit(2);
}
assert.ok(candidateRoot && candidateRoot !== resolve('/'), 'candidate root must be a concrete directory');
const harnessRoot = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const actualHarnessSha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: harnessRoot, encoding: 'utf8' }).trim();
const actualCandidateCheckoutSha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: candidateRoot, encoding: 'utf8' }).trim();
const actualCandidateSourceSha = execFileSync('git', ['log', '-1', '--format=%H', '--', 'src/audio/djAudioEngine.ts'], { cwd: candidateRoot, encoding: 'utf8' }).trim();
assert.equal(actualHarnessSha, harnessSha, 'harness checkout SHA does not match --harness-sha');
assert.equal(actualCandidateCheckoutSha, candidateCheckoutSha, 'candidate checkout SHA does not match --candidate-checkout-sha');
assert.equal(actualCandidateSourceSha, candidateSourceSha, 'candidate engine source SHA does not match --candidate-source-sha');
const { chromium } = await import(pathToFileURL(resolve(playwrightPath)).href);
const frequencies = [80, 250, 1000, 4000, 10000];
const amplitude = 0.08;
const sampleRate = 48000;
const durationSec = 8;
const repeatCount = 3;
mkdirSync(join(candidateRoot, 'scripts', 'verification'), { recursive: true });
const tempDir = mkdtempSync(join(candidateRoot, 'scripts', 'verification', 'shared-audio-candidate-'));
const port = Number(process.env.SHARED_AUDIO_BAKEOFF_PORT ?? 4187);
const fixtures = frequencies.flatMap((frequencyHz) => Array.from({ length: repeatCount }, (_, index) => {
  const repetition = index + 1;
  const fixture = createToneFixture({ id: candidateName + '-tone-' + frequencyHz + '-r' + repetition, frequencyHz, amplitude,
    sampleRate, durationSec, channels: 2 });
  const filename = 'fixture-' + frequencyHz + '-r' + repetition + '.wav';
  const inputSha256 = createHash('sha256').update(Buffer.from(fixture.samples.buffer)).digest('hex');
  const frozen = FROZEN_FIXTURE_REGISTRY.find(entry => entry.id === 'browser-tone-' + frequencyHz + 'Hz-v2');
  assert.ok(frozen, 'missing frozen browser tone fixture for ' + frequencyHz + ' Hz');
  assert.equal(inputSha256, frozen.sha256, 'browser tone bytes differ from frozen registry at ' + frequencyHz + ' Hz');
  writeFileSync(join(tempDir, filename), Buffer.from(encodeFloat32Wav(fixture)));
  return { id: fixture.id, frequencyHz, repetition, filename, inputSha256 };
}));
const entry = `import { DjAudioEngine } from '../../../src/audio/djAudioEngine';
import { saveAudioBlob, deleteAudioBlob } from '../../../src/audio/audioStorage';
import { ANALYSIS_VERSION } from '../../../src/audio/audioAnalyzer';
import type { Track } from '../../../src/types/dj';

declare global { interface Window { __SHARED_BAKEOFF_RESULT__?: any; __SHARED_BAKEOFF_CAPTURE__?: any; } }
const fixtures = ${JSON.stringify(fixtures)};
const originalConnect = AudioNode.prototype.connect as any;
const attached = new WeakSet<AudioContext>();
(AudioNode.prototype as any).connect = function(...args: any[]) {
  const destination = args[0];
  const result = originalConnect.apply(this, args);
  const context = this.context as AudioContext;
  if (destination === context.destination && !attached.has(context)) {
    attached.add(context);
    const splitter = context.createChannelSplitter(2);
    const left = context.createAnalyser();
    const right = context.createAnalyser();
    left.fftSize = right.fftSize = 32768;
    left.smoothingTimeConstant = right.smoothingTimeConstant = 0;
    originalConnect.call(this, splitter);
    originalConnect.call(splitter, left, 0);
    originalConnect.call(splitter, right, 1);
    window.__SHARED_BAKEOFF_CAPTURE__ = { left, right, sampleRate: context.sampleRate, context };
  }
  return result;
};
const wait = (ms: number) => new Promise<void>(resolve => window.setTimeout(resolve, ms));
const createEngine = () => new DjAudioEngine({
  onSnapshot: () => {},
  onTrackAdvanced: () => {},
  onTrackWaveformReady: () => {},
  getNextTransitionPlan: () => null,
  onTrackAnalyzed: () => {},
});
let engine = createEngine();
async function run() {
  const results: any[] = [];
  try {
    for (const fixture of fixtures) {
      const response = await fetch('./' + fixture.filename);
      if (!response.ok) throw new Error('fixture fetch failed: ' + fixture.filename);
      const trackId = fixture.id;
      await saveAudioBlob(trackId, await response.arrayBuffer(), 'audio/wav');
      const track: Track = {
        id: trackId, title: trackId, artist: 'Shared Bake-off', genre: 'Test', source: 'local',
        duration: ${durationSec}, bpm: 120, musicalKey: '8A', energyScore: 0.5,
        cueInSec: 0, dropSec: 0.5, breakdownSec: 1, outroStartSec: 1.5,
        waveformPeaks: [], createdAt: 1, analysisVersion: ANALYSIS_VERSION, gainTrim: 1,
      };
      await engine.playTrack(track);
      const snapshot = engine.getSnapshot();
      if (!snapshot.isPlaying) throw new Error('candidate did not enter playing state for ' + trackId);
      // Synchronise capture to transport position, not wall-clock time after
      // playTrack resolves: candidate load/start latency differs and otherwise
      // contaminates the first low-frequency measurement with startup fade.
      const positionOf = () => {
        const current = engine.getSnapshot();
        return current.activeDeck === 'A' ? current.deckA.positionSec : current.deckB.positionSec;
      };
      const positionDeadline = Date.now() + 5000;
      while (positionOf() < 1.25 && Date.now() < positionDeadline) await wait(20);
      const capturePositionSec = positionOf();
      if (capturePositionSec < 1.25) throw new Error('transport did not reach stable capture position for ' + trackId);
      const capture = window.__SHARED_BAKEOFF_CAPTURE__;
      if (!capture) throw new Error('could not attach final-output analyser');
      if (capture.context.state !== 'running') {
        const error: any = new Error('AudioContext is not running: ' + capture.context.state);
        error.code = 'INCONCLUSIVE';
        throw error;
      }
      const captureSamples = () => {
        const left = new Float32Array(capture.left.fftSize);
        const right = new Float32Array(capture.right.fftSize);
        capture.left.getFloatTimeDomainData(left);
        capture.right.getFloatTimeDomainData(right);
        const pcm = new Float32Array(left.length * 2);
        for (let i = 0; i < left.length; i++) { pcm[i * 2] = left[i]; pcm[i * 2 + 1] = right[i]; }
        return pcm;
      };
      results.push({ id: fixture.id, scenario: 'flat', frequencyHz: fixture.frequencyHz, repetition: fixture.repetition,
        sampleRate: capture.sampleRate, channels: 2, capturePositionSec, samples: Array.from(captureSamples()) });
      // Both frozen candidates expose the same live-filter API. Capture the
      // low-pass and high-pass states using identical source fixtures.
      engine.setLiveFilter(-1);
      await wait(900);
      results.push({ id: fixture.id, scenario: 'lowpass', frequencyHz: fixture.frequencyHz, repetition: fixture.repetition,
        sampleRate: capture.sampleRate, channels: 2, capturePositionSec: positionOf(), samples: Array.from(captureSamples()) });
      engine.setLiveFilter(1);
      await wait(900);
      results.push({ id: fixture.id, scenario: 'highpass', frequencyHz: fixture.frequencyHz, repetition: fixture.repetition,
        sampleRate: capture.sampleRate, channels: 2, capturePositionSec: positionOf(), samples: Array.from(captureSamples()) });
      engine.setLiveFilter(0);
      await engine.triggerLiveFxPad('echo_freeze');
      // Stop the dry programme after the delay has been seeded so the following
      // windows measure the shared delay bus tail rather than the continuing song.
      await wait(900);
      const echoSnapshot = Array.from(captureSamples());
      // Pause the dry programme while leaving the shared delay feedback bus
      // alive; subsequent analyser windows therefore isolate the audible tail.
      engine.pause();
      const tailSnapshots: any[] = [];
      for (let windowIndex = 0; windowIndex < 4; windowIndex += 1) {
        await wait(700);
        tailSnapshots.push({ elapsedSec: 1.6 + windowIndex * 0.7, samples: Array.from(captureSamples()) });
      }
      results.push({ id: fixture.id, scenario: 'echo_freeze', frequencyHz: fixture.frequencyHz, repetition: fixture.repetition,
        sampleRate: capture.sampleRate, channels: 2, capturePositionSec: positionOf(),
        samples: echoSnapshot, tailSnapshots });
      // Echo feedback can outlive its send envelope. Dispose this context so
      // its tail cannot contaminate the next fixture's flat/filter capture.
      const contextToClose = capture.context as AudioContext;
      engine.dispose();
      const closeDeadline = Date.now() + 2000;
      while (contextToClose.state !== 'closed' && Date.now() < closeDeadline) await wait(20);
      if (contextToClose.state !== 'closed') throw new Error('AudioContext failed to close between isolated fixture contexts');
      engine = createEngine();
    }
    window.__SHARED_BAKEOFF_RESULT__ = { status: 'passed', results };
  } catch (error: any) {
    window.__SHARED_BAKEOFF_RESULT__ = { status: 'failed', error: { name: error?.name ?? 'Error', code: error?.code ?? null, message: String(error?.message ?? error) }, results };
  } finally {
    try { engine.dispose(); } catch {}
    for (const fixture of fixtures) { try { await deleteAudioBlob(fixture.id); } catch {} }
  }
}
void run();
`;
const html = `<!doctype html><html><head><meta charset="utf-8"><title>Shared Audio Candidate Capture</title></head><body><script type="module" src="./entry.ts"></script></body></html>`;
writeFileSync(join(tempDir, 'entry.ts'), entry);
writeFileSync(join(tempDir, 'index.html'), html);
const server = spawn(process.execPath, [join(candidateRoot, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  cwd: candidateRoot, stdio: ['ignore', 'pipe', 'pipe'],
});
let serverOutput = '';
server.stdout.on('data', chunk => { serverOutput += String(chunk); });
server.stderr.on('data', chunk => { serverOutput += String(chunk); });
let browser;
try {
  const tempUrlPath = relative(candidateRoot, tempDir).split(sep).join('/');
  const url = `http://127.0.0.1:${port}/${tempUrlPath}/index.html`;
  let ready = false;
  for (let attempt = 0; attempt < 80; attempt++) {
    if (server.exitCode !== null) throw new Error('Vite server exited: ' + serverOutput);
    try { const response = await fetch(url); if (response.ok) { ready = true; break; } } catch {}
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert.ok(ready, 'candidate Vite server did not become ready: ' + serverOutput);
  browser = await chromium.launch({ headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', error => { serverOutput += '\\nPAGE ERROR: ' + (error.stack || error.message); });
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__SHARED_BAKEOFF_RESULT__?.status === 'passed' || window.__SHARED_BAKEOFF_RESULT__?.status === 'failed', null, { timeout: 120000 });
  const browserResult = await page.evaluate(() => window.__SHARED_BAKEOFF_RESULT__);
  if (browserResult?.status !== 'passed') throw new Error('candidate browser capture failed: ' + JSON.stringify(browserResult) + '\\n' + serverOutput);
  mkdirSync(outputDir, { recursive: true });
  const measurements = [];
  for (const result of browserResult.results) {
    const samples = Float32Array.from(result.samples);
    const audio = { samples, sampleRate: result.sampleRate, channels: result.channels };
    const metrics = measurePcm(audio);
    if (metrics.rms < 1e-6 && result.scenario !== 'echo_freeze') throw new Error('captured output is silent for ' + result.frequencyHz + ' Hz');
    const tone = measureToneAmplitude(audio, result.frequencyHz);
    const rawPath = join(outputDir, candidateName + '-' + result.scenario + '-' + result.frequencyHz + 'Hz-r' + result.repetition + '.f32');
    writeFileSync(rawPath, Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength));
    const tailEnvelope = result.tailSnapshots?.map((snapshot, index) => {
      const tailSamples = Float32Array.from(snapshot.samples);
      const tailAudio = { samples: tailSamples, sampleRate: result.sampleRate, channels: result.channels };
      const window = measureRmsEnvelope(tailAudio, { windowFrames: tailSamples.length / result.channels })[0];
      const tailRawPath = join(outputDir, candidateName + '-echo-freeze-tail-' + result.frequencyHz + 'Hz-r' + result.repetition + '-t' + index + '.f32');
      writeFileSync(tailRawPath, Buffer.from(tailSamples.buffer, tailSamples.byteOffset, tailSamples.byteLength));
      return { elapsedSec: snapshot.elapsedSec, ...window, rawPcmPath: tailRawPath };
    }) ?? null;
    measurements.push({ id: result.id, scenario: result.scenario, frequencyHz: result.frequencyHz, inputSha256: fixtures.find(f => f.id === result.id)?.inputSha256 ?? null, sampleRate: result.sampleRate,
      channels: result.channels, repetition: result.repetition, capturePositionSec: result.capturePositionSec,
      inputAmplitude: amplitude, tone, responseErrorDb: measureResponseErrorDb(tone.meanAmplitude, amplitude),
      metrics, tailEnvelope, outputSha256: createHash('sha256').update(Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength)).digest('hex'),
      rawPcmPath: rawPath, status: 'MEASURED_ONLY' });
  }
  const references1k = new Map(measurements.filter(row => row.frequencyHz === 1000)
    .map(row => [row.repetition, row.tone.meanAmplitude]));
  if (references1k.size !== repeatCount) throw new Error('one 1 kHz reference capture is required per repetition');
  for (const row of measurements) {
    const reference1k = references1k.get(row.repetition);
    if (!Number.isFinite(reference1k) || reference1k <= 0) throw new Error('invalid 1 kHz reference for repetition ' + row.repetition);
    row.relativeTo1kDb = measureResponseErrorDb(row.tone.meanAmplitude, reference1k);
  }
  const report = {
    schemaVersion: '1.4', judgement: 'MEASUREMENT_ONLY_NO_QUALITY_THRESHOLDS_APPLIED',
    candidate: { name: candidateName, branch: candidateBranch, commit: candidateSourceSha, checkoutSha: candidateCheckoutSha },
    harness: { name: 'shared-audio-bakeoff', commit: harnessSha },
    environment: { node: process.version, platform: process.platform, arch: process.arch, browser: browser.version() },
    fixture: { sampleRate, durationSec, amplitude, frequencies, scenarios: ['flat', 'lowpass', 'highpass', 'echo_freeze'], repetitionCount: repeatCount },
    results: measurements,
  };
  const reportPath = join(outputDir, candidateName + '-browser-capture.json');
  writeFileSync(reportPath, JSON.stringify(report, null, 2) + String.fromCharCode(10));
  process.stdout.write(JSON.stringify({ reportPath, candidate: report.candidate, harness: report.harness, results: measurements }, null, 2) + '\\n');
} finally {
  await browser?.close();
  server.kill('SIGTERM');
  rmSync(tempDir, { recursive: true, force: true });
}
