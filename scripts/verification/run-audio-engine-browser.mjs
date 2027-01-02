#!/usr/bin/env node
/**
 * Smoke-tests the actual DjAudioEngine in Chromium using its supported demo
 * buffer path. This is a public-API lifecycle test, not a transition or device
 * interruption test.
 */
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const modulePath = process.env.PLAYWRIGHT_MODULE_PATH;
assert.ok(modulePath, 'PLAYWRIGHT_MODULE_PATH must point to the installed Playwright module');
const { chromium } = await import(pathToFileURL(modulePath).href);
const port = Number(process.env.DJ_ENGINE_TEST_PORT || 4179);
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverOutput = '';
server.stdout.on('data', (chunk) => { serverOutput += String(chunk); });
server.stderr.on('data', (chunk) => { serverOutput += String(chunk); });

let browser;
try {
  const mobileProfile = process.env.DJ_ENGINE_MOBILE_PROFILE === '1';
  const requestedSampleRate = process.env.DJ_ENGINE_SAMPLE_RATE;
  if (requestedSampleRate !== undefined) {
    assert.ok(['44100', '48000'].includes(requestedSampleRate),
      `DJ_ENGINE_SAMPLE_RATE must be 44100 or 48000, received ${requestedSampleRate}`);
  }
  const cpuThrottleRate = Math.max(1, Number(process.env.DJ_ENGINE_CPU_THROTTLE_RATE || '1'));
  const params = new URLSearchParams();
  if (mobileProfile) params.set('profile', 'mobile');
  if (requestedSampleRate) params.set('sampleRate', requestedSampleRate);
  const query = params.size ? `?${params.toString()}` : '';
  const url = `http://127.0.0.1:${port}/scripts/verification/audio-engine-browser.html${query}`;
  let ready = false;
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (server.exitCode !== null) throw new Error(`Vite test server exited: ${serverOutput}`);
    try {
      const response = await fetch(url);
      if (response.ok) { ready = true; break; }
    } catch {}
    await delay(250);
  }
  assert.ok(ready, `Vite test server did not become ready: ${serverOutput}`);

  browser = await chromium.launch({ headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage(mobileProfile ? {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  } : {});
  let cdpSession;
  if (cpuThrottleRate > 1) {
    cdpSession = await page.context().newCDPSession(page);
    await cdpSession.send('Emulation.setCPUThrottlingRate', { rate: cpuThrottleRate });
  }
  console.log(`PROFILE: ${mobileProfile ? 'mobile-emulated 390x844 @3x' : 'desktop'}; CPU throttle ${cpuThrottleRate}x; requested sample rate ${requestedSampleRate ?? 'browser default'}`);
  page.setDefaultTimeout(10000);
  page.on('pageerror', (error) => { serverOutput += `\nPAGE ERROR: ${error.stack || error.message}`; });
  page.on('console', (message) => {
    if (message.type() === 'error') serverOutput += `\nPAGE CONSOLE ERROR: ${message.text()}`;
  });
  await page.goto(url, { waitUntil: 'networkidle' });
  const testTimeoutMs = Number(process.env.DJ_ENGINE_TEST_TIMEOUT_MS || '45000');
  try {
    await page.waitForFunction(() => window.__DJ_ENGINE_TEST__?.status === 'passed' || window.__DJ_ENGINE_TEST__?.status === 'failed', null, { timeout: testTimeoutMs });
  } catch (error) {
    const diagnostic = await page.evaluate(() => ({
      test: window.__DJ_ENGINE_TEST__ ?? null,
      resultText: document.querySelector('#result')?.textContent ?? null,
      readyState: document.readyState,
    })).catch((diagnosticError) => ({ diagnosticError: String(diagnosticError) }));
    throw new Error(`real DjAudioEngine lifecycle did not reach a terminal status within ${testTimeoutMs}ms: ${JSON.stringify(diagnostic)}\n${serverOutput}\n${error instanceof Error ? error.stack : String(error)}`);
  }
  const result = await page.evaluate(() => window.__DJ_ENGINE_TEST__);
  assert.equal(result?.status, 'passed', `real DjAudioEngine lifecycle failed: ${JSON.stringify(result)}\n${serverOutput}`);
  for (const detail of result.details) console.log(`PASS: ${detail}`);
  console.log('PASS: real DjAudioEngine public-API lifecycle smoke test.');
} catch (error) {
  // Preserve the first failing browser assertion and profile metadata as an
  // Actions artifact. Job-log downloads can be unavailable independently of
  // the test result, so the failure itself must be durable and machine-readable.
  const mobileProfile = process.env.DJ_ENGINE_MOBILE_PROFILE === '1';
  const requestedSampleRate = process.env.DJ_ENGINE_SAMPLE_RATE || null;
  const cpuThrottleRate = Math.max(1, Number(process.env.DJ_ENGINE_CPU_THROTTLE_RATE || '1'));
  const label = requestedSampleRate || (mobileProfile ? `mobile-${cpuThrottleRate}x` : 'default');
  const directory = 'artifacts/dj-engine-lifecycle';
  await mkdir(directory, { recursive: true });
  await writeFile(`${directory}/lifecycle-${label}.json`, JSON.stringify({
    status: 'failed',
    profile: { mobile: mobileProfile, requestedSampleRate, cpuThrottleRate },
    error: error instanceof Error ? { name: error.name, message: error.message, stack: error.stack } : String(error),
    serverOutput,
    capturedAt: new Date().toISOString(),
  }, null, 2));
  console.error(`LIFECYCLE_DIAGNOSTIC: ${directory}/lifecycle-${label}.json`);
  throw error;
} finally {
  await browser?.close();
  server.kill('SIGTERM');
}
