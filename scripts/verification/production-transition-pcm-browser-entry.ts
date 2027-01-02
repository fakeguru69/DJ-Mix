import { DjAudioEngine } from '../../src/audio/djAudioEngine';
import type { EngineSnapshot, Track, TransitionPlan } from '../../src/types/dj';
import { PcmCaptureTap } from './pcmCaptureTap';
import { ANALYSIS_VERSION } from '../../src/audio/audioAnalyzer';

declare global {
  interface Window {
    __DJ_TRANSITION_PCM_TEST__?: {
      status: 'running' | 'passed' | 'failed';
      details: string[];
      metrics?: Record<string, number | string | boolean | null>;
      error?: string;
      pcmSamples?: number[];
      callbackTelemetry?: number[];
    };
    __DJ_TRANSITION_TIMELINE_ONLY__?: boolean;
    __DJ_TRANSITION_PCM_COPY_DISABLED__?: boolean;
    __DJ_TRANSITION_PCM_READINESS_GATED__?: boolean;
    __DJ_TRANSITION_PCM_ATTACH_DELAY_MS__?: number;
    __DJ_TRANSITION_PCM_OBSERVER_ORDER__?: 'timeline-first' | 'capture-first';
    __DJ_TRANSITION_PCM_PRIME_BEFORE_CAPTURE__?: boolean;
    __DJ_TRANSITION_PCM_READY_WARMUP_MS__?: number;
    __DJ_TRANSITION_PCM_READY_CALLBACKS__?: number;
    __DJ_TRANSITION_PCM_READINESS_EXPERIMENT__?: boolean;
  }
}
const details: string[] = [];
let retainedPcmSamples: number[] | undefined;
let retainedCallbackTelemetry: number[] | undefined;
let retainedFailureMetrics: Record<string, number | string | boolean | null> | undefined;
const report = (status: 'running' | 'passed' | 'failed', metrics?: Record<string, number | string | boolean | null>, error?: string) => {
  const finalMetrics = metrics ?? retainedFailureMetrics;
  window.__DJ_TRANSITION_PCM_TEST__ = {
    status, details: [...details],
    ...(finalMetrics ? { metrics: finalMetrics } : {}),
    ...(error ? { error } : {}),
    ...(retainedPcmSamples ? { pcmSamples: retainedPcmSamples } : {}),
    ...(retainedCallbackTelemetry ? { callbackTelemetry: retainedCallbackTelemetry } : {}),
  };
  const output = document.querySelector('#result');
  if (output) output.textContent = JSON.stringify({ ...window.__DJ_TRANSITION_PCM_TEST__, pcmSamples: undefined }, null, 2);
};
type PlaybackStatsSnapshot = { underrunDuration?: number; underrunEvents?: number; totalDuration?: number; averageLatency?: number; minimumLatency?: number; maximumLatency?: number };
function readOutputPathSnapshot(ctx: AudioContext, prefix: 'outputStart' | 'outputStop'): Record<string, number | string | boolean | null> {
  const extended = ctx as unknown as { playbackStats?: PlaybackStatsSnapshot; getOutputTimestamp?: () => { contextTime: number; performanceTime: number }; outputLatency?: number; baseLatency?: number };
  let timestamp: { contextTime: number; performanceTime: number } | null = null;
  try { timestamp = extended.getOutputTimestamp?.() ?? null; } catch { /* optional telemetry */ }
  const stats = extended.playbackStats;
  const key = (suffix: string) => prefix + suffix;
  return {
    [key('ContextTime')]: ctx.currentTime, [key('ContextState')]: ctx.state,
    [key('PerformanceNowMs')]: performance.now(), [key('BaseLatencySec')]: extended.baseLatency ?? null,
    [key('OutputLatencySec')]: extended.outputLatency ?? null,
    [key('TimestampContextTime')]: timestamp?.contextTime ?? null,
    [key('TimestampPerformanceTime')]: timestamp?.performanceTime ?? null,
    [key('PlaybackStatsSupported')]: Boolean(stats),
    [key('UnderrunDurationSec')]: stats?.underrunDuration ?? null,
    [key('UnderrunEvents')]: stats?.underrunEvents ?? null,
    [key('PlaybackTotalDurationSec')]: stats?.totalDuration ?? null,
    [key('AverageLatencySec')]: stats?.averageLatency ?? null,
    [key('MinimumLatencySec')]: stats?.minimumLatency ?? null,
    [key('MaximumLatencySec')]: stats?.maximumLatency ?? null,
  };
}
const check = (condition: unknown, message: string) => {
  if (!condition) throw new Error(message);
  details.push(message);
  report('running');
};
const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

const outgoing: Track = {
  id: 'pcm-transition-outgoing', title: 'PCM Transition Outgoing', artist: 'Verification Fixture',
  genre: 'House', source: 'demo', demoKey: 'deephouse', duration: 61.94, bpm: 124,
  analysisVersion: ANALYSIS_VERSION,
  musicalKey: '8A', energyScore: 0.65, cueInSec: 0, dropSec: 15.48, breakdownSec: 30.97,
  outroStartSec: 46.45, waveformPeaks: [], createdAt: 1,
};
const incoming: Track = { ...outgoing, id: 'pcm-transition-incoming', title: 'PCM Transition Incoming', demoKey: 'techhouse' };
const plan: TransitionPlan = {
  fromTrackId: outgoing.id, toTrackId: incoming.id, technique: 'phrase_fade', bars: 1,
  mixOutSec: 8, mixInSec: 0, syncRate: 1, punch: false, midCutDb: 0, showcase: false,
  scratchPattern: 'baby', entryPoint: 'auto',
  fx: { riserRoll: false, subBoom: false, reverseSwell: false },
  reason: 'first complete production PCM transition capture', isManualOverride: true,
  bpmRatio: 1, harmonicLabel: 'same key', check: { verdict: 'works', items: [], penalty: 0 },
  cueShift: { applied: 0, canEarlier: false, canLater: false },
  inShift: { applied: 0, canEarlier: false, canLater: false }, alternatives: [],
};

let snapshot: EngineSnapshot | null = null;
let advanced = 0;
const engine = new DjAudioEngine({
  onSnapshot: (value) => { snapshot = value; },
  onTrackAdvanced: () => { advanced += 1; },
  onTrackWaveformReady: () => {},
  getNextTransitionPlan: () => null,
  onTrackAnalyzed: () => {},
  onTrackUnavailable: () => {},
}, () => new AudioContext());

type TimelineResult = {
  callbackCount: number; renderedFrames: number; droppedFrames: number;
  firstFrame: number | null; lastFrameExclusive: number | null;
  firstGap: { startFrame: number; endFrame: number } | null;
  lastGap: { startFrame: number; endFrame: number } | null;
  gapCount: number; largestGapFrames: number;
  minQuantumFrames: number | null; maxQuantumFrames: number;
  observedCallbackCount: number; observedDroppedFrames: number; observedGapCount: number; observedOverlapCount: number;
  observedFirstFrame: number | null; observedLastFrameExclusive: number | null;
  observedFirstGap: { startFrame: number; endFrame: number } | null; observedLastGap: { startFrame: number; endFrame: number } | null;
  observedLargestGapFrames: number; observedMinQuantumFrames: number | null; observedMaxQuantumFrames: number;
  armFrame: number | null; armCallbackIndex: number;
};

