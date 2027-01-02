#!/usr/bin/env node
/** Captures the actual DjAudioEngine ordinary deck-loop path at the master output. */
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const modulePath = process.env.PLAYWRIGHT_MODULE_PATH;
assert.ok(modulePath, 'PLAYWRIGHT_MODULE_PATH must point to installed Playwright');
const { chromium } = await import(pathToFileURL(modulePath).href);
const port = Number(process.env.DJ_LOOP_PCM_TEST_PORT || 4187);
const artifactDir = process.env.DJ_PCM_ARTIFACT_DIR || 'artifacts/dj-pcm';
const demoKey = process.env.DJ_LOOP_DEMO_KEY || 'deephouse';
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'pipe'] });
let serverOutput = '';
server.stdout.on('data', (chunk) => { serverOutput += String(chunk); });
server.stderr.on('data', (chunk) => { serverOutput += String(chunk); });
let browser;

function writeFloat32Wav(samples, sampleRate) {
  const wav = Buffer.alloc(44 + samples.byteLength);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + samples.byteLength, 4);
  wav.write('WAVE', 8);
  wav.write('fmt ', 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(3, 20);
  wav.writeUInt16LE(2, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 8, 28);
  wav.writeUInt16LE(8, 32);
  wav.writeUInt16LE(32, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(samples.byteLength, 40);
  for (let i = 0; i < samples.length; i += 1) wav.writeFloatLE(samples[i], 44 + i * 4);
  return wav;
}

try {
  const url = 'http://127.0.0.1:' + port + '/scripts/verification/production-loop-pcm-browser.html?demoKey=' + encodeURIComponent(demoKey);
  let ready = false;
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (server.exitCode !== null) throw new Error('Vite exited: ' + serverOutput);
    try {
      const response = await fetch(url);
      if (response.ok) { ready = true; break; }
    } catch {}
    await delay(250);
  }
  assert.ok(ready, 'Vite did not become ready: ' + serverOutput);
  browser = await chromium.launch({ headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (error) => { serverOutput += '\nPAGE ERROR: ' + (error.stack || error.message); });
  page.on('console', (message) => {
    if (message.type() === 'error') serverOutput += '\nPAGE CONSOLE ERROR: ' + message.text();
  });
  await page.goto(url, { waitUntil: 'networkidle' });
  try {
    await page.waitForFunction(() =>
      window.__DJ_LOOP_PCM_TEST__?.status === 'passed' ||
      window.__DJ_LOOP_PCM_TEST__?.status === 'failed', null, { timeout: 300000 });
  } catch (error) {
    const diagnostic = await page.evaluate(() => ({
      test: window.__DJ_LOOP_PCM_TEST__ ?? null,
      resultText: document.querySelector('#result')?.textContent ?? null,
      readyState: document.readyState,
    })).catch((diagnosticError) => ({ diagnosticError: String(diagnosticError) }));
    throw new Error('production ordinary-loop PCM test did not reach a terminal status: ' +
      JSON.stringify(diagnostic) + '\n' + serverOutput + '\n' +
      (error instanceof Error ? error.stack : String(error)));
  }
  const result = await page.evaluate(() => window.__DJ_LOOP_PCM_TEST__);
  for (const detail of result?.details ?? []) console.log('PASS: ' + detail);
  if (result?.error) console.error(result.error);

  await mkdir(artifactDir, { recursive: true });
  const { pcmSamples, ...summary } = result ?? {};
  if (Array.isArray(pcmSamples) && summary.metrics) {
    const samples = Float32Array.from(pcmSamples);
    const audioPath = join(artifactDir, 'production-ordinary-loop-' + demoKey + '-pcm-f32.wav');
    await writeFile(audioPath, writeFloat32Wav(samples, Number(summary.metrics.sampleRate)));
    console.log('LOOP_PCM_ARTIFACT: ' + audioPath + ' (' + (samples.length / 2) + ' stereo frames)');
  }
  const tracePath = join(artifactDir, 'production-ordinary-loop-' + demoKey + '-trace.json');
  await writeFile(tracePath, JSON.stringify({
    schemaVersion: 1,
    evidence: 'real DjAudioEngine.playTrack + toggleLoop(1) + toggleLoop(1) release; BPM-matched ' + demoKey + ' demo fixture; parallel post-master PCM tap; diagnostic only, no click-quality verdict',
    ...summary,
  }, null, 2) + '\n');
  console.log('LOOP_PCM_TRACE: ' + tracePath);
  assert.equal(result?.status, 'passed', 'production ordinary-loop PCM capture must complete with valid integrity');
  assert.equal(summary.metrics?.contiguous, true, 'production loop PCM capture must be contiguous');
  assert.equal(summary.metrics?.droppedFrames, 0, 'production loop PCM capture must have zero dropped frames');
  assert.equal(summary.metrics?.clippedSamples, 0, 'production loop PCM capture must not clip');
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
}
