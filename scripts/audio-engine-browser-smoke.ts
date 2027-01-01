import { DjAudioEngine, type EngineCallbacks } from '../src/audio/djAudioEngine';
import { ANALYSIS_VERSION } from '../src/audio/audioAnalyzer';
import { fitLocalBeat } from '../src/audio/alignment';
import { estimatePeak4x } from '../src/audio/peakMath.mjs';
import { MixRecorder } from '../src/audio/mixRecorder';
import { deleteAudioBlob, findMissingLocalTracks, loadAudioBlob, saveAudioBlob } from '../src/audio/audioStorage';
import type { EngineSnapshot, Track, TransitionPlan } from '../src/types/dj';

declare global {
  interface Window {
    __audioSmokeResult?: {
      ok: boolean;
      contextState: string;
      isPlaying: boolean;
      peak: number;
      peak4x?: number;
      filterValue: number;
      transitionCompleted?: boolean;
      loopBuildCompleted?: boolean;
      loopSourcesCleaned?: boolean;
      spaceDropCompleted?: boolean;
      dubBrakeCompleted?: boolean;
      dropTeaseCompleted?: boolean;
      fakeoutDropCompleted?: boolean;
      slipRollCompleted?: boolean;
      spiralRiserCompleted?: boolean;
      backspinCompleted?: boolean;
      vinylBrakeCompleted?: boolean;
      echoOutCompleted?: boolean;
      cancellationRecovered?: boolean;
      contextRecovered?: boolean;
      scrubNodesCleaned?: boolean;
      storageRoundTrip?: boolean;
      naturalEndCleanup?: boolean;
      lifecycleSoakPassed?: boolean;
      lifecycleSoakMeasurements?: unknown;
      publicOperationSequencePassed?: boolean;
      publicOperationMeasurements?: unknown;
      naturalEndDiagnostics?: { handlerRegistered: boolean; sourceCleared: boolean; deckStopped: boolean; activeDeckMatches: boolean; snapshotStopped: boolean; contextTime: number; bufferDuration: number; sourceBufferDuration: number | null; sourceLooping: boolean | null; sourceRate: number | null; deckStartOffset: number | null; deckStartedAt: number | null };
      positionBeforeRecovery?: number;
      positionAfterRecovery?: number;
      transitionExecutionMs?: number;
      outgoingPosition?: number;
      snapshotPosition?: number;
      outgoingRateAtTransition?: number;
      stereoBassRmsLeft?: number;
      stereoBassRmsRight?: number;
      stereoBassCorrelation?: number;
      stereoRecorderRms?: number;
      stereoRecorderPeak?: number;
      stereoRecorderPeak4x?: number;
      stereoRecorderAntiPhasePreserved?: boolean;
      stereoRecorderAsymmetricPreserved?: boolean;
      stereoRecorderMonoPreserved?: boolean;
      stereoRecorderAsymmetricRms?: number;
      stereoRecorderAsymmetricPeak?: number;
      stereoRecorderMonoRms?: number;
      stereoRecorderMonoPeak?: number;
      deckProgrammeOutputPreserved?: boolean;
      deckProgrammeMeasurements?: unknown;
      transientProgrammePreserved?: boolean;
      transientProgramme?: unknown;
      combinedFxPreserved?: boolean;
      combinedFxMeasurements?: unknown;
      rms50?: number;
      rms150?: number;
      rms300?: number;
      rms1000?: number;
      crossover50Db?: number;
      crossover150Db?: number;
      crossover300Db?: number;
      crossoverMaxDeviationDb?: number;
      crossoverDiagnostics?: {
        bodyQ: number;
        body2Q: number;
        bodyFrequencyBase: number;
        body2FrequencyBase: number;
        crossoverFrequency: number;
        bassLpFrequency: number;
        crossoverQ: number;
        bassLpQ: number;
        bodyMagnitudeAtCrossover: number;
        body2MagnitudeAtCrossover: number;
        crossoverMagnitudeAtCrossover: number;
        bassLpMagnitudeAtCrossover: number;
      };
      bassOnly50?: number;
      bassOnly150?: number;
      bassOnly300?: number;
      highOnly50?: number;
      highOnly150?: number;
      highOnly300?: number;
      bassOnly150Db?: number;
      bassOnly300Db?: number;
      highOnly150Db?: number;
      highOnly50Db?: number;
      fitLocalBeatMs?: number;
      error?: string;
    };
  }
}

const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

const track: Track = {
  id: 'browser-audio-smoke',
  title: 'Browser Audio Smoke',
  artist: 'Test Fixture',
  genre: 'house',
  source: 'demo',
  demoKey: 'deephouse',
  duration: 120,
  bpm: 120,
  musicalKey: '8A',
  energyScore: 0.65,
  cueInSec: 0,
  dropSec: 32,
  breakdownSec: 64,
  outroStartSec: 96,
  waveformPeaks: [],
  createdAt: Date.now(),
  analysisVersion: ANALYSIS_VERSION,
  gainTrim: 1,
};

let engine: DjAudioEngine | null = null;
let latestSnapshot: EngineSnapshot | null = null;

const callbacks: EngineCallbacks = {
  onSnapshot: (snapshot) => { latestSnapshot = snapshot; },
  onTrackAdvanced: () => undefined,
  onTrackWaveformReady: () => undefined,
  getNextTransitionPlan: () => null,
  onTrackAnalyzed: () => undefined,
};

