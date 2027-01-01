import { DjAudioEngine } from '../../src/audio/djAudioEngine';
import type { EngineSnapshot, Track, TransitionPlan } from '../../src/types/dj';
import { PcmCaptureTap } from './pcmCaptureTap';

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
      transitionStartCtx: number; transitionDurSec: number; isTransitioning: boolean;
    };
    const ctx = internal.ctx;
    const master = internal.masterGain;
    check(Boolean(ctx && master), 'production engine exposes its live AudioContext and master GainNode to the test harness');
    check(ctx!.state === 'running', `production AudioContext is running (state=${ctx!.state})`);
    check(snapshot?.isPlaying === true, 'production engine is playing the outgoing demo track');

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
          captureSummary = summarizeCaptureProbe(await measureNoCopyCapture(ctx!, master!, 500));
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
      tap = await PcmCaptureTap.attach(ctx!, master!, { maxFrames: ctx!.sampleRate * 30, timeoutMs: 30000, copySamples: !pcmCopyDisabled });
      observerAttachCtx = ctx!.currentTime;
      if (readinessGated) {
        const ready = await tap.waitUntilReady();
        details.push(`DIAGNOSTIC: readiness gate observed 250 ms worklet warm-up and ${ready.consecutiveCallbacks} consecutive contiguous callbacks (ready callback=${ready.callbackIndex}, frame=${ready.frame}, elapsedFrames=${ready.elapsedFrames}).`);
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
    check(activeId === incoming.id && advanced === 1,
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
      // Run a second, identical production transition in the same AudioContext,
      // with the no-copy capture processor as the sole observer. The timeline
      // observer above has already been detached, so the two processors never
      // compete on the render thread.
      await engine.playTrack(outgoing);
      tap = await PcmCaptureTap.attach(ctx!, master!, {
        maxFrames: ctx!.sampleRate * 30, timeoutMs: 30000, copySamples: false,
      });
      tap.start();
      await wait(100);
      const comparisonCommandCtx = ctx!.currentTime;
      await engine.executeTransition(incoming, plan, 8.0);
      const comparisonTransitionStartCtx = internal.transitionStartCtx;
      const comparisonTransitionEndCtx = comparisonTransitionStartCtx + internal.transitionDurSec;
      const comparisonRemainingMs = Math.max(0, (comparisonTransitionEndCtx - ctx!.currentTime) * 1000);
      const comparisonDeadline = performance.now() + Math.max(15000, comparisonRemainingMs + 10000);
      while (engine.getRunningMix() !== null && performance.now() < comparisonDeadline) await wait(40);
      check(engine.getRunningMix() === null && !internal.isTransitioning,
        `same-context capture comparison transition completes (ctxNow=${ctx!.currentTime.toFixed(3)}, end=${comparisonTransitionEndCtx.toFixed(3)})`);
      await wait(300);
      const comparisonCapture = await tap.stop();
      tap = null;
      const comparisonCaptureSummary = summarizeCaptureProbe(comparisonCapture);
      details.push(`DIAGNOSTIC: same running production context/master graph, transition-loaded second pass with no-copy capture as sole observer; commandCtx=${comparisonCommandCtx.toFixed(3)}, transitionStartCtx=${comparisonTransitionStartCtx.toFixed(3)}, transitionEndCtx=${comparisonTransitionEndCtx.toFixed(3)}, capture=${JSON.stringify(comparisonCaptureSummary)}. Compared with the timeline-only first transition above; not physical output continuity.`);

      // Repeat the same transition once more with sample copying enabled.
      // This isolates the copy loop from the same-context no-copy control above.
      await engine.playTrack(outgoing);
      tap = await PcmCaptureTap.attach(ctx!, master!, {
        maxFrames: ctx!.sampleRate * 30, timeoutMs: 30000, copySamples: true,
      });
      tap.start();
      await wait(100);
      const copyComparisonCommandCtx = ctx!.currentTime;
      await engine.executeTransition(incoming, plan, 8.0);
      const copyComparisonTransitionStartCtx = internal.transitionStartCtx;
      const copyComparisonTransitionEndCtx = copyComparisonTransitionStartCtx + internal.transitionDurSec;
      const copyComparisonRemainingMs = Math.max(0, (copyComparisonTransitionEndCtx - ctx!.currentTime) * 1000);
      const copyComparisonDeadline = performance.now() + Math.max(15000, copyComparisonRemainingMs + 10000);
      while (engine.getRunningMix() !== null && performance.now() < copyComparisonDeadline) await wait(40);
      check(engine.getRunningMix() === null && !internal.isTransitioning,
        `same-context copy-enabled comparison transition completes (ctxNow=${ctx!.currentTime.toFixed(3)}, end=${copyComparisonTransitionEndCtx.toFixed(3)})`);
      await wait(300);
      const copyComparisonCapture = await tap.stop();
      tap = null;
      const copyComparisonCaptureSummary = summarizeCaptureProbe(copyComparisonCapture);
      details.push(`DIAGNOSTIC: same running production context/master graph, transition-loaded third pass with copy-enabled capture as sole observer; commandCtx=${copyComparisonCommandCtx.toFixed(3)}, transitionStartCtx=${copyComparisonTransitionStartCtx.toFixed(3)}, transitionEndCtx=${copyComparisonTransitionEndCtx.toFixed(3)}, capture=${JSON.stringify(copyComparisonCaptureSummary)}. Compared with no-copy second pass; not physical output continuity.`);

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
    report('passed', metrics);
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
