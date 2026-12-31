#!/usr/bin/env node
/**
 * Browser-rendered Web Audio crossover regression.
 *
 * Runs a real OfflineAudioContext in Chromium and measures the summed response
 * of two cascaded second-order Butterworth low-pass/high-pass branches.
 * This is still not a physical-device listening test.
 */
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

const modulePath = process.env.PLAYWRIGHT_MODULE_PATH;
assert.ok(modulePath, 'PLAYWRIGHT_MODULE_PATH must point to the installed Playwright module');
const { chromium } = await import(pathToFileURL(modulePath).href);
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const result = await page.evaluate(async () => {
    const sampleRate = 48000;
    const crossoverHz = 120;
    const q = Math.SQRT1_2;
    const ratios = [0.1, 0.2, 0.35, 0.5, 0.75, 1, 1.5, 2, 3, 5, 7.5, 10];
    const measurements = [];

    for (const ratio of ratios) {
      const frequency = crossoverHz * ratio;
      const frameCount = sampleRate;
      const context = new OfflineAudioContext(1, frameCount, sampleRate);
      const oscillator = context.createOscillator();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;

      const lp1 = context.createBiquadFilter();
      const lp2 = context.createBiquadFilter();
      for (const node of [lp1, lp2]) {
        node.type = 'lowpass';
        node.frequency.value = crossoverHz;
        node.Q.value = q;
      }
      const hp1 = context.createBiquadFilter();
      const hp2 = context.createBiquadFilter();
      for (const node of [hp1, hp2]) {
        node.type = 'highpass';
        node.frequency.value = crossoverHz;
        node.Q.value = q;
      }

      const sum = context.createGain();
      sum.gain.value = 1;
      oscillator.connect(lp1);
      lp1.connect(lp2);
      lp2.connect(sum);
      oscillator.connect(hp1);
      hp1.connect(hp2);
      hp2.connect(sum);
      sum.connect(context.destination);

      oscillator.start(0);
      oscillator.stop(0.95);
      const rendered = await context.startRendering();
      const samples = rendered.getChannelData(0);
      const start = Math.floor(sampleRate * 0.7);
      let energy = 0;
      for (let i = start; i < samples.length; i++) energy += samples[i] * samples[i];
      const rms = Math.sqrt(energy / (samples.length - start));
      const db = 20 * Math.log10(Math.max(1e-12, rms / Math.SQRT1_2));
      measurements.push({ ratio, frequency, db });
    }
    return measurements;
  });

  const worst = result.reduce((a, b) => Math.abs(a.db) > Math.abs(b.db) ? a : b);
  assert.ok(
    Math.abs(worst.db) <= 0.35,
    `Rendered LP4+HP4 summed response deviates by ${worst.db.toFixed(3)} dB at ${worst.frequency.toFixed(1)} Hz`,
  );
  console.log('PASS: Chromium OfflineAudioContext rendered the cascaded LP4 + HP4 crossover.');
  for (const item of result) {
    console.log(`  ${item.frequency.toFixed(1)} Hz (${item.ratio}x): ${item.db.toFixed(3)} dB`);
  }
  console.log(`PASS: worst summed-response deviation ${worst.db.toFixed(3)} dB (limit ±0.35 dB).`);
} finally {
  await browser.close();
}
