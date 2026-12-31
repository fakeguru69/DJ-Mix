import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
const modulePath = process.env.PLAYWRIGHT_MODULE_PATH;
if (!modulePath) throw new Error('PLAYWRIGHT_MODULE_PATH is not set');
const { chromium } = await import(modulePath);
if (!chromium) throw new Error(`Playwright Chromium export missing from ${modulePath}`);

const server = spawn(process.execPath, [
  'node_modules/vite/bin/vite.js',
  '--port=3000',
  '--host=127.0.0.1',
], { stdio: ['ignore', 'pipe', 'pipe'] });

let serverOutput = '';
server.stdout.on('data', (chunk) => { serverOutput += chunk.toString(); });
server.stderr.on('data', (chunk) => { serverOutput += chunk.toString(); });

let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 40; attempt++) {
    if (server.exitCode !== null) throw new Error(`Vite exited early:\n${serverOutput}`);
    try {
      const response = await fetch('http://127.0.0.1:3000/');
      if (response.ok) { ready = true; break; }
    } catch {
      // The dev server is still starting.
    }
    await sleep(500);
  }
  if (!ready) throw new Error(`Vite did not become ready:\n${serverOutput}`);

  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('http://127.0.0.1:3000/scripts/verification/crossover-browser.html');
  await page.waitForFunction(
    () => {
      const text = document.querySelector('#results')?.textContent ?? '';
      return text.includes('CROSSOVER: PASS') || text.includes('CROSSOVER: FAIL') || text.includes('HARNESS ERROR:');
    },
    undefined,
    { timeout: 60_000 },
  );

  const report = await page.locator('#results').innerText();
  process.stdout.write(report + '\n');
  if (pageErrors.length) throw new Error('Browser page errors: ' + pageErrors.join('; '));
  if (!report.includes('CROSSOVER: PASS')) {
    throw new Error('Production crossover response did not meet the +/-1 dB acceptance criterion.');
  }
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
}