async function runAudioSmoke(): Promise<void> {
  const output = document.querySelector<HTMLPreElement>('#result');
  try {
    // Exercise the same IndexedDB path used by local-file imports, including
    // read-back and missing-track detection, before starting audio playback.
    const storageProbeId = `__audio-smoke-${Date.now()}__`;
    const storageBytes = new Uint8Array([0, 17, 128, 255]).buffer;
    await saveAudioBlob(storageProbeId, storageBytes, 'application/octet-stream');
    const storedBytes = await loadAudioBlob(storageProbeId);
    const storagePresence = await findMissingLocalTracks([
      { id: storageProbeId, source: 'local' },
      { id: `${storageProbeId}-missing`, source: 'local' },
    ]);
    const storageRoundTrip = Boolean(storedBytes) &&
      Array.from(new Uint8Array(storedBytes!)).join(',') === '0,17,128,255' &&
      storagePresence.length === 1 && storagePresence[0] === `${storageProbeId}-missing`;
    await deleteAudioBlob(storageProbeId);
    if (!storageRoundTrip) throw new Error('IndexedDB audio storage round-trip or missing-track detection failed');
    engine = new DjAudioEngine(callbacks);
    await engine.playTrack(track, 0);
    const internals = engine as unknown as {
      ctx: AudioContext | null;
      masterGain: GainNode | null;
    };
    const ctx = internals.ctx;
    const masterGain = internals.masterGain;
    if (!ctx || !masterGain || !latestSnapshot?.isPlaying) {
      throw new Error('Engine did not start the synthetic demo track');
    }
    await ctx.resume();

    // MixRecorder's peak diagnostic must not lose anti-phase stereo material
    // to AnalyserNode's specification-mandated mono time-domain downmix.
    const recorderProbeBuffer = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 0.8), ctx.sampleRate);
    const recorderProbeLeft = recorderProbeBuffer.getChannelData(0);
    const recorderProbeRight = recorderProbeBuffer.getChannelData(1);
    for (let i = 0; i < recorderProbeLeft.length; i++) {
      const value = 0.4 * Math.sin((2 * Math.PI * 100 * i) / ctx.sampleRate);
      recorderProbeLeft[i] = value;
      recorderProbeRight[i] = -value;
    }
    const recorderProbeSource = ctx.createBufferSource();
    recorderProbeSource.buffer = recorderProbeBuffer;
    const recorderProbeKeepAlive = ctx.createGain();
    recorderProbeKeepAlive.gain.value = 0;
    recorderProbeSource.connect(recorderProbeKeepAlive);
    recorderProbeKeepAlive.connect(ctx.destination);
    const recorderProbe = new MixRecorder(ctx, recorderProbeSource);
    recorderProbeSource.start(ctx.currentTime + 0.05);
    recorderProbeSource.stop(ctx.currentTime + 0.55);
    await wait(220);
    recorderProbe.sample();
    const recorderProbeSample = (recorderProbe as unknown as {
      samples: Array<{ all: number; peakAll: number; peakAll4x: number }>;
    }).samples.slice(-1)[0];
    const stereoRecorderRms = Math.sqrt(recorderProbeSample?.all ?? 0);
    const stereoRecorderPeak = recorderProbeSample?.peakAll ?? 0;
    const stereoRecorderPeak4x = recorderProbeSample?.peakAll4x ?? 0;
    const stereoRecorderAntiPhasePreserved = stereoRecorderRms > 0.2 && stereoRecorderPeak > 0.3 && stereoRecorderPeak4x > 0.3;
    recorderProbeSource.stop();
    recorderProbeSource.disconnect();
    recorderProbeKeepAlive.disconnect();
    if (!stereoRecorderAntiPhasePreserved) {
      throw new Error(`MixRecorder lost anti-phase stereo peak: sampled=${stereoRecorderPeak}, 4x=${stereoRecorderPeak4x}`);
    }

    // Check channel asymmetry and mono upmix separately. The stereo power
    // average must retain a quiet right channel without discarding the left,
    // and a mono source must remain measurable after the splitter.
    const measureRecorderProbe = async (channels: number, leftAmplitude: number, rightAmplitude: number) => {
      const buffer = ctx.createBuffer(channels, Math.floor(ctx.sampleRate * 0.8), ctx.sampleRate);
      const left = buffer.getChannelData(0);
      const right = channels > 1 ? buffer.getChannelData(1) : null;
      for (let i = 0; i < left.length; i++) {
        const phase = (2 * Math.PI * 100 * i) / ctx.sampleRate;
        left[i] = leftAmplitude * Math.sin(phase);
        if (right) right[i] = rightAmplitude * Math.sin(phase);
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const keepAlive = ctx.createGain();
      keepAlive.gain.value = 0;
      source.connect(keepAlive);
      keepAlive.connect(ctx.destination);
      const recorder = new MixRecorder(ctx, source);
      source.start(ctx.currentTime + 0.05);
      source.stop(ctx.currentTime + 0.55);
      await wait(220);
      recorder.sample();
      const sample = (recorder as unknown as {
        samples: Array<{ all: number; peakAll: number; peakAll4x: number }>;
      }).samples.slice(-1)[0];
      const result = {
        rms: Math.sqrt(sample?.all ?? 0),
        peak: sample?.peakAll ?? 0,
        peak4x: sample?.peakAll4x ?? 0,
      };
      source.disconnect();
      keepAlive.disconnect();
      return result;
    };
    const asymmetricProbe = await measureRecorderProbe(2, 0.4, 0.1);
    const monoProbe = await measureRecorderProbe(1, 0.4, 0);
    const stereoRecorderAsymmetricPreserved = asymmetricProbe.rms > 0.1 &&
      asymmetricProbe.peak > 0.35 && asymmetricProbe.peak < 0.45;
    const stereoRecorderMonoPreserved = monoProbe.rms > 0.18 &&
      monoProbe.peak > 0.35 && monoProbe.peak < 0.45;
    if (!stereoRecorderAsymmetricPreserved || !stereoRecorderMonoPreserved) {
      throw new Error(`MixRecorder asymmetric/mono regression: ${JSON.stringify({ asymmetricProbe, monoProbe })}`);
    }

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 4096;
    const silentTap = ctx.createGain();
    silentTap.gain.value = 0;
    masterGain.connect(analyser);
    analyser.connect(silentTap);
    silentTap.connect(ctx.destination);

    // Exercise actual deck-source -> EQ/crossover -> deck gain/crossfader ->
    // master filter/compressor/master gain output. This is intentionally
    // separate from the low-level crossover-node probe below.
    const audioEngineForProgramme = engine;
    if (!audioEngineForProgramme) throw new Error('Audio engine unavailable for programme probe');
    const graph = audioEngineForProgramme as unknown as {
      deckA: { nodes: { sourceGain: GainNode } };
      deckB: { nodes: { sourceGain: GainNode } };
    };
    const channelSplitter = ctx.createChannelSplitter(2);
    const deckLeftAnalyser = ctx.createAnalyser();
    const deckRightAnalyser = ctx.createAnalyser();
    deckLeftAnalyser.fftSize = 4096;
    deckRightAnalyser.fftSize = 4096;
    const leftSilent = ctx.createGain();
    const rightSilent = ctx.createGain();
    leftSilent.gain.value = 0;
    rightSilent.gain.value = 0;
    masterGain.connect(channelSplitter);
    channelSplitter.connect(deckLeftAnalyser, 0);
    channelSplitter.connect(deckRightAnalyser, 1);
    deckLeftAnalyser.connect(leftSilent);
    deckRightAnalyser.connect(rightSilent);
    leftSilent.connect(ctx.destination);
    rightSilent.connect(ctx.destination);

    const waitForProgrammeAudioTime = async (targetTime: number, label: string) => {
      const deadline = performance.now() + 5000;
      while (ctx.currentTime < targetTime && performance.now() < deadline) {
        await wait(20);
      }
      if (ctx.currentTime < targetTime) {
        throw new Error(`Audio context did not reach scheduled programme probe time for ${label}: current=${ctx.currentTime}, target=${targetTime}, state=${ctx.state}`);
      }
    };
    const measureDeckProgramme = async (crossfader: number, polarityB: 1 | -1, useDeckA: boolean, useDeckB: boolean) => {
      audioEngineForProgramme.pause();
      audioEngineForProgramme.setLiveFilter(0);
      audioEngineForProgramme.setCrossfader(crossfader);
      await wait(100);
      const probeScheduledAt = ctx.currentTime;
      const probeStartAt = probeScheduledAt + 0.04;
      const probeMeasureAt = probeScheduledAt + 0.28;
      const makeSource = (gain: GainNode, polarity: number) => {
        const buffer = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 0.8), ctx.sampleRate);
        const left = buffer.getChannelData(0);
        const right = buffer.getChannelData(1);
        for (let i = 0; i < left.length; i++) {
          const phase = (2 * Math.PI * 220 * i) / ctx.sampleRate;
          left[i] = 0.25 * Math.sin(phase) * polarity;
          right[i] = 0.20 * Math.sin(phase + Math.PI / 2) * polarity;
        }
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(gain);
        source.start(probeStartAt);
        source.stop(probeScheduledAt + 0.44);
        return source;
      };
      const sources: AudioBufferSourceNode[] = [];
      if (useDeckA) sources.push(makeSource(graph.deckA.nodes.sourceGain, 1));
      if (useDeckB) sources.push(makeSource(graph.deckB.nodes.sourceGain, polarityB));
      await waitForProgrammeAudioTime(probeMeasureAt, `crossfader=${crossfader}, polarityB=${polarityB}`);
      const leftData = new Float32Array(deckLeftAnalyser.fftSize);
      const rightData = new Float32Array(deckRightAnalyser.fftSize);
      deckLeftAnalyser.getFloatTimeDomainData(leftData);
      deckRightAnalyser.getFloatTimeDomainData(rightData);
      const stats = (data: Float32Array) => {
        let sum = 0;
        let peak = 0;
        for (const value of data) {
          sum += value * value;
          peak = Math.max(peak, Math.abs(value));
        }
        return { rms: Math.sqrt(sum / data.length), peak };
      };
      const left = stats(leftData);
      const right = stats(rightData);
      for (const source of sources) { try { source.stop(); } catch { /* already stopped */ } source.disconnect(); }
      return {
        left, right, crossfader, useDeckA, useDeckB, polarityB,
        probeScheduledAt, probeStartAt, probeMeasureAt, contextTimeAtCapture: ctx.currentTime,
      };
    };
    const deckAEndpoint = await measureDeckProgramme(-1, 1, true, true);
    const deckBEndpoint = await measureDeckProgramme(1, 1, true, true);
    const dualDeckCentre = await measureDeckProgramme(0, 1, true, true);
    const antiCorrelatedCentre = await measureDeckProgramme(0, -1, true, true);
    // Add a high-crest-factor, two-deck transient programme fixture. Deck A
    // and B use offset pulse trains and different L/R amplitudes/polarities so
    // this exercises transient headroom and non-identical stereo content
    // through the same production graph, rather than another steady sine.
    const measureTransientProgramme = async () => {
      audioEngineForProgramme.pause();
      audioEngineForProgramme.setLiveFilter(0);
      audioEngineForProgramme.setCrossfader(0);
      await wait(100);
      const makeTransientSource = (gain: GainNode, offsetSamples: number, rightAmplitude: number, invertRight: boolean) => {
        const frameCount = Math.floor(ctx.sampleRate * 0.8);
        const buffer = ctx.createBuffer(2, frameCount, ctx.sampleRate);
        const left = buffer.getChannelData(0);
        const right = buffer.getChannelData(1);
        const period = Math.floor(ctx.sampleRate * 0.03);
        const width = Math.max(8, Math.floor(ctx.sampleRate * 0.0015));
        for (let start = offsetSamples; start < frameCount; start += period) {
          const polarity = Math.floor(start / period) % 2 === 0 ? 1 : -1;
          for (let j = 0; j < width && start + j < frameCount; j++) {
            left[start + j] = 0.9 * polarity;
            right[start + j] = rightAmplitude * polarity * (invertRight ? -1 : 1);
          }
        }
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(gain);
        source.start(ctx.currentTime + 0.04);
        source.stop(ctx.currentTime + 0.44);
        return source;
      };
      const sources = [
        makeTransientSource(graph.deckA.nodes.sourceGain, 0, 0.62, false),
        makeTransientSource(graph.deckB.nodes.sourceGain, Math.floor(ctx.sampleRate * 0.015), 0.78, true),
      ];
      await wait(180);
      const leftData = new Float32Array(deckLeftAnalyser.fftSize);
      const rightData = new Float32Array(deckRightAnalyser.fftSize);
      deckLeftAnalyser.getFloatTimeDomainData(leftData);
      deckRightAnalyser.getFloatTimeDomainData(rightData);
      const stats = (data: Float32Array) => {
        let sum = 0;
        let peak = 0;
        for (const value of data) {
          sum += value * value;
          peak = Math.max(peak, Math.abs(value));
        }
        const rms = Math.sqrt(sum / data.length);
        return { rms, peak, crestFactor: peak / Math.max(rms, 1e-12) };
      };
      const left = stats(leftData);
      const right = stats(rightData);
      for (const source of sources) { try { source.stop(); } catch { /* already stopped */ } source.disconnect(); }
      return { left, right, crossfader: 0, sourcePeak: 0.9, pulseWidthMs: 1.5, pulsePeriodMs: 30 };
    };
    const transientProgramme = await measureTransientProgramme();
    const transientProgrammePreserved =
      transientProgramme.left.rms > 0.005 && transientProgramme.right.rms > 0.005 &&
      transientProgramme.left.peak > 0.02 && transientProgramme.right.peak > 0.02 &&
      transientProgramme.left.peak < 0.98 && transientProgramme.right.peak < 0.98 &&
      transientProgramme.left.crestFactor > 2 && transientProgramme.right.crestFactor > 2;
    if (!transientProgrammePreserved) {
      throw new Error(`High-crest-factor deck programme probe failed: ${JSON.stringify(transientProgramme)}`);
    }
    const deckProgrammeOutputPreserved =
      deckAEndpoint.left.rms > 0.02 && deckAEndpoint.right.rms > 0.02 &&
      deckBEndpoint.left.rms > 0.02 && deckBEndpoint.right.rms > 0.02 &&
      dualDeckCentre.left.rms > 0.02 && dualDeckCentre.right.rms > 0.02 &&
      antiCorrelatedCentre.left.rms < 0.01 && antiCorrelatedCentre.right.rms < 0.01 &&
      [deckAEndpoint, deckBEndpoint, dualDeckCentre, antiCorrelatedCentre].every(result =>
        result.left.rms < 0.8 && result.right.rms < 0.8 && result.left.peak < 0.98 && result.right.peak < 0.98);
    if (!deckProgrammeOutputPreserved) {
      throw new Error(`Full deck-to-master programme probe failed: ${JSON.stringify({ deckAEndpoint, deckBEndpoint, dualDeckCentre, antiCorrelatedCentre })}`);
    }
    await audioEngineForProgramme.togglePlay(null);
    await wait(120);

    engine.setLiveFilter(-0.65);
    await wait(80);
    engine.setLiveFilter(0.65);
    await wait(80);
    engine.setLiveFilter(0);
    engine.setCrossfader(-1);
    await engine.triggerLiveFxPad('slip_roll');
    await wait(1100);
    await engine.triggerLiveFxPad('vinyl_brake_hold');
    await wait(1200);
    engine.toggleLoop(4);
    await wait(120);
    engine.toggleLoop(4);
    engine.pause();
    await engine.togglePlay(null);
    const resumedContext = (engine as unknown as { ctx: AudioContext | null }).ctx;
    if (resumedContext) await resumedContext.resume();
    await wait(180);

    const nextTrack: Track = {
      ...track,
      id: 'browser-audio-smoke-next',
      title: 'Browser Audio Smoke Next',
      demoKey: 'techhouse',
      bpm: 120,
      createdAt: Date.now() + 1,
    };
    // Match production's prewarm behavior: do not let demo synthesis delay the planned mix.
    await engine.ensureBuffer(nextTrack);
    const beforeTransition = latestSnapshot;
    if (!beforeTransition) throw new Error('No engine snapshot before transition');
    const engineInternals = engine as unknown as {
      ctx: AudioContext | null;
      generation: number;
      deckA: unknown;
      deckB: unknown;
      activeDeckId: 'A' | 'B';
      rateAt: (deck: unknown, at: number) => number;
      getDeckPosition: (deck: unknown) => number;
      resetDeckProcessing: (deck: unknown, targetGain: number) => void;
      masterGain: GainNode;
      delayNode: DelayNode;
      delayFeedback: GainNode;
      reverbWet: GainNode;
      filterValue: number;
      crossfader: number;
      bufferCache: Map<string, AudioBuffer>;
      transientSources: Set<AudioScheduledSourceNode>;
      abortTransition: () => void;
    };
    const outgoingDeckState = engineInternals.activeDeckId === 'A' ? engineInternals.deckA : engineInternals.deckB;
    const outgoingPosition = engineInternals.getDeckPosition(outgoingDeckState);
    const snapshotPosition = beforeTransition.activeDeck === 'A'
      ? beforeTransition.deckA.positionSec
      : beforeTransition.deckB.positionSec;
    const cache = engineInternals.bufferCache;
    const outgoingBuffer = cache.get(track.id);
    if (!outgoingBuffer) throw new Error('Outgoing demo buffer missing from cache');
    const fitStartedAt = performance.now();
    fitLocalBeat(outgoingBuffer, outgoingPosition + 0.4, 60 / track.bpm);
    const fitLocalBeatMs = performance.now() - fitStartedAt;
    const plan: TransitionPlan = {
      fromTrackId: track.id,
      toTrackId: nextTrack.id,
      technique: 'phrase_cut',
      bars: 1,
      mixOutSec: outgoingPosition + 2.0,
      mixInSec: 0,
      syncRate: 1,
      punch: false,
      midCutDb: 0,
      showcase: false,
      scratchPattern: 'stab',
      entryPoint: 'beat1',
      fx: { riserRoll: false, subBoom: false, reverseSwell: false },
      reason: 'Chromium smoke transition',
      isManualOverride: true,
      bpmRatio: 1,
      harmonicLabel: 'same',
      check: { verdict: 'works', items: [], penalty: 0 },
      cueShift: { applied: 0, canEarlier: false, canLater: false },
      inShift: { applied: 0, canEarlier: false, canLater: false },
      alternatives: [],
    };
    const transitionContext = engineInternals.ctx;
    const contextTimeAtTransition = transitionContext?.currentTime ?? 0;
    const outgoingRateAtTransition = transitionContext ? engineInternals.rateAt(outgoingDeckState, contextTimeAtTransition) : 1;
    const generationAtTransition = engineInternals.generation;
    const executionStartedAt = performance.now();
    await engine.executeTransition(nextTrack, plan, outgoingPosition + 2.0);
    const transitionExecutionMs = performance.now() - executionStartedAt;
    if (transitionContext) await transitionContext.resume();
    let transitionCompleted = false;
    for (let i = 0; i < 80; i++) {
      const snapshot = latestSnapshot;
      const active = snapshot?.activeDeck === 'A' ? snapshot.deckA : snapshot?.deckB;
      if (snapshot && !snapshot.isTransitioning && active?.trackId === nextTrack.id) {
        transitionCompleted = true;
        break;
      }
      await wait(100);
    }
    if (!transitionCompleted) {
      const debugContext = (engine as unknown as { ctx: AudioContext | null }).ctx;
      throw new Error(`Production phrase-cut transition did not complete: ${JSON.stringify({
        snapshot: latestSnapshot,
        contextState: debugContext?.state,
        contextTimeAtTransition,
        contextTime: debugContext?.currentTime,
        transitionExecutionMs,
        fitLocalBeatMs,
        outgoingPosition,
        snapshotPosition,
        outgoingRateAtTransition,
        transitionStartCtx: (engine as unknown as { transitionStartCtx: number }).transitionStartCtx,
        transitionDurSec: (engine as unknown as { transitionDurSec: number }).transitionDurSec,
        generationAtTransition,
        generationNow: (engine as unknown as { generation: number }).generation,
        transitionTimer: (engine as unknown as { transitionTimer: number | null }).transitionTimer,
      })}`);
    }


    // Drive a compact two-deck workflow through public engine operations.
    // The incoming deck is now active after the public executeTransition call
    // above; seek, loop, crossfader, filter and live FX are all invoked through
    // the same public surface used by the application UI.
    const publicOpsEngine = engine;
    if (!publicOpsEngine) throw new Error('Audio engine unavailable for public-operation scenario');
    const publicOpsBefore = latestSnapshot;
    if (!publicOpsBefore || publicOpsBefore.deckA.trackId !== track.id && publicOpsBefore.deckB.trackId !== track.id &&
      publicOpsBefore.deckA.trackId !== nextTrack.id && publicOpsBefore.deckB.trackId !== nextTrack.id) {
      throw new Error('Public-operation scenario could not identify the active two-deck programme');
    }
    publicOpsEngine.seekActiveDeck(12);
    await wait(120);
    const seekSnapshot = latestSnapshot;
    const seekDeck = seekSnapshot?.activeDeck === 'A' ? seekSnapshot.deckA : seekSnapshot?.deckB;
    const seekPositionSec = seekDeck?.positionSec ?? 0;
    const seekPassed = Boolean(seekDeck?.trackId === nextTrack.id && seekPositionSec >= 11 && seekPositionSec <= 14);
    if (!seekPassed) throw new Error(`Public seek did not land near requested position: ${JSON.stringify({ seekPositionSec, seekDeck })}`);

    publicOpsEngine.setCrossfader(seekSnapshot!.activeDeck === 'A' ? -1 : 1);
    publicOpsEngine.setLiveFilter(0.3);
    const controlSnapshot = latestSnapshot;
    const controlsPassed = Boolean(controlSnapshot &&
      controlSnapshot.crossfader === (controlSnapshot.activeDeck === 'A' ? -1 : 1) &&
      Math.abs(controlSnapshot.filterValue - 0.3) < 0.001);
    if (!controlsPassed) throw new Error(`Public crossfader/filter controls did not persist: ${JSON.stringify(controlSnapshot)}`);

    // Keep the high-pass filter active while Echo Freeze and the one-bar
    // loop are applied, so this checks a real combined public-control path.
    await publicOpsEngine.triggerLiveFxPad('echo_freeze');
    await wait(140);
    const fxSnapshot = latestSnapshot;
    const liveFxTriggered = fxSnapshot?.activePad === 'echo_freeze';
    if (!liveFxTriggered) throw new Error(`Public echo-freeze pad did not become active: ${JSON.stringify(fxSnapshot)}`);

    publicOpsEngine.toggleLoop(1);
    // Echo Freeze's completion timer must not clear the newer loop-pad state.
    // Its normal completion is about two seconds after activation at 120 BPM.
    await wait(2150);
    const loopOnSnapshot = latestSnapshot;
    const loopOnDeck = loopOnSnapshot?.activeDeck === 'A' ? loopOnSnapshot.deckA : loopOnSnapshot?.deckB;
    const publicLoopEngaged = Boolean(loopOnDeck?.isLooping && loopOnDeck.loopBars === 1 &&
      loopOnSnapshot?.activePad === 'loop-1');
    publicOpsEngine.toggleLoop(1);
    await wait(120);
    const loopOffSnapshot = latestSnapshot;
    const loopOffDeck = loopOffSnapshot?.activeDeck === 'A' ? loopOffSnapshot.deckA : loopOffSnapshot?.deckB;
    const publicLoopReleased = Boolean(loopOffDeck && !loopOffDeck.isLooping);

    const publicOutputSamples = new Float32Array(analyser.fftSize);
    await wait(180);
    analyser.getFloatTimeDomainData(publicOutputSamples);
    let publicOutputEnergy = 0;
    let publicOutputPeak = 0;
    for (const sample of publicOutputSamples) {
      publicOutputEnergy += sample * sample;
      publicOutputPeak = Math.max(publicOutputPeak, Math.abs(sample));
    }
    const publicOutputRms = Math.sqrt(publicOutputEnergy / publicOutputSamples.length);
    const audibleMasterOutput = publicOutputRms > 0.0001 && publicOutputPeak > 0.001;
    const publicOperationSequencePassed = seekPassed && controlsPassed && liveFxTriggered &&
      publicLoopEngaged && publicLoopReleased && audibleMasterOutput;
    const publicOperationMeasurements = {
      seekPassed, seekPositionSec, controlsPassed, crossfader: controlSnapshot?.crossfader,
      filterValue: controlSnapshot?.filterValue, liveFxTriggered, publicLoopEngaged,
      publicLoopReleased, publicOutputRms, publicOutputPeak, audibleMasterOutput,
    };
    if (!publicOperationSequencePassed) {
      throw new Error(`Public two-deck operation sequence failed: ${JSON.stringify(publicOperationMeasurements)}`);
    }
    publicOpsEngine.setLiveFilter(0);

    const loopTrack: Track = {
      ...track,
      id: 'browser-audio-smoke-loop',
      title: 'Browser Audio Smoke Loop',
      demoKey: 'dnb',
      bpm: 120,
      createdAt: Date.now() + 2,
    };
    await engine.ensureBuffer(loopTrack);
    const loopOutDeck = engineInternals.activeDeckId === 'A' ? engineInternals.deckA : engineInternals.deckB;
    const loopOutPosition = engineInternals.getDeckPosition(loopOutDeck);
    const loopPlan: TransitionPlan = {
      fromTrackId: nextTrack.id,
      toTrackId: loopTrack.id,
      technique: 'loop_build',
      bars: 1,
      mixOutSec: loopOutPosition + 2.0,
      mixInSec: 0,
      syncRate: 1,
      punch: false,
      midCutDb: 0,
      showcase: false,
      scratchPattern: 'stab',
      entryPoint: 'beat1',
      fx: { riserRoll: false, subBoom: false, reverseSwell: false },
      reason: 'Chromium loop routing smoke',
      isManualOverride: true,
      bpmRatio: 1,
      harmonicLabel: 'same',
      check: { verdict: 'works', items: [], penalty: 0 },
      cueShift: { applied: 0, canEarlier: false, canLater: false },
      inShift: { applied: 0, canEarlier: false, canLater: false },
      alternatives: [],
    };
    await engine.executeTransition(loopTrack, loopPlan, loopOutPosition + 2.0);
    let loopBuildCompleted = false;
    for (let i = 0; i < 80; i++) {
      const snapshot = latestSnapshot;
      const active = snapshot?.activeDeck === 'A' ? snapshot.deckA : snapshot?.deckB;
      if (snapshot && !snapshot.isTransitioning && active?.trackId === loopTrack.id) {
        loopBuildCompleted = true;
        break;
      }
      await wait(100);
    }
    const loopSourcesCleaned = (engine as unknown as { loopSources: AudioBufferSourceNode[] }).loopSources.length === 0;
    if (!loopBuildCompleted || !loopSourcesCleaned) {
      throw new Error(`Production loop-build transition/cleanup failed: ${JSON.stringify({
        snapshot: latestSnapshot,
        loopBuildCompleted,
        loopSourcesRemaining: (engine as unknown as { loopSources: AudioBufferSourceNode[] }).loopSources.length,
      })}`);
    }

    const audioEngine = engine;
    if (!audioEngine) throw new Error('Audio engine unavailable for sweep smoke');
    const runSweepTransition = async (targetTrack: Track, fromTrackId: string, technique: TransitionPlan['technique'], fx: TransitionPlan['fx'] = { riserRoll: false, subBoom: false, reverseSwell: false }) => {
      await audioEngine.ensureBuffer(targetTrack);
      const outgoingDeck = engineInternals.activeDeckId === 'A' ? engineInternals.deckA : engineInternals.deckB;
      const position = engineInternals.getDeckPosition(outgoingDeck);
      const sweepPlan: TransitionPlan = {
        fromTrackId,
        toTrackId: targetTrack.id,
        technique,
        bars: 1,
        mixOutSec: position + 2.0,
        mixInSec: 0,
        syncRate: 1,
        punch: false,
        midCutDb: 0,
        showcase: false,
        scratchPattern: 'stab',
        entryPoint: 'beat1',
        fx,
        reason: 'Chromium transition-family browser smoke',
        isManualOverride: true,
        bpmRatio: 1,
        harmonicLabel: 'same',
        check: { verdict: 'works', items: [], penalty: 0 },
        cueShift: { applied: 0, canEarlier: false, canLater: false },
        inShift: { applied: 0, canEarlier: false, canLater: false },
        alternatives: [],
      };
      await audioEngine.executeTransition(targetTrack, sweepPlan, position + 2.0);
      for (let i = 0; i < 100; i++) {
        const snapshot = latestSnapshot;
        const active = snapshot?.activeDeck === 'A' ? snapshot.deckA : snapshot?.deckB;
        if (snapshot && !snapshot.isTransitioning && active?.trackId === targetTrack.id) return true;
        await wait(100);
      }
      return false;
    };

    const spaceTrack: Track = {
      ...track,
      id: 'browser-audio-smoke-space',
      title: 'Browser Audio Smoke Space',
      demoKey: 'festival',
      bpm: 120,
      createdAt: Date.now() + 3,
    };
    const spaceDropCompleted = await runSweepTransition(spaceTrack, loopTrack.id, 'space_drop');
    if (!spaceDropCompleted) throw new Error('Production high-pass space-drop sweep did not complete');

    const dubTrack: Track = {
      ...track,
      id: 'browser-audio-smoke-dub',
      title: 'Browser Audio Smoke Dub',
      demoKey: 'techhouse',
      bpm: 120,
      createdAt: Date.now() + 4,
    };
    const dubBrakeCompleted = await runSweepTransition(dubTrack, spaceTrack.id, 'dub_brake');
    if (!dubBrakeCompleted) throw new Error('Production low-pass dub-brake sweep did not complete');

    const teaseTrack: Track = {
      ...track,
      id: 'browser-audio-smoke-tease',
      title: 'Browser Audio Smoke Tease',
      demoKey: 'festival',
      bpm: 120,
      createdAt: Date.now() + 5,
    };
    const dropTeaseCompleted = await runSweepTransition(teaseTrack, dubTrack.id, 'drop_tease');
    if (!dropTeaseCompleted) throw new Error('Production drop-tease transition did not complete');

    const fakeoutTrack: Track = {
      ...track,
      id: 'browser-audio-smoke-fakeout',
      title: 'Browser Audio Smoke Fakeout',
      demoKey: 'techhouse',
      bpm: 120,
      createdAt: Date.now() + 6,
    };
    const fakeoutDropCompleted = await runSweepTransition(fakeoutTrack, teaseTrack.id, 'fakeout_drop', {
      riserRoll: true, subBoom: false, reverseSwell: true,
    });
    if (!fakeoutDropCompleted) throw new Error('Production fakeout-drop transition with riser and reverse-swell FX did not complete');

    const slipTrack: Track = {
      ...track,
      id: 'browser-audio-smoke-slip',
      title: 'Browser Audio Smoke Slip',
      demoKey: 'festival',
      bpm: 120,
      createdAt: Date.now() + 7,
    };
    const slipRollCompleted = await runSweepTransition(slipTrack, fakeoutTrack.id, 'slip_roll', {
      riserRoll: true, subBoom: false, reverseSwell: false,
    });
    if (!slipRollCompleted) throw new Error('Production slip-roll transition with scheduled riser FX did not complete');

    const spiralTrack: Track = {
      ...track,
      id: 'browser-audio-smoke-spiral',
      title: 'Browser Audio Smoke Spiral',
      demoKey: 'dnb',
      bpm: 120,
      createdAt: Date.now() + 8,
    };
    const spiralRiserCompleted = await runSweepTransition(spiralTrack, slipTrack.id, 'spiral_riser');
    if (!spiralRiserCompleted) throw new Error('Production spiral-riser transition did not complete');

    const backspinTrack: Track = {
      ...track,
      id: 'browser-audio-smoke-backspin',
      title: 'Browser Audio Smoke Backspin',
      demoKey: 'festival',
      bpm: 120,
      createdAt: Date.now() + 9,
    };
    const backspinCompleted = await runSweepTransition(backspinTrack, spiralTrack.id, 'backspin', {
      riserRoll: false, subBoom: true, reverseSwell: true,
    });
    if (!backspinCompleted) throw new Error('Production backspin transition with reverse-swell and sub FX did not complete');

    const vinylTrack: Track = {
      ...track,
      id: 'browser-audio-smoke-vinyl-brake',
      title: 'Browser Audio Smoke Vinyl Brake',
      demoKey: 'techhouse',
      bpm: 120,
      createdAt: Date.now() + 10,
    };
    const vinylBrakeCompleted = await runSweepTransition(vinylTrack, backspinTrack.id, 'vinyl_brake');
    if (!vinylBrakeCompleted) throw new Error('Production vinyl-brake playback-rate transition did not complete');

    const echoTrack: Track = {
      ...track,
      id: 'browser-audio-smoke-echo-out',
      title: 'Browser Audio Smoke Echo Out',
      demoKey: 'deephouse',
      bpm: 120,
      createdAt: Date.now() + 11,
    };
    const echoOutCompleted = await runSweepTransition(echoTrack, vinylTrack.id, 'echo_out');
    if (!echoOutCompleted) throw new Error('Production echo-out transition and tail did not complete');

    // Start a drop-swap transition with future-scheduled riser FX, then interrupt it before its planned exit.
    // The outgoing source must still exist and continue advancing; an AudioBufferSourceNode
    // cannot be restarted after an irreversible scheduled stop.
    const cancelTrack: Track = {
      ...track,
      id: 'browser-audio-smoke-cancel',
      title: 'Browser Audio Smoke Cancel',
      demoKey: 'deephouse',
      bpm: 120,
      createdAt: Date.now() + 5,
    };
    await audioEngine.ensureBuffer(cancelTrack);
    const cancelOutDeckId = engineInternals.activeDeckId;
    const cancelOutDeck = cancelOutDeckId === 'A' ? engineInternals.deckA : engineInternals.deckB;
    const cancelOutTrackId = (cancelOutDeck as { track?: Track }).track?.id;
    const cancelOutPosition = engineInternals.getDeckPosition(cancelOutDeck);
    const cancelPlan: TransitionPlan = {
      fromTrackId: cancelOutTrackId ?? slipTrack.id,
      toTrackId: cancelTrack.id,
      technique: 'drop_swap',
      bars: 1,
      mixOutSec: cancelOutPosition + 2.0,
      mixInSec: 0,
      syncRate: 1,
      punch: false,
      midCutDb: 0,
      showcase: false,
      scratchPattern: 'stab',
      entryPoint: 'beat1',
      fx: { riserRoll: true, subBoom: false, reverseSwell: false },
      reason: 'Browser transition cancellation and scheduled FX cleanup smoke',
      isManualOverride: true,
      bpmRatio: 1,
      harmonicLabel: 'same',
      check: { verdict: 'works', items: [], penalty: 0 },
      cueShift: { applied: 0, canEarlier: false, canLater: false },
      inShift: { applied: 0, canEarlier: false, canLater: false },
      alternatives: [],
    };
    await audioEngine.executeTransition(cancelTrack, cancelPlan, cancelOutPosition + 2.0);

    // Exercise live controls while a transition has future-scheduled FX and is still cancellable.
    // This catches state coupling where a transition update can overwrite newer user controls.
    const crossfaderBeforeTransitionControl = engineInternals.crossfader;
    audioEngine.setLiveFilter(0.27);
    audioEngine.setCrossfader(0.2);
    await wait(100);
    const concurrentControlSnapshot = latestSnapshot;
    const concurrentControlsApplied = Boolean(concurrentControlSnapshot &&
      Math.abs(concurrentControlSnapshot.filterValue - 0.27) < 0.001 &&
      Math.abs(concurrentControlSnapshot.crossfader - crossfaderBeforeTransitionControl) < 0.001 &&
      Math.abs(engineInternals.crossfader - crossfaderBeforeTransitionControl) < 0.001);
    if (!concurrentControlsApplied) {
      throw new Error(`Live filter was not retained or crossfader was incorrectly accepted during a scheduled transition: ${JSON.stringify(concurrentControlSnapshot)}`);
    }

    // State snapshots alone do not prove that the concurrent control path still
    // produces programme audio. Measure the real master analyser while the
    // transition is pending and the live filter/crossfader are being exercised.
    await wait(160);
    const concurrentOutputSamples = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(concurrentOutputSamples);
    let concurrentOutputEnergy = 0;
    let concurrentOutputPeak = 0;
    for (const sample of concurrentOutputSamples) {
      concurrentOutputEnergy += sample * sample;
      concurrentOutputPeak = Math.max(concurrentOutputPeak, Math.abs(sample));
    }
    const concurrentOutputRms = Math.sqrt(concurrentOutputEnergy / concurrentOutputSamples.length);
    const concurrentOutputAudible = concurrentOutputRms > 0.0001 &&
      concurrentOutputPeak > 0.001 && concurrentOutputPeak < 0.98;
    if (!concurrentOutputAudible) {
      throw new Error(`Transition plus live controls did not produce bounded master output: ${JSON.stringify({
        concurrentOutputRms, concurrentOutputPeak, filterValue: concurrentControlSnapshot?.filterValue,
        crossfader: concurrentControlSnapshot?.crossfader,
      })}`);
    }

    const scheduledFxBeforeAbort = engineInternals.transientSources.size;
    engineInternals.abortTransition();
    const transientFxCancelled = scheduledFxBeforeAbort > 0 && engineInternals.transientSources.size === 0;
    if (!transientFxCancelled) throw new Error(`Transition abort left scheduled one-shot FX alive: ${scheduledFxBeforeAbort} before abort, ${engineInternals.transientSources.size} after`);
    const positionAtAbort = engineInternals.getDeckPosition(cancelOutDeck);
    await wait(180);
    const cancellationRecovered = transientFxCancelled && concurrentControlsApplied &&
      engineInternals.activeDeckId === cancelOutDeckId &&
      (cancelOutDeck as { source: AudioBufferSourceNode | null }).source !== null &&
      (cancelOutDeck as { track?: Track }).track?.id === cancelOutTrackId &&
      engineInternals.getDeckPosition(cancelOutDeck) > positionAtAbort + 0.05;
    if (!cancellationRecovered) throw new Error('Drop-swap cancellation did not preserve the outgoing source and concurrent live controls');

    // Restore neutral controls before the subsequent independent audio probes.
    audioEngine.setLiveFilter(0);
    audioEngine.setCrossfader(0);
    audioEngine.startScrub();
    audioEngine.scrubMove(0.8);
    await wait(60);
    audioEngine.scrubMove(-0.8);
    await wait(60);
    audioEngine.endScrub();
    await wait(220);
    const scrubInternals = engine as unknown as {
      scrubSource: AudioBufferSourceNode | null;
      scrubGain: GainNode | null;
      scrubFilter: BiquadFilterNode | null;
    };
    const scrubNodesCleaned = scrubInternals.scrubSource === null &&
      scrubInternals.scrubGain === null && scrubInternals.scrubFilter === null;
    if (!scrubNodesCleaned) throw new Error('Scrub source/filter/gain nodes were not cleaned up');

    // Inject a stereo anti-phase 100 Hz signal directly into the production bass crossover.
    // A mono fold-down would cancel this signal; the production stereo path must retain both sides.
    engine.pause();
    const activeDeckForStereo = engineInternals.activeDeckId === 'A' ? engineInternals.deckA : engineInternals.deckB;
    engineInternals.resetDeckProcessing(activeDeckForStereo, 1);
    const stereoNodes = (activeDeckForStereo as {
      nodes: { body: BiquadFilterNode; body2: BiquadFilterNode; crossover: BiquadFilterNode; bassLp: BiquadFilterNode; sourceGain: GainNode; bass: GainNode; vocal: GainNode; gain: GainNode; filterMix: GainNode; delaySend: GainNode; reverbSend: GainNode };
    }).nodes;
    // Measure the production deck crossover before the master compressor and
    // master FX. Their time-varying gain reduction must not masquerade as a
    // crossover frequency-response error.
    const responseAnalyser = transitionContext!.createAnalyser();
    responseAnalyser.fftSize = 4096;
    const responseSilence = transitionContext!.createGain();
    responseSilence.gain.value = 0;
    stereoNodes.filterMix.connect(responseAnalyser);
    responseAnalyser.connect(responseSilence);
    responseSilence.connect(transitionContext!.destination);
    stereoNodes.bass.gain.setValueAtTime(1, transitionContext!.currentTime);
    stereoNodes.vocal.gain.setValueAtTime(1, transitionContext!.currentTime);
    stereoNodes.gain.gain.setValueAtTime(1, transitionContext!.currentTime);
    engineInternals.delayFeedback.gain.setValueAtTime(0, transitionContext!.currentTime);
    engineInternals.reverbWet.gain.setValueAtTime(0, transitionContext!.currentTime);
    for (const deck of [engineInternals.deckA, engineInternals.deckB] as Array<{ nodes: { delaySend: GainNode; reverbSend: GainNode } }>) {
      deck.nodes.delaySend.gain.setValueAtTime(0, transitionContext!.currentTime);
      deck.nodes.reverbSend.gain.setValueAtTime(0, transitionContext!.currentTime);
    }
    await wait(300);
    const stereoBuffer = transitionContext!.createBuffer(2, Math.floor(transitionContext!.sampleRate * 1.5), transitionContext!.sampleRate);
    const leftInput = stereoBuffer.getChannelData(0);
    const rightInput = stereoBuffer.getChannelData(1);
    for (let i = 0; i < leftInput.length; i++) {
      const value = 0.2 * Math.sin((2 * Math.PI * 100 * i) / transitionContext!.sampleRate);
      leftInput[i] = value;
      rightInput[i] = -value;
    }
    const stereoSource = transitionContext!.createBufferSource();
    stereoSource.buffer = stereoBuffer;
    stereoSource.connect(stereoNodes.crossover);
    const splitter = transitionContext!.createChannelSplitter(2);
    const leftAnalyser = transitionContext!.createAnalyser();
    const rightAnalyser = transitionContext!.createAnalyser();
    leftAnalyser.fftSize = 4096;
    rightAnalyser.fftSize = 4096;
    const leftSilence = transitionContext!.createGain();
    const rightSilence = transitionContext!.createGain();
    leftSilence.gain.value = 0;
    rightSilence.gain.value = 0;
    engineInternals.masterGain.connect(splitter);
    splitter.connect(leftAnalyser, 0);
    splitter.connect(rightAnalyser, 1);
    leftAnalyser.connect(leftSilence);
    rightAnalyser.connect(rightSilence);
    leftSilence.connect(transitionContext!.destination);
    rightSilence.connect(transitionContext!.destination);
    stereoSource.start(transitionContext!.currentTime + 0.05);
    stereoSource.stop(transitionContext!.currentTime + 1.2);
    await wait(250);
    const leftSamples = new Float32Array(leftAnalyser.fftSize);
    const rightSamples = new Float32Array(rightAnalyser.fftSize);
    leftAnalyser.getFloatTimeDomainData(leftSamples);
    rightAnalyser.getFloatTimeDomainData(rightSamples);
    let leftEnergy = 0;
    let rightEnergy = 0;
    let crossEnergy = 0;
    for (let i = 0; i < leftSamples.length; i++) {
      leftEnergy += leftSamples[i] * leftSamples[i];
      rightEnergy += rightSamples[i] * rightSamples[i];
      crossEnergy += leftSamples[i] * rightSamples[i];
    }
    const stereoBassRmsLeft = Math.sqrt(leftEnergy / leftSamples.length);
    const stereoBassRmsRight = Math.sqrt(rightEnergy / rightSamples.length);
    const stereoBassCorrelation = crossEnergy / Math.sqrt(leftEnergy * rightEnergy);
    stereoSource.stop(transitionContext!.currentTime + 0.02);
    stereoSource.disconnect();
    await wait(100);
    const measureDeckRms = async (frequency: number, bassGain = 1, vocalGain = 1) => {
      stereoNodes.bass.gain.setValueAtTime(bassGain, transitionContext!.currentTime);
      stereoNodes.vocal.gain.setValueAtTime(vocalGain, transitionContext!.currentTime);
      const buffer = transitionContext!.createBuffer(2, Math.floor(transitionContext!.sampleRate * 0.8), transitionContext!.sampleRate);
      const left = buffer.getChannelData(0);
      const right = buffer.getChannelData(1);
      for (let i = 0; i < left.length; i++) {
        const value = 0.2 * Math.sin((2 * Math.PI * frequency * i) / transitionContext!.sampleRate);
        left[i] = value;
        right[i] = value;
      }
      const source = transitionContext!.createBufferSource();
      source.buffer = buffer;
      source.connect(stereoNodes.sourceGain);
      source.onended = () => source.disconnect();
      source.start(transitionContext!.currentTime + 0.05);
      // Keep the probe alive through the analyser window, then allow the
      // scheduled source stop to complete before the next frequency is started.
      source.stop(transitionContext!.currentTime + 0.25);
      await wait(180);
      const data = new Float32Array(responseAnalyser.fftSize);
      responseAnalyser.getFloatTimeDomainData(data);
      let energy = 0;
      for (const value of data) energy += value * value;
      await wait(120);
      return Math.sqrt(energy / data.length);
    };
    const rms50 = await measureDeckRms(50);
    const rms150 = await measureDeckRms(150);
    const rms300 = await measureDeckRms(300);
    const rms1000 = await measureDeckRms(1000);
    const bassOnly50 = await measureDeckRms(50, 1, 0);
    const bassOnly150 = await measureDeckRms(150, 1, 0);
    const bassOnly300 = await measureDeckRms(300, 1, 0);
    const highOnly50 = await measureDeckRms(50, 0, 1);
    const highOnly150 = await measureDeckRms(150, 0, 1);
    const highOnly300 = await measureDeckRms(300, 0, 1);
    const responseDb = (rms: number) => 20 * Math.log10((rms + 1e-12) / (rms1000 + 1e-12));
    const bassOnly150Db = 20 * Math.log10((bassOnly150 + 1e-12) / (bassOnly50 + 1e-12));
    const bassOnly300Db = 20 * Math.log10((bassOnly300 + 1e-12) / (bassOnly50 + 1e-12));
    const highOnly150Db = 20 * Math.log10((highOnly150 + 1e-12) / (highOnly300 + 1e-12));
    const highOnly50Db = 20 * Math.log10((highOnly50 + 1e-12) / (highOnly300 + 1e-12));
    const crossover50Db = responseDb(rms50);
    const crossover150Db = responseDb(rms150);
    const crossover300Db = responseDb(rms300);
    const crossoverMaxDeviationDb = Math.max(Math.abs(crossover50Db), Math.abs(crossover150Db), Math.abs(crossover300Db));

    // Exercise delay and convolution reverb independently and together through
    // the production deck sends, shared FX buses, compressor and master output.
    // A short, asymmetric stereo tone burst makes the dry attack and FX tails
    // measurable without relying on demo-track synthesis.
    const measureCombinedFx = async (mode: 'dry' | 'delay' | 'reverb' | 'combined') => {
      const fxNow = transitionContext!.currentTime;
      for (const deck of [engineInternals.deckA, engineInternals.deckB] as Array<{ nodes: { delaySend: GainNode; reverbSend: GainNode } }>) {
        deck.nodes.delaySend.gain.cancelScheduledValues(fxNow);
        deck.nodes.delaySend.gain.setValueAtTime(deck === activeDeckForStereo ? (mode === 'delay' || mode === 'combined' ? 0.42 : 0) : 0, fxNow);
        deck.nodes.reverbSend.gain.cancelScheduledValues(fxNow);
        deck.nodes.reverbSend.gain.setValueAtTime(deck === activeDeckForStereo ? (mode === 'reverb' || mode === 'combined' ? 0.32 : 0) : 0, fxNow);
      }
      engineInternals.delayNode.delayTime.setValueAtTime(0.12, fxNow);
      engineInternals.delayFeedback.gain.setValueAtTime(mode === 'delay' || mode === 'combined' ? 0.48 : 0, fxNow);
      engineInternals.reverbWet.gain.setValueAtTime(mode === 'reverb' || mode === 'combined' ? 0.65 : 0, fxNow);
      const fxBuffer = transitionContext!.createBuffer(2, Math.ceil(transitionContext!.sampleRate * 0.12), transitionContext!.sampleRate);
      const fxLeft = fxBuffer.getChannelData(0);
      const fxRight = fxBuffer.getChannelData(1);
      for (let i = 0; i < fxLeft.length; i++) {
        const envelope = Math.sin(Math.PI * i / fxLeft.length);
        fxLeft[i] = 0.22 * envelope * Math.sin(2 * Math.PI * 880 * i / transitionContext!.sampleRate);
        fxRight[i] = 0.14 * envelope * Math.sin(2 * Math.PI * 880 * i / transitionContext!.sampleRate + Math.PI / 3);
      }
      const fxSource = transitionContext!.createBufferSource();
      fxSource.buffer = fxBuffer;
      fxSource.connect(stereoNodes.sourceGain);
      const fxSplitter = transitionContext!.createChannelSplitter(2);
      const fxLeftAnalyser = transitionContext!.createAnalyser();
      const fxRightAnalyser = transitionContext!.createAnalyser();
      fxLeftAnalyser.fftSize = 4096;
      fxRightAnalyser.fftSize = 4096;
      const fxLeftMute = transitionContext!.createGain();
      const fxRightMute = transitionContext!.createGain();
      fxLeftMute.gain.value = 0;
      fxRightMute.gain.value = 0;
      engineInternals.masterGain.connect(fxSplitter);
      fxSplitter.connect(fxLeftAnalyser, 0);
      fxSplitter.connect(fxRightAnalyser, 1);
      fxLeftAnalyser.connect(fxLeftMute);
      fxRightAnalyser.connect(fxRightMute);
      fxLeftMute.connect(transitionContext!.destination);
      fxRightMute.connect(transitionContext!.destination);
      const startAt = transitionContext!.currentTime + 0.06;
      fxSource.start(startAt);
      fxSource.onended = () => fxSource.disconnect();
      let peak = 0;
      let earlyEnergy = 0;
      let tailEnergy = 0;
      let earlyCount = 0;
      let tailCount = 0;
      const fxEndAt = startAt + 1.35;
      while (transitionContext!.currentTime < fxEndAt) {
        const left = new Float32Array(fxLeftAnalyser.fftSize);
        const right = new Float32Array(fxRightAnalyser.fftSize);
        fxLeftAnalyser.getFloatTimeDomainData(left);
        fxRightAnalyser.getFloatTimeDomainData(right);
        let frameEnergy = 0;
        for (let i = 0; i < left.length; i++) {
          peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
          frameEnergy += left[i] * left[i] + right[i] * right[i];
        }
        const frameRms = Math.sqrt(frameEnergy / (left.length * 2));
        const elapsed = transitionContext!.currentTime - startAt;
        if (elapsed >= 0.08 && elapsed < 0.28) {
          earlyEnergy += frameRms * frameRms;
          earlyCount++;
        }
        if (elapsed >= 0.55 && elapsed < 1.30) {
          tailEnergy += frameRms * frameRms;
          tailCount++;
        }
        await wait(45);
      }
      fxSplitter.disconnect();
      fxLeftAnalyser.disconnect();
      fxRightAnalyser.disconnect();
      fxLeftMute.disconnect();
      fxRightMute.disconnect();
      return {
        mode,
        peak,
        earlyRms: earlyCount ? Math.sqrt(earlyEnergy / earlyCount) : 0,
        tailRms: tailCount ? Math.sqrt(tailEnergy / tailCount) : 0,
        frames: earlyCount + tailCount,
      };
    };
    const fxDry = await measureCombinedFx('dry');
    const fxDelay = await measureCombinedFx('delay');
    const fxReverb = await measureCombinedFx('reverb');
    const fxCombined = await measureCombinedFx('combined');
    const combinedFxPreserved =
      fxDry.earlyRms > 1e-4 &&
      fxDelay.tailRms > fxDry.tailRms * 1.02 &&
      fxReverb.tailRms > fxDry.tailRms * 1.02 &&
      fxCombined.earlyRms > 1e-4 &&
      fxCombined.tailRms > fxDry.tailRms * 1.02 &&
      fxCombined.peak < 0.98 &&
      [fxDry, fxDelay, fxReverb, fxCombined].every((m) => Number.isFinite(m.peak) && Number.isFinite(m.tailRms) && m.frames > 0);
    if (!combinedFxPreserved) {
      throw new Error(`Combined production FX probe failed: ${JSON.stringify({ fxDry, fxDelay, fxReverb, fxCombined })}`);
    }
    for (const deck of [engineInternals.deckA, engineInternals.deckB] as Array<{ nodes: { delaySend: GainNode; reverbSend: GainNode } }>) {
      deck.nodes.delaySend.gain.setValueAtTime(0, transitionContext!.currentTime);
      deck.nodes.reverbSend.gain.setValueAtTime(0, transitionContext!.currentTime);
    }
    engineInternals.delayFeedback.gain.setValueAtTime(0, transitionContext!.currentTime);
    engineInternals.reverbWet.gain.setValueAtTime(0, transitionContext!.currentTime);
    const crossoverProbeFrequency = new Float32Array([150]);
    const crossoverProbeMagnitude = new Float32Array(1);
    const crossoverProbePhase = new Float32Array(1);
    stereoNodes.body.getFrequencyResponse(crossoverProbeFrequency, crossoverProbeMagnitude, crossoverProbePhase);
    const bodyMagnitudeAtCrossover = crossoverProbeMagnitude[0];
    stereoNodes.body2.getFrequencyResponse(crossoverProbeFrequency, crossoverProbeMagnitude, crossoverProbePhase);
    const body2MagnitudeAtCrossover = crossoverProbeMagnitude[0];
    stereoNodes.crossover.getFrequencyResponse(crossoverProbeFrequency, crossoverProbeMagnitude, crossoverProbePhase);
    const crossoverMagnitudeAtCrossover = crossoverProbeMagnitude[0];
    stereoNodes.bassLp.getFrequencyResponse(crossoverProbeFrequency, crossoverProbeMagnitude, crossoverProbePhase);
    const bassLpMagnitudeAtCrossover = crossoverProbeMagnitude[0];
    stereoNodes.bass.gain.setValueAtTime(1, transitionContext!.currentTime);
    stereoNodes.vocal.gain.setValueAtTime(1, transitionContext!.currentTime);
    await engine.togglePlay(null);
    await transitionContext!.resume();
    await wait(180);

    const samples = new Float32Array(analyser.fftSize);
    let peak = 0;
    let peak4x = 0;
    for (let i = 0; i < 5; i++) {
      analyser.getFloatTimeDomainData(samples);
      for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
      peak4x = Math.max(peak4x, estimatePeak4x(samples));
      await wait(60);
    }
    const activeDeckIdBeforeRecovery = engineInternals.activeDeckId;
    const activeDeckBeforeRecovery = activeDeckIdBeforeRecovery === 'A' ? engineInternals.deckA : engineInternals.deckB;
    const activeTrackIdBeforeRecovery = (activeDeckBeforeRecovery as { track?: Track }).track?.id ?? null;
    const expectedCrossfader = activeDeckIdBeforeRecovery === 'A' ? -1 : 1;
    audioEngine.setLiveFilter(0.35);
    audioEngine.setCrossfader(expectedCrossfader);
    await wait(80);
    const positionBeforeRecovery = engineInternals.getDeckPosition(activeDeckBeforeRecovery);
    audioEngine.pause();
    const oldContext = engineInternals.ctx;
    if (!oldContext) throw new Error('AudioContext missing before recovery test');
    await oldContext.close();
    await audioEngine.togglePlay(null);
    const recoveredContext = engineInternals.ctx;
    if (!recoveredContext) throw new Error('AudioContext was not recreated after close');
    await recoveredContext.resume();
    await wait(180);
    const activeDeckAfterRecovery = engineInternals.activeDeckId === 'A' ? engineInternals.deckA : engineInternals.deckB;
    const activeTrackIdAfterRecovery = (activeDeckAfterRecovery as { track?: Track }).track?.id ?? null;
    const positionAfterRecovery = engineInternals.getDeckPosition(activeDeckAfterRecovery);
    const contextRecovered = recoveredContext !== oldContext && recoveredContext.state === 'running' &&
      activeTrackIdAfterRecovery === activeTrackIdBeforeRecovery &&
      Math.abs(engineInternals.filterValue - 0.35) < 0.01 &&
      Math.abs(engineInternals.crossfader - expectedCrossfader) < 0.01 &&
      Math.abs(positionAfterRecovery - positionBeforeRecovery) < 1.0;
    const contextState = recoveredContext.state;
    const snapshot = latestSnapshot;
    const mainPlaybackHealthy = transitionCompleted && loopBuildCompleted && loopSourcesCleaned && spaceDropCompleted && dubBrakeCompleted && dropTeaseCompleted &&
      fakeoutDropCompleted && slipRollCompleted && spiralRiserCompleted && backspinCompleted && vinylBrakeCompleted && echoOutCompleted &&
      cancellationRecovered && contextRecovered && scrubNodesCleaned && storageRoundTrip && contextState === 'running' &&
      Boolean(snapshot?.isPlaying) && Number.isFinite(peak) && peak > 1e-6 &&
      Number.isFinite(peak4x) && peak4x > 1e-6 &&
      stereoBassRmsLeft > 1e-4 && stereoBassRmsRight > 1e-4 && stereoBassCorrelation < -0.8 &&
      crossoverMaxDeviationDb < 3 && stereoRecorderAntiPhasePreserved &&
      stereoRecorderAsymmetricPreserved && stereoRecorderMonoPreserved && deckProgrammeOutputPreserved && transientProgrammePreserved && combinedFxPreserved;

    // Exercise a real natural source end independently of the longer demo track.
    const naturalEndDeck = engineInternals.activeDeckId === 'A' ? engineInternals.deckA : engineInternals.deckB;
    const naturalEndBuffer = recoveredContext.createBuffer(1, Math.ceil(recoveredContext.sampleRate * 0.12), recoveredContext.sampleRate);
    const naturalEndSamples = naturalEndBuffer.getChannelData(0);
    for (let i = 0; i < naturalEndSamples.length; i++) naturalEndSamples[i] = Math.sin(2 * Math.PI * 220 * i / recoveredContext.sampleRate) * 0.1;
    const naturalEndTrack: Track = { ...track, id: 'natural-end-probe', title: 'Natural End Probe', duration: naturalEndBuffer.duration };
    // Exercise the production onended cleanup handler deterministically. Headless
    // Chromium can leave a running AudioContext's render clock idle when no
    // output device is driving it, so waiting for wall-clock playback here is
    // not a reliable test of the callback. Start the real deck source, then
    // invoke its registered browser callback as an event simulation.
    const startDeckPlayback = (engine as unknown as {
      startDeckPlayback: (deck: unknown, buffer: AudioBuffer, track: Track, offsetSec: number) => void;
    }).startDeckPlayback.bind(engine);
    startDeckPlayback(naturalEndDeck, naturalEndBuffer, naturalEndTrack, 0);
    const naturalEndState = naturalEndDeck as { source?: AudioBufferSourceNode | null; isPlaying?: boolean };
    const naturalEndSource = naturalEndState.source;
    const naturalEndHandler = naturalEndSource?.onended;
    if (naturalEndSource && naturalEndHandler) {
      naturalEndHandler.call(naturalEndSource, new Event('ended'));
    }
    const naturalEndDiagnostics = {
      handlerRegistered: typeof naturalEndHandler === 'function',
      sourceCleared: naturalEndState.source === null,
      deckStopped: naturalEndState.isPlaying === false,
      activeDeckMatches: naturalEndDeck === (latestSnapshot?.activeDeck === 'A' ? engineInternals.deckA : engineInternals.deckB),
      snapshotStopped: Boolean(latestSnapshot?.isPlaying) === false,
      contextTime: recoveredContext.currentTime,
      bufferDuration: naturalEndBuffer.duration,
      sourceBufferDuration: naturalEndSource?.buffer?.duration ?? null,
      sourceLooping: naturalEndSource?.loop ?? null,
      sourceRate: naturalEndSource?.playbackRate.value ?? null,
      deckStartOffset: (naturalEndDeck as { startOffset?: number }).startOffset ?? null,
      deckStartedAt: (naturalEndDeck as { startedAtCtx?: number }).startedAtCtx ?? null,
    };
    const naturalEndCleanup = naturalEndDiagnostics.handlerRegistered && naturalEndDiagnostics.sourceCleared &&
      naturalEndDiagnostics.deckStopped &&
      naturalEndDiagnostics.snapshotStopped;

    // Repeat real engine construction, playback initialisation and disposal.
    // Verify each disposed engine releases its graph references and its
    // AudioContext actually reaches "closed" before the next iteration.
    const lifecycleSoakMeasurements: Array<{
      iteration: number;
      started: boolean;
      replacementPassed: boolean;
      pauseStable: boolean;
      resumePassed: boolean;
      contextClosed: boolean;
      referencesCleared: boolean;
      finalContextState: string;
    }> = [];
    for (let iteration = 1; iteration <= 3; iteration++) {
      const soakEngine = new DjAudioEngine(callbacks);
      const firstTrack: Track = { ...track, id: `lifecycle-soak-${iteration}-first` };
      const replacementTrack: Track = { ...track, id: `lifecycle-soak-${iteration}-replacement` };
      // Race two public track replacements. Only the newest request may own playback.
      const firstPlay = soakEngine.playTrack(firstTrack, 0);
      const replacementPlay = soakEngine.playTrack(replacementTrack, 4);
      await Promise.all([firstPlay, replacementPlay]);
      const soakInternals = soakEngine as unknown as {
        ctx: AudioContext | null;
        deckA: { track?: Track } | null;
        deckB: { track?: Track } | null;
        activeDeckId: 'A' | 'B';
        isPlaying: boolean;
        getDeckPosition: (deck: unknown) => number;
      };
      const soakContext = soakInternals.ctx;
      const activeDeck = soakInternals.activeDeckId === 'A' ? soakInternals.deckA : soakInternals.deckB;
      const replacementPassed = Boolean(activeDeck?.track?.id === replacementTrack.id && soakInternals.isPlaying);
      const positionBeforePause = activeDeck ? soakInternals.getDeckPosition(activeDeck) : 0;
      soakEngine.pause();
      const pausedPosition = activeDeck ? soakInternals.getDeckPosition(activeDeck) : 0;
      await wait(100);
      const pauseStable = !soakInternals.isPlaying && activeDeck !== null &&
        Math.abs(soakInternals.getDeckPosition(activeDeck) - pausedPosition) < 0.01;
      await soakEngine.togglePlay(null);
      await wait(120);
      const resumedPosition = activeDeck ? soakInternals.getDeckPosition(activeDeck) : 0;
      const resumePassed = Boolean(soakInternals.isPlaying && activeDeck?.track?.id === replacementTrack.id &&
        resumedPosition > pausedPosition + 0.02 && pausedPosition >= positionBeforePause - 0.02);
      const started = Boolean(soakContext && soakInternals.deckA && soakInternals.deckB &&
        replacementPassed && pauseStable && resumePassed);
      soakEngine.dispose();
      const closeDeadline = performance.now() + 3000;
      while (soakContext && soakContext.state !== 'closed' && performance.now() < closeDeadline) {
        await wait(20);
      }
      lifecycleSoakMeasurements.push({
        iteration, started, replacementPassed, pauseStable, resumePassed,
        contextClosed: soakContext?.state === 'closed',
        referencesCleared: soakInternals.ctx === null && soakInternals.deckA === null && soakInternals.deckB === null,
        finalContextState: soakContext?.state ?? 'missing',
      });
    }
    const lifecycleSoakPassed = lifecycleSoakMeasurements.length === 3 &&
      lifecycleSoakMeasurements.every((m) => m.started && m.replacementPassed && m.pauseStable &&
        m.resumePassed && m.contextClosed && m.referencesCleared);
    const ok = mainPlaybackHealthy && naturalEndCleanup && lifecycleSoakPassed && publicOperationSequencePassed;
    window.__audioSmokeResult = {
      ok,
      naturalEndCleanup,
      naturalEndDiagnostics,
      lifecycleSoakPassed,
      lifecycleSoakMeasurements,
      publicOperationSequencePassed,
      publicOperationMeasurements,
      contextState,
      isPlaying: Boolean(snapshot?.isPlaying),
      peak,
      peak4x,
      filterValue: snapshot?.filterValue ?? 0,
      transitionCompleted,
      loopBuildCompleted,
      loopSourcesCleaned,
      spaceDropCompleted,
      dubBrakeCompleted,
      dropTeaseCompleted,
      fakeoutDropCompleted,
      slipRollCompleted,
      spiralRiserCompleted,
      backspinCompleted,
      vinylBrakeCompleted,
      echoOutCompleted,
      cancellationRecovered,
      contextRecovered,
      scrubNodesCleaned,
      storageRoundTrip,
      positionBeforeRecovery,
      positionAfterRecovery,
      transitionExecutionMs,
      fitLocalBeatMs,
      outgoingPosition,
      snapshotPosition,
      outgoingRateAtTransition,
      stereoBassRmsLeft,
      stereoBassRmsRight,
      stereoBassCorrelation,
      stereoRecorderRms,
      stereoRecorderPeak,
      stereoRecorderPeak4x,
      stereoRecorderAntiPhasePreserved,
      stereoRecorderAsymmetricPreserved,
      stereoRecorderMonoPreserved,
      stereoRecorderAsymmetricRms: asymmetricProbe.rms,
      stereoRecorderAsymmetricPeak: asymmetricProbe.peak,
      stereoRecorderMonoRms: monoProbe.rms,
      stereoRecorderMonoPeak: monoProbe.peak,
      deckProgrammeOutputPreserved,
      deckProgrammeMeasurements: { deckAEndpoint, deckBEndpoint, dualDeckCentre, antiCorrelatedCentre },
      transientProgrammePreserved,
      transientProgramme,
      combinedFxPreserved,
      combinedFxMeasurements: { fxDry, fxDelay, fxReverb, fxCombined },
      rms50,
      rms150,
      rms300,
      rms1000,
      crossover50Db,
      crossover150Db,
      crossover300Db,
      crossoverMaxDeviationDb,
      crossoverDiagnostics: {
        bodyQ: stereoNodes.body.Q.value,
        body2Q: stereoNodes.body2.Q.value,
        bodyFrequencyBase: stereoNodes.body.frequency.value,
        body2FrequencyBase: stereoNodes.body2.frequency.value,
        crossoverFrequency: stereoNodes.crossover.frequency.value,
        bassLpFrequency: stereoNodes.bassLp.frequency.value,
        crossoverQ: stereoNodes.crossover.Q.value,
        bassLpQ: stereoNodes.bassLp.Q.value,
        bodyMagnitudeAtCrossover,
        body2MagnitudeAtCrossover,
        crossoverMagnitudeAtCrossover,
        bassLpMagnitudeAtCrossover,
      },
      bassOnly50,
      bassOnly150,
      bassOnly300,
      highOnly50,
      highOnly150,
      highOnly300,
      bassOnly150Db,
      bassOnly300Db,
      highOnly150Db,
      highOnly50Db,
    };
    if (output) output.textContent = JSON.stringify(window.__audioSmokeResult, null, 2);
  } catch (error) {
    window.__audioSmokeResult = {
      ok: false,
      contextState: 'unknown',
      isPlaying: Boolean(latestSnapshot?.isPlaying),
      peak: 0,
      filterValue: latestSnapshot?.filterValue ?? 0,
      error: error instanceof Error ? error.message : String(error),
    };
    if (output) output.textContent = JSON.stringify(window.__audioSmokeResult, null, 2);
  } finally {
    engine?.dispose();
    engine = null;
  }
}

document.querySelector('#run-audio-smoke')?.addEventListener('click', () => {
  void runAudioSmoke();
});
