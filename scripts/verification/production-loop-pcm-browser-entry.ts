import { DjAudioEngine } from '../../src/audio/djAudioEngine';
import type { Track } from '../../src/types/dj';
import { PcmCaptureTap } from './pcmCaptureTap';

declare global {
  interface Window {
    __DJ_LOOP_PCM_TEST__?: {
      status: 'running' | 'passed' | 'failed';
      details: string[];
      metrics?: Record<string, number | string | boolean | null>;
      pcmSamples?: number[];
      error?: string;
    };
  }
}

type InternalDeck = {
  source: AudioBufferSourceNode | null;
  buffer: AudioBuffer | null;
  track: Track | null;
  startedAtCtx: number;
  startOffset: number;
  playbackRate: number;
  isLooping: boolean;
  loopBars: number;
};
type EngineInternals = {
  ctx: AudioContext | null;
  masterGain: GainNode | null;
  activeDeckId: 'A' | 'B';
  deckA: InternalDeck;
  deckB: InternalDeck;
};

const details: string[] = [];
const report = (
  status: 'running' | 'passed' | 'failed',
  metrics?: Record<string, number | string | boolean | null>,
  pcmSamples?: number[],
  error?: string,
) => {
  window.__DJ_LOOP_PCM_TEST__ = {
    status,
    details: [...details],
    ...(metrics ? { metrics } : {}),
    ...(pcmSamples ? { pcmSamples } : {}),
    ...(error ? { error } : {}),
  };
  const output = document.querySelector('#result');
  if (output) output.textContent = JSON.stringify({ ...window.__DJ_LOOP_PCM_TEST__, pcmSamples: undefined }, null, 2);
};
const check = (condition: unknown, message: string) => {
  if (!condition) throw new Error(message);
  details.push(message);
  report('running');
};
const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

type DemoLoopKey = NonNullable<Track['demoKey']>;
const DEMO_LOOP_FIXTURES: Record<DemoLoopKey, { title: string; genre: string; bpm: number; bars: number }> = {
  hiphop: { title: 'Hip-Hop Loop Fixture', genre: 'Hip-Hop', bpm: 92, bars: 32 },
  deephouse: { title: 'Deep House Loop Fixture', genre: 'House', bpm: 118, bars: 40 },
  techhouse: { title: 'Tech House Loop Fixture', genre: 'Tech House', bpm: 126, bars: 40 },
  festival: { title: 'Festival Loop Fixture', genre: 'Electronic', bpm: 128, bars: 40 },
  dnb: { title: 'Drum & Bass Loop Fixture', genre: 'Drum & Bass', bpm: 140, bars: 40 },
};
const requestedDemoKey = new URLSearchParams(window.location.search).get('demoKey') ?? 'deephouse';
const demoKey: DemoLoopKey = Object.prototype.hasOwnProperty.call(DEMO_LOOP_FIXTURES, requestedDemoKey)
  ? requestedDemoKey as DemoLoopKey
  : 'deephouse';
const fixture = DEMO_LOOP_FIXTURES[demoKey];
const fixtureDuration = (fixture.bars * 4 * 60) / fixture.bpm;
const track: Track = {
  id: `pcm-ordinary-loop-${demoKey}`,
  title: fixture.title,
  artist: 'Verification Fixture',
  genre: fixture.genre,
  source: 'demo',
  demoKey,
  duration: fixtureDuration,
  bpm: fixture.bpm,
  musicalKey: '8A',
  energyScore: 0.65,
  cueInSec: 0,
  dropSec: fixtureDuration * 0.25,
  breakdownSec: fixtureDuration * 0.5,
  outroStartSec: fixtureDuration * 0.75,
  waveformPeaks: [],
  createdAt: 1,
};

let tap: PcmCaptureTap | null = null;
let context: AudioContext | null = null;
const engine = new DjAudioEngine({
  onSnapshot: () => {},
  onTrackAdvanced: () => {},
  onTrackWaveformReady: () => {},
  getNextTransitionPlan: () => null,
  onTrackAnalyzed: () => {},
  onTrackUnavailable: () => {},
}, () => new AudioContext());

function quantile(values: number[], q: number): number {
  if (values.length === 0) return 0;
  values.sort((a, b) => a - b);
  return values[Math.min(values.length - 1, Math.floor((values.length - 1) * q))] ?? 0;
}

