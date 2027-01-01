#!/usr/bin/env node
/** Complete production phrase_fade PCM probe; not full technique acceptance. */
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
const modulePath = process.env.PLAYWRIGHT_MODULE_PATH;
assert.ok(modulePath, 'PLAYWRIGHT_MODULE_PATH must point to installed Playwright');
const { chromium } = await import(pathToFileURL(modulePath).href);
const port = Number(process.env.DJ_TRANSITION_PCM_TEST_PORT || 4184);
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'pipe'] });
let serverOutput = '';
server.stdout.on('data', (chunk) => { serverOutput += String(chunk); });
server.stderr.on('data', (chunk) => { serverOutput += String(chunk); });
let browser;
try {
  const url = `http://127.0.0.1:${port}/scripts/verification/production-transition-pcm-browser.html`;
  let ready = false;
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (server.exitCode !== null) throw new Error(`Vite exited: ${serverOutput}`);
    try { const response = await fetch(url); if (response.ok) { ready = true; break; } } catch {}
    await delay(250);
  }
  assert.ok(ready, `Vite did not become ready: ${serverOutput}`);
  browser = await chromium.launch({ headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (error) => { serverOutput += `\nPAGE ERROR: ${error.stack || error.message}`; });
  const timelineOnly = process.env.DJ_TRANSITION_TIMELINE_ONLY === '1';
  const copyDisabled = process.env.DJ_TRANSITION_PCM_COPY_DISABLED === '1';
  if (timelineOnly) await page.addInitScript(() => { window.__DJ_TRANSITION_TIMELINE_ONLY__ = true; });
  if (copyDisabled) await page.addInitScript(() => { window.__DJ_TRANSITION_PCM_COPY_DISABLED__ = true; });
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__DJ_TRANSITION_PCM_TEST__?.status === 'passed' || window.__DJ_TRANSITION_PCM_TEST__?.status === 'failed', null, { timeout: 30000 });
  const result = await page.evaluate(() => window.__DJ_TRANSITION_PCM_TEST__);
  assert.equal(result?.status, 'passed', `production PCM transition failed: ${JSON.stringify(result)}\n${serverOutput}`);
  for (const detail of result.details) {
    if (detail.startsWith('DIAGNOSTIC:')) console.log(detail);
    else console.log(`PASS: ${detail}`);
  }
  if (copyDisabled) {
    assert.equal(result.metrics?.copySamples, false, 'PCM no-copy mode must report copying disabled');
    assert.equal(result.metrics?.contiguous, true, 'PCM no-copy topology must be contiguous');
    assert.equal(result.metrics?.droppedFrames, 0, 'PCM no-copy topology must report zero dropped frames');
    assert.equal(result.metrics?.limitExceeded, false, 'PCM no-copy topology must not overflow');
    console.log(`METRICS: ${JSON.stringify(result.metrics)}`);
    console.log('PASS: production phrase_fade with PCM AudioWorklet topology and sample copying disabled (not a waveform or technique acceptance test).');
  } else if (timelineOnly) {
    console.log(`METRICS: ${JSON.stringify(result.metrics)}`);
    console.log('PASS: production phrase_fade timeline-only diagnostic (no PCM capture tap attached).');
  } else {
  assert.ok(Array.isArray(result.pcmSamples) && result.pcmSamples.length === result.metrics.frames * 2,
    'browser did not return the complete interleaved stereo PCM payload');
  const artifactDir = process.env.DJ_PCM_ARTIFACT_DIR || 'artifacts/dj-pcm';
  await mkdir(artifactDir, { recursive: true });
  const wavPath = join(artifactDir, 'production-phrase-fade-f32.wav');
  const jsonPath = join(artifactDir, 'production-phrase-fade-trace.json');
  const samples = Float32Array.from(result.pcmSamples);
  const wav = Buffer.alloc(44 + samples.byteLength);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + samples.byteLength, 4); wav.write('WAVE', 8);
  wav.write('fmt ', 12); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(3, 20);
  wav.writeUInt16LE(2, 22); wav.writeUInt32LE(result.metrics.sampleRate, 24);
  wav.writeUInt32LE(result.metrics.sampleRate * 8, 28); wav.writeUInt16LE(8, 32); wav.writeUInt16LE(32, 34);
  wav.write('data', 36); wav.writeUInt32LE(samples.byteLength, 40);
  for (let i = 0; i < samples.length; i += 1) wav.writeFloatLE(samples[i], 44 + i * 4);
  await writeFile(wavPath, wav);
  const m = result.metrics;
  const trace = {
    schemaVersion: 1, evidence: 'real DjAudioEngine.executeTransition phrase_fade; parallel post-master PCM tap; not a technique-quality verdict',
    sampleRate: m.sampleRate, channels: 2, format: 'IEEE_FLOAT32_LE',
    events: [
      { type: 'capture_start', contextTimeSec: m.captureStartCtx, frame: m.firstFrame },
      { type: 'transition_scheduled', contextTimeSec: m.transitionStartCtx, frame: Math.round(m.transitionStartCtx * m.sampleRate) },
      { type: 'transition_end_scheduled', contextTimeSec: m.transitionEndCtx, frame: Math.round(m.transitionEndCtx * m.sampleRate) },
      { type: 'capture_stop', contextTimeSec: m.captureStopCtx, frame: m.lastFrameExclusive },
    ],
    metrics: Object.fromEntries(Object.entries(m).filter(([key]) => key !== 'firstFrame' && key !== 'lastFrameExclusive')),
    firstFrame: m.firstFrame, lastFrameExclusive: m.lastFrameExclusive,
  };
  await writeFile(jsonPath, JSON.stringify(trace, null, 2) + '\\n');
  console.log(`PCM_ARTIFACT: ${wavPath} (${samples.length / 2} stereo frames)`);
  console.log(`TRACE_ARTIFACT: ${jsonPath}`);
  console.log(`METRICS: ${JSON.stringify(result.metrics)}`);
  console.log('PASS: complete production phrase_fade PCM capture and artifact export (not full technique acceptance).');
  }
} finally {
  await browser?.close();
  server.kill('SIGTERM');
}
