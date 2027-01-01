import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const url = 'http://127.0.0.1:4173/scripts/audio-engine-browser-smoke.html';
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '4173', '--strictPort'], {
  stdio: 'inherit',
});
let browser;

try {
  let ready = false;
  for (let attempt = 0; attempt < 80; attempt++) {
    if (server.exitCode !== null) throw new Error(`Vite exited early with code ${server.exitCode}`);
    try {
      const response = await fetch(url);
      if (response.ok) {
        ready = true;
        break;
      }
    } catch {
      // Server is still starting.
    }
    await delay(250);
  }
  if (!ready) throw new Error('Vite server did not become ready');

  browser = await chromium.launch({
    headless: true,
    args: ['--autoplay-policy=no-user-gesture-required'],
  });
  const page = await browser.newPage();
  page.on('pageerror', (error) => process.stderr.write(`Browser page error: ${error.message}\n`));
  await page.goto(url);
  await page.click('#run-audio-smoke');
  await page.waitForFunction(() => Boolean(window.__audioSmokeResult), undefined, { timeout: 180000 });
  const result = await page.evaluate(() => window.__audioSmokeResult);
  process.stdout.write(`Audio engine browser smoke result: ${JSON.stringify(result)}\n`);
  if (!result?.ok) throw new Error(`Audio engine browser smoke failed: ${JSON.stringify(result)}`);
} finally {
  await browser?.close();
  server.kill('SIGTERM');
}