function measureCapture(
  samples: Float32Array,
  sampleRate: number,
  armFrame: number,
  absoluteBoundaryFrames: number[],
) {
  const frames = samples.length / 2;
  const boundaryIndices = absoluteBoundaryFrames.map((frame) => frame - armFrame);
  const boundaryMetrics = boundaryIndices.map((center, index) => {
    let maxJump = 0;
    let maxJumpOffset = 0;
    for (let i = Math.max(1, center - 8); i <= Math.min(frames - 1, center + 8); i++) {
      const leftJump = Math.abs(samples[i * 2] - samples[(i - 1) * 2]);
      const rightJump = Math.abs(samples[i * 2 + 1] - samples[(i - 1) * 2 + 1]);
      const jump = Math.max(leftJump, rightJump);
      if (jump > maxJump) {
        maxJump = jump;
        maxJumpOffset = i - center;
      }
    }
    const first = Math.max(0, center - 192);
    const last = Math.min(frames, center + 192);
    let leftEnergy = 0, rightEnergy = 0;
    for (let i = first; i < last; i++) {
      leftEnergy += samples[i * 2] * samples[i * 2];
      rightEnergy += samples[i * 2 + 1] * samples[i * 2 + 1];
    }
    const count = Math.max(1, last - first);
    return {
      absoluteFrame: absoluteBoundaryFrames[index],
      captureIndex: center,
      maxJump,
      maxJumpOffset,
      leftBoundaryRms: Math.sqrt(leftEnergy / count),
      rightBoundaryRms: Math.sqrt(rightEnergy / count),
    };
  });

  const excluded = boundaryIndices
    .map((center) => [Math.max(1, center - 64), Math.min(frames - 1, center + 64)])
    .sort((a, b) => a[0] - b[0]);
  const leftSteps: number[] = [], rightSteps: number[] = [];
  let rangeIndex = 0, peak = 0, leftEnergy = 0, rightEnergy = 0, clippedSamples = 0;
  for (let i = 0; i < frames; i++) {
    const left = samples[i * 2], right = samples[i * 2 + 1];
    peak = Math.max(peak, Math.abs(left), Math.abs(right));
    leftEnergy += left * left;
    rightEnergy += right * right;
    if (Math.abs(left) >= 0.99) clippedSamples += 1;
    if (Math.abs(right) >= 0.99) clippedSamples += 1;
    if (i === 0) continue;
    while (rangeIndex < excluded.length && i > excluded[rangeIndex][1]) rangeIndex += 1;
    const activeRange = excluded[rangeIndex];
    if (activeRange && i >= activeRange[0] && i <= activeRange[1]) continue;
    leftSteps.push(Math.abs(left - samples[(i - 1) * 2]));
    rightSteps.push(Math.abs(right - samples[(i - 1) * 2 + 1]));
  }
  return {
    frames,
    durationSec: frames / sampleRate,
    peak,
    rms: Math.sqrt((leftEnergy + rightEnergy) / Math.max(1, frames * 2)),
    leftRms: Math.sqrt(leftEnergy / Math.max(1, frames)),
    rightRms: Math.sqrt(rightEnergy / Math.max(1, frames)),
    clippedSamples,
    p99LocalStepLeft: quantile(leftSteps, 0.99),
    p99LocalStepRight: quantile(rightSteps, 0.99),
    p999LocalStepLeft: quantile(leftSteps, 0.999),
    p999LocalStepRight: quantile(rightSteps, 0.999),
    boundaryMetrics,
  };
}

