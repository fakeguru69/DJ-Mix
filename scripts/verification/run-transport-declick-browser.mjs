import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const modulePath = process.env.PLAYWRIGHT_MODULE_PATH;
const playwright = await import(modulePath ? pathToFileURL(modulePath).href : 'playwright');
const { chromium } = playwright.default ?? playwright;
const server = await createServer({ root: path.resolve(import.meta.dirname, '../..'), server: { port: 0 }, logLevel: 'error' });
await server.listen();
const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
const base = server.config.base.replace(/\/$/, '');

// A hard stop measured 9 to 94 times the programme edge before the fix; a faded one stays near 1.
const MAX_EDGE_RATIO = 3;
const cases = [
  { name: 'pause while playing', technique: null, action: 'pause', at: 3, after: 'silent' },
  { name: 'seek while playing', technique: null, action: 'seek', at: 3, after: 'programme' },
  { name: 'resume after pause', technique: null, action: 'resume', at: 3, after: 'programme' },
  { name: 'pause during phrase fade', technique: 'phrase_fade', action: 'pause', at: .6, after: 'silent' },
  { name: 'seek during phrase fade', technique: 'phrase_fade', action: 'seek', at: .6, after: 'programme' },
  { name: 'cancel during bass swap', technique: 'bass_swap', action: 'abort', at: .6, after: 'programme' },
  { name: 'seek during echo out (echo must not follow)', technique: 'echo_out', action: 'seek', at: .08, after: 'programme' },
  { name: 'pause during echo out (echo tail rings on)', technique: 'echo_out', action: 'pause', at: .08, after: 'tail' },
];

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const failures = [];
try {
  for (const rate of [44100, 48000]) {
    for (const test of cases) {
      const page = await browser.newPage();
      await page.goto(`${origin}${base}/scripts/verification/transport-declick.html?rate=${rate}`);
      await page.waitForFunction(() => window.ready === true);
      const r = await page.evaluate((o) => window.run(o), test);
      await page.close();
      if (process.env.DJ_DECLICK_TRACE) console.log(test.name, r.t, r.measureAt, r.timeline.join(' '));
      const label = `${rate} Hz ${test.name}: edge x${r.edgeRatio.toFixed(1)}, level after 0.5 s ${r.after.toFixed(4)} (programme ${r.programme.toFixed(4)})`;
      const levelOk = test.after === 'silent' ? r.after < 0.002
        : test.after === 'tail' ? r.after > 0.01
          : Math.abs(r.after / r.programme - 1) < 0.1;
      const ok = r.programme > 0.05 && r.edgeRatio <= MAX_EDGE_RATIO && levelOk;
      console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}`);
      if (!ok) failures.push(label);
    }
  }
} finally {
  await browser.close();
  await server.close();
}
assert.deepEqual(failures, [], 'rendered transport checks failed');
