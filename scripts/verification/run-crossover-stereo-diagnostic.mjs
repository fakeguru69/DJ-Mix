import { readFileSync } from 'node:fs';

const modulePath = process.env.PLAYWRIGHT_MODULE_PATH;
if (!modulePath) throw new Error('PLAYWRIGHT_MODULE_PATH is required');
const source = readFileSync('src/audio/djAudioEngine.ts', 'utf8');
const qMatch = source.match(/export const CROSSOVER_Q_DB = ([^;]+);/);
const hzMatch = source.match(/const BASS_HZ = ([0-9.]+);/);
if (!qMatch || !hzMatch) throw new Error('Could not read production crossover constants');
if (qMatch[1].trim() !== '20 * Math.log10(Math.SQRT1_2)') throw new Error('Unexpected production crossover Q');
if (!/bassMono\.channelCount = 1/.test(source) || !/bassMono\.channelInterpretation = 'speakers'/.test(source)) {
  throw new Error('Production mono-bass fold topology changed; review this diagnostic before updating it');
}
const { chromium } = await import(modulePath);
const crossoverHz = Number(hzMatch[1]);
const qDb = 20 * Math.log10(Math.SQRT1_2);
const sampleRate = 48000;
const frequencies = [40, 60, 100, crossoverHz, 225, 400];

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const measurements = await page.evaluate(async ({ frequencies, sampleRate, crossoverHz, qDb }) => {
    const result = [];
    for (const frequency of frequencies) {
      for (const polarity of ['in-phase', 'anti-phase']) {
        const frames = sampleRate * 2;
        const ctx = new OfflineAudioContext(2, frames, sampleRate);
        const input = ctx.createBuffer(2, frames, sampleRate);
        for (let i = 0; i < frames; i++) {
          const sample = 0.2 * Math.sin(2 * Math.PI * frequency * i / sampleRate);
          input.getChannelData(0)[i] = sample;
          input.getChannelData(1)[i] = polarity === 'in-phase' ? sample : -sample;
        }
        const source = ctx.createBufferSource();
        source.buffer = input;

        // Mirrors the production LR4 split and mono bass fold in createDeck().
        const hp1 = ctx.createBiquadFilter();
        hp1.type = 'highpass';
        hp1.Q.value = qDb;
        hp1.frequency.value = 0;
        const hp2 = ctx.createBiquadFilter();
        hp2.type = 'highpass';
        hp2.Q.value = qDb;
        hp2.frequency.value = 0;
        const lowCut = ctx.createConstantSource();
        lowCut.offset.value = crossoverHz;
        lowCut.connect(hp1.frequency);
        lowCut.connect(hp2.frequency);
        lowCut.start();
        const lp1 = ctx.createBiquadFilter();
        lp1.type = 'lowpass';
        lp1.frequency.value = crossoverHz;
        lp1.Q.value = qDb;
        const lp2 = ctx.createBiquadFilter();
        lp2.type = 'lowpass';
        lp2.frequency.value = crossoverHz;
        lp2.Q.value = qDb;

        const mono = ctx.createGain();
        mono.channelCount = 1;
        mono.channelCountMode = 'explicit';
        mono.channelInterpretation = 'speakers';
        const merger = ctx.createChannelMerger(2);
        const splitter = ctx.createChannelSplitter(2);
        const sumL = ctx.createGain();
        const sumR = ctx.createGain();
        source.connect(hp1);
        hp1.connect(hp2);
        source.connect(lp1);
        lp1.connect(lp2);
        lp2.connect(mono);
        mono.connect(merger, 0, 0);
        mono.connect(merger, 0, 1);
        hp2.connect(splitter);
        splitter.connect(sumL, 0);
        splitter.connect(sumR, 1);
        merger.connect(sumL, 0, 0);
        merger.connect(sumR, 1, 0);
        sumL.connect(ctx.destination, 0, 0);
        sumR.connect(ctx.destination, 0, 1);
        source.start();
        const rendered = await ctx.startRendering();
        const start = sampleRate;
        const end = frames;
        const rms = (data) => {
          let total = 0;
          for (let i = start; i < end; i++) total += data[i] * data[i];
          return Math.sqrt(total / (end - start));
        };
        const inputRms = Math.SQRT1_2 * 0.2;
        const left = rms(rendered.getChannelData(0));
        const right = rms(rendered.getChannelData(1));
        result.push({
          frequency,
          polarity,
          inputRms,
          outputLeftRms: left,
          outputRightRms: right,
          leftGainDb: 20 * Math.log10(Math.max(left, 1e-12) / inputRms),
          rightGainDb: 20 * Math.log10(Math.max(right, 1e-12) / inputRms),
          outputChannelDifferenceDb: 20 * Math.log10(Math.max(Math.abs(left - right), 1e-12) / Math.max(left, right, 1e-12)),
        });
      }
    }
    return result;
  }, { frequencies, sampleRate, crossoverHz, qDb });

  const inPhase = measurements.filter(x => x.polarity === 'in-phase');
  const worstInPhaseDeviation = Math.max(...inPhase.flatMap(x => [Math.abs(x.leftGainDb), Math.abs(x.rightGainDb)]));
  console.log(JSON.stringify({
    crossoverHz,
    qDb,
    sampleRate,
    purpose: 'Production-topology stereo diagnostic. Anti-phase bass loss is reported explicitly; it is not silently treated as a passing mono-compatibility result.',
    worstInPhaseDeviationDb: worstInPhaseDeviation,
    measurements,
    knownLimitation: 'The production bass branch intentionally folds L/R to mono. Anti-phase low-frequency content can therefore cancel in that branch. This report quantifies the behaviour but does not claim it is fixed.',
  }, null, 2));
  if (worstInPhaseDeviation > 1.0) throw new Error('In-phase production crossover sum deviates by more than 1 dB');
} finally {
  await browser.close();
}
