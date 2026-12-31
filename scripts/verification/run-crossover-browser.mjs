import { spawn } from 'node:child_process';
import process from 'node:process';

const port = 4189;
const baseUrl = `http://127.0.0.1:${port}`;
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  stdio: ['ignore', 'pipe', 'pipe'],
  env: process.env
});
vite.stdout.on('data', chunk => process.stdout.write('[vite] ' + chunk.toString()));
vite.stderr.on('data', chunk => process.stderr.write('[vite] ' + chunk.toString()));
let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      const response = await fetch(baseUrl + '/scripts/verification/crossover.html');
      if (response.ok) { ready = true; break; }
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  if (!ready) throw new Error('Vite verification server did not become ready');

  const playwrightModule = process.env.PLAYWRIGHT_MODULE_PATH || 'playwright';
  const { chromium } = await import(playwrightModule);
  browser = await chromium.launch({ headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage();
  page.on('console', message => { if (message.type() === 'error') process.stderr.write(message.text() + '\\n'); });
  page.on('pageerror', error => process.stderr.write(error.stack + '\\n'));
  await page.goto(baseUrl + '/scripts/verification/crossover.html', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__audioTestResult !== undefined, { timeout: 30000 });
  const result = await page.evaluate(() => window.__audioTestResult);
  process.stdout.write(JSON.stringify(result, null, 2) + '\\n');
  if (!result.ok) process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  vite.kill('SIGTERM');
}
