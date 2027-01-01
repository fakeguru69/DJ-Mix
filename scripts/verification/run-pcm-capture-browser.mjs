#!/usr/bin/env node
/**
 * Calibrates the test-only raw PCM capture tap against a known stereo tone.
 * This is a capture primitive test, not a DjAudioEngine transition acceptance test.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const modulePath = process.env.PLAYWRIGHT_MODULE_PATH;
assert.ok(modulePath, 'PLAYWRIGHT_MODULE_PATH must point to the installed Playwright module');
const { chromium } = await import(pathToFileURL(modulePath).href);
const port = Number(process.env.DJ_PCM_TEST_PORT || 4183);
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverOutput = '';
server.stdout.on('data', (chunk) => { serverOutput += String(chunk); });
server.stderr.on('data', (chunk) => { serverOutput += String(chunk); });

let browser;
try {
  const url = `http://127.0.0.1:${port}/scripts/verification/pcm-capture-browser.html`;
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
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', (error) => { serverOutput += `\nPAGE ERROR: ${error.stack || error.message}`; });
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__DJ_PCM_CAPTURE_TEST__?.status === 'passed' ||
    window.__DJ_PCM_CAPTURE_TEST__?.status === 'failed', null, { timeout: 15000 });
  const result = await page.evaluate(() => window.__DJ_PCM_CAPTURE_TEST__);
  assert.equal(result?.status, 'passed', `raw PCM capture calibration failed: ${JSON.stringify(result)}\n${serverOutput}`);
  for (const detail of result.details) console.log(`PASS: ${detail}`);
  console.log('PASS: bounded raw PCM capture calibration (not a DJ transition acceptance test).');
} finally {
  await browser?.close();
  server.kill('SIGTERM');
}
