import { readFileSync } from 'node:fs';

const modulePath = process.env.PLAYWRIGHT_MODULE_PATH;
if (!modulePath) throw new Error('PLAYWRIGHT_MODULE_PATH is required');
const { chromium } = await import(modulePath);
const source = readFileSync('src/audio/djAudioEngine.ts', 'utf8');
const qMatch = source.match(/export const CROSSOVER_Q = ([^;]+);/);
const hzMatch = source.match(/const BASS_HZ = ([0-9.]+);/);
if (!qMatch || !hzMatch) throw new Error('Could not read crossover constants from djAudioEngine.ts');
const qExpression = qMatch[1].trim();
if (qExpression !== 'Math.SQRT1_2') throw new Error('Unexpected crossover Q expression: ' + qExpression);
const q = Math.SQRT1_2;
const crossoverHz = Number(hzMatch[1]);

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const result = await page.evaluate(async ({ q, crossoverHz }) => {
    const frequencies = [30, 60, 100, crossoverHz * 0.75, crossoverHz, crossoverHz * 1.5, 400, 1000, 5000];
    const measurements = [];
    for (const frequency of frequencies) {
      const sampleRate = 48000;
      const seconds = 2.0;
      const length = Math.floor(sampleRate * seconds);
      const context = new OfflineAudioContext(2, length, sampleRate);
      const input = context.createBuffer(1, length, sampleRate);
      const data = input.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = 0.2 * Math.sin(2 * Math.PI * frequency * i / sampleRate);
      const source = context.createBufferSource();
      source.buffer = input;
      const lp1 = context.createBiquadFilter(); lp1.type = 'lowpass'; lp1.frequency.value = crossoverHz; lp1.Q.value = q;
      const lp2 = context.createBiquadFilter(); lp2.type = 'lowpass'; lp2.frequency.value = crossoverHz; lp2.Q.value = q;
      const hp1 = context.createBiquadFilter(); hp1.type = 'highpass'; hp1.frequency.value = crossoverHz; hp1.Q.value = q;
      const hp2 = context.createBiquadFilter(); hp2.type = 'highpass'; hp2.frequency.value = crossoverHz; hp2.Q.value = q;
      const merger = context.createChannelMerger(2);
      const sum = context.createGain();
      source.connect(lp1); lp1.connect(lp2); lp2.connect(merger, 0, 0); lp2.connect(sum);
      source.connect(hp1); hp1.connect(hp2); hp2.connect(merger, 0, 1); hp2.connect(sum);
      merger.connect(context.destination);
      sum.connect(context.destination);
      source.start(0);
      const rendered = await context.startRendering();
      const low = rendered.getChannelData(0);
      const high = rendered.getChannelData(1);
      let inEnergy = 0, lowEnergy = 0, highEnergy = 0, sumEnergy = 0, cross = 0, count = 0;
      const begin = Math.floor(1.25 * sampleRate), end = Math.floor(1.9 * sampleRate);
      for (let i = begin; i < end; i++) {
        inEnergy += data[i] * data[i];
        lowEnergy += low[i] * low[i];
        highEnergy += high[i] * high[i];
        const combined = low[i] + high[i];
        sumEnergy += combined * combined;
        cross += low[i] * high[i];
        count++;
      }
      const inputRms = Math.sqrt(inEnergy / count);
      const lowRms = Math.sqrt(lowEnergy / count);
      const highRms = Math.sqrt(highEnergy / count);
      const summedRms = Math.sqrt(sumEnergy / count);
      measurements.push({
        frequency,
        lowGainDb: 20 * Math.log10(lowRms / inputRms),
        highGainDb: 20 * Math.log10(highRms / inputRms),
        summedGainDb: 20 * Math.log10(summedRms / inputRms),
        branchCorrelation: cross / Math.sqrt(lowEnergy * highEnergy),
      });
    }
    return measurements;
  }, { q, crossoverHz });
  const worst = Math.max(...result.map(x => Math.abs(x.summedGainDb)));
  console.log(JSON.stringify({ crossoverHz, q, measurements: result, worstAbsoluteDeviationDb: worst }, null, 2));
  if (worst > 1.0) throw new Error('Summed LR4 crossover response deviates by more than 1.0 dB');
} finally {
  await browser.close();
}
