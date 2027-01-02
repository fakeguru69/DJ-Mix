#!/usr/bin/env node
/** Complete production phrase_fade PCM probe; not full technique acceptance. */
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const modulePath = process.env.PLAYWRIGHT_MODULE_PATH;
assert.ok(modulePath, 'PLAYWRIGHT_MODULE_PATH must point to installed Playwright');
const { chromium } = await import(pathToFileURL(modulePath).href);
const port = Number(process.env.DJ_TRANSITION_PCM_TEST_PORT || 4184);
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'pipe'] });
let serverOutput = '';
server.stdout.on('data', (chunk) => { serverOutput += String(chunk); });
server.stderr.on('data', (chunk) => { serverOutput += String(chunk); });
let browser;
const requestedSampleRate = Number(process.env.DJ_TRANSITION_SAMPLE_RATE || 0);
const cpuThrottleRate = Number(process.env.DJ_TRANSITION_CPU_THROTTLE_RATE || 0);

function writeFloat32Wav(samples, sampleRate) {
  const wav = Buffer.alloc(44 + samples.byteLength);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + samples.byteLength, 4); wav.write('WAVE', 8);
  wav.write('fmt ', 12); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(3, 20);
  wav.writeUInt16LE(2, 22); wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 8, 28); wav.writeUInt16LE(8, 32); wav.writeUInt16LE(32, 34);
  wav.write('data', 36); wav.writeUInt32LE(samples.byteLength, 40);
  for (let i = 0; i < samples.length; i += 1) wav.writeFloatLE(samples[i], 44 + i * 4);
  return wav;
}
function parseRanges(value) {
  try { return typeof value === 'string' ? JSON.parse(value) : (value ?? []); } catch { return null; }
}
function windowMetrics(samples, sampleRate) {
  let peak = 0, sumSquares = 0, leftSquares = 0, rightSquares = 0;
  for (let i = 0; i < samples.length; i += 2) {
    const left = samples[i], right = samples[i + 1];
    peak = Math.max(peak, Math.abs(left), Math.abs(right));
    sumSquares += left * left + right * right;
    leftSquares += left * left;
    rightSquares += right * right;
  }
  const frames = samples.length / 2;
  return {
    frames, durationSec: frames / sampleRate,
    peak, rms: Math.sqrt(sumSquares / Math.max(1, samples.length)),
    leftRms: Math.sqrt(leftSquares / Math.max(1, frames)),
    rightRms: Math.sqrt(rightSquares / Math.max(1, frames)),
  };
}
try {
  const url = 'http://127.0.0.1:' + port + '/scripts/verification/production-transition-pcm-browser.html';
  let ready = false;
  let lastProbe = { attempt: 0, status: null, statusText: null, responseUrl: null, error: null, elapsedMs: 0 };
  const readinessStartedAt = Date.now();
  for (let attempt = 0; attempt < 80; attempt += 1) {
    lastProbe = { ...lastProbe, attempt: attempt + 1, elapsedMs: Date.now() - readinessStartedAt };
    // A child terminated by signal has a null exitCode; check signalCode too
    // so the readiness loop reports process termination instead of timing out.
    if (server.exitCode !== null || server.signalCode !== null) {
      throw new Error('Vite exited before HTTP readiness: ' + JSON.stringify({
        exitCode: server.exitCode, signalCode: server.signalCode, lastProbe, serverOutput,
      }));
    }
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
      lastProbe = {
        attempt: attempt + 1, status: response.status, statusText: response.statusText,
        responseUrl: response.url, error: null, elapsedMs: Date.now() - readinessStartedAt,
      };
      if (response.ok) { ready = true; break; }
      // Drain the response before retrying so a rejected HTTP response does not
      // leave a body stream open across the bounded readiness loop.
      await response.body?.cancel().catch(() => {});
    } catch (error) {
      lastProbe = {
        attempt: attempt + 1, status: null, statusText: null, responseUrl: null,
        error: error instanceof Error ? {
          name: error.name,
          message: error.message,
          cause: error.cause && typeof error.cause === 'object' ? {
            name: error.cause.name,
            message: error.cause.message,
            code: error.cause.code,
            errno: error.cause.errno,
            syscall: error.cause.syscall,
            address: error.cause.address,
            port: error.cause.port,
          } : null,
        } : { message: String(error) },
        elapsedMs: Date.now() - readinessStartedAt,
      };
    }
    await delay(250);
  }
  if (!ready) {
    throw new Error('Vite HTTP readiness probe failed: ' + JSON.stringify({
      url, lastProbe, serverExitCode: server.exitCode, serverSignalCode: server.signalCode,
      serverOutput: serverOutput.slice(-12000),
    }));
  }
  browser = await chromium.launch({ headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage();
  if (Number.isFinite(cpuThrottleRate) && cpuThrottleRate > 1) {
    const session = await page.context().newCDPSession(page);
    await session.send('Emulation.setCPUThrottlingRate', { rate: cpuThrottleRate });
  }
  page.setDefaultTimeout(20000);
  page.on('pageerror', (error) => { serverOutput += '\nPAGE ERROR: ' + (error.stack || error.message); });
  const timelineOnly = process.env.DJ_TRANSITION_TIMELINE_ONLY === '1';
  const noObserver = process.env.DJ_TRANSITION_NO_OBSERVER === '1';
  const mixRecorderDisabled = process.env.DJ_TRANSITION_MIX_RECORDER === '0';
  const copyDisabled = process.env.DJ_TRANSITION_PCM_COPY_DISABLED === '1';
  if (timelineOnly) await page.addInitScript(() => { window.__DJ_TRANSITION_TIMELINE_ONLY__ = true; });
  if (noObserver) await page.addInitScript(() => { window.__DJ_TRANSITION_NO_OBSERVER__ = true; });
  if (Number.isFinite(requestedSampleRate) && requestedSampleRate > 0) await page.addInitScript((value) => { window.__DJ_TRANSITION_SAMPLE_RATE__ = value; }, requestedSampleRate);
  if (mixRecorderDisabled) await page.addInitScript(() => { window.__DJ_TRANSITION_MIX_RECORDER_ENABLED__ = false; });
  if (process.env.DJ_TRANSITION_PCM_READINESS_GATED === '1') await page.addInitScript(() => { window.__DJ_TRANSITION_PCM_READINESS_GATED__ = true; });
  const attachDelayMs = Number(process.env.DJ_TRANSITION_PCM_ATTACH_DELAY_MS || 0);
  if (process.env.DJ_TRANSITION_PCM_OBSERVER_ORDER === 'capture-first') await page.addInitScript(() => { window.__DJ_TRANSITION_PCM_OBSERVER_ORDER__ = 'capture-first'; });
  if (process.env.DJ_TRANSITION_PCM_PRIME_BEFORE_CAPTURE === '1') await page.addInitScript(() => { window.__DJ_TRANSITION_PCM_PRIME_BEFORE_CAPTURE__ = true; });
  const readyWarmupMs = Number(process.env.DJ_TRANSITION_PCM_READY_WARMUP_MS || 250);
  const readyCallbacks = Number(process.env.DJ_TRANSITION_PCM_READY_CALLBACKS || 32);
  if (Number.isFinite(readyWarmupMs) && readyWarmupMs > 0) await page.addInitScript((value) => { window.__DJ_TRANSITION_PCM_READY_WARMUP_MS__ = value; }, readyWarmupMs);
  if (Number.isFinite(readyCallbacks) && readyCallbacks > 0) await page.addInitScript((value) => { window.__DJ_TRANSITION_PCM_READY_CALLBACKS__ = value; }, readyCallbacks);
  if (Number.isFinite(attachDelayMs) && attachDelayMs > 0) await page.addInitScript((delayMs) => { window.__DJ_TRANSITION_PCM_ATTACH_DELAY_MS__ = delayMs; }, attachDelayMs);
  if (copyDisabled) await page.addInitScript(() => { window.__DJ_TRANSITION_PCM_COPY_DISABLED__ = true; });
  if (process.env.DJ_TRANSITION_PCM_READINESS_EXPERIMENT === '1') await page.addInitScript(() => { window.__DJ_TRANSITION_PCM_READINESS_EXPERIMENT__ = true; });
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__DJ_TRANSITION_PCM_TEST__?.status === 'passed' || window.__DJ_TRANSITION_PCM_TEST__?.status === 'failed', null, { timeout: 90000 });
  const result = await page.evaluate(() => window.__DJ_TRANSITION_PCM_TEST__);
  const { pcmSamples, callbackTelemetry, ...summary } = result ?? {};
  for (const detail of result?.details ?? []) {
    if (detail.startsWith('DIAGNOSTIC:')) console.log(detail);
    else console.log('PASS: ' + detail);
  }

  if (noObserver && result?.metrics) {
    const artifactDir = process.env.DJ_PCM_ARTIFACT_DIR || 'artifacts/dj-pcm-no-observer';
    await mkdir(artifactDir, { recursive: true });
    const artifactPath = join(artifactDir, 'no-observer-baseline.json');
    await writeFile(artifactPath, JSON.stringify({ schemaVersion: 1, evidenceScope: 'production phrase_fade; zero diagnostic audio graph observers; main-thread timing and optional browser output telemetry only', result }, null, 2) + '\\n');
    console.log('NO_OBSERVER_ARTIFACT: ' + artifactPath);
    console.log('METRICS: ' + JSON.stringify(result.metrics));
  }

  if (!noObserver && !copyDisabled && !timelineOnly && Array.isArray(pcmSamples) && result?.metrics) {
    const artifactDir = process.env.DJ_PCM_ARTIFACT_DIR || 'artifacts/dj-pcm';
    await mkdir(artifactDir, { recursive: true });
    const m = result.metrics;
    const samples = Float32Array.from(pcmSamples);
    const contiguous = m.contiguous === true && m.droppedFrames === 0 && m.limitExceeded !== true;
    let audioPath;
    let audioKind;
    if (contiguous) {
      audioPath = join(artifactDir, 'production-phrase-fade-f32.wav');
      audioKind = 'contiguous-stereo-f32-wav';
      await writeFile(audioPath, writeFloat32Wav(samples, m.sampleRate));
    } else {
      audioPath = join(artifactDir, 'production-phrase-fade-packed-f32.bin');
      audioKind = 'packed-stereo-f32-with-gaps-omitted';
      await writeFile(audioPath, Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength));
    }

    // A gap outside the scheduled transition invalidates the full capture but
    // need not destroy a separately frame-aligned, contiguous transition window.
    const parsedRanges = parseRanges(m.gapRanges);
    const gapRangesKnown = Array.isArray(parsedRanges) && m.gapRangesTruncated !== true;
    const gapRanges = gapRangesKnown ? parsedRanges : [];
    const transitionStartFrame = Math.round(m.transitionStartCtx * m.sampleRate);
    const transitionEndFrame = Math.round(m.transitionEndCtx * m.sampleRate);
    const transitionGaps = gapRanges.filter((g) => g.startFrame < transitionEndFrame && g.endFrame > transitionStartFrame);
    const removedBeforeStart = gapRanges.filter((g) => g.endFrame <= transitionStartFrame).reduce((sum, g) => sum + g.endFrame - g.startFrame, 0);
    const removedBeforeEnd = gapRanges.filter((g) => g.endFrame <= transitionEndFrame).reduce((sum, g) => sum + g.endFrame - g.startFrame, 0);
    const transitionStartOffset = transitionStartFrame - m.firstFrame - removedBeforeStart;
    const transitionEndOffset = transitionEndFrame - m.firstFrame - removedBeforeEnd;
    const transitionWindowContiguous = gapRangesKnown &&
      Number.isFinite(m.firstFrame) && Number.isFinite(m.lastFrameExclusive) &&
      m.firstFrame <= transitionStartFrame && m.lastFrameExclusive >= transitionEndFrame &&
      transitionGaps.length === 0 &&
      transitionStartOffset >= 0 && transitionEndOffset > transitionStartOffset &&
      transitionEndOffset <= samples.length / 2;
    let transitionPath = null;
    let transitionWindow = {
      contiguous: transitionWindowContiguous,
      startFrame: transitionStartFrame,
      endFrameExclusive: transitionEndFrame,
      gapRanges: transitionGaps,
      removedGapFramesBeforeStart: removedBeforeStart,
      sampleStartFrameOffset: transitionWindowContiguous ? transitionStartOffset : null,
      sampleEndFrameOffset: transitionWindowContiguous ? transitionEndOffset : null,
      file: null,
      metrics: null,
    };
    if (transitionWindowContiguous) {
      const transitionSamples = samples.subarray(transitionStartOffset * 2, transitionEndOffset * 2);
      transitionPath = join(artifactDir, 'production-phrase-fade-transition-window-f32.wav');
      await writeFile(transitionPath, writeFloat32Wav(transitionSamples, m.sampleRate));
      transitionWindow.file = transitionPath.split('/').pop();
      transitionWindow.metrics = windowMetrics(transitionSamples, m.sampleRate);
    }

    const frameEstimate = (time) => Number.isFinite(time) ? Math.round(time * m.sampleRate) : null;
    const trace = {
      schemaVersion: 3,
      evidence: 'real DjAudioEngine.executeTransition phrase_fade; parallel post-master PCM tap; not a technique-quality verdict',
      sampleRate: m.sampleRate, channels: 2, format: 'IEEE_FLOAT32_LE',
      pcmStorage: {
        kind: audioKind, file: audioPath.split('/').pop(), frames: samples.length / 2,
        note: contiguous ? 'Contiguous captured frame sequence.' : 'Captured callback samples are packed in arrival order; missing absolute-frame intervals are omitted. Do not play this as a continuous WAV.',
      },
      captureIntegrity: {
        contiguous: m.contiguous, droppedFrames: m.droppedFrames,
        gapRanges: gapRangesKnown ? gapRanges : null, gapRangesTruncated: m.gapRangesTruncated,
        limitExceeded: m.limitExceeded, transitionWindowContiguous,
      },
      callbackTelemetry: {
        schema: ['callbackIndex', 'currentFrame', 'quantumFrames', 'previousExclusiveEnd', 'signedFrameDelta', 'flags'],
        flags: { armed: 1, armBoundary: 2, forwardGap: 4, overlapOrRegression: 8 },
        callbackCount: m.callbackCount ?? 0, totalCallbackCount: m.totalCallbackCount ?? 0,
        overflow: m.telemetryOverflow ?? false, armCallbackIndex: m.armCallbackIndex ?? -1,
        armFrame: m.armFrame ?? -1, records: Array.isArray(callbackTelemetry) ? callbackTelemetry : [],
      },
      transitionWindow,
      events: [
        { type: 'observer_attached', contextTimeSec: m.observerAttachCtx, frameEstimate: frameEstimate(m.observerAttachCtx) },
        { type: 'capture_start_command', contextTimeSec: m.observerStartCommandCtx, frameEstimate: frameEstimate(m.observerStartCommandCtx) },
        { type: 'capture_first_sample', frame: m.firstFrame },
        { type: 'transition_command', contextTimeSec: m.transitionCommandCtx, frameEstimate: frameEstimate(m.transitionCommandCtx) },
        { type: 'transition_scheduled', contextTimeSec: m.transitionStartCtx, frameEstimate: transitionStartFrame },
        { type: 'transition_end_scheduled', contextTimeSec: m.transitionEndCtx, frameEstimate: transitionEndFrame },
        { type: 'capture_stop_command', contextTimeSec: m.observerStopCommandCtx, frameEstimate: frameEstimate(m.observerStopCommandCtx) },
        { type: 'capture_last_sample_exclusive', frame: m.lastFrameExclusive },
      ],
      outputPathTelemetry: Object.fromEntries(Object.entries(m).filter(([key]) => key.startsWith('outputStart') || key.startsWith('outputStop'))),
      metrics: Object.fromEntries(Object.entries(m).filter(([key]) => key !== 'firstFrame' && key !== 'lastFrameExclusive')),
      firstFrame: m.firstFrame, lastFrameExclusive: m.lastFrameExclusive,
      resultStatus: result.status, error: result.error ?? null,
    };
    const jsonPath = join(artifactDir, 'production-phrase-fade-trace.json');
    await writeFile(jsonPath, JSON.stringify(trace, null, 2) + '\n');
    console.log('PCM_ARTIFACT: ' + audioPath + ' (' + (samples.length / 2) + ' stereo frames; ' + audioKind + ')');
    if (transitionPath) console.log('TRANSITION_WINDOW_ARTIFACT: ' + transitionPath + ' (' + transitionWindow.metrics.frames + ' frames)');
    console.log('TRACE_ARTIFACT: ' + jsonPath);
    console.log('METRICS: ' + JSON.stringify(m));
    console.log('TRANSITION_WINDOW: ' + JSON.stringify(transitionWindow));
  }

  if (noObserver) {
    assert.equal(result?.metrics?.diagnosticObserverCount, 0, 'no-observer mode must attach zero diagnostic observers');
    assert.equal(result?.metrics?.diagnosticAudioWorkletNodes, 0, 'no-observer mode must attach zero diagnostic AudioWorkletNodes');
    assert.ok(result?.details?.some((item) => item.includes(mixRecorderDisabled ? 'MixRecorder disabled' : 'MixRecorder enabled')), 'run must report the actual production MixRecorder condition');
    assert.ok(typeof result?.metrics?.contextTimeAdvancedSec === 'number' && result.metrics.contextTimeAdvancedSec > 0, 'no-observer mode must demonstrate a progressing AudioContext clock');
  } else if (copyDisabled) {
    assert.equal(result?.metrics?.copySamples, false, 'PCM no-copy mode must report copying disabled');
    assert.ok(result?.metrics && typeof result.metrics.droppedFrames === 'number', 'PCM no-copy mode must return diagnostic metrics');
    console.log('METRICS: ' + JSON.stringify(result.metrics));
    console.log('DIAGNOSTIC: production phrase_fade with PCM AudioWorklet topology and sample copying disabled (not a waveform or technique acceptance test).');
  } else if (timelineOnly) {
    console.log('METRICS: ' + JSON.stringify(result?.metrics));
    console.log('PASS: production phrase_fade timeline-only diagnostic (no PCM capture tap attached).');
  }
  assert.equal(summary.status, 'passed', 'production PCM transition failed: ' + JSON.stringify(summary) + '\n' + serverOutput);
  if (!noObserver && !copyDisabled && !timelineOnly) {
    assert.ok(Array.isArray(pcmSamples) && pcmSamples.length === result.metrics.frames * 2,
      'browser did not return the complete interleaved stereo PCM payload');
    console.log('PASS: complete production phrase_fade PCM capture and artifact export (not full technique acceptance).');
  }
} finally {
  await browser?.close();
  server.kill('SIGTERM');
}