async function measureMinimalTimeline(ctx: AudioContext, durationMs: number): Promise<TimelineResult> {
  await ctx.audioWorklet.addModule(new URL('./dj-pcm-capture-worklet.js', import.meta.url).href);
  const node = new AudioWorkletNode(ctx, 'dj-pcm-timeline-probe', {
    numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2],
    channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'discrete',
  });
  const source = ctx.createConstantSource();
  source.offset.value = 0.125;
  source.connect(node);
  node.connect(ctx.destination);
  const complete = new Promise<TimelineResult>((resolve, reject) => {
    const timeout = window.setTimeout(() => reject(new Error('minimal timeline probe timed out')), 8000);
    node.port.onmessage = (event: MessageEvent) => {
      if (event.data?.type !== 'timeline-complete') return;
      window.clearTimeout(timeout);
      resolve(event.data as TimelineResult);
    };
  });
  source.start();
  node.port.postMessage({ type: 'start' });
  await wait(durationMs);
  node.port.postMessage({ type: 'stop' });
  try {
    return await complete;
  } finally {
    try { source.stop(); } catch { /* already stopped */ }
    source.disconnect();
    node.disconnect();
    node.port.close();
  }
}

async function measureTimelineOnSource(ctx: AudioContext, source: AudioNode, durationMs: number): Promise<TimelineResult> {
  await ctx.audioWorklet.addModule(new URL('./dj-pcm-capture-worklet.js', import.meta.url).href);
  const node = new AudioWorkletNode(ctx, 'dj-pcm-timeline-probe', {
    numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2],
    channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'discrete',
  });
  source.connect(node);
  node.connect(ctx.destination);
  const complete = new Promise<TimelineResult>((resolve, reject) => {
    const timeout = window.setTimeout(() => reject(new Error('same-graph timeline probe timed out')), 8000);
    node.port.onmessage = (event: MessageEvent) => {
      if (event.data?.type !== 'timeline-complete') return;
      window.clearTimeout(timeout);
      resolve(event.data as TimelineResult);
    };
  });
  node.port.postMessage({ type: 'start' });
  await wait(durationMs);
  node.port.postMessage({ type: 'stop' });
  try {
    return await complete;
  } finally {
    try { source.disconnect(node); } catch { /* observer may already be detached */ }
    node.disconnect();
    node.port.close();
  }
}

async function measureCaptureProbe(ctx: AudioContext, source: AudioNode, durationMs: number, copySamples = false) {
  const probeTap = await PcmCaptureTap.attach(ctx, source, {
    maxFrames: ctx.sampleRate * 30, timeoutMs: 10000, copySamples, maxTelemetryCallbacks: 2048,
  });
  try {
    probeTap.start();
    await wait(durationMs);
    return await probeTap.stop();
  } catch (error) {
    probeTap.dispose();
    throw error;
  }
}

function summarizeCaptureProbe(result: Awaited<ReturnType<typeof measureCaptureProbe>>) {
  let preArmGapFrames = 0, armedGapFrames = 0, preArmOverlapCallbacks = 0, armedOverlapCallbacks = 0;
  for (let i = 0; i < result.callbackCount && (i + 1) * 6 <= result.callbackTelemetry.length; i += 1) {
    const delta = result.callbackTelemetry[i * 6 + 4];
    const frame = result.callbackTelemetry[i * 6 + 1];
    if (delta > 0) {
      if (i < result.armCallbackIndex) preArmGapFrames += delta;
      else armedGapFrames += delta;
    } else if (delta < 0) {
      if (i < result.armCallbackIndex) preArmOverlapCallbacks += 1;
      else armedOverlapCallbacks += 1;
    }
  }
  return {
    callbacks: result.callbackCount, telemetryOverflow: result.telemetryOverflow,
    armCallbackIndex: result.armCallbackIndex, armFrame: result.armFrame,
    droppedFrames: result.droppedFrames, contiguous: result.contiguous,
    preArmGapFrames, armedGapFrames, preArmOverlapCallbacks, armedOverlapCallbacks,
  };
}

async function runTransitionCaptureProbe(
  ctx: AudioContext, master: GainNode, copySamples: boolean,
): Promise<Record<string, unknown>> {
  await engine.playTrack(outgoing);
  const probeTap = await PcmCaptureTap.attach(ctx, master, {
    maxFrames: ctx.sampleRate * 30, timeoutMs: 30000, copySamples,
  });
  try {
    probeTap.start();
    await wait(100);
    const commandCtx = ctx.currentTime;
    await engine.executeTransition(incoming, plan, 8.0);
    const internal = engine as unknown as { transitionStartCtx: number; transitionDurSec: number; isTransitioning: boolean };
    const transitionStartCtx = internal.transitionStartCtx;
    const transitionEndCtx = transitionStartCtx + internal.transitionDurSec;
    const remainingMs = Math.max(0, (transitionEndCtx - ctx.currentTime) * 1000);
    const deadline = performance.now() + Math.max(15000, remainingMs + 10000);
    while (engine.getRunningMix() !== null && performance.now() < deadline) await wait(40);
    if (engine.getRunningMix() !== null || internal.isTransitioning) {
      throw new Error(`same-context ${copySamples ? 'copy-enabled' : 'no-copy'} capture transition did not complete`);
    }
    await wait(300);
    const capture = await probeTap.stop();
    return {
      commandCtx, transitionStartCtx, transitionEndCtx,
      capture: summarizeCaptureProbe(capture),
    };
  } catch (error) {
    probeTap.dispose();
    throw error;
  }
}

