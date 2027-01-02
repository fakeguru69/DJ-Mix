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
import { buildLoopRollCycleEnvelope, buildLoopRollSchedule } from '../../src/audio/loopRollSchedule.js';
import { resolveEchoOutSchedule } from '../../src/audio/echoOutSchedule.js';
import { ECHO_DIVISIONS, resolveEchoDelaySeconds } from '../../src/audio/echoDivision.js';
import { buildMasterPeakGuardCurve, MASTER_OUTPUT_CONFIG } from '../../src/audio/masterOutput.js';
import { resolveChopperModulation } from '../../src/audio/chopperModulation.js';

const modulePath = process.env.PLAYWRIGHT_MODULE_PATH;
assert.ok(modulePath, 'PLAYWRIGHT_MODULE_PATH must point to the installed Playwright module');
const { chromium } = await import(pathToFileURL(modulePath).href);
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const result = await page.evaluate(async () => {
    const sampleRate = 48000;
    const crossoverHz = 120;
    // Web Audio lowpass/highpass Q is a resonance value in dB.
    const q = 20 * Math.log10(Math.SQRT1_2);
    const ratios = [0.1, 0.2, 0.35, 0.5, 0.75, 1, 1.5, 2, 3, 5, 7.5, 10];

    // Render each branch in its own mono context. Estimate its complex gain
    // with sine/cosine projection rather than RMS of a short low-frequency
    // window, then add the complex gains to preserve relative phase.
    async function renderBranch(type, frequency, stages = 2, qValue = q) {
      // Render the filtered oscillator directly to a mono destination. The
      // oscillator amplitude is exactly 1, so a sine/cosine least-squares fit
      // of the steady-state output gives the complex transfer directly.
      // Avoid ChannelMergerNode: it is unnecessary here and obscures channel
      // routing while diagnosing a one-channel filter response.
      const context = new OfflineAudioContext(1, sampleRate, sampleRate);
      const oscillator = context.createOscillator();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      let tail = oscillator;
      for (let i = 0; i < stages; i++) {
        const filter = context.createBiquadFilter();
        filter.type = type;
        filter.frequency.value = crossoverHz;
        filter.Q.value = qValue;
        tail.connect(filter);
        tail = filter;
      }
      tail.connect(context.destination);
      oscillator.start(0);
      oscillator.stop(0.95);
      const rendered = await context.startRendering();
      const output = rendered.getChannelData(0);
      const first = Math.floor(sampleRate * 0.2);
      const last = Math.floor(sampleRate * 0.9);
      let sinProjection = 0;
      let cosProjection = 0;
      let sinEnergy = 0;
      let cosEnergy = 0;
      let sinCos = 0;
      for (let i = first; i < last; i++) {
        const phase = (2 * Math.PI * frequency * i) / sampleRate;
        const sin = Math.sin(phase);
        const cos = Math.cos(phase);
        sinProjection += output[i] * sin;
        cosProjection += output[i] * cos;
        sinEnergy += sin * sin;
        cosEnergy += cos * cos;
        sinCos += sin * cos;
      }
      const determinant = sinEnergy * cosEnergy - sinCos * sinCos;
      const sinCoefficient = (sinProjection * cosEnergy - cosProjection * sinCos) / determinant;
      const cosCoefficient = (cosProjection * sinEnergy - sinProjection * sinCos) / determinant;
      return { re: sinCoefficient, im: cosCoefficient };
    }
    const magnitude = (z) => Math.hypot(z.re, z.im);
    function coefficientBranch(type, frequency, qValue = q, stages = 2) {
      const context = new OfflineAudioContext(1, 128, sampleRate);
      const frequencies = new Float32Array([frequency]);
      let result = { re: 1, im: 0 };
      let firstStage;
      for (let i = 0; i < stages; i++) {
        const filter = context.createBiquadFilter();
        filter.type = type;
        filter.frequency.value = crossoverHz;
        filter.Q.value = qValue;
        // Web Audio's magResponse is a LINEAR magnitude, not dB.
        // Treating it as dB fabricates +0.707 dB for a correct 0.707
        // (-3.01 dB) Butterworth section at fc.
        const linearMagnitude = new Float32Array(1);
        const phase = new Float32Array(1);
        filter.getFrequencyResponse(frequencies, linearMagnitude, phase);
        const section = {
          re: linearMagnitude[0] * Math.cos(phase[0]),
          im: linearMagnitude[0] * Math.sin(phase[0]),
        };
        result = {
          re: result.re * section.re - result.im * section.im,
          im: result.re * section.im + result.im * section.re,
        };
        if (frequency === crossoverHz && i === 0) {
          // Expose raw API values alongside the rendered sine fit. This makes
          // it possible to distinguish a filter-parameter/API issue from a
          // projection or channel-routing issue without changing tolerances.
          firstStage = {
            magnitude: linearMagnitude[0],
            phase: phase[0],
            frequency: filter.frequency.value,
            q: filter.Q.value,
          };
        }
      }
      return { ...result, firstStage };
    }
    async function renderImpulseBranch(type, frequency, stages = 2, qValue = q) {
      // Independent frequency-response estimate: DFT of a rendered impulse
      // response. This does not use oscillator phase projection or
      // getFrequencyResponse(), so it can arbitrate between those methods.
      const frameCount = 65536;
      const context = new OfflineAudioContext(1, frameCount, sampleRate);
      const impulse = context.createBuffer(1, frameCount, sampleRate);
      impulse.getChannelData(0)[0] = 1;
      const source = context.createBufferSource();
      source.buffer = impulse;
      let tail = source;
      for (let i = 0; i < stages; i++) {
        const filter = context.createBiquadFilter();
        filter.type = type;
        filter.frequency.value = crossoverHz;
        filter.Q.value = qValue;
        tail.connect(filter);
        tail = filter;
      }
      tail.connect(context.destination);
      source.start(0);
      const rendered = await context.startRendering();
      const output = rendered.getChannelData(0);
      let re = 0;
      let im = 0;
      for (let i = 0; i < output.length; i++) {
        const phase = (2 * Math.PI * frequency * i) / sampleRate;
        re += output[i] * Math.cos(phase);
        im -= output[i] * Math.sin(phase);
      }
      return { re, im };
    }
    const measurements = [];
    for (const ratio of ratios) {
      const frequency = crossoverHz * ratio;
      const low = await renderBranch('lowpass', frequency);
      const high = await renderBranch('highpass', frequency);
      const lowSingle = await renderBranch('lowpass', frequency, 1);
      const highSingle = await renderBranch('highpass', frequency, 1);
      const sum = { re: low.re + high.re, im: low.im + high.im };
      const coefficientLow = coefficientBranch('lowpass', frequency);
      const coefficientHigh = coefficientBranch('highpass', frequency);
      const coefficientSum = {
        re: coefficientLow.re + coefficientHigh.re,
        im: coefficientLow.im + coefficientHigh.im,
      };
      const db = 20 * Math.log10(Math.max(1e-12, magnitude(sum)));
      const coefficientDb = 20 * Math.log10(Math.max(1e-12, magnitude(coefficientSum)));
      measurements.push({
        ratio, frequency, db, coefficientDb,
        lowDb: 20 * Math.log10(Math.max(1e-12, magnitude(low))),
        highDb: 20 * Math.log10(Math.max(1e-12, magnitude(high))),
        lowSingleDb: 20 * Math.log10(Math.max(1e-12, magnitude(lowSingle))),
        highSingleDb: 20 * Math.log10(Math.max(1e-12, magnitude(highSingle))),
        coefficientLowDb: 20 * Math.log10(Math.max(1e-12, magnitude(coefficientLow))),
        coefficientHighDb: 20 * Math.log10(Math.max(1e-12, magnitude(coefficientHigh))),
        rawLowStageMagnitude: coefficientLow.firstStage?.magnitude,
        rawLowStagePhase: coefficientLow.firstStage?.phase,
        rawLowStageFrequency: coefficientLow.firstStage?.frequency,
        rawLowStageQ: coefficientLow.firstStage?.q,
        rawHighStageMagnitude: coefficientHigh.firstStage?.magnitude,
        rawHighStagePhase: coefficientHigh.firstStage?.phase,
        rawHighStageFrequency: coefficientHigh.firstStage?.frequency,
        rawHighStageQ: coefficientHigh.firstStage?.q,
      });
    }
    // Sweep Q at the crossover to establish the browser's actual transfer
    // curve instead of assuming the Web Audio Q mapping. This is diagnostic;
    // production values and the ±0.35 dB gate remain unchanged.
    const qSweep = [];
    for (const qValue of [-6, -3.01029995664, -1, 0, 0.25, 0.353553, 0.5, 0.70710678, 1, 1.414214, 2]) {
      const lp = await renderBranch('lowpass', crossoverHz, 1, qValue);
      const hp = await renderBranch('highpass', crossoverHz, 1, qValue);
      const clp = coefficientBranch('lowpass', crossoverHz, qValue, 1);
      const chp = coefficientBranch('highpass', crossoverHz, qValue, 1);
      qSweep.push({ q: qValue, lpDb: 20 * Math.log10(Math.max(1e-12, magnitude(lp))), hpDb: 20 * Math.log10(Math.max(1e-12, magnitude(hp))), rawLp: clp.firstStage?.magnitude, rawHp: chp.firstStage?.magnitude, coefficientLpDb: 20 * Math.log10(Math.max(1e-12, magnitude(clp))), coefficientHpDb: 20 * Math.log10(Math.max(1e-12, magnitude(chp))) });
    }
    const impulseLow = await renderImpulseBranch('lowpass', crossoverHz);
    const impulseHigh = await renderImpulseBranch('highpass', crossoverHz);
    const impulseSum = { re: impulseLow.re + impulseHigh.re, im: impulseLow.im + impulseHigh.im };
    return { measurements, qSweep, impulse: {
      lowDb: 20 * Math.log10(Math.max(1e-12, magnitude(impulseLow))),
      highDb: 20 * Math.log10(Math.max(1e-12, magnitude(impulseHigh))),
      sumDb: 20 * Math.log10(Math.max(1e-12, magnitude(impulseSum))),
    } };
  });


  // Render the production deck's complete neutral crossover/EQ path. This
  // mirrors createDeckState topology and is guarded against drift by the
  // source-level production-routing assertions in the unit test.
  const production = await page.evaluate(async () => {
    const sampleRate = 48000;
    const crossoverHz = 150;
    const q = 20 * Math.log10(Math.SQRT1_2);
    const ratios = [0.1, 0.2, 0.35, 0.5, 0.75, 1, 1.5, 2, 3, 5, 7.5, 10];
    const measurements = [];
    for (const ratio of ratios) {
      const frequency = crossoverHz * ratio;
      const context = new OfflineAudioContext(1, sampleRate, sampleRate);
      const source = context.createOscillator();
      source.type = 'sine';
      source.frequency.value = frequency;

      // Production high branch: neutral lowshelf -> HP2 -> HP2 -> neutral
      // mid/high EQ -> vocal gain -> common allpass.
      const low = context.createBiquadFilter();
      low.type = 'lowshelf';
      low.frequency.value = 200;
      low.gain.value = 0;
      const body = context.createBiquadFilter();
      body.type = 'highpass';
      body.frequency.value = crossoverHz;
      body.Q.value = q;
      const body2 = context.createBiquadFilter();
      body2.type = 'highpass';
      body2.frequency.value = crossoverHz;
      body2.Q.value = q;
      const mid = context.createBiquadFilter();
      mid.type = 'peaking';
      mid.frequency.value = 1000;
      mid.Q.value = 1;
      mid.gain.value = 0;
      const high = context.createBiquadFilter();
      high.type = 'highshelf';
      high.frequency.value = 4600;
      high.gain.value = 0;
      const vocal = context.createGain();
      vocal.gain.value = 1;

      // Production bass branch: LP2 -> LP2 -> bass gain.
      const crossover = context.createBiquadFilter();
      crossover.type = 'lowpass';
      crossover.frequency.value = crossoverHz;
      crossover.Q.value = q;
      const bassLp = context.createBiquadFilter();
      bassLp.type = 'lowpass';
      bassLp.frequency.value = crossoverHz;
      bassLp.Q.value = q;
      const bass = context.createGain();
      bass.gain.value = 1;

      // Both branches converge through the shared production allpass and
      // neutral sweep/deck gains before reaching the output.
      const filter = context.createBiquadFilter();
      filter.type = 'allpass';
      filter.frequency.value = 1000;
      filter.Q.value = 0.9;
      const sweepDryGain = context.createGain();
      sweepDryGain.gain.value = 1;
      const deckGain = context.createGain();
      deckGain.gain.value = 1;

      source.connect(low);
      low.connect(body);
      body.connect(body2);
      body2.connect(mid);
      mid.connect(high);
      high.connect(vocal);
      vocal.connect(filter);
      source.connect(crossover);
      crossover.connect(bassLp);
      bassLp.connect(bass);
      bass.connect(filter);
      filter.connect(sweepDryGain);
      sweepDryGain.connect(deckGain);
      deckGain.connect(context.destination);

      source.start(0);
      source.stop(0.95);
      const rendered = await context.startRendering();
      const output = rendered.getChannelData(0);
      const first = Math.floor(sampleRate * 0.2);
      const last = Math.floor(sampleRate * 0.9);
      let sinProjection = 0;
      let cosProjection = 0;
      let sinEnergy = 0;
      let cosEnergy = 0;
      let sinCos = 0;
      for (let i = first; i < last; i++) {
        const phase = (2 * Math.PI * frequency * i) / sampleRate;
        const sin = Math.sin(phase);
        const cos = Math.cos(phase);
        sinProjection += output[i] * sin;
        cosProjection += output[i] * cos;
        sinEnergy += sin * sin;
        cosEnergy += cos * cos;
        sinCos += sin * cos;
      }
      const determinant = sinEnergy * cosEnergy - sinCos * sinCos;
      const re = (sinProjection * cosEnergy - cosProjection * sinCos) / determinant;
      const im = (cosProjection * sinEnergy - sinProjection * sinCos) / determinant;
      measurements.push({ frequency, db: 20 * Math.log10(Math.max(1e-12, Math.hypot(re, im))) });
    }
    return measurements;
  });
  for (const item of production) {
    console.log(`PRODUCTION DECK: ${item.frequency.toFixed(1)} Hz summed response ${item.db.toFixed(3)} dB.`);
  }
  const worstProduction = production.reduce((a, b) => Math.abs(a.db) > Math.abs(b.db) ? a : b);
  assert.ok(Math.abs(worstProduction.db) <= 0.35,
    `Production deck graph summed response deviates by ${worstProduction.db.toFixed(3)} dB at ${worstProduction.frequency.toFixed(1)} Hz`);
  console.log(`PASS: rendered production deck graph crossover within ±0.35 dB (worst ${worstProduction.db.toFixed(3)} dB).`);
  
  // Direct positive/negative channel-EQ PCM response. The user EQ is placed
  // before the bass/high split (low) and after the transition-only filters
  // (mid/high), so it does not compete with technique automation.
  const channelEqResponse = await page.evaluate(async () => {
    const sampleRate = 48000;
    const crossoverHz = 150;
    const q = 20 * Math.log10(Math.SQRT1_2);
    async function render(frequency, band, gainDb) {
      const context = new OfflineAudioContext(1, sampleRate, sampleRate);
      const source = context.createOscillator();
      source.type = 'sine';
      source.frequency.value = frequency;
      const channelLow = context.createBiquadFilter();
      channelLow.type = 'lowshelf';
      channelLow.frequency.value = 200;
      channelLow.gain.value = band === 'low' ? gainDb : 0;
      const low = context.createBiquadFilter();
      low.type = 'lowshelf';
      low.frequency.value = 200;
      low.gain.value = 0;
      const body = context.createBiquadFilter();
      body.type = 'highpass'; body.frequency.value = crossoverHz; body.Q.value = q;
      const body2 = context.createBiquadFilter();
      body2.type = 'highpass'; body2.frequency.value = crossoverHz; body2.Q.value = q;
      const mid = context.createBiquadFilter();
      mid.type = 'peaking'; mid.frequency.value = 1000; mid.Q.value = 1; mid.gain.value = 0;
      const high = context.createBiquadFilter();
      high.type = 'highshelf'; high.frequency.value = 4600; high.gain.value = 0;
      const channelMid = context.createBiquadFilter();
      channelMid.type = 'peaking'; channelMid.frequency.value = 1000; channelMid.Q.value = 1;
      channelMid.gain.value = band === 'mid' ? gainDb : 0;
      const channelHigh = context.createBiquadFilter();
      channelHigh.type = 'highshelf'; channelHigh.frequency.value = 4600;
      channelHigh.gain.value = band === 'high' ? gainDb : 0;
      const vocal = context.createGain(); vocal.gain.value = 1;
      const crossover = context.createBiquadFilter();
      crossover.type = 'lowpass'; crossover.frequency.value = crossoverHz; crossover.Q.value = q;
      const bassLp = context.createBiquadFilter();
      bassLp.type = 'lowpass'; bassLp.frequency.value = crossoverHz; bassLp.Q.value = q;
      const bass = context.createGain(); bass.gain.value = 1;
      const filter = context.createBiquadFilter();
      filter.type = 'allpass'; filter.frequency.value = 1000; filter.Q.value = 0.9;
      source.connect(channelLow);
      channelLow.connect(low); low.connect(body); body.connect(body2); body2.connect(mid);
      mid.connect(high); high.connect(channelMid); channelMid.connect(channelHigh);
      channelHigh.connect(vocal); vocal.connect(filter);
      channelLow.connect(crossover); crossover.connect(bassLp); bassLp.connect(bass); bass.connect(filter);
      filter.connect(context.destination);
      source.start(0); source.stop(0.95);
      const rendered = await context.startRendering();
      const samples = rendered.getChannelData(0);
      const first = Math.floor(sampleRate * 0.2), last = Math.floor(sampleRate * 0.9);
      let sinProjection = 0, cosProjection = 0, sinEnergy = 0, cosEnergy = 0, sinCos = 0;
      for (let i = first; i < last; i++) {
        const phase = (2 * Math.PI * frequency * i) / sampleRate;
        const sin = Math.sin(phase), cos = Math.cos(phase);
        sinProjection += samples[i] * sin; cosProjection += samples[i] * cos;
        sinEnergy += sin * sin; cosEnergy += cos * cos; sinCos += sin * cos;
      }
      const determinant = sinEnergy * cosEnergy - sinCos * sinCos;
      const re = (sinProjection * cosEnergy - cosProjection * sinCos) / determinant;
      const im = (cosProjection * sinEnergy - sinProjection * sinCos) / determinant;
      return 20 * Math.log10(Math.max(1e-12, Math.hypot(re, im)));
    }
    const cases = [
      { band: 'low', frequency: 80 },
      { band: 'mid', frequency: 1000 },
      { band: 'high', frequency: 10000 },
    ];
    const result = [];
    for (const item of cases) {
      const neutralDb = await render(item.frequency, item.band, 0);
      const boostDb = await render(item.frequency, item.band, 6);
      const cutDb = await render(item.frequency, item.band, -12);
      result.push({ ...item, neutralDb, boostDeltaDb: boostDb - neutralDb, cutDeltaDb: cutDb - neutralDb });
    }
    return result;
  });
  for (const item of channelEqResponse) {
    console.log(`CHANNEL EQ ${item.band}: ${item.frequency} Hz neutral ${item.neutralDb.toFixed(3)} dB, +6 dB command → ${item.boostDeltaDb.toFixed(3)} dB, -12 dB command → ${item.cutDeltaDb.toFixed(3)} dB.`);
    assert.ok(Math.abs(item.neutralDb) < 0.35,
      `channel ${item.band} EQ neutral response remains within ±0.35 dB (${item.neutralDb.toFixed(3)} dB)`);
    assert.ok(Math.abs(item.boostDeltaDb - 6) < 0.45,
      `channel ${item.band} EQ renders +6 dB within ±0.45 dB (${item.boostDeltaDb.toFixed(3)} dB)`);
    assert.ok(Math.abs(item.cutDeltaDb + 12) < 0.45,
      `channel ${item.band} EQ renders -12 dB within ±0.45 dB (${item.cutDeltaDb.toFixed(3)} dB)`);
  }
  console.log('PASS: low/mid/high channel EQ neutral, boost and cut response rendered through the split production-equivalent deck graph.');




  const sweepSafety = await page.evaluate(async () => {
    const sampleRate = 48000;
    const durationSec = 1.8;
    async function render(type, fromHz, toHz) {
      const context = new OfflineAudioContext(1, Math.floor(sampleRate * durationSec), sampleRate);
      const buffer = context.createBuffer(1, Math.floor(sampleRate * durationSec), sampleRate);
      const samples = buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++) {
        const t = i / sampleRate;
        samples[i] = 0.3 * Math.sin(2 * Math.PI * 997 * t);
      }
      const source = context.createBufferSource();
      source.buffer = buffer;
      const filter = context.createBiquadFilter();
      filter.type = 'allpass';
      filter.frequency.value = 1000;
      filter.Q.value = 0.9;
      const dry = context.createGain();
      dry.gain.setValueAtTime(1, 0);
      dry.gain.linearRampToValueAtTime(0, 0.01);
      const branch = context.createBiquadFilter();
      branch.type = type;
      branch.frequency.setValueAtTime(fromHz, 0);
      branch.frequency.exponentialRampToValueAtTime(toHz, 1.5);
      branch.Q.value = 20 * Math.log10(Math.SQRT1_2);
      const wet = context.createGain();
      wet.gain.setValueAtTime(0, 0);
      wet.gain.linearRampToValueAtTime(1, 0.01);
      source.connect(filter);
      filter.connect(dry);
      filter.connect(branch);
      branch.connect(wet);
      dry.connect(context.destination);
      wet.connect(context.destination);
      source.start(0);
      const rendered = await context.startRendering();
      const output = rendered.getChannelData(0);
      let peak = 0;
      let maxStep = 0;
      let startEnergy = 0;
      let endEnergy = 0;
      const startFirst = Math.floor(sampleRate * 0.03);
      const startLast = Math.floor(sampleRate * 0.08);
      const endFirst = Math.floor(sampleRate * 1.55);
      const endLast = Math.floor(sampleRate * 1.7);
      for (let i = 1; i < output.length; i++) {
        peak = Math.max(peak, Math.abs(output[i]));
        if (i >= Math.floor(sampleRate * 0.005) && i <= Math.floor(sampleRate * 0.02)) {
          maxStep = Math.max(maxStep, Math.abs(output[i] - output[i - 1]));
        }
        if (i >= startFirst && i < startLast) startEnergy += output[i] * output[i];
        if (i >= endFirst && i < endLast) endEnergy += output[i] * output[i];
      }
      return {
        peak,
        maxStep,
        startRms: Math.sqrt(startEnergy / (startLast - startFirst)),
        endRms: Math.sqrt(endEnergy / (endLast - endFirst)),
      };
    }
    return {
      highpass: await render('highpass', 20, 8000),
      lowpass: await render('lowpass', 20000, 80),
    };
  });
  console.log(`SWEEP: HP peak ${sweepSafety.highpass.peak.toFixed(4)}, handoff step ${sweepSafety.highpass.maxStep.toFixed(4)}, RMS ${sweepSafety.highpass.startRms.toFixed(4)}→${sweepSafety.highpass.endRms.toFixed(4)}; LP peak ${sweepSafety.lowpass.peak.toFixed(4)}, handoff step ${sweepSafety.lowpass.maxStep.toFixed(4)}, RMS ${sweepSafety.lowpass.startRms.toFixed(4)}→${sweepSafety.lowpass.endRms.toFixed(4)}.`);
  assert.ok(sweepSafety.highpass.peak < 0.97 && sweepSafety.lowpass.peak < 0.97,
    'parallel sweep paths must remain below full scale');
  assert.ok(sweepSafety.highpass.maxStep < 0.12 && sweepSafety.lowpass.maxStep < 0.12,
    'dry-to-filtered sweep branch handoff must not create a discontinuous sample step');
  assert.ok(sweepSafety.highpass.endRms < sweepSafety.highpass.startRms * 0.5 &&
    sweepSafety.lowpass.endRms < sweepSafety.lowpass.startRms * 0.5,
    'high-pass and low-pass sweep automation must reach their intended attenuation endpoints');


  const bassSwapSafety = await page.evaluate(async () => {
    const sampleRate = 48000;
    const frameCount = sampleRate * 2;
    const context = new OfflineAudioContext(1, frameCount, sampleRate);
    const q = 20 * Math.log10(Math.SQRT1_2);
    function makeBassBuffer(phase) {
      const buffer = context.createBuffer(1, frameCount, sampleRate);
      const samples = buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++) {
        samples[i] = 0.4 * Math.sin((2 * Math.PI * 60 * i) / sampleRate + phase);
      }
      return buffer;
    }
    function addDeck(buffer, initialGain) {
      const source = context.createBufferSource();
      source.buffer = buffer;
      const lp1 = context.createBiquadFilter();
      const lp2 = context.createBiquadFilter();
      for (const node of [lp1, lp2]) {
        node.type = 'lowpass';
        node.frequency.value = 150;
        node.Q.value = q;
      }
      const gain = context.createGain();
      gain.gain.setValueAtTime(initialGain, 0);
      source.connect(lp1);
      lp1.connect(lp2);
      lp2.connect(gain);
      gain.connect(context.destination);
      source.start(0);
      return gain;
    }
    const outgoingBass = addDeck(makeBassBuffer(0), 1);
    const incomingBass = addDeck(makeBassBuffer(1.2), 0.005);
    const swapStart = 0.75;
    const swapAt = 1;
    outgoingBass.gain.setValueAtTime(1, swapStart);
    outgoingBass.gain.linearRampToValueAtTime(0.005, swapAt);
    incomingBass.gain.setValueAtTime(0.005, swapStart);
    incomingBass.gain.linearRampToValueAtTime(1, swapAt);
    const rendered = await context.startRendering();
    const output = rendered.getChannelData(0);
    function rms(startSec, endSec) {
      const first = Math.floor(startSec * sampleRate);
      const last = Math.floor(endSec * sampleRate);
      let energy = 0;
      for (let i = first; i < last; i++) energy += output[i] * output[i];
      return Math.sqrt(energy / (last - first));
    }
    let peak = 0;
    for (const sample of output) peak = Math.max(peak, Math.abs(sample));
    return {
      peak,
      beforeRms: rms(0.3, 0.6),
      crossRms: rms(0.8, 0.95),
      afterRms: rms(1.1, 1.4),
    };
  });
  console.log(`BASS SWAP: peak ${bassSwapSafety.peak.toFixed(4)}, RMS before/cross/after ${bassSwapSafety.beforeRms.toFixed(4)}/${bassSwapSafety.crossRms.toFixed(4)}/${bassSwapSafety.afterRms.toFixed(4)}.`);
  assert.ok(bassSwapSafety.peak < 0.55,
    'complementary bass gains must not create a doubled low-frequency peak during the swap');
  assert.ok(bassSwapSafety.crossRms > Math.min(bassSwapSafety.beforeRms, bassSwapSafety.afterRms) * 0.55 &&
    bassSwapSafety.crossRms < Math.max(bassSwapSafety.beforeRms, bassSwapSafety.afterRms) * 1.2,
    'bass swap must avoid both a near-silent gap and a sustained level surge');


  const integratedTransitionSafety = await page.evaluate(async ({ masterConfig, peakCurveData }) => {
    const sampleRate = 48000;
    const durationSec = 3.8;
    const sourceDurationSec = 2.2;
    const context = new OfflineAudioContext(1, Math.floor(sampleRate * durationSec), sampleRate);
    const q = 20 * Math.log10(Math.SQRT1_2);
    const output = context.createGain();
    output.gain.value = 1;
    const sources = [];
    function makeDeck(phase, bassInitial, sweepType, sweepFrom, sweepTo) {
      const buffer = context.createBuffer(1, Math.floor(sampleRate * sourceDurationSec), sampleRate);
      const samples = buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++) {
        const t = i / sampleRate;
        samples[i] = 0.22 * Math.sin(2 * Math.PI * 60 * t + phase) +
          0.22 * Math.sin(2 * Math.PI * 997 * t + phase * 0.7);
      }
      const source = context.createBufferSource();
      source.buffer = buffer;
      const low = context.createBiquadFilter();
      low.type = 'lowshelf';
      low.frequency.value = 200;
      low.gain.value = 0;
      const body = context.createBiquadFilter();
      const body2 = context.createBiquadFilter();
      for (const node of [body, body2]) {
        node.type = 'highpass';
        node.frequency.value = 150;
        node.Q.value = q;
      }
      const mid = context.createBiquadFilter();
      mid.type = 'peaking';
      mid.frequency.value = 1000;
      mid.Q.value = 1;
      mid.gain.value = 0;
      const high = context.createBiquadFilter();
      high.type = 'highshelf';
      high.frequency.value = 4600;
      high.gain.value = 0;
      const vocal = context.createGain();
      vocal.gain.value = 1;
      const crossover = context.createBiquadFilter();
      const bassLp = context.createBiquadFilter();
      for (const node of [crossover, bassLp]) {
        node.type = 'lowpass';
        node.frequency.value = 150;
        node.Q.value = q;
      }
      const bass = context.createGain();
      bass.gain.setValueAtTime(bassInitial, 0);
      const filter = context.createBiquadFilter();
      filter.type = 'allpass';
      filter.frequency.value = 1000;
      filter.Q.value = 0.9;
      const sweepDry = context.createGain();
      sweepDry.gain.value = 1;
      const sweepHigh = context.createBiquadFilter();
      sweepHigh.type = 'highpass';
      sweepHigh.frequency.value = 20;
      sweepHigh.Q.value = q;
      const sweepHighGain = context.createGain();
      sweepHighGain.gain.value = 0;
      const sweepLow = context.createBiquadFilter();
      sweepLow.type = 'lowpass';
      sweepLow.frequency.value = 20000;
      sweepLow.Q.value = q;
      const sweepLowGain = context.createGain();
      sweepLowGain.gain.value = 0;
      const deckGain = context.createGain();
      deckGain.gain.value = 1;
      source.connect(low);
      low.connect(body);
      body.connect(body2);
      body2.connect(mid);
      mid.connect(high);
      high.connect(vocal);
      vocal.connect(filter);
      source.connect(crossover);
      crossover.connect(bassLp);
      bassLp.connect(bass);
      bass.connect(filter);
      filter.connect(sweepDry);
      filter.connect(sweepHigh);
      sweepHigh.connect(sweepHighGain);
      filter.connect(sweepLow);
      sweepLow.connect(sweepLowGain);
      sweepDry.connect(deckGain);
      sweepHighGain.connect(deckGain);
      sweepLowGain.connect(deckGain);
      deckGain.connect(output);
      source.start(0);
      sources.push(source);
      const sweepStart = 0.6;
      const sweepEnd = 2.1;
      const selected = sweepType === 'highpass' ? sweepHighGain.gain : sweepLowGain.gain;
      const other = sweepType === 'highpass' ? sweepLowGain.gain : sweepHighGain.gain;
      const branch = sweepType === 'highpass' ? sweepHigh : sweepLow;
      branch.frequency.setValueAtTime(sweepFrom, sweepStart);
      branch.frequency.exponentialRampToValueAtTime(sweepTo, sweepEnd);
      sweepDry.gain.setValueAtTime(1, sweepStart);
      sweepDry.gain.linearRampToValueAtTime(0, sweepStart + 0.01);
      selected.setValueAtTime(0, sweepStart);
      selected.linearRampToValueAtTime(1, sweepStart + 0.01);
      other.setValueAtTime(0, sweepStart);
      return bass;
    }
    const bassA = makeDeck(0, 1, 'highpass', 20, 8000);
    const bassB = makeDeck(1.2, 0.005, 'lowpass', 20000, 80);
    const swapStart = 1;
    const swapAt = 1.25;
    bassA.gain.setValueAtTime(1, swapStart);
    bassA.gain.linearRampToValueAtTime(0.005, swapAt);
    bassB.gain.setValueAtTime(0.005, swapStart);
    bassB.gain.linearRampToValueAtTime(1, swapAt);
    const master = context.createDynamicsCompressor();
    master.threshold.value = masterConfig.compressorThresholdDb;
    master.knee.value = masterConfig.compressorKneeDb;
    master.ratio.value = masterConfig.compressorRatio;
    master.attack.value = masterConfig.compressorAttackSec;
    master.release.value = masterConfig.compressorReleaseSec;
    const peakGuard = context.createWaveShaper();
    peakGuard.curve = Float32Array.from(peakCurveData);
    peakGuard.oversample = masterConfig.peakGuardOversample;
    output.connect(master);
    master.connect(peakGuard);
    peakGuard.connect(context.destination);
    const rendered = await context.startRendering();
    const samples = rendered.getChannelData(0);
    // BS.1770 K-weighting coefficients at 48 kHz: stage 1 high shelf,
    // followed by the RLB high-pass. Each 400 ms window below is an
    // ungated short-term loudness comparison, not an integrated programme
    // LUFS measurement.
    const loudnessContext = new OfflineAudioContext(1, rendered.length, sampleRate);
    const loudnessSource = loudnessContext.createBufferSource();
    loudnessSource.buffer = rendered;
    const kShelf = loudnessContext.createIIRFilter(
      [1.53512485958697, -2.69169618940638, 1.19839281085285],
      [1, -1.69065929318241, 0.73248077421585]
    );
    const rlbHighpass = loudnessContext.createIIRFilter(
      [1, -2, 1],
      [1, -1.99004745483398, 0.99007225036621]
    );
    loudnessSource.connect(kShelf);
    kShelf.connect(rlbHighpass);
    rlbHighpass.connect(loudnessContext.destination);
    loudnessSource.start();
    const loudnessRendered = await loudnessContext.startRendering();
    const weighted = loudnessRendered.getChannelData(0);
    function loudnessWindow(startSec, endSec) {
      const first = Math.floor(startSec * sampleRate);
      const last = Math.floor(endSec * sampleRate);
      let energy = 0;
      for (let i = first; i < last; i++) energy += weighted[i] * weighted[i];
      const meanSquare = energy / Math.max(1, last - first);
      return -0.691 + 10 * Math.log10(Math.max(1e-12, meanSquare));
    }
    let peak = 0;
    let maxStep = 0;
    for (let i = 1; i < samples.length; i++) {
      peak = Math.max(peak, Math.abs(samples[i]));
      if (i >= sampleRate && i <= sampleRate * 1.4) {
        maxStep = Math.max(maxStep, Math.abs(samples[i] - samples[i - 1]));
      }
    }
    function rms(startSec, endSec) {
      const first = Math.floor(startSec * sampleRate);
      const last = Math.floor(endSec * sampleRate);
      let energy = 0;
      for (let i = first; i < last; i++) energy += samples[i] * samples[i];
      return Math.sqrt(energy / (last - first));
    }
    return {
      peak,
      maxStep,
      beforeRms: rms(0.3, 0.55),
      transitionRms: rms(1.05, 1.2),
      afterRms: rms(1.35, 1.6),
      beforeLkfs: loudnessWindow(0.3, 0.7),
      transitionLkfs: loudnessWindow(1.05, 1.45),
      afterLkfs: loudnessWindow(1.5, 1.9),
    };
  }, { masterConfig: MASTER_OUTPUT_CONFIG, peakCurveData: Array.from(buildMasterPeakGuardCurve()) });
  console.log(`INTEGRATED TRANSITION: peak ${integratedTransitionSafety.peak.toFixed(4)}, max step ${integratedTransitionSafety.maxStep.toFixed(4)}, RMS before/swap/after ${integratedTransitionSafety.beforeRms.toFixed(4)}/${integratedTransitionSafety.transitionRms.toFixed(4)}/${integratedTransitionSafety.afterRms.toFixed(4)}.`);
  console.log(`K-WEIGHTED 400ms WINDOWS (ungated): before/swap/after ${integratedTransitionSafety.beforeLkfs.toFixed(2)}/${integratedTransitionSafety.transitionLkfs.toFixed(2)}/${integratedTransitionSafety.afterLkfs.toFixed(2)} LKFS.`);
  assert.ok([integratedTransitionSafety.beforeLkfs, integratedTransitionSafety.transitionLkfs, integratedTransitionSafety.afterLkfs].every(Number.isFinite),
    'K-weighted transition loudness windows must be finite');
  assert.ok(Math.abs(integratedTransitionSafety.transitionLkfs - integratedTransitionSafety.beforeLkfs) <= 3,
    `K-weighted 400 ms bass-swap loudness must remain within ±3 LU of the pre-swap window (before ${integratedTransitionSafety.beforeLkfs.toFixed(2)} LKFS, swap ${integratedTransitionSafety.transitionLkfs.toFixed(2)} LKFS)`);
  assert.ok(integratedTransitionSafety.peak < 0.97,
    'integrated dual-deck crossover/sweep/bass-swap transition must remain below full scale');
  assert.ok(integratedTransitionSafety.maxStep < 0.3,
    'integrated dual-deck transition must not create an extreme sample discontinuity at bass-swap timing');
  assert.ok(integratedTransitionSafety.transitionRms > integratedTransitionSafety.beforeRms * 0.15 &&
    integratedTransitionSafety.transitionRms < integratedTransitionSafety.beforeRms * 2,
    'integrated transition must avoid a near-silent gap or runaway loudness during the combined handoff');

  const chopperModulation = resolveChopperModulation(0.5);
  assert.ok(chopperModulation, 'chopper modulation must resolve for a valid 120 BPM beat');
  const chopperRender = await page.evaluate(async (modulation) => {
    const sampleRate = 48000;
    const context = new OfflineAudioContext(1, Math.floor(sampleRate * 0.75), sampleRate);
    const source = context.createOscillator();
    source.frequency.value = 440;
    const sourceLevel = context.createGain();
    sourceLevel.gain.value = 0.5;
    const gate = context.createGain();
    gate.gain.value = 0;
    const lfo = context.createOscillator();
    lfo.type = 'square';
    lfo.frequency.value = modulation.frequencyHz;
    const depth = context.createGain();
    depth.gain.value = modulation.depth;
    const offset = context.createConstantSource();
    offset.offset.value = modulation.offset;
    source.connect(sourceLevel);
    sourceLevel.connect(gate);
    gate.connect(context.destination);
    lfo.connect(depth);
    depth.connect(gate.gain);
    offset.connect(gate.gain);
    source.start(0);
    source.stop(0.75);
    lfo.start(0);
    offset.start(0);
    // Mirror the production six-millisecond release and hand back to unity
    // after both control sources stop.
    depth.gain.setValueAtTime(modulation.depth, 0.5);
    depth.gain.linearRampToValueAtTime(0, 0.506);
    offset.offset.setValueAtTime(modulation.offset, 0.5);
    offset.offset.linearRampToValueAtTime(1, 0.506);
    lfo.stop(0.507);
    offset.stop(0.507);
    gate.gain.setValueAtTime(1, 0.507);
    const rendered = await context.startRendering();
    const samples = rendered.getChannelData(0);
    function rms(startSec, endSec) {
      const first = Math.floor(startSec * sampleRate);
      const last = Math.floor(endSec * sampleRate);
      let energy = 0;
      for (let i = first; i < last; i++) energy += samples[i] * samples[i];
      return Math.sqrt(energy / (last - first));
    }
    return {
      windows: [rms(0.03, 0.09), rms(0.155, 0.215), rms(0.28, 0.34), rms(0.405, 0.465)],
      releaseRms: rms(0.56, 0.70),
    };
  }, chopperModulation);
  const chopperHigh = Math.max(...chopperRender.windows);
  const chopperLow = Math.min(...chopperRender.windows);
  assert.ok(chopperHigh > chopperLow * 6,
    `audio-clock chopper must produce a clear open/closed gate (windows ${chopperRender.windows.map((v) => v.toFixed(4)).join('/')})`);
  assert.ok(Math.abs(chopperRender.windows[0] - chopperRender.windows[2]) < chopperHigh * 0.08 &&
    Math.abs(chopperRender.windows[1] - chopperRender.windows[3]) < chopperHigh * 0.08,
    'audio-clock chopper gate must repeat at the requested tempo without wall-clock scheduling drift');
  assert.ok(Math.abs(chopperRender.releaseRms - chopperHigh) < chopperHigh * 0.1,
    `chopper release must restore unity smoothly (open ${chopperHigh.toFixed(4)}, released ${chopperRender.releaseRms.toFixed(4)})`);
  console.log(`CHOPPER RENDER: four 1/16 windows RMS ${chopperRender.windows.map((v) => v.toFixed(4)).join('/')}; open/closed ratio ${(chopperHigh / chopperLow).toFixed(1)}x; release RMS ${chopperRender.releaseRms.toFixed(4)}.`);

  const rollSchedule = buildLoopRollSchedule(8, 0.5, 4);
  assert.ok(rollSchedule.length > 0, 'loop-roll diagnostic schedule must be valid');
  const rollCycleConfigs = rollSchedule.map((stage, stageIndex) => {
    const loopLengthSec = stage.beats * 0.5;
    const cycles = [];
    let cycleStart = stage.startOffsetSec;
    while (cycleStart < stage.endOffsetSec - 1e-6) {
      const cycleEnd = Math.min(stage.endOffsetSec, cycleStart + loopLengthSec);
      const config = buildLoopRollCycleEnvelope({
        fromSec: 1, rate: 1, cycleStart, cycleEnd,
        t0: stage.startOffsetSec, t1: stage.endOffsetSec,
        allowPreviousCycleOverlap: stageIndex > 0 && Math.abs(cycleStart - stage.startOffsetSec) < 1e-6,
        allowFollowingCycleOverlap: stageIndex < rollSchedule.length - 1 &&
          Math.abs(cycleEnd - stage.endOffsetSec) < 1e-6,
      });
      assert.ok(config, 'shared production helper must produce every repeated-cycle envelope');
      cycles.push(config);
      cycleStart = cycleEnd;
    }
    return cycles;
  });
  const loopRoll = await page.evaluate(async ({ schedule, cycleConfigs }) => {
    const sampleRate = 48000;
    const frameCount = sampleRate * 9;
    const beatSec = 0.5;
    const cue = 1;
    const bufferLengthSec = 8;
    function makeBuffer(context) {
      const buffer = context.createBuffer(1, sampleRate * bufferLengthSec, sampleRate);
      const samples = buffer.getChannelData(0);
      // Deterministic, transient-rich material with deliberately non-periodic
      // loop endpoints to expose hard wrap discontinuities.
      for (let i = 0; i < samples.length; i++) {
        const t = i / sampleRate;
        const pulse = (i % 12000) < 80 ? 0.22 * Math.exp(-((i % 12000) / 22)) : 0;
        samples[i] = 0.18 * Math.sin(2 * Math.PI * 73 * t) +
          0.12 * Math.sin(2 * Math.PI * 311 * t) +
          0.08 * Math.sin(2 * Math.PI * 1600 * t) + pulse;
      }
      return buffer;
    }
    async function render(useCrossfade) {
      const context = new OfflineAudioContext(1, frameCount, sampleRate);
      const buffer = makeBuffer(context);
      const boundaries = [];
      for (let stageIndex = 0; stageIndex < schedule.length; stageIndex++) {
        const stage = schedule[stageIndex];
        const loopLengthSec = stage.beats * beatSec;
        if (!useCrossfade) {
          const source = context.createBufferSource();
          source.buffer = buffer;
          source.loop = true;
          source.loopStart = cue;
          source.loopEnd = cue + loopLengthSec;
          source.playbackRate.value = 1;
          source.connect(context.destination);
          source.start(stage.startOffsetSec, cue);
          source.stop(stage.endOffsetSec);
          for (let at = stage.startOffsetSec + loopLengthSec;
            at <= stage.endOffsetSec + 1e-9; at += loopLengthSec) {
            if (at < stage.endOffsetSec - 1e-6 || stageIndex < schedule.length - 1) boundaries.push(at);
          }
          continue;
        }
        for (const config of cycleConfigs[stageIndex]) {
          const source = context.createBufferSource();
          source.buffer = buffer;
          const envelope = context.createGain();
          envelope.gain.setValueAtTime(0, config.sourceStart);
          envelope.gain.setValueCurveAtTime(
            Float32Array.from(config.hasPreviousCycle ? config.handoffFadeInCurve : config.fadeInCurve),
            config.sourceStart,
            config.fadeInDuration
          );
          envelope.gain.setValueCurveAtTime(
            Float32Array.from(config.fadeOutCurve), config.fadeOutStart, config.fadeOutDuration
          );
          source.connect(envelope);
          envelope.connect(context.destination);
          source.start(config.sourceStart, config.sourceOffset, config.sourceDurationSec);
          source.stop(config.sourceStart + config.sourceDurationSec / config.rate);
          if (config.hasFollowingCycle) boundaries.push(config.cycleEnd ?? (config.sourceStart + config.sourceDurationSec / config.rate));
        }
      }
      const rendered = await context.startRendering();
      const output = rendered.getChannelData(0);
      const jumps = boundaries.map((at) => {
        const frame = Math.min(output.length - 1, Math.max(1, Math.round(at * sampleRate)));
        return Math.abs(output[frame] - output[frame - 1]);
      });
      const windowRms = (center, halfWindowSec) => {
        const first = Math.max(0, Math.floor((center - halfWindowSec) * sampleRate));
        const last = Math.min(output.length, Math.ceil((center + halfWindowSec) * sampleRate));
        let energy = 0;
        for (let i = first; i < last; i++) energy += output[i] * output[i];
        return Math.sqrt(energy / Math.max(1, last - first));
      };
      const boundaryRms = boundaries.map((at) => windowRms(at, 0.004));
      const steadyWindows = [];
      for (let at = 0.05; at < output.length / sampleRate - 0.05; at += 0.025) {
        if (boundaries.some((boundary) => Math.abs(boundary - at) < 0.02)) continue;
        steadyWindows.push(windowRms(at, 0.004));
      }
      steadyWindows.sort((a, b) => a - b);
      const steadyMedianRms = steadyWindows[Math.floor(steadyWindows.length / 2)] ?? 0;
      return {
        boundaryCount: jumps.length,
        maxBoundaryJump: Math.max(0, ...jumps),
        minBoundaryRms: Math.min(...boundaryRms),
        steadyMedianRms,
        rms: Math.sqrt(output.reduce((sum, value) => sum + value * value, 0) / output.length),
      };
    }
    return { hardWrap: await render(false), crossfaded: await render(true) };
  }, { schedule: rollSchedule, cycleConfigs: rollCycleConfigs });
  console.log(`LOOP ROLL BASELINE: ${loopRoll.hardWrap.boundaryCount} boundaries; max sample jump ${loopRoll.hardWrap.maxBoundaryJump.toFixed(4)}.`);
  assert.ok(loopRoll.crossfaded.boundaryCount >= 20,
    'shared production envelope render must measure repeated-cycle and stage-boundary handoffs');
  console.log(`LOOP ROLL CROSSFADE: ${loopRoll.crossfaded.boundaryCount} boundaries; max sample jump ${loopRoll.crossfaded.maxBoundaryJump.toFixed(4)}; min 8ms boundary-window RMS ${loopRoll.crossfaded.minBoundaryRms.toFixed(4)} vs steady median ${loopRoll.crossfaded.steadyMedianRms.toFixed(4)}; RMS ${loopRoll.crossfaded.rms.toFixed(4)}.`);
  assert.ok(loopRoll.crossfaded.minBoundaryRms > loopRoll.crossfaded.steadyMedianRms * 0.35,
    'loop-roll crossfade must not create a near-silent dip around any measured boundary');
  assert.ok(loopRoll.crossfaded.maxBoundaryJump < loopRoll.hardWrap.maxBoundaryJump * 0.5,
    'equal-power one-shot crossfades must reduce worst loop-boundary sample discontinuity by at least 50%.');




  const initialEnvelope = buildLoopRollCycleEnvelope({
    fromSec: 1, rate: 1, cycleStart: 1.5, cycleEnd: 3.5,
    t0: 1.5, t1: 3.5, allowHandoffOverlap: true,
  });
  assert.ok(initialEnvelope, 'shared production loop-roll envelope must be valid for the handoff fixture');
  const loopRollInitialHandoff = await page.evaluate(async (config) => {
    const sampleRate = 48000;
    const context = new OfflineAudioContext(1, sampleRate * 10, sampleRate);
    const buffer = context.createBuffer(1, sampleRate * 8, sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) {
      const t = i / sampleRate;
      samples[i] = 0.18 * Math.sin(2 * Math.PI * 73 * t) +
        0.12 * Math.sin(2 * Math.PI * 311 * t) +
        0.08 * Math.sin(2 * Math.PI * 1600 * t) +
        ((i % 12000) < 80 ? 0.22 * Math.exp(-((i % 12000) / 22)) : 0);
    }
    const rollStart = 1.5;
    const cue = 1;
    const original = context.createBufferSource();
    original.buffer = buffer;
    original.connect(context.destination);
    original.start(0, 2.5);
    original.stop(rollStart);
    const firstSource = context.createBufferSource();
    firstSource.buffer = buffer;
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0, config.sourceStart);
    envelope.gain.setValueCurveAtTime(
      Float32Array.from(config.handoffFadeInCurve), config.sourceStart, config.fadeInDuration
    );
    firstSource.connect(envelope);
    envelope.connect(context.destination);
    firstSource.start(config.sourceStart, config.sourceOffset, config.sourceDurationSec);
    firstSource.stop(config.sourceStart + config.sourceDurationSec / config.rate);
    const rendered = await context.startRendering();
    const output = rendered.getChannelData(0);
    const rms = (center, half) => {
      const start = Math.max(0, Math.floor((center - half) * sampleRate));
      const end = Math.min(output.length, Math.ceil((center + half) * sampleRate));
      let sum = 0;
      for (let i = start; i < end; i++) sum += output[i] * output[i];
      return Math.sqrt(sum / Math.max(1, end - start));
    };
    const frame = Math.round(rollStart * sampleRate);
    const boundaryStart = Math.max(0, frame - Math.floor(0.004 * sampleRate));
    const boundaryEnd = Math.min(output.length, frame + Math.ceil(0.004 * sampleRate));
    let boundaryPeak = 0;
    for (let i = boundaryStart; i < boundaryEnd; i++) {
      boundaryPeak = Math.max(boundaryPeak, Math.abs(output[i]));
    }
    return {
      boundaryJump: Math.abs(output[frame] - output[frame - 1]),
      boundaryPeak,
      boundaryRms: rms(rollStart, 0.004),
      preRms: rms(rollStart - 0.02, 0.004),
      postRms: rms(rollStart + 0.02, 0.004),
    };
  }, initialEnvelope);
  console.log(`LOOP ROLL INITIAL HANDOFF: jump ${loopRollInitialHandoff.boundaryJump.toFixed(4)}; peak ${loopRollInitialHandoff.boundaryPeak.toFixed(4)}; 8ms RMS around handoff ${loopRollInitialHandoff.boundaryRms.toFixed(4)}; pre/post ${loopRollInitialHandoff.preRms.toFixed(4)}/${loopRollInitialHandoff.postRms.toFixed(4)}.`);
  assert.ok(
    Number.isFinite(loopRollInitialHandoff.boundaryJump) &&
    Number.isFinite(loopRollInitialHandoff.boundaryPeak) &&
    Number.isFinite(loopRollInitialHandoff.boundaryRms) &&
    Number.isFinite(loopRollInitialHandoff.preRms) &&
    Number.isFinite(loopRollInitialHandoff.postRms),
    'initial loop-roll handoff measurements must be finite'
  );
  assert.ok(loopRollInitialHandoff.boundaryJump < 0.15,
    `initial loop-roll handoff sample discontinuity must remain below the synthetic-fixture regression ceiling (jump ${loopRollInitialHandoff.boundaryJump.toFixed(4)})`);
  assert.ok(loopRollInitialHandoff.boundaryPeak < 0.95,
    `initial loop-roll handoff must not create a near-clipping transient (peak ${loopRollInitialHandoff.boundaryPeak.toFixed(4)})`);
  assert.ok(loopRollInitialHandoff.boundaryRms >
    Math.max(loopRollInitialHandoff.preRms, loopRollInitialHandoff.postRms) * 0.2,
    'initial loop-roll handoff must not create a near-silent 8 ms boundary window');

  // Ordinary deck-loop diagnostic: the production transport uses native
  // AudioBufferSourceNode.loopStart/loopEnd. Unlike Loop Roll, this is one
  // persistent source, so measure its repeated wrap boundaries directly.
  // This records the native primitive's behaviour; it does not yet assert a
  // click-free acceptance threshold or claim a physical-device result.
  const ordinaryDeckLoop = await page.evaluate(async () => {
    const sampleRate = 48000;
    const bpm = 124;
    const beatSec = 60 / bpm;
    const loopStart = 0.25;
    const loopEnd = loopStart + 4 * beatSec;
    const loopLengthSec = loopEnd - loopStart;

    function makeBuffer(context) {
      const buffer = context.createBuffer(2, sampleRate * 8, sampleRate);
      for (let channel = 0; channel < 2; channel++) {
        const samples = buffer.getChannelData(channel);
        const phase = channel * 0.37;
        for (let i = 0; i < samples.length; i++) {
          const t = i / sampleRate;
          samples[i] =
            0.24 * Math.sin(2 * Math.PI * 60 * t + phase) +
            0.11 * Math.sin(2 * Math.PI * 1024 * t + phase * 0.7) +
            0.06 * Math.sin(2 * Math.PI * 3100 * t + phase * 1.3);
        }
      }
      return buffer;
    }

    function measure(rendered, boundaryTimes) {
      const channels = Array.from({ length: rendered.numberOfChannels }, (_, channel) =>
        rendered.getChannelData(channel));
      const boundaries = boundaryTimes.map((time) => Math.round(time * sampleRate));
      const result = channels.map((samples) => {
        const jumps = boundaries.map((frame) =>
          Math.abs(samples[Math.min(samples.length - 1, frame)] - samples[Math.max(0, frame - 1)]));
        const excludedRanges = boundaries
          .map((frame) => [Math.max(1, frame - 64), Math.min(samples.length - 1, frame + 64)])
          .sort((a, b) => a[0] - b[0]);
        const localSteps = [];
        let peak = 0;
        let rangeIndex = 0;
        for (let i = 1; i < samples.length; i++) {
          peak = Math.max(peak, Math.abs(samples[i]));
          while (rangeIndex < excludedRanges.length && i > excludedRanges[rangeIndex][1]) rangeIndex += 1;
          const activeRange = excludedRanges[rangeIndex];
          const nearBoundary = activeRange && i >= activeRange[0] && i <= activeRange[1];
          if (!nearBoundary) localSteps.push(Math.abs(samples[i] - samples[i - 1]));
        }
        localSteps.sort((a, b) => a - b);
        const atQuantile = (q) => localSteps[Math.min(localSteps.length - 1,
          Math.floor((localSteps.length - 1) * q))] ?? 0;
        const boundaryRms = boundaries.map((frame) => {
          const first = Math.max(0, frame - 192);
          const last = Math.min(samples.length, frame + 192);
          let energy = 0;
          for (let i = first; i < last; i++) energy += samples[i] * samples[i];
          return Math.sqrt(energy / Math.max(1, last - first));
        });
        return {
          boundaryJumps: jumps,
          maxBoundaryJump: Math.max(0, ...jumps),
          p99LocalStep: atQuantile(0.99),
          p999LocalStep: atQuantile(0.999),
          peak,
          minBoundaryRms: Math.min(...boundaryRms),
          meanBoundaryRms: boundaryRms.reduce((sum, value) => sum + value, 0) / Math.max(1, boundaryRms.length),
        };
      });
      return { boundaryFrames: boundaries, channels: result };
    }

    // Mirror createDeckState()'s neutral production deck graph. For
    // low/high-pass BiquadFilterNodes, Web Audio interprets Q in dB; -3.0103 dB
    // is the Butterworth Q equivalent (1/sqrt(2)).
    function connectProductionDeckGraph(context) {
      const flatQ = 20 * Math.log10(Math.SQRT1_2);
      const low = context.createBiquadFilter();
      low.type = 'lowshelf';
      low.frequency.value = 200;
      low.gain.value = 0;
      const body = context.createBiquadFilter();
      body.type = 'highpass';
      body.frequency.value = 150;
      body.Q.value = flatQ;
      const body2 = context.createBiquadFilter();
      body2.type = 'highpass';
      body2.frequency.value = 150;
      body2.Q.value = flatQ;
      const mid = context.createBiquadFilter();
      mid.type = 'peaking';
      mid.frequency.value = 1000;
      mid.Q.value = 1;
      mid.gain.value = 0;
      const high = context.createBiquadFilter();
      high.type = 'highshelf';
      high.frequency.value = 4600;
      high.gain.value = 0;
      const vocal = context.createGain();
      vocal.gain.value = 1;
      const crossover = context.createBiquadFilter();
      crossover.type = 'lowpass';
      crossover.frequency.value = 150;
      crossover.Q.value = flatQ;
      const bassLp = context.createBiquadFilter();
      bassLp.type = 'lowpass';
      bassLp.frequency.value = 150;
      bassLp.Q.value = flatQ;
      const bass = context.createGain();
      bass.gain.value = 1;
      const filter = context.createBiquadFilter();
      filter.type = 'allpass';
      filter.frequency.value = 1000;
      filter.Q.value = 0.9;
      const deckGain = context.createGain();
      deckGain.gain.value = 1;
      const crossfaderGain = context.createGain();
      crossfaderGain.gain.value = 1;
      const chopperGate = context.createGain();
      chopperGate.gain.value = 1;

      low.connect(body);
      body.connect(body2);
      body2.connect(mid);
      mid.connect(high);
      high.connect(vocal);
      vocal.connect(filter);
      crossover.connect(bassLp);
      bassLp.connect(bass);
      bass.connect(filter);
      filter.connect(deckGain);
      deckGain.connect(crossfaderGain);
      crossfaderGain.connect(chopperGate);
      chopperGate.connect(context.destination);
      return (source) => {
        source.connect(low);
        source.connect(crossover);
      };
    }

    async function renderConstantRate(rate, productionGraph = false) {
      const boundaryTimes = [1, 2, 3].map((n) => n * loopLengthSec / rate);
      const durationSec = boundaryTimes[2] + 0.2;
      const context = new OfflineAudioContext(2, Math.ceil(durationSec * sampleRate), sampleRate);
      const source = context.createBufferSource();
      source.buffer = makeBuffer(context);
      source.loop = true;
      source.loopStart = loopStart;
      source.loopEnd = loopEnd;
      source.playbackRate.value = rate;
      if (productionGraph) connectProductionDeckGraph(context)(source);
      else source.connect(context.destination);
      source.start(0, loopStart);
      source.stop(durationSec);
      return measure(await context.startRendering(), boundaryTimes);
    }

    async function renderRateChange(productionGraph = false) {
      const changeAt = loopLengthSec * 0.5;
      const firstWrap = changeAt + (loopLengthSec - changeAt) / 1.25;
      const boundaryTimes = [firstWrap, firstWrap + loopLengthSec / 1.25,
        firstWrap + 2 * loopLengthSec / 1.25];
      const durationSec = boundaryTimes[2] + 0.2;
      const context = new OfflineAudioContext(2, Math.ceil(durationSec * sampleRate), sampleRate);
      const source = context.createBufferSource();
      source.buffer = makeBuffer(context);
      source.loop = true;
      source.loopStart = loopStart;
      source.loopEnd = loopEnd;
      source.playbackRate.setValueAtTime(1, 0);
      source.playbackRate.setValueAtTime(1.25, changeAt);
      if (productionGraph) connectProductionDeckGraph(context)(source);
      else source.connect(context.destination);
      source.start(0, loopStart);
      source.stop(durationSec);
      return measure(await context.startRendering(), boundaryTimes);
    }

    async function renderLoopRelease(productionGraph = false) {
      const releaseAt = loopLengthSec * 1.35;
      const resumedOffset = loopStart + (releaseAt % loopLengthSec);
      const durationSec = releaseAt + 0.75;
      const context = new OfflineAudioContext(2, Math.ceil(durationSec * sampleRate), sampleRate);
      const buffer = makeBuffer(context);
      const connectSource = productionGraph
        ? connectProductionDeckGraph(context)
        : (source) => source.connect(context.destination);
      const loopSource = context.createBufferSource();
      loopSource.buffer = buffer;
      loopSource.loop = true;
      loopSource.loopStart = loopStart;
      loopSource.loopEnd = loopEnd;
      connectSource(loopSource);
      loopSource.start(0, loopStart);
      loopSource.stop(releaseAt);
      const resumedSource = context.createBufferSource();
      resumedSource.buffer = buffer;
      connectSource(resumedSource);
      resumedSource.start(releaseAt, resumedOffset);
      resumedSource.stop(durationSec);
      return measure(await context.startRendering(), [releaseAt]);
    }

    async function renderLoopCalibration(calibrationLoopLengthSec, productionGraph = true) {
      // Safe: 2.000 s contains an integer number of cycles at 60, 1024 and
      // 3100 Hz. Unsafe: 1.995 s deliberately cuts those cycles at different
      // phases, creating a known discontinuity at each native loop wrap.
      const calibrationLoopStart = 0.25;
      const calibrationLoopEnd = calibrationLoopStart + calibrationLoopLengthSec;
      const boundaryTimes = [1, 2, 3].map((n) => n * calibrationLoopLengthSec);
      const durationSec = boundaryTimes[2] + 0.2;
      const context = new OfflineAudioContext(2, Math.ceil(durationSec * sampleRate), sampleRate);
      const source = context.createBufferSource();
      source.buffer = makeBuffer(context);
      source.loop = true;
      source.loopStart = calibrationLoopStart;
      source.loopEnd = calibrationLoopEnd;
      if (productionGraph) connectProductionDeckGraph(context)(source);
      else source.connect(context.destination);
      source.start(0, calibrationLoopStart);
      source.stop(durationSec);
      return measure(await context.startRendering(), boundaryTimes);
    }

    return {
      loopStart, loopEnd, loopLengthSec, bpm,
      rate1x: await renderConstantRate(1),
      rate1_25x: await renderConstantRate(1.25),
      rateChange1xTo1_25x: await renderRateChange(),
      loopRelease: await renderLoopRelease(),
      productionGraph: {
        rate1x: await renderConstantRate(1, true),
        rate1_25x: await renderConstantRate(1.25, true),
        rateChange1xTo1_25x: await renderRateChange(true),
        loopRelease: await renderLoopRelease(true),
      },
      seamCalibration: {
        safePeriodic: await renderLoopCalibration(2.0, true),
        unsafePhaseMismatch: await renderLoopCalibration(1.995, true),
      },
    };
  });
  const describeLoop = (label, measurement) => {
    const [left, right] = measurement.channels;
    console.log(`ORDINARY DECK LOOP ${label}: L/R max boundary jump ${left.maxBoundaryJump.toFixed(4)}/${right.maxBoundaryJump.toFixed(4)}; p99 local step ${left.p99LocalStep.toFixed(4)}/${right.p99LocalStep.toFixed(4)}; min boundary RMS ${left.minBoundaryRms.toFixed(4)}/${right.minBoundaryRms.toFixed(4)}; peak ${left.peak.toFixed(4)}/${right.peak.toFixed(4)}.`);
    assert.ok(measurement.boundaryFrames.length > 0 && measurement.channels.length === 2,
      `ordinary deck loop ${label} must return stereo boundary measurements`);
    for (const channel of measurement.channels) {
      assert.ok(Number.isFinite(channel.maxBoundaryJump) && Number.isFinite(channel.minBoundaryRms) &&
        Number.isFinite(channel.peak), `ordinary deck loop ${label} measurements must be finite`);
    }
  };
  describeLoop('1x repeated wraps', ordinaryDeckLoop.rate1x);
  describeLoop('1.25x repeated wraps', ordinaryDeckLoop.rate1_25x);
  describeLoop('1x→1.25x rate change', ordinaryDeckLoop.rateChange1xTo1_25x);
  describeLoop('release/source replacement', ordinaryDeckLoop.loopRelease);
  describeLoop('production deck graph 1x repeated wraps', ordinaryDeckLoop.productionGraph.rate1x);
  describeLoop('production deck graph 1.25x repeated wraps', ordinaryDeckLoop.productionGraph.rate1_25x);
  describeLoop('production deck graph 1x→1.25x rate change', ordinaryDeckLoop.productionGraph.rateChange1xTo1_25x);
  describeLoop('production deck graph release/source replacement', ordinaryDeckLoop.productionGraph.loopRelease);
  describeLoop('production deck graph safe periodic calibration', ordinaryDeckLoop.seamCalibration.safePeriodic);
  describeLoop('production deck graph unsafe phase-mismatch calibration', ordinaryDeckLoop.seamCalibration.unsafePhaseMismatch);
  for (const [channelIndex, channelLabel] of [[0, 'L'], [1, 'R']]) {
    const safe = ordinaryDeckLoop.seamCalibration.safePeriodic.channels[channelIndex];
    const unsafe = ordinaryDeckLoop.seamCalibration.unsafePhaseMismatch.channels[channelIndex];
    assert.ok(safe.maxBoundaryJump <= safe.p99LocalStep * 1.5,
      `safe periodic loop boundary is within 1.5× the local p99 step on ${channelLabel} (jump=${safe.maxBoundaryJump.toFixed(5)}, p99=${safe.p99LocalStep.toFixed(5)})`);
    assert.ok(unsafe.maxBoundaryJump >= unsafe.p99LocalStep * 3,
      `unsafe phase-mismatched loop boundary is at least 3× the local p99 step on ${channelLabel} (jump=${unsafe.maxBoundaryJump.toFixed(5)}, p99=${unsafe.p99LocalStep.toFixed(5)})`);
    assert.ok(unsafe.maxBoundaryJump >= safe.maxBoundaryJump * 4,
      `seam detector separates unsafe from safe loop fixture on ${channelLabel} (safe=${safe.maxBoundaryJump.toFixed(5)}, unsafe=${unsafe.maxBoundaryJump.toFixed(5)})`);
  }
  console.log(`PASS: safe/unsafe ordinary-loop seam calibration discriminates periodic from phase-mismatched boundaries at BPM ${ordinaryDeckLoop.bpm}.`);

  const loopAbortSafety = await page.evaluate(async () => {
    const sampleRate = 48000;
    const durationSec = 3;
    const context = new OfflineAudioContext(1, sampleRate * durationSec, sampleRate);
    const buffer = context.createBuffer(1, sampleRate * durationSec, sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) {
      samples[i] = 0.2 * Math.sin((2 * Math.PI * 220 * i) / sampleRate);
    }
    // Abort-before-handoff simulation: a later stop() replaces the scheduled
    // early stop while the AudioBufferSourceNode is still alive.
    const original = context.createBufferSource();
    original.buffer = buffer;
    original.connect(context.destination);
    original.start(0, 0);
    original.stop(0.5);
    original.stop(3);
    // Abort-after-handoff simulation: restart from the position reached by
    // the currently active loop source, not from its original cue.
    const loop = context.createBufferSource();
    loop.buffer = buffer;
    loop.connect(context.destination);
    loop.start(1, 0.5);
    loop.stop(2);
    const resumed = context.createBufferSource();
    resumed.buffer = buffer;
    resumed.connect(context.destination);
    resumed.start(2, 1.5);
    resumed.stop(2.5);
    const rendered = await context.startRendering();
    const output = rendered.getChannelData(0);
    function rms(startSec, endSec) {
      const first = Math.floor(startSec * sampleRate);
      const last = Math.floor(endSec * sampleRate);
      let energy = 0;
      for (let i = first; i < last; i++) energy += output[i] * output[i];
      return Math.sqrt(energy / Math.max(1, last - first));
    }
    return {
      beforeHandoffRms: rms(1.0, 1.5),
      afterHandoffRms: rms(2.05, 2.45),
    };
  });
  console.log(`LOOP ABORT: before-handoff resumed RMS ${loopAbortSafety.beforeHandoffRms.toFixed(4)}; after-handoff resumed RMS ${loopAbortSafety.afterHandoffRms.toFixed(4)}.`);
  assert.ok(loopAbortSafety.beforeHandoffRms > 0.1,
    'rescheduling a pending original-source stop must keep outgoing audio alive after abort-before-handoff');
  assert.ok(loopAbortSafety.afterHandoffRms > 0.1,
    'resuming from the active loop source offset must keep outgoing audio alive after abort-after-handoff');

  const masterPeakGuardCurve = Array.from(buildMasterPeakGuardCurve());
  const masterSafety = await page.evaluate(async ({ peakCurveData, masterConfig }) => {
    async function renderMaster(sampleRate) {
      const durationSec = 5;
      const sourceDurationSec = 2;
      const frameCount = sampleRate * durationSec;
      const sourceFrames = sampleRate * sourceDurationSec;
      const context = new OfflineAudioContext(2, frameCount, sampleRate);
      const buffer = context.createBuffer(2, sourceFrames, sampleRate);
      for (let channel = 0; channel < 2; channel++) {
        const samples = buffer.getChannelData(channel);
        for (let i = 0; i < samples.length; i++) {
          const t = i / sampleRate;
          const pulsePhase = i % Math.floor(sampleRate * 0.25);
          const pulse = pulsePhase < Math.max(1, Math.floor(sampleRate * 0.0005))
            ? 0.45 * Math.exp(-pulsePhase / Math.max(1, sampleRate * 0.00012))
            : 0;
          samples[i] = 0.95 * Math.sin(2 * Math.PI * 997 * t + channel * 0.03) + pulse;
        }
      }
      const liveFilter = context.createBiquadFilter();
      liveFilter.type = 'allpass';
      liveFilter.frequency.value = 1000;
      liveFilter.Q.value = 0.7;
      // Match the production tempo-synced feedback delay bus.
      const delayNode = context.createDelay(2.0);
      delayNode.delayTime.value = 0.375;
      const delayFilter = context.createBiquadFilter();
      delayFilter.type = 'bandpass';
      delayFilter.frequency.value = 1100;
      delayFilter.Q.value = 0.4;
      const delayFeedback = context.createGain();
      delayFeedback.gain.value = 0.56;
      delayNode.connect(delayFilter);
      delayFilter.connect(delayFeedback);
      delayFeedback.connect(delayNode);
      delayFilter.connect(liveFilter);

      // Deterministic decaying stereo impulse for the shared convolution bus.
      const reverbNode = context.createConvolver();
      const impulseLength = Math.floor(sampleRate * 2.4);
      const impulse = context.createBuffer(2, impulseLength, sampleRate);
      let randomState = 0x6d2b79f5;
      function random() {
        randomState ^= randomState << 13;
        randomState ^= randomState >>> 17;
        randomState ^= randomState << 5;
        return ((randomState >>> 0) / 4294967296) * 2 - 1;
      }
      for (let channel = 0; channel < 2; channel++) {
        const samples = impulse.getChannelData(channel);
        for (let i = 0; i < samples.length; i++) {
          const t = i / sampleRate;
          samples[i] = random() * Math.exp(-6 * t / 2.4) * (channel === 0 ? 1 : 0.93);
        }
      }
      reverbNode.buffer = impulse;
      const reverbHp = context.createBiquadFilter();
      reverbHp.type = 'highpass';
      reverbHp.frequency.value = 320;
      const reverbWet = context.createGain();
      reverbWet.gain.value = 0.75;
      reverbNode.connect(reverbHp);
      reverbHp.connect(reverbWet);
      reverbWet.connect(liveFilter);

      const headroom = context.createGain();
      headroom.gain.value = masterConfig.headroomGain;
      const compressor = context.createDynamicsCompressor();
      compressor.threshold.value = masterConfig.compressorThresholdDb;
      compressor.knee.value = masterConfig.compressorKneeDb;
      compressor.ratio.value = masterConfig.compressorRatio;
      compressor.attack.value = masterConfig.compressorAttackSec;
      compressor.release.value = masterConfig.compressorReleaseSec;
      const peakGuard = context.createWaveShaper();
      peakGuard.curve = Float32Array.from(peakCurveData);
      peakGuard.oversample = '4x';
      const masterGain = context.createGain();
      masterGain.gain.value = 1;
      liveFilter.connect(headroom);
      headroom.connect(compressor);
      compressor.connect(peakGuard);
      peakGuard.connect(masterGain);
      masterGain.connect(context.destination);

      for (let deck = 0; deck < 2; deck++) {
        const source = context.createBufferSource();
        source.buffer = buffer;
        const delaySend = context.createGain();
        delaySend.gain.value = 0.55;
        const reverbSend = context.createGain();
        reverbSend.gain.value = 0.45;
        source.connect(liveFilter);
        source.connect(delaySend);
        delaySend.connect(delayNode);
        source.connect(reverbSend);
        reverbSend.connect(reverbNode);
        source.start(0);
      }
      const rendered = await context.startRendering();
      let samplePeak = 0;
      let tailPeak = 0;
      let truePeak4x = 0;
      const tailStart = Math.floor(sourceDurationSec * sampleRate);
      const radius = 6;
      const kernels = [0, 0.25, 0.5, 0.75].map((phase) => {
        const weights = [];
        let sum = 0;
        for (let tap = -5; tap <= 6; tap++) {
          const distance = phase - tap;
          const sinc = Math.abs(distance) < 1e-9 ? 1 :
            Math.sin(Math.PI * distance) / (Math.PI * distance);
          const window = Math.abs(distance) >= radius ? 0 :
            0.42 + 0.5 * Math.cos(Math.PI * distance / radius) +
            0.08 * Math.cos(2 * Math.PI * distance / radius);
          const weight = sinc * window;
          weights.push({ tap, weight });
          sum += weight;
        }
        return weights.map((item) => ({ tap: item.tap, weight: item.weight / sum }));
      });
      for (let channel = 0; channel < rendered.numberOfChannels; channel++) {
        const samples = rendered.getChannelData(channel);
        for (let i = 0; i < samples.length; i++) {
          const peak = Math.abs(samples[i]);
          samplePeak = Math.max(samplePeak, peak);
          if (i >= tailStart) tailPeak = Math.max(tailPeak, peak);
        }
        if (sampleRate === 48000) {
          for (let i = radius; i < samples.length - radius; i++) {
            for (const kernel of kernels) {
              let interpolated = 0;
              for (const item of kernel) interpolated += samples[i + item.tap] * item.weight;
              truePeak4x = Math.max(truePeak4x, Math.abs(interpolated));
            }
          }
        }
      }
      return {
        sampleRate,
        samplePeak,
        peakDb: 20 * Math.log10(Math.max(1e-12, samplePeak)),
        tailPeak,
        tailPeakDb: 20 * Math.log10(Math.max(1e-12, tailPeak)),
        truePeak4x,
        truePeak4xDb: 20 * Math.log10(Math.max(1e-12, truePeak4x)),
      };
    }
    return { baseRate: await renderMaster(48000), oversampledRate: await renderMaster(192000) };
  }, { peakCurveData: masterPeakGuardCurve, masterConfig: MASTER_OUTPUT_CONFIG });
  console.log(`MASTER PEAK: 48 kHz sample peak ${masterSafety.baseRate.samplePeak.toFixed(4)} (${masterSafety.baseRate.peakDb.toFixed(2)} dBFS); 192 kHz oversampled peak ${masterSafety.oversampledRate.samplePeak.toFixed(4)} (${masterSafety.oversampledRate.peakDb.toFixed(2)} dBFS); 48 kHz FX-tail peak ${masterSafety.baseRate.tailPeak.toFixed(4)} (${masterSafety.baseRate.tailPeakDb.toFixed(2)} dBFS); 4x windowed-sinc true-peak estimate ${masterSafety.baseRate.truePeak4x.toFixed(4)} (${masterSafety.baseRate.truePeak4xDb.toFixed(2)} dBTP).`);

  assert.ok(Number.isFinite(masterSafety.baseRate.samplePeak) &&
    Number.isFinite(masterSafety.oversampledRate.samplePeak) &&
    Number.isFinite(masterSafety.baseRate.tailPeak) &&
    Number.isFinite(masterSafety.oversampledRate.tailPeak) &&
    Number.isFinite(masterSafety.baseRate.truePeak4x),
    'master output and FX-tail peak measurements must be finite');
  assert.ok(masterSafety.baseRate.samplePeak < 0.90 &&
    masterSafety.oversampledRate.samplePeak < 0.90,
    `dual-deck stress render must retain below -0.92 dBFS sample peak (48 kHz ${masterSafety.baseRate.peakDb.toFixed(2)} dBFS, 192 kHz ${masterSafety.oversampledRate.peakDb.toFixed(2)} dBFS)`);
  assert.ok(masterSafety.baseRate.truePeak4x < 0.90,
    `4x windowed-sinc reconstruction estimate must retain below -0.92 dBTP true peak (${masterSafety.baseRate.truePeak4xDb.toFixed(2)} dBTP)`);
  assert.ok(masterSafety.baseRate.tailPeak < 0.90 &&
    masterSafety.oversampledRate.tailPeak < 0.90,
    `delay/reverb tails must retain below -0.92 dBFS sample peak (48 kHz ${masterSafety.baseRate.tailPeakDb.toFixed(2)} dBFS, 192 kHz ${masterSafety.oversampledRate.tailPeakDb.toFixed(2)} dBFS)`);
  console.log('PASS: dual-deck plus delay/reverb-tail stress render stays below -0.92 dBFS sample and reconstructed true peak at 48 kHz and 192 kHz.');

  // Verify each production musical division against an actual Web Audio
  // delay node, not just the helper's arithmetic. Peak arrival must land on
  // the requested sample within two frames at 48 kHz.
  const echoDivisionCases = ECHO_DIVISIONS.map(({ value }) => ({
    value,
    delaySec: resolveEchoDelaySeconds(0.5, value),
  }));
  assert.ok(echoDivisionCases.every((item) => Number.isFinite(item.delaySec) && item.delaySec > 0),
    'all supported echo divisions must resolve to positive finite delay times');
  const echoDivisionRender = await page.evaluate(async (cases) => {
    const sampleRate = 48000;
    const results = [];
    for (const item of cases) {
      const frameCount = Math.ceil((item.delaySec + 0.05) * sampleRate);
      const context = new OfflineAudioContext(1, frameCount, sampleRate);
      const impulse = context.createBuffer(1, 128, sampleRate);
      impulse.getChannelData(0)[0] = 1;
      const source = context.createBufferSource();
      source.buffer = impulse;
      const delay = context.createDelay(4.0);
      delay.delayTime.value = item.delaySec;
      source.connect(delay);
      delay.connect(context.destination);
      source.start(0);
      const rendered = await context.startRendering();
      const samples = rendered.getChannelData(0);
      let peak = 0;
      let peakIndex = -1;
      for (let i = 0; i < samples.length; i++) {
        const magnitude = Math.abs(samples[i]);
        if (magnitude > peak) {
          peak = magnitude;
          peakIndex = i;
        }
      }
      results.push({
        division: item.value,
        expectedFrame: Math.round(item.delaySec * sampleRate),
        peakFrame: peakIndex,
        peak,
      });
    }
    return results;
  }, echoDivisionCases);
  for (const result of echoDivisionRender) {
    assert.ok(result.peak > 0.9,
      `echo division ${result.division} must produce a measurable delayed impulse`);
    assert.ok(Math.abs(result.peakFrame - result.expectedFrame) <= 2,
      `echo division ${result.division} must land within two samples of its requested delay (expected ${result.expectedFrame}, got ${result.peakFrame})`);
  }
  console.log(`ECHO DIVISION RENDER: ${echoDivisionRender.map((item) =>
    `${item.division}=${(item.peakFrame / 48000).toFixed(6)}s`).join(', ')}`);

  // Render the production echo-out feedback/send schedule in a real
  // OfflineAudioContext. The schedule values come from the same production
  // helper used by djAudioEngine; the graph mirrors its shared delay/filter/
  // feedback bus so tail persistence and bounded feedback are measured.
  const echoTailSchedule = resolveEchoOutSchedule({
    now: 1,
    contextNow: 0.8,
    outgoingBeatSec: 0.5,
    incomingBeatSec: 0.5,
  });
  assert.ok(echoTailSchedule, 'production echo-out schedule must be valid for the rendered tail fixture');
  const echoTail = await page.evaluate(async (schedule) => {
    const sampleRate = 48000;
    const durationSec = schedule.tailEnd + 0.5;
    const context = new OfflineAudioContext(1, Math.ceil(sampleRate * durationSec), sampleRate);
    const buffer = context.createBuffer(1, sampleRate * 0.5, sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) {
      const t = i / sampleRate;
      const envelope = Math.min(1, t / 0.015, (0.5 - t) / 0.015);
      samples[i] = 0.2 * Math.sin(2 * Math.PI * 440 * t) * Math.max(0, envelope);
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    const send = context.createGain();
    send.gain.setValueAtTime(0, schedule.throwAt);
    send.gain.linearRampToValueAtTime(schedule.sendPeak, schedule.sendPeakAt);
    send.gain.setValueAtTime(schedule.sendPeak, 1);
    send.gain.linearRampToValueAtTime(0.0001, schedule.sendEnd);
    const delay = context.createDelay(4.0);
    delay.delayTime.setValueAtTime(0.375, schedule.throwAt);
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1100;
    filter.Q.value = 0.4;
    const feedback = context.createGain();
    feedback.gain.setValueAtTime(schedule.feedbackStart, schedule.throwAt);
    feedback.gain.setValueAtTime(schedule.feedbackStart, 1);
    feedback.gain.setValueAtTime(schedule.feedbackStart, schedule.feedbackHoldUntil);
    feedback.gain.linearRampToValueAtTime(schedule.feedbackEnd, schedule.tailEnd);
    source.connect(send);
    send.connect(delay);
    delay.connect(filter);
    filter.connect(feedback);
    feedback.connect(delay);
    filter.connect(context.destination);
    source.start(0.5);
    source.stop(1);
    const rendered = await context.startRendering();
    const output = rendered.getChannelData(0);
    function measure(startSec, endSec) {
      const first = Math.max(0, Math.floor(startSec * sampleRate));
      const last = Math.min(output.length, Math.floor(endSec * sampleRate));
      let energy = 0;
      let peak = 0;
      for (let i = first; i < last; i++) {
        energy += output[i] * output[i];
        peak = Math.max(peak, Math.abs(output[i]));
      }
      return { rms: Math.sqrt(energy / Math.max(1, last - first)), peak };
    }
    return {
      earlyTail: measure(1.5, 2.5),
      lateTail: measure(3.5, 4.1),
      finalTail: measure(4.1, schedule.tailEnd),
    };
  }, echoTailSchedule);
  console.log(`ECHO OUT RENDER: early tail RMS ${echoTail.earlyTail.rms.toFixed(5)} peak ${echoTail.earlyTail.peak.toFixed(4)}; late tail RMS ${echoTail.lateTail.rms.toFixed(5)} peak ${echoTail.lateTail.peak.toFixed(4)}; final tail RMS ${echoTail.finalTail.rms.toFixed(5)} peak ${echoTail.finalTail.peak.toFixed(4)}.`);
  assert.ok(
    [echoTail.earlyTail, echoTail.lateTail, echoTail.finalTail].every((window) =>
      Number.isFinite(window.rms) && Number.isFinite(window.peak)),
    'echo-out rendered tail measurements must be finite'
  );
  assert.ok(echoTail.earlyTail.rms > 0.0001 && echoTail.lateTail.rms > 0.00001,
    'echo-out feedback must produce an audible decaying tail beyond the source/send window');
  assert.ok(echoTail.lateTail.rms < echoTail.earlyTail.rms,
    'echo-out tail energy must decay after its two-bar feedback hold');
  assert.ok(echoTail.finalTail.rms > 1e-8 && echoTail.finalTail.rms < echoTail.lateTail.rms,
    'final echo-tail window must contain rendered samples and continue decaying');
  assert.ok(echoTail.earlyTail.peak < 0.8 && echoTail.lateTail.peak < 0.8 && echoTail.finalTail.peak < 0.8,
    'echo-out feedback render must remain bounded and avoid runaway peaks');

  const stereo = await page.evaluate(async () => {
    const sampleRate = 48000;
    const frameCount = sampleRate;
    const context = new OfflineAudioContext(2, frameCount, sampleRate);
    const input = context.createBuffer(2, frameCount, sampleRate);
    const left = input.getChannelData(0);
    const right = input.getChannelData(1);
    for (let i = 0; i < frameCount; i++) {
      const sample = 0.5 * Math.sin((2 * Math.PI * 80 * i) / sampleRate);
      left[i] = sample;
      right[i] = -sample;
    }
    const source = context.createBufferSource();
    source.buffer = input;
    const lp1 = context.createBiquadFilter();
    const lp2 = context.createBiquadFilter();
    // Match the production deck's Web Audio Q exactly. Q is expressed in
    // dB resonance for BiquadFilterNode, not as a linear Butterworth factor.
    const productionQ = 20 * Math.log10(Math.SQRT1_2);
    for (const node of [lp1, lp2]) {
      node.type = 'lowpass';
      node.frequency.value = 120;
      node.Q.value = productionQ;
    }
    source.connect(lp1);
    lp1.connect(lp2);
    lp2.connect(context.destination);
    source.start();
    const rendered = await context.startRendering();
    const outL = rendered.getChannelData(0);
    const outR = rendered.getChannelData(1);
    const start = Math.floor(sampleRate * 0.7);
    let eL = 0;
    let eR = 0;
    let cross = 0;
    for (let i = start; i < frameCount; i++) {
      eL += outL[i] * outL[i];
      eR += outR[i] * outR[i];
      cross += outL[i] * outR[i];
    }
    const count = frameCount - start;
    return {
      leftRms: Math.sqrt(eL / count),
      rightRms: Math.sqrt(eR / count),
      correlation: cross / Math.sqrt(eL * eR),
    };
  });
  assert.ok(stereo.leftRms > 0.1 && stereo.rightRms > 0.1, 'stereo bass channels must both retain signal');
  assert.ok(stereo.correlation < -0.98, 'anti-phase stereo bass must not be silently collapsed to mono');
  console.log(`PASS: stereo bass preserved (L RMS ${stereo.leftRms.toFixed(3)}, R RMS ${stereo.rightRms.toFixed(3)}, correlation ${stereo.correlation.toFixed(3)}).`);

  for (const item of result.measurements) {
    console.log(`MEASURE: ${item.frequency.toFixed(1)} Hz (${item.ratio}x): rendered sum ${item.db.toFixed(3)} dB, coefficient sum ${item.coefficientDb.toFixed(3)} dB (LP ${item.coefficientLowDb.toFixed(3)} dB, HP ${item.coefficientHighDb.toFixed(3)} dB), LP ${item.lowDb.toFixed(3)} dB, HP ${item.highDb.toFixed(3)} dB, single LP ${item.lowSingleDb.toFixed(3)} dB, single HP ${item.highSingleDb.toFixed(3)} dB, raw first-stage LP |H| ${item.rawLowStageMagnitude?.toFixed(6)} phase ${item.rawLowStagePhase?.toFixed(6)} rad (f=${item.rawLowStageFrequency}, Q=${item.rawLowStageQ}), HP |H| ${item.rawHighStageMagnitude?.toFixed(6)} phase ${item.rawHighStagePhase?.toFixed(6)} rad (f=${item.rawHighStageFrequency}, Q=${item.rawHighStageQ})`);
  }
  console.log(`IMPULSE DFT at crossover: LP ${result.impulse.lowDb.toFixed(3)} dB, HP ${result.impulse.highDb.toFixed(3)} dB, sum ${result.impulse.sumDb.toFixed(3)} dB.`);
  for (const item of result.qSweep) console.log(`Q SWEEP: Q=${item.q}: rendered LP ${item.lpDb.toFixed(3)} dB / HP ${item.hpDb.toFixed(3)} dB; raw API |LP| ${item.rawLp?.toFixed(6)} / |HP| ${item.rawHp?.toFixed(6)}; coefficient LP ${item.coefficientLpDb.toFixed(3)} dB / HP ${item.coefficientHpDb.toFixed(3)} dB.`);
  const worst = result.measurements.reduce((a, b) => Math.abs(a.db) > Math.abs(b.db) ? a : b);
  assert.ok(
    Math.abs(worst.db) <= 0.35,
    `Rendered LP4+HP4 summed response deviates by ${worst.db.toFixed(3)} dB at ${worst.frequency.toFixed(1)} Hz`,
  );
  console.log('PASS: Chromium OfflineAudioContext rendered the cascaded LP4 + HP4 crossover.');
  console.log(`PASS: worst summed-response deviation ${worst.db.toFixed(3)} dB (limit ±0.35 dB).`);
} finally {
  await browser.close();
}
