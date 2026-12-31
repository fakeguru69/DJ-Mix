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
    // Integer-Hz tones and a one-second analysis window give an integer number
    // of cycles. This avoids the leakage that invalidated the earlier 650 ms DFT.
    const frequencies = [30, 60, 100, 112, crossoverHz, 225, 400, 1000, 5000];
    const measurements = [];
    const sampleRate = 48000;
    const length = sampleRate * 3;
    const begin = sampleRate * 2;
    const finish = sampleRate * 3;

    for (const frequency of frequencies) {
      const input = new Float64Array(length);
      for (let i = 0; i < length; i++) input[i] = 0.2 * Math.sin(2 * Math.PI * frequency * i / sampleRate);
      const transfer = [];

      for (const type of ['lowpass', 'highpass']) {
        const context = new OfflineAudioContext(1, length, sampleRate);
        const buffer = context.createBuffer(1, length, sampleRate);
        buffer.copyToChannel(Float32Array.from(input), 0);
        const inputSource = context.createBufferSource();
        inputSource.buffer = buffer;

        const first = context.createBiquadFilter();
        first.type = type;
        first.Q.value = q;
        const second = context.createBiquadFilter();
        second.type = type;
        second.Q.value = q;

        if (type === 'highpass') {
          // Match production: one ConstantSource drives both HP frequency AudioParams.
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

        inputSource.connect(first);
        first.connect(second);
        second.connect(context.destination);
        inputSource.start(0);
        const rendered = await context.startRendering();
        const output = rendered.getChannelData(0);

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
        transfer.push({
          re: (outRe * inRe + outIm * inIm) / denom,
          im: (outIm * inRe - outRe * inIm) / denom,
        });
      }

      const low = transfer[0], high = transfer[1];
      const sumRe = low.re + high.re, sumIm = low.im + high.im;
      const db = (re, im) => 20 * Math.log10(Math.hypot(re, im));
      measurements.push({
        frequency,
        lowGainDb: db(low.re, low.im),
        highGainDb: db(high.re, high.im),
        phaseDifferenceDeg: Math.atan2(
          low.re * high.im - low.im * high.re,
          low.re * high.re + low.im * high.im,
        ) * 180 / Math.PI,
        summedGainDb: db(sumRe, sumIm),
      });
    }
    return measurements;
  }, { q, crossoverHz });

  const worst = Math.max(...result.map(x => Math.abs(x.summedGainDb)));
  console.log(JSON.stringify({
    crossoverHz,
    q,
    analysisWindowSeconds: 1,
    coherentIntegerHzTones: true,
    highPassFrequencyControl: 'production ConstantSourceNode topology',
    measurements: result,
    worstAbsoluteDeviationDb: worst,
  }, null, 2));
  if (worst > 1.0) throw new Error('Summed LR4 crossover response deviates by more than 1.0 dB');
} finally {
  await browser.close();
}