async function run(): Promise<void> {
  let tap: PcmCaptureTap | null = null;
  let timelineNode: AudioWorkletNode | null = null;
  let observerAttachCtx: number | null = null;
  let observerStartCommandCtx: number | null = null;
  let observerStopCommandCtx: number | null = null;
  let transitionCommandCtx: number | null = null;
  let outputStart: Record<string, number | string | boolean | null> = {};
  let outputStop: Record<string, number | string | boolean | null> = {};
  try {
    const timelineOnly = window.__DJ_TRANSITION_TIMELINE_ONLY__ === true;
    const pcmCopyDisabled = window.__DJ_TRANSITION_PCM_COPY_DISABLED__ === true;
    const readinessGated = window.__DJ_TRANSITION_PCM_READINESS_GATED__ === true;
    const captureAttachDelayMs = Math.max(0, window.__DJ_TRANSITION_PCM_ATTACH_DELAY_MS__ ?? 0);
    const readinessWarmupMs = Math.max(250, window.__DJ_TRANSITION_PCM_READY_WARMUP_MS__ ?? 250);
    const readinessCallbacks = Math.max(32, window.__DJ_TRANSITION_PCM_READY_CALLBACKS__ ?? 32);
    const observerOrder = window.__DJ_TRANSITION_PCM_OBSERVER_ORDER__ ?? 'timeline-first';
    const primeBeforeCapture = window.__DJ_TRANSITION_PCM_PRIME_BEFORE_CAPTURE__ === true;
    const readinessExperiment = window.__DJ_TRANSITION_PCM_READINESS_EXPERIMENT__ === true;
    if (timelineOnly) {
      // Repeat fresh-context startup five times before the production graph exists.
      const freshRuns: TimelineResult[] = [];
      for (let repetition = 0; repetition < 5; repetition += 1) {
        const freshContext = new AudioContext();
        try {
          await freshContext.resume();
          freshRuns.push(await measureMinimalTimeline(freshContext, 1200));
        } finally {
          await freshContext.close();
        }
      }
      const freshGapTrials = freshRuns.filter((item) => item.observedDroppedFrames > 0 || item.observedOverlapCount > 0).length;
      const freshGapFrames = freshRuns.reduce((total, item) => total + item.observedDroppedFrames, 0);
      details.push(`DIAGNOSTIC: fresh-context minimal graph, five fresh contexts; startup-discontinuous=${freshGapTrials}/5, startup-gap-frames=${freshGapFrames}, startup-overlaps=${freshRuns.reduce((total, item) => total + item.observedOverlapCount, 0)}, traces=${JSON.stringify(freshRuns.map((item) => ({ startupDropped: item.observedDroppedFrames, startupGaps: item.observedGapCount, startupOverlaps: item.observedOverlapCount, firstGap: item.observedFirstGap, armFrame: item.armFrame }))) }. Not physical output continuity.`);
    }
    await engine.playTrack(outgoing);
    const internal = engine as unknown as {
      ctx: AudioContext | null; masterGain: GainNode | null;
      deckA: { nodes: { chopperGate: AudioNode; channelLow: BiquadFilterNode } };
      deckB: { nodes: { chopperGate: AudioNode; channelLow: BiquadFilterNode } };
      activeDeckId: 'A' | 'B'; bufferCache: Map<string, AudioBuffer>;
      transitionStartCtx: number; transitionDurSec: number; isTransitioning: boolean;
    };
    const ctx = internal.ctx;
    const master = internal.masterGain;
    check(Boolean(ctx && master), 'production engine exposes its live AudioContext and master GainNode to the test harness');
    check(ctx!.state === 'running', `production AudioContext is running (state=${ctx!.state})`);
    check(snapshot?.isPlaying === true, 'production engine is playing the outgoing demo track');

    if (primeBeforeCapture && !timelineOnly) {
      // Exercise one complete production transition without an observer before
      // attaching the acceptance capture. This isolates engine/context warm-up
      // from PCM worklet attachment; the priming output is not captured.
      await engine.executeTransition(incoming, plan, 8.0);
      const primeStartCtx = internal.transitionStartCtx;
      const primeEndCtx = primeStartCtx + internal.transitionDurSec;
      const primeDeadline = performance.now() + Math.max(15000, (primeEndCtx - ctx!.currentTime) * 1000 + 10000);
      while (engine.getRunningMix() !== null && performance.now() < primeDeadline) await wait(40);
      check(engine.getRunningMix() === null && !internal.isTransitioning,
        `uncaptured priming transition completes (ctxNow=${ctx!.currentTime.toFixed(3)}, end=${primeEndCtx.toFixed(3)})`);
      await wait(300);
      await engine.playTrack(outgoing);
      advanced = 0;
      details.push(`DIAGNOSTIC: completed one uncaptured production transition in this fresh context, then reset to the outgoing track before attaching the strict PCM observer; primeStartCtx=${primeStartCtx.toFixed(3)}, primeEndCtx=${primeEndCtx.toFixed(3)}. Priming transition PCM is intentionally not part of acceptance capture.`);
    }

    let timelineComplete: Promise<TimelineResult> | null = null;
    if (timelineOnly) {
      // Repeat the constant-source observer branch five times in the already-running production AudioContext.
      const baselineRuns: TimelineResult[] = [];
      for (let repetition = 0; repetition < 5; repetition += 1) {
        baselineRuns.push(await measureMinimalTimeline(ctx!, 1200));
      }
      const baselineGapTrials = baselineRuns.filter((item) => item.observedDroppedFrames > 0 || item.observedOverlapCount > 0).length;
      const baselineGapFrames = baselineRuns.reduce((total, item) => total + item.observedDroppedFrames, 0);
      details.push(`DIAGNOSTIC: same production-context constant-source graph, five sequential observers; startup-discontinuous=${baselineGapTrials}/5, startup-gap-frames=${baselineGapFrames}, startup-overlaps=${baselineRuns.reduce((total, item) => total + item.observedOverlapCount, 0)}, traces=${JSON.stringify(baselineRuns.map((item) => ({ startupDropped: item.observedDroppedFrames, startupGaps: item.observedGapCount, startupOverlaps: item.observedOverlapCount, firstGap: item.observedFirstGap, armFrame: item.armFrame }))) }.`);

      // Same running context and production master source; attach exactly one observer at a time.
      // Alternate observer order across five steady-programme pairs to reduce order bias.
      const sameGraphComparison: Array<Record<string, unknown>> = [];
      for (let repetition = 0; repetition < 5; repetition += 1) {
        let timelineSummary: Record<string, unknown>;
        let captureSummary: Record<string, unknown>;
        if (repetition % 2 === 0) {
          const timelineProbe = await measureTimelineOnSource(ctx!, master!, 500);
          timelineSummary = {
            observedDroppedFrames: timelineProbe.observedDroppedFrames,
            observedGapCount: timelineProbe.observedGapCount,
            observedOverlapCount: timelineProbe.observedOverlapCount,
            armedDroppedFrames: timelineProbe.droppedFrames,
            armCallbackIndex: timelineProbe.armCallbackIndex,
          };
          captureSummary = summarizeCaptureProbe(await measureCaptureProbe(ctx!, master!, 500, false));
        } else {
          captureSummary = summarizeCaptureProbe(await measureCaptureProbe(ctx!, master!, 500, false));
          const timelineProbe = await measureTimelineOnSource(ctx!, master!, 500);
          timelineSummary = {
            observedDroppedFrames: timelineProbe.observedDroppedFrames,
            observedGapCount: timelineProbe.observedGapCount,
            observedOverlapCount: timelineProbe.observedOverlapCount,
            armedDroppedFrames: timelineProbe.droppedFrames,
            armCallbackIndex: timelineProbe.armCallbackIndex,
          };
        }
        sameGraphComparison.push({ repetition: repetition + 1, firstObserver: repetition % 2 === 0 ? 'minimal-timeline' : 'no-copy-capture', timeline: timelineSummary, capture: captureSummary });
      }
      details.push(`DIAGNOSTIC: same running production context/master graph, one observer at a time, five alternating-order steady-programme pairs (500 ms each); comparison=${JSON.stringify(sameGraphComparison)}. This compares observer callback telemetry, not physical output.`);
      // Reverse observer order between push and PR workflows to expose order bias.
      if (observerOrder === 'capture-first') {
        const copyFirst = await runTransitionCaptureProbe(ctx!, master!, true);
        details.push(`DIAGNOSTIC: transition-loaded copy-enabled capture before timeline observer; result=${JSON.stringify(copyFirst)}.`);
        const noCopySecond = await runTransitionCaptureProbe(ctx!, master!, false);
        details.push(`DIAGNOSTIC: transition-loaded no-copy capture before timeline observer; result=${JSON.stringify(noCopySecond)}.`);
      }
      await engine.playTrack(outgoing);
      // Do not stop here on a baseline gap: collect the production-master
      // condition too, so this run can distinguish context-wide from branch
      // specific behaviour. The final production observer gate stays strict.

      timelineNode = new AudioWorkletNode(ctx!, 'dj-pcm-timeline-probe', {
        numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2],
        channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'discrete',
      });
      master!.connect(timelineNode);
      timelineNode.connect(ctx!.destination);
      observerAttachCtx = ctx!.currentTime;
      timelineComplete = new Promise<TimelineResult>((resolve, reject) => {
        const timeout = window.setTimeout(() => reject(new Error('production timeline probe timed out')), 20000);
        timelineNode!.port.onmessage = (event: MessageEvent) => {
          if (event.data?.type !== 'timeline-complete') return;
          window.clearTimeout(timeout);
          resolve(event.data);
        };
      });
      observerStartCommandCtx = ctx!.currentTime;
      outputStart = readOutputPathSnapshot(ctx!, 'outputStart');
      timelineNode.port.postMessage({ type: 'start' });
    } else {
      // The PCM worklet is the sole observer in the paired production capture.
      // A second AudioWorklet adds render-thread load and can perturb the timeline
      // being measured. Its own currentFrame gap detector is the acceptance source.
      if (captureAttachDelayMs > 0) {
        details.push(`DIAGNOSTIC: delayed observer attachment by ${captureAttachDelayMs} ms after production engine playTrack; no capture node existed during this wait.`);
        await wait(captureAttachDelayMs);
      }
      tap = await PcmCaptureTap.attach(ctx!, master!, { maxFrames: ctx!.sampleRate * 30, timeoutMs: 30000, copySamples: !pcmCopyDisabled, readyWarmupMs: readinessWarmupMs, readyConsecutiveCallbacks: readinessCallbacks });
      observerAttachCtx = ctx!.currentTime;
      if (readinessGated) {
        const ready = await tap.waitUntilReady();
        details.push(`DIAGNOSTIC: readiness gate observed ${readinessWarmupMs} ms worklet warm-up and ${ready.consecutiveCallbacks} consecutive contiguous callbacks (required=${readinessCallbacks}) (ready callback=${ready.callbackIndex}, frame=${ready.frame}, elapsedFrames=${ready.elapsedFrames}).`);
      }
      observerStartCommandCtx = ctx!.currentTime;
      outputStart = readOutputPathSnapshot(ctx!, 'outputStart');
      tap.start();
    }
    await wait(100);
    transitionCommandCtx = ctx!.currentTime;
    await engine.executeTransition(incoming, plan, 8.0);
    check(engine.getRunningMix() !== null && internal.isTransitioning,
      'phrase_fade schedules through production DjAudioEngine.executeTransition()');
    const transitionStartCtx = internal.transitionStartCtx;
    const transitionEndCtx = transitionStartCtx + internal.transitionDurSec;
    check(transitionStartCtx > transitionCommandCtx! && transitionEndCtx > transitionStartCtx,
      'production transition has a future start and a finite scheduled end');

    // The production engine deliberately snaps a transition to a future phrase
    // boundary after preparation. Derive the wait budget from that scheduled clock
    // time instead of assuming the move will finish within 15 wall-clock seconds.
    const remainingToFinishMs = Math.max(0, (transitionEndCtx - ctx!.currentTime) * 1000);
    const deadline = performance.now() + Math.max(15000, remainingToFinishMs + 10000);
    while (engine.getRunningMix() !== null && performance.now() < deadline) await wait(40);
    check(engine.getRunningMix() === null && !internal.isTransitioning,
      `production transition reaches scheduled completion without aborting (ctxNow=${ctx!.currentTime.toFixed(3)}, end=${transitionEndCtx.toFixed(3)}, remainingMs=${Math.max(0, (transitionEndCtx - ctx!.currentTime) * 1000).toFixed(0)})`);
    const activeId = snapshot?.activeDeck === 'A' ? snapshot.deckA.trackId : snapshot?.deckB.trackId;
    check(activeId === incoming.id && advanced === (timelineOnly && observerOrder === 'capture-first' ? 3 : 1),
      `production engine completes exactly one handoff to incoming track (active=${activeId}, callbacks=${advanced})`);

    await wait(300);
    outputStop = readOutputPathSnapshot(ctx!, 'outputStop');
    observerStopCommandCtx = ctx!.currentTime;
    const pcm = tap ? await tap.stop() : null;
    tap = null;
    const timeline = timelineNode && timelineComplete ? (timelineNode.port.postMessage({ type: 'stop' }), await timelineComplete) : null;
    timelineNode?.disconnect();
    timelineNode?.port.close();
    timelineNode = null;
    if (!pcm && timeline) {
      // In timeline-first order, run the two capture observers after the timeline
      // transition. In capture-first order they were run before it above.
      if (observerOrder !== 'capture-first') {
        const noCopyComparison = await runTransitionCaptureProbe(ctx!, master!, false);
        details.push(`DIAGNOSTIC: same-context transition-loaded no-copy capture after timeline observer; result=${JSON.stringify(noCopyComparison)}.`);
        const copyComparison = await runTransitionCaptureProbe(ctx!, master!, true);
        details.push(`DIAGNOSTIC: same-context transition-loaded copy-enabled capture after no-copy observer; result=${JSON.stringify(copyComparison)}.`);
      }

      const timelineMetrics = {
        sampleRate: ctx!.sampleRate, timelineCallbacks: timeline.callbackCount,
        timelineRenderedFrames: timeline.renderedFrames, timelineDroppedFrames: timeline.droppedFrames,
        timelineFirstFrame: timeline.firstFrame, timelineLastFrameExclusive: timeline.lastFrameExclusive,
        timelineFirstGap: JSON.stringify(timeline.firstGap), timelineLastGap: JSON.stringify(timeline.lastGap),
        timelineGapCount: timeline.gapCount, timelineLargestGapFrames: timeline.largestGapFrames,
        timelineMinQuantumFrames: timeline.minQuantumFrames ?? 0, timelineMaxQuantumFrames: timeline.maxQuantumFrames,
        timelineObservedCallbacks: timeline.observedCallbackCount, timelineObservedDroppedFrames: timeline.observedDroppedFrames,
        timelineObservedGapCount: timeline.observedGapCount, timelineObservedOverlapCount: timeline.observedOverlapCount,
        timelineObservedFirstGap: JSON.stringify(timeline.observedFirstGap), timelineArmFrame: timeline.armFrame,
        timelineArmCallbackIndex: timeline.armCallbackIndex,
        observerAttachCtx, observerStartCommandCtx, transitionCommandCtx, observerStopCommandCtx,
        requestedMixAtSec: 8, ...outputStart, ...outputStop,
        transitionStartCtx, transitionEndCtx,
      };
      check(timeline.callbackCount > 0 && timeline.droppedFrames === 0 && timeline.observedDroppedFrames === 0 && timeline.observedOverlapCount === 0,
        `production timeline-only probe is contiguous (callbacks=${timeline.callbackCount}, frames=${timeline.renderedFrames}, dropped=${timeline.droppedFrames}, gaps=${timeline.gapCount}, largestGap=${timeline.largestGapFrames}, quantum=${timeline.minQuantumFrames}-${timeline.maxQuantumFrames}, firstGap=${JSON.stringify(timeline.firstGap)}, lastGap=${JSON.stringify(timeline.lastGap)})`);
      details.push(`DIAGNOSTIC: production-master observer startup history; observed callbacks=${timeline.observedCallbackCount}, pre-arm/observed gaps=${timeline.observedGapCount}, missing frames=${timeline.observedDroppedFrames}, overlaps=${timeline.observedOverlapCount}, first gap=${JSON.stringify(timeline.observedFirstGap)}.`);
      details.push('Evidence scope: production phrase_fade timeline-only run; no PCM copy tap attached and no physical-output continuity verdict.');
      report('passed', timelineMetrics);
      return;
    }
    if (!pcm) throw new Error('production PCM capture did not return a buffer');
    let preArmOverlapCallbacks = 0, armedOverlapCallbacks = 0;
    for (let i = 0; i < pcm.callbackCount && (i + 1) * 6 <= pcm.callbackTelemetry.length; i += 1) {
      const delta = pcm.callbackTelemetry[i * 6 + 4];
      if (delta < 0) {
        if (i < pcm.armCallbackIndex) preArmOverlapCallbacks += 1;
        else armedOverlapCallbacks += 1;
      }
    }
    if (pcmCopyDisabled) {
      const noCopyMetrics = {
        sampleRate: pcm.sampleRate, frames: pcm.frames, durationSec: pcm.frames / pcm.sampleRate,
        droppedFrames: pcm.droppedFrames, gapRanges: JSON.stringify(pcm.gapRanges),
        gapRangesTruncated: pcm.gapRangesTruncated, contiguous: pcm.contiguous,
        limitExceeded: pcm.limitExceeded, copySamples: false,
        firstFrame: pcm.firstFrame, lastFrameExclusive: pcm.lastFrameExclusive,
        observerAttachCtx, observerStartCommandCtx, transitionCommandCtx, observerStopCommandCtx,
        ...outputStart, ...outputStop, transitionStartCtx, transitionEndCtx,
      };
      check(pcm.sampleRate === ctx!.sampleRate, 'no-copy PCM topology reports the production AudioContext sample rate');
      check(pcm.frames > pcm.sampleRate * 4, `no-copy PCM topology spans the complete transition (${(pcm.frames / pcm.sampleRate).toFixed(2)}s)`);
      details.push(`DIAGNOSTIC: no-copy PCM topology completed; continuity=${pcm.contiguous && pcm.droppedFrames === 0 && !pcm.limitExceeded ? 'PASS' : 'FAIL'}; dropped=${pcm.droppedFrames}, ranges=${JSON.stringify(pcm.gapRanges)}, truncated=${pcm.gapRangesTruncated}, overflow=${pcm.limitExceeded}. This mode records the result but does not gate the subsequent copy-enabled acceptance run.`);
      details.push('Evidence scope: production phrase_fade with identical PCM AudioWorklet topology and preallocated buffer, but sample copying disabled; no waveform or audible-quality verdict.');
      report('passed', noCopyMetrics);
      return;
    }
    let peak = 0, sumSquares = 0, leftSquares = 0, rightSquares = 0, finite = true;
    for (let i = 0; i < pcm.samples.length; i += 2) {
      const left = pcm.samples[i], right = pcm.samples[i + 1];
      if (!Number.isFinite(left) || !Number.isFinite(right)) finite = false;
      peak = Math.max(peak, Math.abs(left), Math.abs(right));
      sumSquares += left * left + right * right;
      leftSquares += left * left;
      rightSquares += right * right;
    }
    const rms = Math.sqrt(sumSquares / Math.max(1, pcm.samples.length));
    const leftRms = Math.sqrt(leftSquares / Math.max(1, pcm.frames));
    const rightRms = Math.sqrt(rightSquares / Math.max(1, pcm.frames));
    const preRollMs = ((transitionStartCtx * pcm.sampleRate) - (pcm.firstFrame ?? 0)) * 1000 / pcm.sampleRate;
    const postRollMs = ((pcm.lastFrameExclusive ?? 0) - transitionEndCtx * pcm.sampleRate) * 1000 / pcm.sampleRate;
    const metrics = {
      sampleRate: pcm.sampleRate, frames: pcm.frames, durationSec: pcm.frames / pcm.sampleRate,
      droppedFrames: pcm.droppedFrames, gapRanges: JSON.stringify(pcm.gapRanges),
      gapRangesTruncated: pcm.gapRangesTruncated, contiguous: pcm.contiguous, limitExceeded: pcm.limitExceeded,
      peak, rms, leftRms, rightRms, firstFrame: pcm.firstFrame, lastFrameExclusive: pcm.lastFrameExclusive,
      callbackCount: pcm.callbackCount, totalCallbackCount: pcm.totalCallbackCount,
      telemetryOverflow: pcm.telemetryOverflow, armCallbackIndex: pcm.armCallbackIndex, armFrame: pcm.armFrame,
      preArmOverlapCallbacks, armedOverlapCallbacks,
      readinessGated, captureAttachDelayMs, workletReady: pcm.ready, readyCallbackIndex: pcm.readyCallbackIndex,
      readyFrame: pcm.readyFrame, readyElapsedFrames: pcm.readyElapsedFrames,
      readyConsecutiveCallbacksAtReady: pcm.readyConsecutiveCallbacks,
      observerAttachCtx, observerStartCommandCtx, transitionCommandCtx, observerStopCommandCtx,
        ...outputStart, ...outputStop, transitionStartCtx, transitionEndCtx, preRollMs, postRollMs,
    };
    retainedFailureMetrics = metrics;
    retainedPcmSamples = Array.from(pcm.samples);
    retainedCallbackTelemetry = Array.from(pcm.callbackTelemetry);

    let deckPairMetrics: Record<string, number | string | boolean | null> = {};
    if (readinessExperiment) {
      details.push('DIAGNOSTIC: readiness A/B experiment mode skips same-context repeat and deck-pair diagnostic transitions so each fresh context measures only its primary phrase_fade capture.');
    } else {
      // After the primary (first-transition) strict capture, repeat the same
      // transition twice in this still-running context. First no-copy, then
      // copy-enabled. This tests whether later warmed transitions differ from
      // the first capture without changing the strict acceptance gate.
      const repeatObserverPass = async (copySamples: boolean) => {
        await engine.playTrack(outgoing);
        const repeatTap = await PcmCaptureTap.attach(ctx!, master!, {
          maxFrames: ctx!.sampleRate * 30, timeoutMs: 30000, copySamples,
        });
        repeatTap.start();
        await wait(100);
        const commandCtx = ctx!.currentTime;
        await engine.executeTransition(incoming, plan, 8.0);
        const startCtx = internal.transitionStartCtx;
        const endCtx = startCtx + internal.transitionDurSec;
        const deadline = performance.now() + Math.max(15000, (endCtx - ctx!.currentTime) * 1000 + 10000);
        while (engine.getRunningMix() !== null && performance.now() < deadline) await wait(40);
        check(engine.getRunningMix() === null && !internal.isTransitioning,
          `same-context repeat transition completes (copySamples=${copySamples})`);
        await wait(300);
        const repeated = await repeatTap.stop();
        const summary = summarizeCaptureProbe(repeated);
        details.push(`DIAGNOSTIC: same-context repeat after primary capture, copySamples=${copySamples}, commandCtx=${commandCtx.toFixed(3)}, transitionStartCtx=${startCtx.toFixed(3)}, transitionEndCtx=${endCtx.toFixed(3)}, capture=${JSON.stringify(summary)}. This is observer telemetry, not physical output continuity.`);
      };
      await repeatObserverPass(false);
      await repeatObserverPass(true);
  
      // Diagnostic only: capture the two deck outputs independently in stereo-mono
      // channels (ChannelMerger downmixes each deck to one channel). This verifies
      // the actual production deck gain envelopes without adding a second worklet
      // to the strict master-output acceptance capture above.
      const captureDeckPairPass = async (): Promise<Record<string, number | string | boolean | null>> => {
        // Deterministic two-tone buffers let the combined test measure the real
        // production channel-EQ response, rather than relying on a changing demo
        // programme whose spectral content is not a calibrated reference.
        const eqOutgoing: Track = { ...outgoing, id: 'pcm-eq-fade-outgoing', duration: 20 };
        const eqIncoming: Track = { ...incoming, id: 'pcm-eq-fade-incoming', duration: 20 };
        const toneBuffer = ctx!.createBuffer(2, Math.ceil(ctx!.sampleRate * 20), ctx!.sampleRate);
        for (let channel = 0; channel < 2; channel += 1) {
          const data = toneBuffer.getChannelData(channel);
          for (let frame = 0; frame < data.length; frame += 1) {
            const time = frame / ctx!.sampleRate;
            data[frame] = 0.035 * Math.sin(2 * Math.PI * 80 * time) +
              0.03 * Math.sin(2 * Math.PI * 1000 * time);
          }
        }
        internal.bufferCache.set(eqOutgoing.id, toneBuffer);
        internal.bufferCache.set(eqIncoming.id, toneBuffer);
        await engine.playTrack(eqOutgoing);
        const outgoingDeckId = internal.activeDeckId;
        const outgoingDeck = outgoingDeckId === 'A' ? internal.deckA : internal.deckB;
        const incomingDeck = outgoingDeckId === 'A' ? internal.deckB : internal.deckA;
        // Deck objects are reused across transitions. Explicitly restore neutral
        // channel processing before establishing the pre-transition reference.
        engine.setDeckEq(outgoingDeckId, 'low', 0);
        engine.setDeckEq(outgoingDeckId, 'mid', 0);
        engine.setDeckEq(outgoingDeckId, 'high', 0);
        engine.setDeckReverbSend(outgoingDeckId, 0);
        const merger = ctx!.createChannelMerger(2);
        merger.channelInterpretation = 'speakers';
        let pairTap: PcmCaptureTap | null = null;
        let eqAnalyser: AnalyserNode | null = null;
        let eqAnalyserSink: GainNode | null = null;
        try {
          // Observe the production channel-low filter directly. The post-chopper
          // deck PCM tap below remains the independent fade-envelope measurement;
          // phrase_fade's bass-swap gain must not contaminate the EQ spectrum.
          eqAnalyser = ctx!.createAnalyser();
          eqAnalyser.fftSize = 8192;
          eqAnalyser.smoothingTimeConstant = 0;
          eqAnalyserSink = ctx!.createGain();
          // Keep the diagnostic analyser branch render-active. A mathematically silent
          // sink can be optimized away by browser audio backends, leaving the
          // AnalyserNode's time-domain buffer at zero even while the deck plays.
          // -120 dB is below audibility but avoids a zero-gain pruning ambiguity.
          eqAnalyserSink.gain.value = 1e-6;
          outgoingDeck.nodes.channelLow.connect(eqAnalyser);
          eqAnalyser.connect(eqAnalyserSink);
          eqAnalyserSink.connect(ctx!.destination);
          outgoingDeck.nodes.chopperGate.connect(merger, 0, 0);
          incomingDeck.nodes.chopperGate.connect(merger, 0, 1);
          pairTap = await PcmCaptureTap.attach(ctx!, merger, {
            maxFrames: ctx!.sampleRate * 30, timeoutMs: 30000, copySamples: true,
            readyWarmupMs: 1000, readyConsecutiveCallbacks: 128,
          });
          const ready = await pairTap.waitUntilReady();
          pairTap.start();
          // The baseline window is [-750ms, -250ms] relative to transitionStartCtx.
          // executeTransition schedules that start at least 350ms in the future;
          // allow enough captured history before issuing the command, then enforce
          // exact absolute-frame coverage below rather than silently clipping.
          await wait(1000);
          const commandCtx = ctx!.currentTime;
          const combinedPlan: TransitionPlan = {
            ...plan, fromTrackId: eqOutgoing.id, toTrackId: eqIncoming.id, bars: 4,
          };
          await engine.executeTransition(eqIncoming, combinedPlan, 8.0);
          const startCtx = internal.transitionStartCtx;
          const durationSec = internal.transitionDurSec;
          // transitionDurSec is the complete technique lifetime, not the phrase-fade
          // bass handover time. phrase_fade keeps its outgoing deck alive for four
          // additional beats after hitCtx, then stops/resets that deck. Derive the
          // exact four-beat ramp from the engine's scheduled bar count and total
          // duration so all EQ samples stay inside the audible fade, before teardown.
          const scheduledMix = engine.getRunningMix();
          if (!scheduledMix || !Number.isFinite(scheduledMix.bars) || scheduledMix.bars <= 0) {
            throw new Error('phrase_fade diagnostic cannot recover the scheduled bar count');
          }
          const phraseFadeBeatSec = durationSec / (scheduledMix.bars * 4 + 4);
          const phraseFadeRampStartCtx = startCtx + durationSec - phraseFadeBeatSec * 4;
          const phraseFadeRampEndCtx = startCtx + durationSec;
          if (!(phraseFadeBeatSec > 0) || !(phraseFadeRampStartCtx > startCtx) ||
              !(phraseFadeRampEndCtx > phraseFadeRampStartCtx)) {
            throw new Error('phrase_fade diagnostic derived an invalid four-beat outgoing ramp ' +
              JSON.stringify({ startCtx, durationSec, bars: scheduledMix.bars, phraseFadeBeatSec,
                phraseFadeRampStartCtx, phraseFadeRampEndCtx }));
          }
          details.push('DIAGNOSTIC: phrase_fade outgoing ramp window is derived from the engine scheduled lifetime; ' +
            JSON.stringify({ startCtx, durationSec, bars: scheduledMix.bars, phraseFadeBeatSec,
              phraseFadeRampStartCtx, phraseFadeRampEndCtx }));
          const readChannelLowToneAmplitude = async (frequency: number): Promise<number> => {
            if (!eqAnalyser) throw new Error('production channel-low analyser is not attached');
            // Average three fresh analyser windows. This avoids treating a stale
            // analyser buffer at a graph-reconfiguration boundary as a silent EQ.
            const amplitudes: number[] = [];
            for (let sampleIndex = 0; sampleIndex < 3; sampleIndex += 1) {
              if (sampleIndex > 0) await wait(40);
              const samples = new Float32Array(eqAnalyser.fftSize);
              eqAnalyser.getFloatTimeDomainData(samples);
              let sinProjection = 0, cosProjection = 0, sinEnergy = 0, cosEnergy = 0, sinCos = 0;
              for (let frame = 0; frame < samples.length; frame += 1) {
                const phase = 2 * Math.PI * frequency * frame / ctx!.sampleRate;
                const sin = Math.sin(phase), cos = Math.cos(phase);
                sinProjection += samples[frame] * sin; cosProjection += samples[frame] * cos;
                sinEnergy += sin * sin; cosEnergy += cos * cos; sinCos += sin * cos;
              }
              const determinant = sinEnergy * cosEnergy - sinCos * sinCos;
              if (!(determinant > 0)) throw new Error('channel-low analyser spectral projection is singular');
              const sinCoefficient = (sinProjection * cosEnergy - cosProjection * sinCos) / determinant;
              const cosCoefficient = (cosProjection * sinEnergy - sinProjection * sinCos) / determinant;
              amplitudes.push(Math.hypot(sinCoefficient, cosCoefficient));
            }
            return amplitudes.reduce((sum, value) => sum + value, 0) / amplitudes.length;
          };
          // Establish the neutral reference before transitionStartCtx. The
          // analyser is connected directly to the real channelLow node, before
          // the separate bass-swap and phrase-fade gain stages.
          while (ctx!.currentTime < startCtx - 0.25) await wait(10);
          const baselineLowAmplitude = await readChannelLowToneAmplitude(80);
          const baselineControlAmplitude = await readChannelLowToneAmplitude(1000);
          // The four-beat outgoing gain ramp begins at hitCtx, before the engine's
          // final transition lifetime expires. Sampling after transitionDurSec would
          // read silence because the outgoing source has already been stopped/reset.
          const eqBoostTargetCtx = phraseFadeRampStartCtx + 0.15;
          while (ctx!.currentTime < eqBoostTargetCtx) await wait(10);
          engine.setDeckEq(outgoingDeckId, 'low', 6);
          const eqBoostAppliedCtx = ctx!.currentTime;
          const boostStateDb = (outgoingDeck as unknown as { eq: { lowDb: number } }).eq.lowDb;
          if (boostStateDb !== 6) {
            throw new Error('concurrent +6 dB low-EQ command did not persist during the actual phrase-fade ramp: ' +
              JSON.stringify({ outgoingDeckId, boostStateDb, eqBoostAppliedCtx, startCtx, durationSec }));
          }
          while (ctx!.currentTime < phraseFadeRampStartCtx + 0.50) await wait(10);
          const boostLowAmplitude = await readChannelLowToneAmplitude(80);
          const boostControlAmplitude = await readChannelLowToneAmplitude(1000);
          const eqCutTargetCtx = phraseFadeRampStartCtx + 0.90;
          while (ctx!.currentTime < eqCutTargetCtx) await wait(10);
          engine.setDeckEq(outgoingDeckId, 'low', -12);
          const eqCutAppliedCtx = ctx!.currentTime;
          const appliedLowDb = (outgoingDeck as unknown as { eq: { lowDb: number } }).eq.lowDb;
          if (appliedLowDb !== -12) {
            throw new Error('concurrent -12 dB low-EQ command did not persist during the actual phrase-fade ramp: ' +
              JSON.stringify({ outgoingDeckId, appliedLowDb, eqCutAppliedCtx, startCtx, durationSec }));
          }
          while (ctx!.currentTime < phraseFadeRampStartCtx + 1.25) await wait(10);
          const cutLowAmplitude = await readChannelLowToneAmplitude(80);
          const cutControlAmplitude = await readChannelLowToneAmplitude(1000);
          const endCtx = startCtx + durationSec;
          const deadline = performance.now() + Math.max(15000, (endCtx - ctx!.currentTime) * 1000 + 10000);
          while (engine.getRunningMix() !== null && performance.now() < deadline) await wait(40);
          if (engine.getRunningMix() !== null || internal.isTransitioning) {
            throw new Error('deck-pair diagnostic transition did not complete');
          }
          await wait(700);
          const captured = await pairTap.stop();
          pairTap = null;
          if (!captured.contiguous || captured.droppedFrames !== 0 || captured.limitExceeded) {
            throw new Error('deck-pair PCM capture is not a contiguous absolute-frame sequence; refusing to calculate envelope windows ' +
              JSON.stringify({ contiguous: captured.contiguous, droppedFrames: captured.droppedFrames, limitExceeded: captured.limitExceeded,
                firstFrame: captured.firstFrame, lastFrameExclusive: captured.lastFrameExclusive, frames: captured.frames }));
          }
          const captureFirstFrame = captured.firstFrame;
          const captureLastFrameExclusive = captured.lastFrameExclusive;
          if (captureFirstFrame === null || captureLastFrameExclusive === null ||
              captured.samples.length !== captured.frames * 2) {
            throw new Error('deck-pair PCM capture has inconsistent frame metadata or sample payload');
          }
          const rmsWindow = (channel: number, offsetSec: number, duration: number): { rms: number; frames: number; startFrame: number; endFrameExclusive: number } => {
            if (channel !== 0 && channel !== 1) throw new Error('deck-pair RMS channel must be 0 or 1');
            if (!Number.isFinite(offsetSec) || !Number.isFinite(duration) || duration <= 0) {
              throw new Error('deck-pair RMS window must have finite offset and positive duration');
            }
            const startFrame = Math.round((startCtx + offsetSec) * captured.sampleRate);
            const requestedFrames = Math.max(1, Math.round(duration * captured.sampleRate));
            const endFrameExclusive = startFrame + requestedFrames;
            if (startFrame < captureFirstFrame || endFrameExclusive > captureLastFrameExclusive) {
              throw new Error('deck-pair RMS window is not fully covered by captured PCM; refusing to clip ' +
                JSON.stringify({ channel, startFrame, endFrameExclusive, firstFrame: captureFirstFrame,
                  lastFrameExclusive: captureLastFrameExclusive, requestedFrames }));
            }
            const sampleStart = startFrame - captureFirstFrame;
            let squares = 0;
            for (let frame = 0; frame < requestedFrames; frame += 1) {
              const value = captured.samples[(sampleStart + frame) * 2 + channel];
              if (!Number.isFinite(value)) {
                throw new Error('deck-pair RMS window contains a non-finite sample ' +
                  JSON.stringify({ channel, absoluteFrame: startFrame + frame, value }));
              }
              squares += value * value;
            }
            return { rms: Math.sqrt(squares / requestedFrames), frames: requestedFrames, startFrame, endFrameExclusive };
          };
          const beatSec = 60 / outgoing.bpm;
          const rawFadeSec = Math.max(0, durationSec - beatSec * 4);
          const outgoingBaseline = rmsWindow(0, -0.75, 0.5);
          const outgoingNearEnd = rmsWindow(0, durationSec - 0.65, 0.35);
          const outgoingAfter = rmsWindow(0, durationSec + 0.05, 0.2);
          const incomingEarly = rmsWindow(1, rawFadeSec * 0.15, 0.5);
          const incomingLate = rmsWindow(1, Math.max(0, rawFadeSec - 0.65), 0.5);
          const incomingAfter = rmsWindow(1, rawFadeSec + 0.15, 0.35);
          const outgoingBaselineRms = outgoingBaseline.rms;
          const relativeResponseDb = (lowAmplitude: number, controlAmplitude: number) =>
            20 * Math.log10((lowAmplitude / Math.max(1e-12, controlAmplitude)) /
              (baselineLowAmplitude / Math.max(1e-12, baselineControlAmplitude)));
          const boostResponseDb = relativeResponseDb(boostLowAmplitude, boostControlAmplitude);
          const cutResponseDb = relativeResponseDb(cutLowAmplitude, cutControlAmplitude);
          const boostControlDeltaDb = 20 * Math.log10(boostControlAmplitude / Math.max(1e-12, baselineControlAmplitude));
          const cutControlDeltaDb = 20 * Math.log10(cutControlAmplitude / Math.max(1e-12, baselineControlAmplitude));
          if (![baselineLowAmplitude, baselineControlAmplitude, boostLowAmplitude, boostControlAmplitude,
            cutLowAmplitude, cutControlAmplitude, boostResponseDb, cutResponseDb,
            boostControlDeltaDb, cutControlDeltaDb].every(Number.isFinite) ||
            Math.min(baselineLowAmplitude, baselineControlAmplitude, boostLowAmplitude, boostControlAmplitude,
              cutLowAmplitude, cutControlAmplitude) <= 1e-7) {
            throw new Error('combined EQ spectral fixture is silent or produced non-finite target/control measurements ' +
              JSON.stringify({ outgoingDeckId, baselineLowAmplitude, baselineControlAmplitude, boostLowAmplitude,
                boostControlAmplitude, cutLowAmplitude, cutControlAmplitude, eqLowDb: (outgoingDeck as unknown as { eq: { lowDb: number } }).eq.lowDb,
                analyserFftSize: eqAnalyser?.fftSize, sampleRate: ctx!.sampleRate, contextTime: ctx!.currentTime }));
          }
          if (Math.abs(boostResponseDb - 6) > 0.75 || Math.abs(cutResponseDb + 12) > 0.75 ||
            Math.abs(boostControlDeltaDb) > 0.35 || Math.abs(cutControlDeltaDb) > 0.35) {
            throw new Error('production channel-low spectral response during phrase-fade ramp is outside calibrated bounds ' +
              JSON.stringify({ boostResponseDb, cutResponseDb, boostControlDeltaDb, cutControlDeltaDb,
                expectedBoostDb: 6, expectedCutDb: -12, toleranceTargetDb: 0.75,
                toleranceControlDb: 0.35, direction: outgoingDeckId }));
          }
          const outgoingNearEndRms = outgoingNearEnd.rms;
          const outgoingAfterRms = outgoingAfter.rms;
          const incomingEarlyRms = incomingEarly.rms;
          const incomingLateRms = incomingLate.rms;
          const incomingAfterRms = incomingAfter.rms;
          const summary = summarizeCaptureProbe(captured);
          const result: Record<string, number | string | boolean | null> = {
            direction: outgoingDeckId + '-to-' + (outgoingDeckId === 'A' ? 'B' : 'A'),
            outgoingDeckId, commandCtx, transitionStartCtx: startCtx, transitionDurationSec: durationSec,
            concurrentLowEqDb: appliedLowDb, eqBoostAppliedCtx, eqCutAppliedCtx,
            phraseFadeRampStartCtx, phraseFadeRampEndCtx, phraseFadeBeatSec,
            eqBoostOffsetIntoFadeSec: eqBoostAppliedCtx - phraseFadeRampStartCtx,
            eqCutOffsetIntoFadeSec: eqCutAppliedCtx - phraseFadeRampStartCtx,
            baseline80HzAmplitude: baselineLowAmplitude, baseline1kHzControlAmplitude: baselineControlAmplitude,
            boost80HzAmplitude: boostLowAmplitude, boost1kHzControlAmplitude: boostControlAmplitude,
            cut80HzAmplitude: cutLowAmplitude, cut1kHzControlAmplitude: cutControlAmplitude,
            boostRelativeResponseDb: boostResponseDb, cutRelativeResponseDb: cutResponseDb,
            boostControlDeltaDb, cutControlDeltaDb, spectralTap: 'production channelLow node before bass-swap/fade gain',
            rawFadeSec, readinessCallbackIndex: ready.callbackIndex, readinessFrame: ready.frame,
            captureFrames: captured.frames, captureDroppedFrames: captured.droppedFrames,
            captureContiguous: captured.contiguous, captureTelemetryOverflow: captured.telemetryOverflow,
            preArmGapFrames: summary.preArmGapFrames, armedGapFrames: summary.armedGapFrames,
            baselineWindowFrames: outgoingBaseline.frames, baselineWindowStartFrame: outgoingBaseline.startFrame,
            baselineWindowEndFrameExclusive: outgoingBaseline.endFrameExclusive,
            outgoingNearEndWindowFrames: outgoingNearEnd.frames, outgoingAfterWindowFrames: outgoingAfter.frames,
            incomingEarlyWindowFrames: incomingEarly.frames, incomingLateWindowFrames: incomingLate.frames,
            incomingAfterWindowFrames: incomingAfter.frames,
            outgoingBaselineRms, outgoingNearEndRms, outgoingAfterRms,
            outgoingFadeRatio: outgoingAfterRms / Math.max(1e-9, outgoingBaselineRms),
            incomingEarlyRms, incomingLateRms, incomingAfterRms,
            incomingRiseRatio: incomingLateRms / Math.max(1e-9, incomingEarlyRms),
          };
          details.push('DIAGNOSTIC: independent deck PCM envelope capture ' + JSON.stringify(result) +
            '. Channel 0 is outgoing deck mono, channel 1 incoming deck mono; no audible-quality verdict.');
          return result;
        } finally {
          pairTap?.dispose();
          try { outgoingDeck.nodes.chopperGate.disconnect(merger); } catch { /* already detached */ }
          try { incomingDeck.nodes.chopperGate.disconnect(merger); } catch { /* already detached */ }
          try { merger.disconnect(); } catch { /* already detached */ }
          try { if (eqAnalyser) outgoingDeck.nodes.channelLow.disconnect(eqAnalyser); } catch { /* already detached */ }
          try { eqAnalyser?.disconnect(); } catch { /* already detached */ }
          try { eqAnalyserSink?.disconnect(); } catch { /* already detached */ }
        }
      };
      const deckPairFirst = await captureDeckPairPass();
      const deckPairSecond = await captureDeckPairPass();
      const deckPairDirections = [deckPairFirst.direction, deckPairSecond.direction];
      check(deckPairDirections.includes('A-to-B') && deckPairDirections.includes('B-to-A') &&
        new Set(deckPairDirections).size === 2,
        `independent deck-pair capture exercises both transition directions (directions=${deckPairDirections.join(', ')})`);
      deckPairMetrics = {
        deckPairFirst: JSON.stringify(deckPairFirst), deckPairSecond: JSON.stringify(deckPairSecond),
        deckPairBothDirectionsVerified: true,
      };
      retainedFailureMetrics = { ...metrics, ...deckPairMetrics };
    }

    check(pcm.sampleRate === ctx!.sampleRate, 'captured PCM rate matches the production AudioContext');
    check(pcm.frames > pcm.sampleRate * 4, `capture contains full transition and surrounding programme (${(pcm.frames / pcm.sampleRate).toFixed(2)}s)`);
    check(!pcm.telemetryOverflow, `PCM callback telemetry is complete (callbacks=${pcm.callbackCount}, telemetryCapacity=${pcm.callbackTelemetry.length / 6})`);
    check(armedOverlapCallbacks === 0,
      `armed PCM callback timeline has no backwards frame overlaps (overlaps=${armedOverlapCallbacks}, preArmOverlaps=${preArmOverlapCallbacks})`);
    check(pcm.contiguous && pcm.droppedFrames === 0 && !pcm.limitExceeded,
      `production PCM capture has no gaps or overflow (dropped=${pcm.droppedFrames}, ranges=${JSON.stringify(pcm.gapRanges)}, truncated=${pcm.gapRangesTruncated})`);
    check(finite, 'all captured production PCM samples are finite');
    check(peak > 0.01 && peak < 1.2 && rms > 0.001,
      `production master output is non-silent and bounded (peak=${peak.toFixed(4)}, rms=${rms.toFixed(4)})`);
    check(preRollMs > 0 && postRollMs > 0,
      `capture includes pre-roll and post-roll (pre=${preRollMs.toFixed(1)}ms, post=${postRollMs.toFixed(1)}ms)`);
    check(Math.abs(leftRms - rightRms) < Math.max(leftRms, rightRms) * 0.2,
      `both stereo channels contain programme audio (L=${leftRms.toFixed(4)}, R=${rightRms.toFixed(4)})`);
    details.push('Evidence scope: production phrase_fade PCM captured by a single bounded PCM worklet; its own currentFrame gap detector is authoritative. No audible-quality verdict.');
    report('passed', { ...metrics, ...deckPairMetrics });
  } catch (error) {
    report('failed', retainedFailureMetrics, error instanceof Error ? error.stack || error.message : String(error));
  } finally {
    tap?.dispose();
    if (timelineNode) {
      try { timelineNode.disconnect(); } catch { /* already disconnected */ }
      timelineNode.port.close();
    }
    engine.dispose();
  }
}
void run();
