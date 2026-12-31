import { readFileSync } from 'node:fs';

const modulePath = process.env.PLAYWRIGHT_MODULE_PATH;
if (!modulePath) throw new Error('PLAYWRIGHT_MODULE_PATH is required');
const source = readFileSync('src/audio/djAudioEngine.ts', 'utf8');
const qMatch = source.match(/export const CROSSOVER_Q_DB = ([^;]+);/);
const hzMatch = source.match(/const BASS_HZ = ([0-9.]+);/);
if (!qMatch || !hzMatch) throw new Error('Could not read production crossover constants');
if (qMatch[1].trim() !== '20 * Math.log10(Math.SQRT1_2)') throw new Error('Unexpected production crossover Q');
if (/bassMono\.channelCount = 1/.test(source) || /bassMerge/.test(source)) {
  throw new Error('Production bass path still contains a forced mono fold');
}
if (!/bassLp\.connect\(bass\)/.test(source)) {
  throw new Error('Production stereo bass path is not connected directly to its gain stage');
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

        // Mirrors the production LR4 split with independent stereo low/high branches.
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

        const highSplit = ctx.createChannelSplitter(2);
        const lowSplit = ctx.createChannelSplitter(2);
        const sumL = ctx.createGain();
        const sumR = ctx.createGain();
        for (const sum of [sumL, sumR]) {
          sum.channelCount = 1;
          sum.channelCountMode = 'explicit';
          sum.channelInterpretation = 'discrete';
        }
        const output = ctx.createChannelMerger(2);
        source.connect(hp1);
        hp1.connect(hp2);
        hp2.connect(highSplit);
        source.connect(lp1);
        lp1.connect(lp2);
        lp2.connect(lowSplit);
        highSplit.connect(sumL, 0);
        highSplit.connect(sumR, 1);
        lowSplit.connect(sumL, 0);
        lowSplit.connect(sumR, 1);
        sumL.connect(output, 0, 0);
        sumR.connect(output, 0, 1);
        output.connect(ctx.destination);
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
        const leftData = rendered.getChannelData(0);
        const rightData = rendered.getChannelData(1);
        const left = rms(leftData);
        const right = rms(rightData);
        let cross = 0;
        let leftPower = 0;
        let rightPower = 0;
        for (let i = start; i < end; i++) {
          cross += leftData[i] * rightData[i];
          leftPower += leftData[i] * leftData[i];
          rightPower += rightData[i] * rightData[i];
        }
        const correlation = cross / Math.sqrt(Math.max(leftPower * rightPower, 1e-24));
        result.push({
          frequency,
          polarity,
          inputRms,
          outputLeftRms: left,
          outputRightRms: right,
          leftGainDb: 20 * Math.log10(Math.max(left, 1e-12) / inputRms),
          rightGainDb: 20 * Math.log10(Math.max(right, 1e-12) / inputRms),
          outputChannelDifferenceDb: 20 * Math.log10(Math.max(Math.abs(left - right), 1e-12) / Math.max(left, right, 1e-12)),
          outputStereoCorrelation: correlation,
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
    purpose: 'Production-topology stereo diagnostic. Both low-frequency channels are preserved independently through the crossover.',
    worstInPhaseDeviationDb: worstInPhaseDeviation,
    measurements,
    knownLimitation: 'This validates the Web Audio crossover graph with synthetic tones, not every deck/FX route or a physical club system. A downstream mono output can still cancel anti-phase content by definition.',
  }, null, 2));
  if (worstInPhaseDeviation > 1.0) throw new Error('In-phase production crossover sum deviates by more than 1 dB');
  const antiPhase = measurements.filter(x => x.polarity === 'anti-phase');
  const inPhaseCorrelation = Math.min(...inPhase.map(x => x.outputStereoCorrelation));
  const antiPhaseCorrelation = Math.max(...antiPhase.map(x => x.outputStereoCorrelation));
  if (inPhaseCorrelation < 0.98) throw new Error('In-phase stereo correlation was not preserved');
  if (antiPhaseCorrelation > -0.98) throw new Error('Anti-phase stereo correlation was not preserved');
} finally {
  await browser.close();
}
