import { readFileSync } from 'node:fs';

const modulePath = process.env.PLAYWRIGHT_MODULE_PATH;
if (!modulePath) throw new Error('PLAYWRIGHT_MODULE_PATH is required');
const { chromium } = await import(modulePath);
const source = readFileSync('src/audio/djAudioEngine.ts', 'utf8');
const qMatch = source.match(/export const CROSSOVER_Q_DB = ([^;]+);/);
const hzMatch = source.match(/const BASS_HZ = ([0-9.]+);/);
if (!qMatch || !hzMatch) throw new Error('Could not read crossover constants from djAudioEngine.ts');
if (qMatch[1].trim() !== '20 * Math.log10(Math.SQRT1_2)') throw new Error('Unexpected crossover Q expression: ' + qMatch[1]);
const qDb = 20 * Math.log10(Math.SQRT1_2);
const crossoverHz = Number(hzMatch[1]);
const sampleRate = 48000;

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const result = await page.evaluate(async ({ qDb, crossoverHz, sampleRate }) => {
    const frequencies = [30, 60, 100, 112, crossoverHz, 225, 400, 1000, 5000];
    const measurements = [];
    const length = sampleRate * 3;
    const begin = sampleRate * 2;
    const finish = sampleRate * 3;

    function transfer(input, output, frequency) {
      let inRe = 0, inIm = 0, outRe = 0, outIm = 0;
      for (let i = begin; i < finish; i++) {
        const angle = 2 * Math.PI * frequency * i / sampleRate;
        const co = Math.cos(angle), si = Math.sin(angle);
        inRe += input[i] * co;
        inIm -= input[i] * si;
        outRe += output[i] * co;
        outIm -= output[i] * si;
      }
      const denom = inRe * inRe + inIm * inIm;
      return {
        re: (outRe * inRe + outIm * inIm) / denom,
        im: (outIm * inRe - outRe * inIm) / denom,
      };
    }
    const db = (z) => 20 * Math.log10(Math.hypot(z.re, z.im));

    for (const frequency of frequencies) {
      const input = new Float32Array(length);
      for (let i = 0; i < length; i++) input[i] = 0.2 * Math.sin(2 * Math.PI * frequency * i / sampleRate);
      const branchResults = {};

      for (const type of ['lowpass', 'highpass']) {
        const context = new OfflineAudioContext(1, length, sampleRate);
        const buffer = context.createBuffer(1, length, sampleRate);
        buffer.copyToChannel(input, 0);
        const src = context.createBufferSource();
        src.buffer = buffer;
        const first = context.createBiquadFilter();
        first.type = type;
        first.Q.value = qDb;
        const second = context.createBiquadFilter();
        second.type = type;
        second.Q.value = qDb;

        if (type === 'highpass') {
          first.frequency.value = 0;
          second.frequency.value = 0;
          const lowCut = context.createConstantSource();
          lowCut.offset.value = crossoverHz;
          lowCut.connect(first.frequency);
          lowCut.connect(second.frequency);
          lowCut.start(0);
        } else {
          first.frequency.value = crossoverHz;
          second.frequency.value = crossoverHz;
        }

        // Measure both individual sections and the cascade, using separate
        // destinations so no parallel branch can contaminate a measurement.
        const stage1Gain = context.createGain();
        stage1Gain.gain.value = 1;
        src.connect(first);
        first.connect(stage1Gain);
        stage1Gain.connect(context.destination);
        src.start(0);
        const stage1Render = await context.startRendering();
        const stage1 = transfer(input, stage1Render.getChannelData(0), frequency);

        const context2 = new OfflineAudioContext(1, length, sampleRate);
        const buffer2 = context2.createBuffer(1, length, sampleRate);
        buffer2.copyToChannel(input, 0);
        const src2 = context2.createBufferSource();
        src2.buffer = buffer2;
        const f1 = context2.createBiquadFilter();
        f1.type = type;
        f1.Q.value = qDb;
        const f2 = context2.createBiquadFilter();
        f2.type = type;
        f2.Q.value = qDb;
        if (type === 'highpass') {
          f1.frequency.value = 0;
          f2.frequency.value = 0;
          const lowCut2 = context2.createConstantSource();
          lowCut2.offset.value = crossoverHz;
          lowCut2.connect(f1.frequency);
          lowCut2.connect(f2.frequency);
          lowCut2.start(0);
        } else {
          f1.frequency.value = crossoverHz;
          f2.frequency.value = crossoverHz;
        }
        src2.connect(f1);
        f1.connect(f2);
        f2.connect(context2.destination);
        src2.start(0);
        const cascadeRender = await context2.startRendering();
        const cascade = transfer(input, cascadeRender.getChannelData(0), frequency);
        const responseFrequency = new Float32Array([frequency]);
        const responseMagnitude = new Float32Array(1);
        const responsePhase = new Float32Array(1);
        // Browser-reported static response is an independent reference for the
        // rendered DFT measurement. For the high-pass branch the live frequency
        // is AudioParam-modulated; its nominal static response is still useful
        // as a cross-check, but the rendered result remains authoritative.
        first.getFrequencyResponse(responseFrequency, responseMagnitude, responsePhase);
        branchResults[type] = {
          stage1Db: db(stage1),
          cascadeDb: db(cascade),
          stage1,
          cascade,
          actualFrequency: first.frequency.value,
          actualQ: first.Q.value,
          staticMagnitudeDb: 20 * Math.log10(responseMagnitude[0]),
          staticPhaseRad: responsePhase[0],
        };
      }
      const low = branchResults.lowpass.cascade;
      const high = branchResults.highpass.cascade;
      const sum = { re: low.re + high.re, im: low.im + high.im };
      measurements.push({
        frequency,
        lowStage1Db: branchResults.lowpass.stage1Db,
        lowCascadeDb: branchResults.lowpass.cascadeDb,
        highStage1Db: branchResults.highpass.stage1Db,
        highCascadeDb: branchResults.highpass.cascadeDb,
        lowpassParams: {
          frequency: branchResults.lowpass.actualFrequency,
          q: branchResults.lowpass.actualQ,
          staticMagnitudeDb: branchResults.lowpass.staticMagnitudeDb,
          staticPhaseRad: branchResults.lowpass.staticPhaseRad,
        },
        highpassParams: {
          frequency: branchResults.highpass.actualFrequency,
          q: branchResults.highpass.actualQ,
          staticMagnitudeDb: branchResults.highpass.staticMagnitudeDb,
          staticPhaseRad: branchResults.highpass.staticPhaseRad,
        },
        lowHighPhaseDifferenceDeg: Math.atan2(
          low.re * high.im - low.im * high.re,
          low.re * high.re + low.im * high.im,
        ) * 180 / Math.PI,
        summedDb: db(sum),
      });
    }
    return measurements;
  }, { qDb, crossoverHz, sampleRate });

  const worst = Math.max(...result.map(x => Math.abs(x.summedDb)));
  console.log(JSON.stringify({
    crossoverHz, qDb, sampleRate,
    diagnostic: 'one-section versus two-section transfer; coherent 1-second DFT',
    measurements: result,
    worstAbsoluteDeviationDb: worst,
  }, null, 2));
  if (worst > 1.0) throw new Error('Summed LR4 crossover response deviates by more than 1.0 dB');
} finally {
  await browser.close();
}