async function main(): Promise<void> {
  report('running');
  await engine.playTrack(track);
  const internal = engine as unknown as EngineInternals;
  context = internal.ctx;
  check(Boolean(context && internal.masterGain), 'production DjAudioEngine playback and master graph started');
  const ctx = context!;
  const master = internal.masterGain!;
  tap = await PcmCaptureTap.attach(ctx, master, {
    maxFrames: ctx.sampleRate * 12,
    timeoutMs: 20000,
    copySamples: true,
    readyWarmupMs: 1000,
    readyConsecutiveCallbacks: 128,
  });
  const ready = await tap.waitUntilReady();
  check(ready.elapsedFrames >= ctx.sampleRate && ready.consecutiveCallbacks >= 128,
    'production master PCM observer reached the 1-second / 128-callback readiness gate');
  tap.start();
  await wait(500);

  const deck = internal.activeDeckId === 'A' ? internal.deckA : internal.deckB;
  const loopCommandCtx = ctx.currentTime;
  engine.toggleLoop(1);
  const loopSource = deck.source;
  check(Boolean(loopSource?.loop && deck.isLooping && deck.loopBars === 1),
    'production DjAudioEngine.toggleLoop(1) created an active native loop source');
  check(Boolean(loopSource && loopSource.loopEnd > loopSource.loopStart && deck.buffer),
    'production loop source exposes valid loopStart/loopEnd and decoded track buffer');

  const loopStart = loopSource!.loopStart;
  const loopEnd = loopSource!.loopEnd;
  const loopLengthSec = loopEnd - loopStart;
  const loopStartOffset = deck.startOffset;
  const loopStartedAtCtx = deck.startedAtCtx;
  const playbackRate = deck.playbackRate;
  const firstWrapCtx = loopStartedAtCtx + (loopEnd - loopStartOffset) / playbackRate;
  const loopPeriodCtx = loopLengthSec / playbackRate;
  const wrapContextTimes = [0, 1, 2].map((n) => firstWrapCtx + n * loopPeriodCtx);
  const targetReleaseCtx = wrapContextTimes[2] + 0.15;
  await wait(Math.max(0, (targetReleaseCtx - ctx.currentTime) * 1000));

  const releaseCommandCtx = ctx.currentTime;
  engine.toggleLoop(1);
  const releaseStartedAtCtx = deck.startedAtCtx;
  const releaseStartOffset = deck.startOffset;
  const loopReleased = !deck.isLooping && Boolean(deck.source && !deck.source.loop);
  check(loopReleased, 'production loop release replaced the looping source with normal playback');
  await wait(250);

  const capture = await tap.stop();
  tap = null;
  check(capture.contiguous && capture.droppedFrames === 0 && !capture.limitExceeded,
    'production master PCM capture is contiguous with zero dropped frames and no buffer limit');
  check(!capture.telemetryOverflow && capture.frames > 0,
    'production master PCM callback telemetry is complete and non-empty');

  const absoluteWrapFrames = wrapContextTimes.map((time) => Math.round(time * capture.sampleRate));
  const releaseAbsoluteFrame = Math.round(releaseStartedAtCtx * capture.sampleRate);
  const measurements = measureCapture(capture.samples, capture.sampleRate, capture.armFrame,
    [...absoluteWrapFrames, releaseAbsoluteFrame]);
  const boundaryMetrics = measurements.boundaryMetrics;
  const loopWrapMetrics = boundaryMetrics.slice(0, 3);
  const releaseMetrics = boundaryMetrics[3];
  const captureMetrics = {
    demoKey,
    trackBpm: track.bpm,
    trackDurationSec: track.duration,
    sampleRate: capture.sampleRate,
    frames: capture.frames,
    firstFrame: capture.firstFrame,
    lastFrameExclusive: capture.lastFrameExclusive,
    droppedFrames: capture.droppedFrames,
    contiguous: capture.contiguous,
    gapRanges: JSON.stringify(capture.gapRanges),
    telemetryOverflow: capture.telemetryOverflow,
    callbackCount: capture.callbackCount,
    armFrame: capture.armFrame,
    readyFrame: capture.readyFrame,
    readyElapsedFrames: capture.readyElapsedFrames,
    readyConsecutiveCallbacks: capture.readyConsecutiveCallbacks,
    loopCommandCtx,
    loopStart,
    loopEnd,
    loopLengthSec,
    loopStartOffset,
    loopStartedAtCtx,
    playbackRate,
    wrapContextTimes: JSON.stringify(wrapContextTimes),
    wrapAbsoluteFrames: JSON.stringify(absoluteWrapFrames),
    wrapBoundaryMetrics: JSON.stringify(loopWrapMetrics),
    releaseCommandCtx,
    releaseStartedAtCtx,
    releaseStartOffset,
    releaseAbsoluteFrame,
    releaseBoundaryMetrics: JSON.stringify(releaseMetrics),
    peak: measurements.peak,
    rms: measurements.rms,
    leftRms: measurements.leftRms,
    rightRms: measurements.rightRms,
    clippedSamples: measurements.clippedSamples,
    p99LocalStepLeft: measurements.p99LocalStepLeft,
    p99LocalStepRight: measurements.p99LocalStepRight,
    p999LocalStepLeft: measurements.p999LocalStepLeft,
    p999LocalStepRight: measurements.p999LocalStepRight,
  };
  check(absoluteWrapFrames.every((frame) => frame > capture.armFrame &&
    frame < capture.lastFrameExclusive!), 'all three production loop-wrap boundaries are inside the captured PCM window');
  check(releaseAbsoluteFrame > capture.armFrame && releaseAbsoluteFrame < capture.lastFrameExclusive!,
    'production loop-release source replacement is inside the captured PCM window');
  check(boundaryMetrics.every((item) => Number.isFinite(item.maxJump) &&
    Number.isFinite(item.leftBoundaryRms) && Number.isFinite(item.rightBoundaryRms)),
    'all production loop-wrap and release boundary measurements are finite');

  report('passed', captureMetrics, Array.from(capture.samples));
}

main().catch((error) => {
  report('failed', undefined, undefined, error instanceof Error ? error.stack || error.message : String(error));
}).finally(async () => {
  try { tap?.dispose(); } catch { /* already disposed */ }
  try { engine.pause(); } catch { /* engine may not have initialized */ }
  try { if (context && context.state !== 'closed') await context.close(); } catch { /* already closed */ }
});
