import { DjAudioEngine } from '../../src/audio/djAudioEngine';
import type { EngineSnapshot, Track, TransitionPlan } from '../../src/types/dj';
import { PcmCaptureTap, PcmTimelineProbe } from './pcmCaptureTap';
import { estimateSineAmplitude } from './sineAmplitude';
import { ANALYSIS_VERSION } from '../../src/audio/audioAnalyzer';

const browserParams = new URLSearchParams(window.location.search);
const mobileEmulation = browserParams.get('profile') === 'mobile';
const requestedSampleRateParam = browserParams.get('sampleRate');
const requestedSampleRate = requestedSampleRateParam === null ? null : Number(requestedSampleRateParam);
if (requestedSampleRate !== null && requestedSampleRate !== 44100 && requestedSampleRate !== 48000) {
  throw new Error(`Unsupported requested AudioContext sample rate: ${requestedSampleRateParam}`);
}
const transitionCompletionTimeoutMs = mobileEmulation ? 60000 : 12000;

declare global {
  interface Window {
    __DJ_ENGINE_TEST__?: { status: 'running' | 'passed' | 'failed'; details: string[]; error?: string };
  }
}

const details: string[] = [];
const report = (status: 'running' | 'passed' | 'failed', error?: string) => {
  window.__DJ_ENGINE_TEST__ = { status, details: [...details], ...(error ? { error } : {}) };
  const output = document.querySelector('#result');
  if (output) output.textContent = JSON.stringify(window.__DJ_ENGINE_TEST__, null, 2);
};
const assert = (condition: unknown, message: string) => {
  if (!condition) throw new Error(message);
  details.push(message);
  report('running');
};
const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

const declaredTechniqueInventory: TransitionPlan['technique'][] = [
  'scratch_cut', 'backspin', 'slip_roll', 'fakeout_drop', 'drop_swap',
  'drop_tease', 'double_drop', 'bass_swap', 'echo_out', 'vinyl_brake',
  'spiral_riser', 'space_drop', 'dub_brake', 'loop_bridge', 'harmonic_fade',
  'filter_blend', 'phrase_cut', 'loop_build', 'loop_tighten', 'intro_loop',
  'breakdown_swap', 'loop_roll', 'long_eq_blend', 'phrase_fade',
  // Keep this inventory synchronized with TransitionTechnique in src/types/dj.ts.
];
assert(declaredTechniqueInventory.length === 24 &&
  new Set(declaredTechniqueInventory).size === declaredTechniqueInventory.length,
  'transition technique inventory contains exactly 24 unique declared techniques');


const track: Track = {
  id: 'browser-engine-demo-a',
  title: 'Browser Engine Demo A',
  artist: 'Verification Fixture',
  genre: 'House',
  source: 'demo',
  demoKey: 'deephouse',
  duration: 61.94,
  bpm: 124,
  musicalKey: '8A',
  energyScore: 0.65,
  cueInSec: 0,
  dropSec: 15.48,
  breakdownSec: 30.97,
  outroStartSec: 46.45,
  waveformPeaks: [],
  createdAt: 1,
};

const nextTrack: Track = { ...track, id: 'browser-engine-demo-b', title: 'Browser Engine Demo B', demoKey: 'techhouse', musicalKey: '9A' };

let latest: EngineSnapshot | null = null;
let advancedCount = 0;
const unavailableReports: Array<{ trackId: string; reason: string }> = [];
let plannedNext: { nextTrack: Track; plan: TransitionPlan } | null = null;
let capturedContext: AudioContext | null = null;
// Track live AudioBufferSourceNodes created by the production engine. A node
// becomes active after start() and leaves the set only after disconnect().
const activeSourceNodes = new Set<AudioBufferSourceNode>();
let sourceNodesStarted = 0;
let sourceNodesDisconnected = 0;
const activeAuxSources = new Set<AudioScheduledSourceNode>();
const auxSourceIds = new Map<AudioScheduledSourceNode, number>();
const auxSourceDiagnostics = new Map<AudioScheduledSourceNode, string>();
let nextAuxSourceId = 1;
let auxSourcesStarted = 0;
let auxSourcesDisconnected = 0;
const createdGraphNodes = new Set<AudioNode>();
const disconnectedGraphNodes = new Set<AudioNode>();
const gainAutomationWrites: Array<{ param: AudioParam; method: 'setValueAtTime' | 'setTargetAtTime' | 'linearRampToValueAtTime' | 'exponentialRampToValueAtTime'; value: number; time: number }> = [];
const playbackRateAutomationWrites: Array<{ param: AudioParam; method: 'cancelScheduledValues' | 'setValueAtTime' | 'exponentialRampToValueAtTime'; value?: number; time: number }> = [];
const trackGraphNode = <T extends AudioNode>(node: T): T => {
  createdGraphNodes.add(node);
  const originalDisconnect = node.disconnect.bind(node);
  node.disconnect = (() => {
    const result = originalDisconnect();
    disconnectedGraphNodes.add(node);
    return result;
  }) as T['disconnect'];
  return node;
};
const trackAuxSource = <T extends AudioScheduledSourceNode>(source: T): T => {
  createdGraphNodes.add(source);
  auxSourceIds.set(source, nextAuxSourceId++);
  auxSourceDiagnostics.set(source, `${source.constructor.name} | ${new Error().stack?.split('\\n').slice(2, 5).join(' <- ') ?? 'stack unavailable'}`);
  const originalStart = source.start.bind(source);
  const originalDisconnect = source.disconnect.bind(source);
  source.start = ((when?: number) => {
    originalStart(when);
    activeAuxSources.add(source);
    auxSourcesStarted += 1;
  }) as T['start'];
  source.disconnect = (() => {
    const result = originalDisconnect();
    disconnectedGraphNodes.add(source);
    if (activeAuxSources.delete(source)) auxSourcesDisconnected += 1;
    return result;
  }) as T['disconnect'];
  return source;
};
const engine = new DjAudioEngine({
  onSnapshot: (snapshot) => { latest = snapshot; },
  onTrackAdvanced: () => { advancedCount += 1; },
  onTrackWaveformReady: () => {},
  getNextTransitionPlan: () => plannedNext,
  onTrackAnalyzed: () => {},
  onTrackUnavailable: (trackId, reason) => { unavailableReports.push({ trackId, reason }); },
}, () => {
  const AudioCtx = window.AudioContext;
  capturedContext = requestedSampleRate === null
    ? new AudioCtx()
    : new AudioCtx({ sampleRate: requestedSampleRate });
  if (requestedSampleRate !== null && capturedContext.sampleRate !== requestedSampleRate) {
    throw new Error(`Browser AudioContext sample-rate mismatch: requested ${requestedSampleRate} Hz, received ${capturedContext.sampleRate} Hz`);
  }
  const originalCreateBufferSource = capturedContext.createBufferSource.bind(capturedContext);
  capturedContext.createBufferSource = (() => {
    const source = originalCreateBufferSource();
    createdGraphNodes.add(source);
    const originalStart = source.start.bind(source);
    const originalDisconnect = source.disconnect.bind(source);
    const rateParam = source.playbackRate;
    const originalRateCancel = rateParam.cancelScheduledValues.bind(rateParam);
    const originalRateSet = rateParam.setValueAtTime.bind(rateParam);
    const originalRateExp = rateParam.exponentialRampToValueAtTime.bind(rateParam);
    rateParam.cancelScheduledValues = ((time: number) => {
      playbackRateAutomationWrites.push({ param: rateParam, method: 'cancelScheduledValues', time });
      return originalRateCancel(time);
    }) as AudioParam['cancelScheduledValues'];
    rateParam.setValueAtTime = ((value: number, time: number) => {
      playbackRateAutomationWrites.push({ param: rateParam, method: 'setValueAtTime', value, time });
      return originalRateSet(value, time);
    }) as AudioParam['setValueAtTime'];
    rateParam.exponentialRampToValueAtTime = ((value: number, time: number) => {
      playbackRateAutomationWrites.push({ param: rateParam, method: 'exponentialRampToValueAtTime', value, time });
      return originalRateExp(value, time);
    }) as AudioParam['exponentialRampToValueAtTime'];
    source.start = ((...args: Parameters<AudioBufferSourceNode['start']>) => {
      originalStart(...args);
      activeSourceNodes.add(source);
      sourceNodesStarted += 1;
    }) as AudioBufferSourceNode['start'];
    source.disconnect = ((...args: Parameters<AudioBufferSourceNode['disconnect']>) => {
      const result = originalDisconnect(...args);
      disconnectedGraphNodes.add(source);
      if (activeSourceNodes.delete(source)) sourceNodesDisconnected += 1;
      return result;
    }) as AudioBufferSourceNode['disconnect'];
    return source;
  }) as AudioContext['createBufferSource'];
  const originalCreateOscillator = capturedContext.createOscillator.bind(capturedContext);
  capturedContext.createOscillator = (() => trackAuxSource(originalCreateOscillator())) as AudioContext['createOscillator'];
  const originalCreateConstantSource = capturedContext.createConstantSource.bind(capturedContext);
  capturedContext.createConstantSource = (() => trackAuxSource(originalCreateConstantSource())) as AudioContext['createConstantSource'];
  const instrumentGainParam = (param: AudioParam) => {
    const originalSetValueAtTime = param.setValueAtTime.bind(param);
    const originalSetTargetAtTime = param.setTargetAtTime.bind(param);
    const originalLinearRamp = param.linearRampToValueAtTime.bind(param);
    const originalExponentialRamp = param.exponentialRampToValueAtTime.bind(param);
    param.setValueAtTime = ((value: number, time: number) => {
      gainAutomationWrites.push({ param, method: 'setValueAtTime', value, time });
      return originalSetValueAtTime(value, time);
    }) as AudioParam['setValueAtTime'];
    param.setTargetAtTime = ((value: number, time: number, constant: number) => {
      gainAutomationWrites.push({ param, method: 'setTargetAtTime', value, time });
      return originalSetTargetAtTime(value, time, constant);
    }) as AudioParam['setTargetAtTime'];
    param.linearRampToValueAtTime = ((value: number, time: number) => {
      gainAutomationWrites.push({ param, method: 'linearRampToValueAtTime', value, time });
      return originalLinearRamp(value, time);
    }) as AudioParam['linearRampToValueAtTime'];
    param.exponentialRampToValueAtTime = ((value: number, time: number) => {
      gainAutomationWrites.push({ param, method: 'exponentialRampToValueAtTime', value, time });
      return originalExponentialRamp(value, time);
    }) as AudioParam['exponentialRampToValueAtTime'];
  };
  const originalCreateGain = capturedContext.createGain.bind(capturedContext);
  capturedContext.createGain = (() => {
    const gainNode = trackGraphNode(originalCreateGain());
    instrumentGainParam(gainNode.gain);
    return gainNode;
  }) as AudioContext['createGain'];
  const originalCreateBiquad = capturedContext.createBiquadFilter.bind(capturedContext);
  capturedContext.createBiquadFilter = (() => {
    const filter = trackGraphNode(originalCreateBiquad());
    instrumentGainParam(filter.gain);
    return filter;
  }) as AudioContext['createBiquadFilter'];
  const originalCreateCompressor = capturedContext.createDynamicsCompressor.bind(capturedContext);
  capturedContext.createDynamicsCompressor = (() => trackGraphNode(originalCreateCompressor())) as AudioContext['createDynamicsCompressor'];
  const originalCreateWaveShaper = capturedContext.createWaveShaper.bind(capturedContext);
  capturedContext.createWaveShaper = (() => trackGraphNode(originalCreateWaveShaper())) as AudioContext['createWaveShaper'];
  const originalCreateDelay = capturedContext.createDelay.bind(capturedContext);
  capturedContext.createDelay = ((maxDelayTime?: number) => trackGraphNode(originalCreateDelay(maxDelayTime))) as AudioContext['createDelay'];
  const originalCreateConvolver = capturedContext.createConvolver.bind(capturedContext);
  capturedContext.createConvolver = (() => trackGraphNode(originalCreateConvolver())) as AudioContext['createConvolver'];
  const originalCreateAnalyser = capturedContext.createAnalyser.bind(capturedContext);
  capturedContext.createAnalyser = (() => trackGraphNode(originalCreateAnalyser())) as AudioContext['createAnalyser'];
  return capturedContext;
});

async function run() {
  try {
    await engine.playTrack(track);
    const audioContext = capturedContext!;
    assert(audioContext.sampleRate >= 32000, `AudioContext sample rate is usable (${audioContext.sampleRate} Hz)`);
    if (requestedSampleRate !== null) {
      assert(audioContext.sampleRate === requestedSampleRate,
        `AudioContext exactly matches requested ${requestedSampleRate} Hz PCM test rate`);
    }
    const baseLatency = Number.isFinite(audioContext.baseLatency) ? audioContext.baseLatency.toFixed(4) : 'unavailable';
    const outputLatency = Number.isFinite(audioContext.outputLatency) ? audioContext.outputLatency.toFixed(4) : 'unavailable';
    details.push(`AudioContext latency metadata: sampleRate=${audioContext.sampleRate}Hz baseLatency=${baseLatency}s outputLatency=${outputLatency}s`);
    report('running');
    await wait(100);
    assert(Boolean(latest?.isPlaying), 'real engine reports playing after demo buffer playback');
    assert(latest?.deckA.trackId === track.id || latest?.deckB.trackId === track.id,
      'real engine snapshot identifies the active demo track');

    // Verify that the repaired programme/trim and crossfader gain stages have
    // independent AudioParams on the real browser AudioContext.
    const gainState = engine as unknown as {
      deckA: { nodes: { low: BiquadFilterNode; body: BiquadFilterNode; gain: GainNode; crossfaderGain: GainNode; chopperGate: GainNode; bass: GainNode; delaySend: GainNode; reverbSend: GainNode }; isLooping: boolean; source: AudioBufferSourceNode | null };
      deckB: { nodes: { low: BiquadFilterNode; body: BiquadFilterNode; gain: GainNode; crossfaderGain: GainNode; chopperGate: GainNode; bass: GainNode; delaySend: GainNode; reverbSend: GainNode }; isLooping: boolean; source: AudioBufferSourceNode | null };
    };
    const trimFixture: Track = { ...track, id: 'browser-engine-trim-fixture', gainTrim: 0.5 };
    await engine.playTrack(trimFixture);
    const activeDeckId = latest?.activeDeck;
    const trimDeck = activeDeckId === 'A' ? gainState.deckA : gainState.deckB;
    const trimParam = trimDeck.nodes.gain.gain;
    const crossfaderParam = trimDeck.nodes.crossfaderGain.gain;
    const initialTrimWrites = gainAutomationWrites.filter((write) => write.param === trimParam);
    assert(Math.abs((initialTrimWrites[initialTrimWrites.length - 1]?.value ?? 0) - 0.5) < 0.001,
      'non-unity track trim is scheduled on the independent programme GainNode');

    // Inject a stable, known-amplitude test tone into the actual production
    // deck processing/gain graph, isolated from the demo track's source.
    // This isolates the fader coefficient from musical phrase dynamics.
    engine.pause();
    // Pause aborts/reset the active deck and legitimately writes programme gain.
    // Take the isolation baseline after that reset so the fader-sweep assertion
    // measures only writes caused during the crossfader sweep itself.
    const programmeWritesBeforeSweep = gainAutomationWrites.filter((write) => write.param === trimParam);
    // createOscillator is already instrumented by the AudioContext factory above.
    const testTone = capturedContext!.createOscillator();
    const testToneGain = trackGraphNode(capturedContext!.createGain());
    testTone.type = 'sine';
    testTone.frequency.value = 1000;
    testToneGain.gain.value = 0.1;
    testTone.connect(testToneGain);
    // Inject at the first body stage; the engine deck source is paused, so
    // no production routing needs to be disconnected or mutated for the fixture.
    testToneGain.connect(trimDeck.nodes.body);
    testTone.start();
    await wait(100);

    // Measure the rendered deck signal after both independent gain stages and
    // the chopper gate, but before the shared master chain.
    const outputTap = trackGraphNode(capturedContext!.createAnalyser());
    outputTap.fftSize = 4096;
    trimDeck.nodes.chopperGate.connect(outputTap);
    const captureDeckRms = async (): Promise<number> => {
      const samples = new Float32Array(outputTap.fftSize);
      let power = 0;
      for (let i = 0; i < 10; i += 1) {
        await wait(35);
        outputTap.getFloatTimeDomainData(samples);
        let sum = 0;
        for (const sample of samples) sum += sample * sample;
        power += sum / samples.length;
      }
      return Math.sqrt(power / 10);
    };
    const rmsAtActiveEndpoint = await captureDeckRms();
    const faderPositions = [-1, -0.5, 0, 0.5, 1];
    const measuredFaderRms: Array<{ position: number; rms: number }> = [];
    for (const position of faderPositions) {
      engine.setCrossfader(position);
      // Allow both the 20ms AudioParam smoothing and the full analyser window to settle.
      await wait(150);
      measuredFaderRms.push({ position, rms: await captureDeckRms() });
      const angle = ((position + 1) / 2) * (Math.PI / 2);
      const expectedA = Math.cos(angle);
      const expectedB = Math.sin(angle);
      const writeA = gainAutomationWrites.filter((write) => write.param === gainState.deckA.nodes.crossfaderGain.gain).slice(-1)[0];
      const writeB = gainAutomationWrites.filter((write) => write.param === gainState.deckB.nodes.crossfaderGain.gain).slice(-1)[0];
      assert(writeA?.method === 'setTargetAtTime' && Math.abs(writeA.value - expectedA) < 0.002 &&
        writeB?.method === 'setTargetAtTime' && Math.abs(writeB.value - expectedB) < 0.002,
        `both decks receive the equal-power crossfader coefficients at position ${position} (A=${writeA?.value}, B=${writeB?.value})`);
      if (position === 0) {
        assert(Math.abs((writeA?.value ?? 0) - Math.SQRT1_2) < 0.002 &&
          Math.abs((writeB?.value ?? 0) - Math.SQRT1_2) < 0.002,
          'centre crossfader coefficients are scheduled on both dedicated deck GainNodes');
      }
    }
    const programmeWritesAfterSweep = gainAutomationWrites.filter((write) => write.param === trimParam);
    assert(programmeWritesAfterSweep.length === programmeWritesBeforeSweep.length &&
      Math.abs((programmeWritesAfterSweep[programmeWritesAfterSweep.length - 1]?.value ?? 0) - 0.5) < 0.001,
      'moving the crossfader across all positions leaves the 0.5 programme trim AudioParam untouched');
    const activeEndpoint = activeDeckId === 'A' ? -1 : 1;
    engine.setCrossfader(activeEndpoint);
    await wait(150);
    const endpointWrite = gainAutomationWrites.filter((write) => write.param === crossfaderParam).slice(-1)[0];
    assert(endpointWrite?.method === 'setTargetAtTime' && Math.abs(endpointWrite.value - 1) < 0.001,
      'active-deck endpoint restores unity on the independent crossfader GainNode');
    const rmsAtEndpointAgain = await captureDeckRms();
    const endpointRepeatRatio = rmsAtEndpointAgain / Math.max(rmsAtActiveEndpoint, 1e-9);
    const sweepErrors = measuredFaderRms.map(({ position, rms }) => {
      const angle = ((position + 1) / 2) * (Math.PI / 2);
      const expected = activeDeckId === 'A' ? Math.cos(angle) : Math.sin(angle);
      const measured = rms / Math.max(rmsAtEndpointAgain, 1e-9);
      return Math.abs(measured - expected);
    });
    assert(rmsAtActiveEndpoint > 1e-5 && rmsAtEndpointAgain > 1e-5 &&
      endpointRepeatRatio > 0.88 && endpointRepeatRatio < 1.12 &&
      sweepErrors.every((error, index) => index === (activeDeckId === 'A' ? 4 : 0) ? error < 0.03 : error < 0.06),
      `rendered PCM follows equal-power law at -1,-0.5,0,0.5,1 (max coefficient error=${Math.max(...sweepErrors).toFixed(3)}, endpoint repeat=${endpointRepeatRatio.toFixed(3)})`);

    outputTap.disconnect();
    testTone.stop();
    testTone.disconnect();
    testToneGain.disconnect();
    await engine.playTrack(track);

    engine.pause();
    await wait(30);
    assert(latest?.isPlaying === false, 'pause updates the real engine snapshot');

    await engine.togglePlay(null);
    await wait(50);
    assert(Boolean(latest?.isPlaying), 'togglePlay resumes the retained real deck buffer');

    engine.seekActiveDeck(8);
    await wait(30);
    const active = latest?.activeDeck === 'A' ? latest?.deckA : latest?.deckB;
    assert(Boolean(active && active.positionSec >= 7.5 && active.positionSec < 10),
      'seek restarts the active deck near the requested eight-second position');

    engine.pause();
    await engine.playTrack(track);
    const transitionPlan = {
      fromTrackId: track.id, toTrackId: nextTrack.id, technique: 'phrase_cut' as const,
      bars: 1 as const, mixOutSec: 1.2, mixInSec: 0, syncRate: 1, punch: false,
      midCutDb: 0, showcase: false, scratchPattern: 'baby' as const, entryPoint: 'auto' as const,
      fx: { riserRoll: false, subBoom: false, reverseSwell: false }, reason: 'browser lifecycle fixture',
      isManualOverride: true, bpmRatio: 1, harmonicLabel: 'compatible',
      check: { verdict: 'works' as const, items: [], penalty: 0 },
      cueShift: { applied: 0, canEarlier: false, canLater: false },
      inShift: { applied: 0, canEarlier: false, canLater: false }, alternatives: [],
    };
    // First production-engine schedule slice for fade/EQ/bass transition families.
    // Capture actual AudioParam automation, then abort each future transition
    // before its scheduled start so the matrix remains deterministic.
    const envelopeState = engine as unknown as {
      deckA: { nodes: { gain: GainNode; bass: GainNode; mid: BiquadFilterNode; high: BiquadFilterNode } };
      deckB: { nodes: { gain: GainNode; bass: GainNode; mid: BiquadFilterNode; high: BiquadFilterNode } };
      transitionStartCtx: number;
      abortTransition: () => void;
      levels: Map<string, number>;
    };
    const envelopeCases: Array<{
      technique: TransitionPlan['technique'];
      requiredRamps: Array<'outGain' | 'inGain' | 'outBass' | 'inBass' | 'outMid' | 'inMid' | 'inHigh'>;
    }> = [
      { technique: 'phrase_cut', requiredRamps: ['outGain'] },
      { technique: 'phrase_fade', requiredRamps: ['outGain', 'inGain', 'outBass', 'inBass'] },
      { technique: 'bass_swap', requiredRamps: ['outGain', 'inGain', 'outBass', 'inBass', 'outMid', 'inMid', 'inHigh'] },
      { technique: 'filter_blend', requiredRamps: ['outGain', 'inGain', 'outBass', 'inBass', 'outMid', 'inMid', 'inHigh'] },
      { technique: 'long_eq_blend', requiredRamps: ['outGain', 'inGain', 'outBass', 'inBass', 'outMid', 'inMid'] },
      { technique: 'breakdown_swap', requiredRamps: ['outGain', 'inGain', 'outBass', 'inBass'] },
      { technique: 'harmonic_fade', requiredRamps: ['outGain', 'inGain', 'outBass', 'inBass', 'outMid', 'inMid'] },
    ];
    for (const envelopeCase of envelopeCases) {
      const outgoing = latest?.activeDeck === 'A' ? envelopeState.deckA : envelopeState.deckB;
      const incoming = latest?.activeDeck === 'A' ? envelopeState.deckB : envelopeState.deckA;
      const writeStart = gainAutomationWrites.length;
      const handoffsBeforeCase = advancedCount;
      await engine.executeTransition(nextTrack, { ...transitionPlan, technique: envelopeCase.technique }, 1.2);
      assert(Boolean(engine.getRunningMix()) && latest?.isTransitioning === true,
        `${envelopeCase.technique} schedules through the production DjAudioEngine`);
      const startCtx = envelopeState.transitionStartCtx;
      const caseWrites = gainAutomationWrites.slice(writeStart);
      const expectedOutLevel = envelopeState.levels.get(track.id) ?? track.gainTrim ?? 1;
      assert(caseWrites.some((write) => write.param === outgoing.nodes.gain.gain &&
        write.method === 'setValueAtTime' && Math.abs(write.time - startCtx) < 0.001 &&
        Math.abs(write.value - expectedOutLevel) < 0.001),
        `${envelopeCase.technique} anchors outgoing programme gain at the matched level at transition start`);
      const params = {
        outGain: outgoing.nodes.gain.gain,
        inGain: incoming.nodes.gain.gain,
        outBass: outgoing.nodes.bass.gain,
        inBass: incoming.nodes.bass.gain,
        outMid: outgoing.nodes.mid.gain,
        inMid: incoming.nodes.mid.gain,
        inHigh: incoming.nodes.high.gain,
      };
      for (const key of envelopeCase.requiredRamps) {
        assert(caseWrites.some((write) => write.param === params[key] &&
          (write.method === 'linearRampToValueAtTime' || write.method === 'exponentialRampToValueAtTime')),
          `${envelopeCase.technique} schedules its expected ${key} ramp on the production AudioParam`);
      }
      if (envelopeCase.technique === 'phrase_cut') {
        const hitCtx = startCtx + (engine as unknown as { transitionDurSec: number }).transitionDurSec;
        const expectedInLevel = envelopeState.levels.get(nextTrack.id) ?? nextTrack.gainTrim ?? 1;
        assert(caseWrites.some((write) => write.param === incoming.nodes.gain.gain &&
          write.method === 'linearRampToValueAtTime' && Math.abs(write.time - hitCtx) < 0.001 &&
          Math.abs(write.value - expectedInLevel) < 0.001),
          'phrase_cut ramps the incoming programme gain to its matched level exactly at the scheduled cut point');
      }
      assert(advancedCount === handoffsBeforeCase,
        `${envelopeCase.technique} does not emit a handoff before its scheduled start`);
      envelopeState.abortTransition();
      await wait(25);
      assert((engine as unknown as { isTransitioning: boolean }).isTransitioning === false &&
        advancedCount === handoffsBeforeCase,
        `${envelopeCase.technique} abort clears transition ownership and cancels the scheduled handoff without a stale callback`);
    }

    // Second schedule-coverage tranche: assert technique-specific production controls,
    // source creation and loop ownership rather than only checking transition state.
    type ScheduleParam = 'outGain' | 'inGain' | 'outBass' | 'inBass' | 'outMid' | 'outDelaySend' | 'outReverbSend';
    const extendedCases: Array<{
      technique: TransitionPlan['technique'];
      requiredParams: ScheduleParam[];
      requireSource?: boolean;
      loopBridge?: boolean;
    }> = [
      { technique: 'scratch_cut', requiredParams: ['outGain'], requireSource: true },
      { technique: 'backspin', requiredParams: ['outGain'], requireSource: true },
      { technique: 'slip_roll', requiredParams: ['outGain'], requireSource: true },
      { technique: 'fakeout_drop', requiredParams: ['outGain', 'inGain'] },
      { technique: 'drop_swap', requiredParams: ['outGain', 'outBass'] },
      { technique: 'drop_tease', requiredParams: ['inGain'], requireSource: true },
      { technique: 'double_drop', requiredParams: ['outGain', 'outBass', 'inBass'] },
      { technique: 'echo_out', requiredParams: ['outDelaySend'], requireSource: true },
      { technique: 'spiral_riser', requiredParams: ['outDelaySend'], requireSource: true },
      { technique: 'space_drop', requiredParams: ['outReverbSend', 'outGain'] },
      { technique: 'vinyl_brake', requiredParams: ['outGain'] },
      { technique: 'dub_brake', requiredParams: ['outDelaySend', 'outGain'] },
      { technique: 'loop_bridge', requiredParams: ['inGain'], requireSource: true, loopBridge: true },
      { technique: 'loop_build', requiredParams: ['outBass'], requireSource: true },
      { technique: 'loop_tighten', requiredParams: ['inGain', 'outBass'], requireSource: true },
      { technique: 'intro_loop', requiredParams: ['inBass', 'inGain'], requireSource: true },
      { technique: 'loop_roll', requiredParams: ['inGain', 'inBass'], requireSource: true },
    ];
    const extendedState = engine as unknown as {
      deckA: { source: AudioBufferSourceNode | null; nodes: { gain: GainNode; bass: GainNode; mid: BiquadFilterNode; delaySend: GainNode; reverbSend: GainNode } };
      deckB: { source: AudioBufferSourceNode | null; nodes: { gain: GainNode; bass: GainNode; mid: BiquadFilterNode; delaySend: GainNode; reverbSend: GainNode } };
      delayNode: DelayNode | null;
      delayFeedback: GainNode | null;
      transitionStartCtx: number;
      transitionDurSec: number;
      abortTransition: () => void;
    };
    for (const scheduleCase of extendedCases) {
      const outgoing = latest?.activeDeck === 'A' ? extendedState.deckA : extendedState.deckB;
      const incoming = latest?.activeDeck === 'A' ? extendedState.deckB : extendedState.deckA;
      const sourceStart = sourceNodesStarted;
      const writeStart = gainAutomationWrites.length;
      const handoffsBeforeCase = advancedCount;
      const outgoingSource = outgoing.source;
      await engine.executeTransition(nextTrack, { ...transitionPlan, technique: scheduleCase.technique }, 1.2);
      assert(Boolean(engine.getRunningMix()) && latest?.isTransitioning === true,
        `${scheduleCase.technique} schedules through the production DjAudioEngine`);
      const startCtx = extendedState.transitionStartCtx;
      const hitCtx = startCtx + extendedState.transitionDurSec;
      const writes = gainAutomationWrites.slice(writeStart);
      const params: Record<ScheduleParam, AudioParam> = {
        outGain: outgoing.nodes.gain.gain,
        inGain: incoming.nodes.gain.gain,
        outBass: outgoing.nodes.bass.gain,
        inBass: incoming.nodes.bass.gain,
        outMid: outgoing.nodes.mid.gain,
        outDelaySend: outgoing.nodes.delaySend.gain,
        outReverbSend: outgoing.nodes.reverbSend.gain,
      };
      for (const key of scheduleCase.requiredParams) {
        assert(writes.some((write) => write.param === params[key] &&
          (write.method === 'setValueAtTime' || write.method === 'linearRampToValueAtTime' ||
           write.method === 'exponentialRampToValueAtTime')),
          `${scheduleCase.technique} schedules a technique-specific ${key} control on the production graph`);
      }
      if (scheduleCase.requireSource) {
        assert(sourceNodesStarted > sourceStart,
          `${scheduleCase.technique} creates scheduled production AudioBufferSourceNode(s)`);
      }
      if (scheduleCase.loopBridge) {
        assert(Boolean(outgoing.source?.loop && outgoing.source.loopEnd > outgoing.source.loopStart),
          'loop_bridge enables a bounded musical loop on the outgoing production source');
        assert(outgoingSource === outgoing.source,
          'loop_bridge preserves the outgoing source while preparing the incoming deck');
      }
      if (scheduleCase.technique === 'fakeout_drop') {
        assert(writes.some((write) => write.param === outgoing.nodes.gain.gain &&
          write.method === 'setValueAtTime' && Math.abs(write.value - 0.0001) < 0.00001 &&
          Math.abs(write.time - (hitCtx - 60 / track.bpm)) < 0.03),
          'fakeout_drop schedules its one-beat outgoing blackout before the incoming hit');
      }
      if (scheduleCase.technique === 'drop_swap') {
        assert(writes.some((write) => write.param === outgoing.nodes.bass.gain &&
          write.method === 'linearRampToValueAtTime' && Math.abs(write.value - 0.01) < 0.001 &&
          Math.abs(write.time - hitCtx) < 0.03),
          'drop_swap removes outgoing bass exactly at the incoming drop');
      }
      if (scheduleCase.technique === 'double_drop') {
        assert(writes.some((write) => write.param === incoming.nodes.bass.gain &&
          write.method === 'linearRampToValueAtTime' && Math.abs(write.value - 1) < 0.001),
          'double_drop schedules incoming bass takeover at its midpoint');
      }
      if (scheduleCase.technique === 'echo_out') {
        assert(Boolean(extendedState.delayNode && extendedState.delayFeedback &&
          extendedState.delayNode.delayTime.value > 0),
          'echo_out configures the production tempo-synchronised delay path');
      }
      if (scheduleCase.technique === 'space_drop') {
        assert(writes.some((write) => write.param === outgoing.nodes.reverbSend.gain &&
          write.method === 'linearRampToValueAtTime' && write.value > 0.5),
          'space_drop schedules a rising outgoing reverb send before handoff');
      }
      if (scheduleCase.technique === 'dub_brake') {
        assert(writes.some((write) => write.param === outgoing.nodes.delaySend.gain &&
          write.method === 'exponentialRampToValueAtTime' && write.value < 0.001),
          'dub_brake schedules its echo send to decay into the brake handoff');
      }
      if (scheduleCase.technique === 'intro_loop') {
        assert(incoming.source !== null, 'intro_loop starts the incoming deck while its opening loop is prepared');
      }
      assert(advancedCount === handoffsBeforeCase,
        `${scheduleCase.technique} does not emit a handoff before its scheduled transition point`);
      extendedState.abortTransition();
      await wait(25);
      assert((engine as unknown as { isTransitioning: boolean }).isTransitioning === false &&
        advancedCount === handoffsBeforeCase,
        `${scheduleCase.technique} abort clears transition ownership and prevents a stale handoff callback`);
    }

    report('running');
    // The six aborted schedule probes intentionally let the active source clock
    // advance. Restart at the fixture origin so the following clock-suspension
    // test retains its original bounded transition horizon.
    await engine.playTrack(track);
    await engine.executeTransition(nextTrack, transitionPlan, 1.2);
    assert(Boolean(engine.getRunningMix()), 'real engine schedules a public-API phrase-cut transition');
    const lastGainWrite = (param: AudioParam) => gainAutomationWrites.filter((write) => write.param === param).slice(-1)[0]?.value;
    assert(Math.abs((lastGainWrite(gainState.deckA.nodes.crossfaderGain.gain) ?? 0) - 1) < 0.001 &&
      Math.abs((lastGainWrite(gainState.deckB.nodes.crossfaderGain.gain) ?? 0) - 1) < 0.001,
      'both crossfader stages are neutral during automated transition envelopes');
    const crossfaderWritesBeforeTransitionInput = gainAutomationWrites.length;
    engine.setCrossfader(0);
    assert(gainAutomationWrites.length === crossfaderWritesBeforeTransitionInput &&
      Math.abs((lastGainWrite(gainState.deckA.nodes.crossfaderGain.gain) ?? 0) - 1) < 0.001 &&
      Math.abs((lastGainWrite(gainState.deckB.nodes.crossfaderGain.gain) ?? 0) - 1) < 0.001,
      'manual crossfader input is ignored while the automated transition owns the blend');
    assert(Boolean(capturedContext), 'test factory captures the engine-owned AudioContext');
    const ctx = capturedContext!;
    await ctx.suspend();
    const recorder = (engine as unknown as { recorder: { samples: Array<{ t: number }> } | null }).recorder;
    assert(Boolean(recorder), 'real engine owns its mix-level recorder during playback');
    const recorderSamplesAtSuspend = recorder?.samples.length ?? 0;
    const lastRecorderSampleTimeAtSuspend = recorder?.samples[recorderSamplesAtSuspend - 1]?.t ?? null;
    const handoffsBeforeResume = advancedCount;
    await wait(2300);
    assert(advancedCount === handoffsBeforeResume, 'suspended AudioContext does not complete transition on wall-clock time');
    const recorderSamplesAfterSuspend = recorder?.samples.length ?? 0;
    const settlingSamples = recorderSamplesAfterSuspend - recorderSamplesAtSuspend;
    assert(settlingSamples <= 1,
      `MixRecorder remains bounded while AudioContext time is suspended (added=${settlingSamples}, before=${recorderSamplesAtSuspend}, after=${recorderSamplesAfterSuspend}, last=${lastRecorderSampleTimeAtSuspend}, contextTime=${ctx.currentTime})`);
    const recorderSampleTimes = recorder?.samples.map((sample) => sample.t) ?? [];
    assert(recorderSampleTimes.every((time, index) => index === 0 || time > recorderSampleTimes[index - 1]),
      'MixRecorder sample timestamps remain strictly increasing during suspension');

    assert(latest?.isTransitioning === true, 'transition remains active while the audio clock is suspended');
    await ctx.resume();
    // Browser CI scheduling can delay the wall-clock polling task even after
    // the audio clock resumes. Wait for the public transition state to settle,
    // with a strict bound, rather than assuming one fixed timer wake-up.
    const completionDeadline = Date.now() + transitionCompletionTimeoutMs;
    while (latest?.isTransitioning && Date.now() < completionDeadline) await wait(100);
    assert(advancedCount === handoffsBeforeResume + 1,
      `resumed audio clock completes exactly one additional handoff (before=${handoffsBeforeResume}, after=${advancedCount}, transitioning=${latest?.isTransitioning}, context=${ctx.state}, audioTime=${ctx.currentTime.toFixed(3)}, snapshot=${JSON.stringify(latest)})`);
    assert(latest?.activeDeck === 'B' && latest?.deckB.trackId === nextTrack.id,
      'real engine snapshot hands active deck ownership to incoming track');
    assert(Math.abs((lastGainWrite(gainState.deckA.nodes.crossfaderGain.gain) ?? 1) - 0) < 0.001 &&
      Math.abs((lastGainWrite(gainState.deckB.nodes.crossfaderGain.gain) ?? 0) - 1) < 0.001,
      'successful B-deck handoff hard-pans the independent crossfader stage to deck B');
    assert((recorder?.samples.length ?? 0) > recorderSamplesAfterSuspend,
      'MixRecorder resumes sampling when AudioContext time advances again');

    // Repeat the complete rendered fader sweep with Deck B as the active deck.
    await engine.playTrack(trimFixture);
    engine.pause();
    const bTrimParam = gainState.deckB.nodes.gain.gain;
    const bCrossfaderParam = gainState.deckB.nodes.crossfaderGain.gain;
    const bTrimWrites = gainAutomationWrites.filter((write) => write.param === bTrimParam);
    assert(Math.abs((bTrimWrites[bTrimWrites.length - 1]?.value ?? 0) - 0.5) < 0.001,
      'Deck B receives the same independent 0.5 programme trim');
    const bTone = capturedContext!.createOscillator();
    const bToneGain = trackGraphNode(capturedContext!.createGain());
    bTone.type = 'sine';
    bTone.frequency.value = 1000;
    bToneGain.gain.value = 0.1;
    bTone.connect(bToneGain);
    bToneGain.connect(gainState.deckB.nodes.body);
    bTone.start();
    const bOutputTap = trackGraphNode(capturedContext!.createAnalyser());
    bOutputTap.fftSize = 4096;
    gainState.deckB.nodes.chopperGate.connect(bOutputTap);
    await wait(100);
    const captureBDeckRms = async (): Promise<number> => {
      const samples = new Float32Array(bOutputTap.fftSize);
      let power = 0;
      for (let i = 0; i < 10; i += 1) {
        await wait(35);
        bOutputTap.getFloatTimeDomainData(samples);
        let sum = 0;
        for (const sample of samples) sum += sample * sample;
        power += sum / samples.length;
      }
      return Math.sqrt(power / 10);
    };
    const bSweep: Array<{ position: number; rms: number }> = [];
    for (const position of faderPositions) {
      engine.setCrossfader(position);
      await wait(150);
      bSweep.push({ position, rms: await captureBDeckRms() });
      if (position === 0) {
        const bCentreWrite = gainAutomationWrites.filter((write) => write.param === bCrossfaderParam).slice(-1)[0];
        assert(bCentreWrite?.method === 'setTargetAtTime' && Math.abs(bCentreWrite.value - Math.SQRT1_2) < 0.002,
          'Deck B centre coefficient is scheduled on its dedicated crossfader GainNode');
      }
    }
    engine.setCrossfader(1);
    await wait(150);
    const bEndpointRms = await captureBDeckRms();
    const bSweepErrors = bSweep.map(({ position, rms }) => {
      const angle = ((position + 1) / 2) * (Math.PI / 2);
      const expected = Math.sin(angle);
      return Math.abs(rms / Math.max(bEndpointRms, 1e-9) - expected);
    });
    const bProgrammeWritesAfterSweep = gainAutomationWrites.filter((write) => write.param === bTrimParam);
    assert(bProgrammeWritesAfterSweep.length === bTrimWrites.length &&
      Math.abs((bProgrammeWritesAfterSweep[bProgrammeWritesAfterSweep.length - 1]?.value ?? 0) - 0.5) < 0.001,
      'Deck B crossfader sweep leaves programme trim untouched');
    assert(bEndpointRms > 1e-5 && bSweepErrors.every((error, index) => index === 0 ? error < 0.03 : error < 0.06),
      `Deck B rendered PCM follows equal-power law at -1,-0.5,0,0.5,1 (max coefficient error=${Math.max(...bSweepErrors).toFixed(3)})`);
    bOutputTap.disconnect();
    bTone.stop();
    bTone.disconnect();
    bToneGain.disconnect();

    // Verify the two independent deck signals sum correctly at the shared
    // pre-master bus with both programme trims at 0.5 and the fader centred.
    // Distinct integer-cycle tones keep the RMS contributions orthogonal.
    const graph = engine as unknown as { liveFilter: BiquadFilterNode };
    const mixNow = capturedContext!.currentTime;
    for (const deck of [gainState.deckA, gainState.deckB]) {
      deck.nodes.gain.gain.cancelScheduledValues(mixNow);
      deck.nodes.gain.gain.setValueAtTime(0.5, mixNow);
    }
    engine.setCrossfader(0);
    const mixToneA = capturedContext!.createOscillator();
    const mixToneB = capturedContext!.createOscillator();
    const mixGainA = trackGraphNode(capturedContext!.createGain());
    const mixGainB = trackGraphNode(capturedContext!.createGain());
    const mixTap = trackGraphNode(capturedContext!.createAnalyser());
    mixTap.fftSize = 8192;
    mixToneA.type = 'sine';
    mixToneB.type = 'sine';
    mixToneA.frequency.value = capturedContext!.sampleRate * 128 / mixTap.fftSize;
    mixToneB.frequency.value = capturedContext!.sampleRate * 192 / mixTap.fftSize;
    mixGainA.gain.value = 0.05;
    mixGainB.gain.value = 0.05;
    mixToneA.connect(mixGainA);
    mixToneB.connect(mixGainB);
    mixGainA.connect(gainState.deckA.nodes.body);
    mixGainB.connect(gainState.deckB.nodes.body);
    graph.liveFilter.connect(mixTap);
    mixToneA.start();
    mixToneB.start();
    await wait(250);
    const mixSamples = new Float32Array(mixTap.fftSize);
    let mixPower = 0;
    let mixPeak = 0;
    for (let i = 0; i < 10; i += 1) {
      await wait(35);
      mixTap.getFloatTimeDomainData(mixSamples);
      let sum = 0;
      for (const sample of mixSamples) {
        sum += sample * sample;
        mixPeak = Math.max(mixPeak, Math.abs(sample));
      }
      mixPower += sum / mixSamples.length;
    }
    const combinedDeckRms = Math.sqrt(mixPower / 10);
    const expectedCombinedRms = 0.05 * 0.5 * Math.SQRT1_2;
    assert(Math.abs(combinedDeckRms / expectedCombinedRms - 1) < 0.12 && mixPeak < 0.045,
      `two-deck centre blend sums both 0.5-trim signals without excess peak (RMS=${combinedDeckRms.toFixed(5)}, expected=${expectedCombinedRms.toFixed(5)}, peak=${mixPeak.toFixed(5)})`);
    mixTap.disconnect();
    mixToneA.stop();
    mixToneB.stop();
    mixToneA.disconnect();
    mixToneB.disconnect();
    mixGainA.disconnect();
    mixGainB.disconnect();
    await engine.playTrack(nextTrack);

    // FX sends are deliberately tapped before programme/crossfader gain.
    // Prove both echo and convolution tails remain audible while the dry deck
    // output is hard-cut by the independent crossfader stage.
    const fxDryTap = trackGraphNode(capturedContext!.createAnalyser());
    const fxWetTap = trackGraphNode(capturedContext!.createAnalyser());
    fxDryTap.fftSize = 4096;
    fxWetTap.fftSize = 8192;
    gainState.deckB.nodes.chopperGate.connect(fxDryTap);
    graph.liveFilter.connect(fxWetTap);
    const fxTone = capturedContext!.createOscillator();
    const fxToneGain = trackGraphNode(capturedContext!.createGain());
    fxTone.type = 'sine';
    fxTone.frequency.value = 1000;
    fxToneGain.gain.value = 0.08;
    fxTone.connect(fxToneGain);
    fxToneGain.connect(gainState.deckB.nodes.body);
    fxTone.start();
    await wait(120);
    const captureFxRms = async (tap: AnalyserNode): Promise<number> => {
      const samples = new Float32Array(tap.fftSize);
      let power = 0;
      for (let i = 0; i < 6; i += 1) {
        await wait(35);
        tap.getFloatTimeDomainData(samples);
        let sum = 0;
        for (const sample of samples) sum += sample * sample;
        power += sum / samples.length;
      }
      return Math.sqrt(power / 6);
    };

    await engine.triggerLiveFxPad('echo_freeze');
    engine.setCrossfader(-1);
    // The crossfader uses a 20ms exponential AudioParam target. Let that
    // envelope and the analyser's 85ms window fully settle before measuring dry.
    await wait(400);
    const echoDryRms = await captureFxRms(fxDryTap);
    await wait(700);
    const echoTailRms = await captureFxRms(fxWetTap);
    assert(echoDryRms < 1e-6 && echoTailRms > 1e-5,
      `Echo Freeze tail remains on the shared bus after Deck B dry output is cut (dry=${echoDryRms.toFixed(7)}, wet=${echoTailRms.toFixed(6)})`);

    // Stop new delay feedback and let the delay line flush before isolating reverb.
    const fxNow = capturedContext!.currentTime;
    (engine as unknown as { delayFeedback: GainNode }).delayFeedback.gain.setValueAtTime(0, fxNow);
    gainState.deckB.nodes.delaySend.gain.setValueAtTime(0, fxNow);
    await wait(2200);
    gainState.deckB.nodes.reverbSend.gain.setValueAtTime(0.6, capturedContext!.currentTime);
    await wait(300);
    gainState.deckB.nodes.reverbSend.gain.setValueAtTime(0, capturedContext!.currentTime);
    await wait(200);
    const reverbDryRms = await captureFxRms(fxDryTap);
    const reverbTailRms = await captureFxRms(fxWetTap);
    assert(reverbDryRms < 1e-6 && reverbTailRms > 1e-6,
      `Convolution reverb tail remains on the shared bus after Deck B dry output is cut (dry=${reverbDryRms.toFixed(7)}, wet=${reverbTailRms.toFixed(6)})`);
    fxDryTap.disconnect();
    fxWetTap.disconnect();
    fxTone.stop();
    fxTone.disconnect();
    fxToneGain.disconnect();
    engine.setCrossfader(1);
    await engine.playTrack(nextTrack);

    // Stress rapid crossfader automation with a stable deck tone. Compare
    // sample-to-sample slope against a stationary baseline and estimate
    // inter-sample peak with 4x cubic interpolation.
    engine.pause();
    const clickDeck = gainState.deckB;
    const clickNow = capturedContext!.currentTime;
    clickDeck.nodes.gain.gain.cancelScheduledValues(clickNow);
    // Isolate the crossfader stage: mute the deck programme input, then inject
    // a calibrated tone immediately after the programme-gain node. This keeps
    // unrelated track material from contaminating the absolute peak measurement
    // while still exercising the production crossfader and chopper output path.
    clickDeck.nodes.gain.gain.setValueAtTime(0, clickNow);
    const clickTone = capturedContext!.createOscillator();
    const clickToneGain = trackGraphNode(capturedContext!.createGain());
    const clickTap = trackGraphNode(capturedContext!.createAnalyser());
    clickTone.type = 'sine';
    clickTone.frequency.value = 1000;
    clickToneGain.gain.value = 0.025;
    clickTap.fftSize = 4096;
    clickTone.connect(clickToneGain);
    clickToneGain.connect(clickDeck.nodes.crossfaderGain);
    clickDeck.nodes.chopperGate.connect(clickTap);
    clickTone.start();
    await wait(120);
    const readClickMetrics = (): { peak: number; maxDelta: number; interpolatedPeak4x: number } => {
      const samples = new Float32Array(clickTap.fftSize);
      clickTap.getFloatTimeDomainData(samples);
      let peak = 0;
      let maxDelta = 0;
      let interpolatedPeak4x = 0;
      for (let i = 0; i < samples.length; i += 1) {
        peak = Math.max(peak, Math.abs(samples[i]));
        if (i > 0) maxDelta = Math.max(maxDelta, Math.abs(samples[i] - samples[i - 1]));
      }
      for (let i = 1; i < samples.length - 2; i += 1) {
        const p0 = samples[i - 1];
        const p1 = samples[i];
        const p2 = samples[i + 1];
        const p3 = samples[i + 2];
        for (const t of [0.25, 0.5, 0.75]) {
          const t2 = t * t;
          const t3 = t2 * t;
          const value = 0.5 * ((2 * p1) + (-p0 + p2) * t +
            (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
            (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
          interpolatedPeak4x = Math.max(interpolatedPeak4x, Math.abs(value));
        }
      }
      return { peak, maxDelta, interpolatedPeak4x };
    };
    const baselineClickMetrics = [];
    for (let i = 0; i < 5; i += 1) {
      await wait(20);
      baselineClickMetrics.push(readClickMetrics());
    }
    const baselineMaxDelta = Math.max(...baselineClickMetrics.map((metric) => metric.maxDelta));
    const rapidFaderMetrics = [];
    for (const position of [1, 0.5, 0, -0.5, -1, -0.5, 0, 0.5, 1]) {
      engine.setCrossfader(position);
      await wait(20);
      rapidFaderMetrics.push(readClickMetrics());
    }
    const rapidMaxDelta = Math.max(...rapidFaderMetrics.map((metric) => metric.maxDelta));
    const rapidPeak = Math.max(...rapidFaderMetrics.map((metric) => metric.peak));
    const rapidInterpolatedPeak = Math.max(...rapidFaderMetrics.map((metric) => metric.interpolatedPeak4x));
    const baselinePeak = Math.max(...baselineClickMetrics.map((metric) => metric.peak));
    const baselineInterpolatedPeak = Math.max(...baselineClickMetrics.map((metric) => metric.interpolatedPeak4x));
    const rapidByPosition = rapidFaderMetrics.map((metric, index) => ({
      position: [1, 0.5, 0, -0.5, -1, -0.5, 0, 0.5, 1][index],
      delta: Number(metric.maxDelta.toFixed(5)),
      peak: Number(metric.peak.toFixed(5)),
      interpolatedPeak: Number(metric.interpolatedPeak4x.toFixed(5)),
    }));
    assert(baselineMaxDelta > 1e-4 && rapidMaxDelta < baselineMaxDelta * 1.6 + 1e-4 &&
      rapidPeak < 0.03 && rapidInterpolatedPeak < 0.03,
      `rapid fader automation remains click-bounded (baselineDelta=${baselineMaxDelta.toFixed(5)}, baselinePeak=${baselinePeak.toFixed(5)}, baseline4xPeak=${baselineInterpolatedPeak.toFixed(5)}, rapidDelta=${rapidMaxDelta.toFixed(5)}, samplePeak=${rapidPeak.toFixed(5)}, 4xInterpolatedPeak=${rapidInterpolatedPeak.toFixed(5)}, byPosition=${JSON.stringify(rapidByPosition)})`);
    engine.setCrossfader(1);
    await wait(150);
    clickTap.disconnect();
    clickTone.stop();
    clickTone.disconnect();
    clickToneGain.disconnect();
    await engine.playTrack(nextTrack);

    // A seek during a second transition must abort the scheduled handoff.
    const reversePlan: typeof transitionPlan = {
      ...transitionPlan,
      fromTrackId: nextTrack.id,
      toTrackId: track.id,
    };
    await engine.executeTransition(track, reversePlan, 1.2);
    assert(latest?.isTransitioning === true, 'second real transition enters its scheduled state before abort');
    assert(Math.abs((lastGainWrite(gainState.deckA.nodes.crossfaderGain.gain) ?? 0) - 1) < 0.001 &&
      Math.abs((lastGainWrite(gainState.deckB.nodes.crossfaderGain.gain) ?? 0) - 1) < 0.001,
      'both crossfader stages become neutral for a B-to-A transition');
    engine.seekActiveDeck(12);
    await wait(50);
    assert(latest?.isTransitioning === false, 'public seek aborts an in-flight transition immediately');
    assert(Math.abs((lastGainWrite(gainState.deckA.nodes.crossfaderGain.gain) ?? 0) - 0) < 0.001 &&
      Math.abs((lastGainWrite(gainState.deckB.nodes.crossfaderGain.gain) ?? 1) - 1) < 0.001,
      'aborted B-to-A transition restores the previous active B-deck hard-pan');
    assert(advancedCount === 1, 'aborted transition does not emit a track-advanced callback');
    await wait(2500);
    assert(advancedCount === 1, 'aborted transition emits no delayed handoff after its original schedule');

    // The reverse direction must also complete successfully, not only abort.
    await engine.executeTransition(track, reversePlan, 1.2);
    const reverseCompletionDeadline = Date.now() + transitionCompletionTimeoutMs;
    while (latest?.isTransitioning && Date.now() < reverseCompletionDeadline) await wait(100);
    assert(advancedCount === 2 && latest?.activeDeck === 'A' && latest?.deckA.trackId === track.id,
      `successful B-to-A handoff completes exactly once (handoffs=${advancedCount}, snapshot=${JSON.stringify(latest)})`);
    assert(Math.abs((lastGainWrite(gainState.deckA.nodes.crossfaderGain.gain) ?? 0) - 1) < 0.001 &&
      Math.abs((lastGainWrite(gainState.deckB.nodes.crossfaderGain.gain) ?? 1) - 0) < 0.001,
      'successful A-deck handoff hard-pans the independent crossfader stage to deck A');

    // A naturally ended outgoing source during an overlap must not mark the
    // entire player stopped or cancel the scheduled incoming-deck handoff.
    await engine.playTrack(track, 0);
    const overlapOutgoingId = latest?.activeDeck;
    const overlapOutgoingDeck = overlapOutgoingId === 'A' ? gainState.deckA : gainState.deckB;
    const handoffsBeforeNaturalEnd = advancedCount;
    await engine.executeTransition(nextTrack, transitionPlan, 1.2);
    assert(latest?.isTransitioning === true && Boolean(overlapOutgoingDeck.source),
      'natural-end overlap fixture owns an outgoing source and active transition');
    overlapOutgoingDeck.source!.stop(capturedContext!.currentTime + 0.12);
    await wait(260);
    assert(latest?.isTransitioning === true && latest?.isPlaying === true,
      'outgoing source natural end during overlap does not clear global playing state or cancel transition');
    const overlapDeadline = Date.now() + transitionCompletionTimeoutMs;
    while (latest?.isTransitioning && Date.now() < overlapDeadline) await wait(100);
    assert(advancedCount === handoffsBeforeNaturalEnd + 1 && latest?.isPlaying === true &&
      latest?.activeDeck !== overlapOutgoingId,
      'incoming deck completes handoff after outgoing source naturally ends during overlap');

    // Restore the original source track after the preceding reverse-direction cases;
    // the next transition must target a genuinely different active track.
    await engine.playTrack(track);
    await wait(50);

    // Pause during a scheduled transition must abort its handoff and leave the
    // recorder with no incomplete mix entry. Use a local handoff baseline because
    // the preceding natural-end overlap test intentionally completed one handoff.
    const handoffsBeforePauseAbort = advancedCount;
    await engine.executeTransition(nextTrack, transitionPlan, 1.2);
    assert(latest?.isTransitioning === true, 'pause-abort fixture starts a real transition');
    assert(advancedCount === handoffsBeforePauseAbort,
      'scheduled pause-abort transition has not emitted a handoff before it is aborted');
    engine.pause();
    await wait(50);
    assert(latest?.isTransitioning === false && latest?.isPlaying === false,
      'pause immediately aborts the active transition and stops playback');
    assert(advancedCount === handoffsBeforePauseAbort, 'pause-aborted transition does not advance the track');
    await wait(2500);
    assert(advancedCount === handoffsBeforePauseAbort, 'pause-aborted transition emits no delayed handoff');

    // Re-enter playback and prove that a replacement play request invalidates a transition.
    const handoffsBeforeReplacement = advancedCount;
    await engine.playTrack(track);
    await engine.executeTransition(nextTrack, transitionPlan, 1.2);
    assert(latest?.isTransitioning === true, 'replacement-race fixture starts a real transition');
    assert(advancedCount === handoffsBeforeReplacement,
      'scheduled replacement-race transition has not emitted a handoff before track replacement');
    await engine.playTrack(track);
    await wait(100);
    assert(latest?.isTransitioning === false, 'playTrack restart cancels the previous transition');
    assert(latest?.activeDeck === 'A' || latest?.activeDeck === 'B',
      'restart leaves a valid active deck snapshot');
    await wait(2500);
    assert(advancedCount === handoffsBeforeReplacement, 'restarted playback receives no stale callback from the cancelled transition');

    // A source reaching its natural end must not clear a replacement source.
    // Derive the tail position from the actual decoded buffer exposed in the public snapshot.
    await engine.playTrack(track, 0);
    const beforeNaturalEnd = latest?.activeDeck === 'A' ? latest?.deckA : latest?.deckB;
    const naturalDuration = beforeNaturalEnd?.durationSec ?? 0;
    assert(beforeNaturalEnd?.trackId === track.id && naturalDuration > 1,
      `natural-end fixture must expose the loaded demo buffer duration (snapshot=${JSON.stringify(latest)})`);
    engine.seekActiveDeck(Math.max(0, naturalDuration - 0.35));
    const nearEndDeck = latest?.activeDeck === 'A' ? latest?.deckA : latest?.deckB;
    assert((nearEndDeck?.positionSec ?? 0) > naturalDuration - 1,
      `public seek must place the real source near its natural end (snapshot=${JSON.stringify(latest)})`);
    await wait(800);
    const autoRestartDeck = latest?.activeDeck === 'A' ? latest?.deckA : latest?.deckB;
    // With no queued next track, production intentionally restarts at the end
    // instead of leaving the player stopped. The 60 ms ticker initiates this
    // just before the native source's final samples, so verify the public
    // playhead wrapped to the beginning and playback remains live.
    assert(autoRestartDeck?.isPlaying === true && (autoRestartDeck?.positionSec ?? naturalDuration) < 2,
      `end-of-track fallback restarts playback near zero (duration=${naturalDuration.toFixed(3)}s, context=${capturedContext?.state}, audioTime=${capturedContext?.currentTime.toFixed(3)}, snapshot=${JSON.stringify(latest)})`);

    await engine.playTrack(track, 0);
    engine.seekActiveDeck(Math.max(0, naturalDuration - 0.45));
    await wait(100);
    await engine.playTrack(track, 0);
    await wait(650);
    const restartedDeck = latest?.activeDeck === 'A' ? latest?.deckA : latest?.deckB;
    assert(restartedDeck?.isPlaying === true && latest?.isPlaying === true,
      `natural-end callback from replaced source cannot stop newly restarted playback (snapshot=${JSON.stringify(latest)})`);

    // Repeated real start/stop/restart cycles must not accumulate active source nodes.
    for (let cycle = 0; cycle < 5; cycle += 1) {
      await engine.playTrack(track, cycle + 1);
      assert(activeSourceNodes.size <= 4,
        `source-node count remains bounded after play cycle ${cycle + 1} (active=${activeSourceNodes.size}, started=${sourceNodesStarted}, disconnected=${sourceNodesDisconnected})`);
      engine.pause();
      assert(activeSourceNodes.size === 0,
        `pause disconnects all active playback sources after cycle ${cycle + 1} (active=${activeSourceNodes.size})`);
      await engine.togglePlay(null);
      assert(activeSourceNodes.size <= 4,
        `resume creates only the expected bounded playback sources after cycle ${cycle + 1} (active=${activeSourceNodes.size})`);
    }

    // Stress repeated seeks and periodic pause/resume without allowing stale
    // BufferSourceNodes to accumulate. All operations use the public engine API.
    await engine.playTrack(track, 1);
    for (let cycle = 0; cycle < 25; cycle += 1) {
      engine.seekActiveDeck(1 + (cycle % 15));
      assert(activeSourceNodes.size <= 2,
        `repeated seek keeps active playback sources bounded at cycle ${cycle + 1} (active=${activeSourceNodes.size}, started=${sourceNodesStarted}, disconnected=${sourceNodesDisconnected})`);
      assert(sourceNodesStarted - sourceNodesDisconnected === activeSourceNodes.size,
        `source accounting remains balanced after seek cycle ${cycle + 1}`);
      if ((cycle + 1) % 5 === 0) {
        engine.pause();
        assert(activeSourceNodes.size === 0,
          `periodic pause releases every playback source at seek cycle ${cycle + 1}`);
        await engine.togglePlay(null);
        assert(activeSourceNodes.size <= 2,
          `periodic resume creates only bounded playback sources at seek cycle ${cycle + 1}`);
      }
    }
    engine.pause();
    assert(activeSourceNodes.size === 0, 'final seek-stress pause releases all playback sources');

    // Exercise production FX, loop and echo controls through the public API.
    await engine.playTrack(track, 2);
    // Probe the real post-filter FX bus. Mute the dry programme path and park
    // the crossfader away from the active deck; post-filter sends should still
    // feed the shared delay bus and remain audible after transport pause.
    const fxGraph = engine as unknown as { liveFilter: BiquadFilterNode };
    const fxDeckId = latest?.activeDeck;
    const fxDeck = fxDeckId === 'A' ? gainState.deckA : gainState.deckB;
    const fxTap = trackGraphNode(capturedContext!.createAnalyser());
    fxTap.fftSize = 4096;
    fxGraph.liveFilter.connect(fxTap);
    fxDeck.nodes.gain.gain.setValueAtTime(0, capturedContext!.currentTime);
    engine.setCrossfader(fxDeckId === 'A' ? 1 : -1);
    engine.setEchoDivision('1/8D');
    engine.setEchoFeedback(0.68);
    engine.setLoopRollRate('1/16');
    assert(latest?.echoDivision === '1/8D' && Math.abs((latest?.echoFeedback ?? 0) - 0.68) < 0.001,
      'echo division and feedback controls update the live engine snapshot');
    assert(latest?.loopRollRate === '1/16',
      'loop-roll rate control updates the live engine snapshot');

    await engine.triggerLiveFxPad('slip_roll');
    assert(latest?.activePad === 'slip_roll',
      'Slip Roll schedules production one-shot sources at the selected subdivision');
    await wait(1500);
    assert(activeSourceNodes.size <= 2,
      `completed Slip Roll leaves only the expected deck playback sources (active=${activeSourceNodes.size})`);

    engine.toggleLoop(1);
    assert(latest?.deckA.isLooping === true || latest?.deckB.isLooping === true,
      'one-bar loop activates on the production deck source');
    const loopState = engine as unknown as {
      deckA: { startOffset: number; track: Track | null };
      deckB: { startOffset: number; track: Track | null };
    };
    const loopDeck = latest?.activeDeck === 'A' ? loopState.deckA : loopState.deckB;
    const loopTrack = loopDeck.track ?? track;
    const loopBeatSec = 60 / loopTrack.bpm;
    const loopGridOrigin = loopTrack.gridOffsetSec ?? 0;
    const loopBeatPosition = (loopDeck.startOffset - loopGridOrigin) / loopBeatSec;
    assert(Math.abs(loopBeatPosition - Math.round(loopBeatPosition)) < 0.03,
      `manual loop begins on the locally aligned beat grid (offset=${loopDeck.startOffset.toFixed(3)}s)`);
    engine.toggleLoop(1);
    assert(latest?.deckA.isLooping === false && latest?.deckB.isLooping === false,
      'toggling the same loop length releases the production loop');

    // Waveform-level standard-loop acceptance: after the loop has settled for
    // more than two periods, capture two complete periods at the deck output
    // and compare corresponding stereo samples. This is distinct from the
    // state/grid/release checks above and rejects discontinuous PCM captures.
    const loopPcmInternals = engine as unknown as {
      ctx: AudioContext | null;
      deckA: { source: AudioBufferSourceNode | null; nodes: { chopperGate: GainNode } };
      deckB: { source: AudioBufferSourceNode | null; nodes: { chopperGate: GainNode } };
    };
    const loopPcmDeckId = latest?.activeDeck === 'A' ? 'A' : 'B';
    const loopPcmDeck = loopPcmDeckId === 'A' ? loopPcmInternals.deckA : loopPcmInternals.deckB;
    const loopPcmContext = loopPcmInternals.ctx;
    assert(Boolean(loopPcmContext && loopPcmDeck.source),
      'standard-loop PCM fixture has an active production deck source');
    const loopPcmTap = await PcmCaptureTap.attach(loopPcmContext!, loopPcmDeck.nodes.chopperGate, {
      maxFrames: Math.ceil(loopPcmContext!.sampleRate * 12),
      timeoutMs: 15000,
      copySamples: true,
      readyWarmupMs: 250,
      readyConsecutiveCallbacks: 32,
    });
    try {
      const loopReady = await loopPcmTap.waitUntilReady();
      assert(loopReady.consecutiveCallbacks >= 32,
        'standard-loop PCM observer reaches stable readiness before loop activation');
      engine.toggleLoop(1);
      const loopSource = loopPcmDeck.source;
      assert(Boolean(loopSource?.loop && loopSource.loopEnd > loopSource.loopStart),
        'standard-loop PCM fixture starts a bounded one-bar production source loop');
      const loopPeriodSec = loopSource!.loopEnd - loopSource!.loopStart;
      // A musical loop can span a fractional number of PCM frames (for
      // example, a 124 BPM bar at 44.1 kHz). Preserve that fractional period
      // and interpolate the comparison sample rather than rounding the period
      // and introducing a systematic one-sample phase error each cycle.
      const loopPeriodFrames = loopPeriodSec * loopPcmContext!.sampleRate;
      assert(loopPeriodFrames >= 128 && loopPeriodFrames < loopPcmContext!.sampleRate * 4,
        `standard-loop PCM period is finite and bounded (seconds=${loopPeriodSec.toFixed(4)}, frames=${loopPeriodFrames.toFixed(2)})`);
      // Let the source wrap twice before recording so filter state is no longer
      // dominated by the initial loop activation transient.
      await wait((loopPeriodSec * 2.2) * 1000);
      loopPcmTap.start();
      await wait((loopPeriodSec * 2.1) * 1000);
      const loopPcm = await loopPcmTap.stop();
      assert(loopPcm.ready && loopPcm.contiguous && loopPcm.droppedFrames === 0 && !loopPcm.limitExceeded,
        `standard-loop PCM capture is ready, contiguous and complete (frames=${loopPcm.frames}, dropped=${loopPcm.droppedFrames})`);
      assert(loopPcm.frames >= Math.ceil(loopPeriodFrames * 2) + 2,
        `standard-loop PCM capture contains at least two complete periods (captured=${loopPcm.frames}, period=${loopPeriodFrames.toFixed(2)})`);
      let loopErrorPower = 0;
      let loopSignalPower = 0;
      let loopComparedSamples = 0;
      const wholePeriodFrames = Math.floor(loopPeriodFrames);
      const fractionalPeriod = loopPeriodFrames - wholePeriodFrames;
      for (let frame = 0; frame < wholePeriodFrames; frame += 1) {
        for (let channel = 0; channel < 2; channel += 1) {
          const first = loopPcm.samples[frame * 2 + channel];
          const secondFrame = frame + wholePeriodFrames;
          const secondA = loopPcm.samples[secondFrame * 2 + channel];
          const secondB = loopPcm.samples[(secondFrame + 1) * 2 + channel];
          const second = secondA + (secondB - secondA) * fractionalPeriod;
          const delta = first - second;
          loopErrorPower += delta * delta;
          loopSignalPower += first * first;
          loopComparedSamples += 1;
        }
      }
      const loopSignalRms = Math.sqrt(loopSignalPower / loopComparedSamples);
      const loopPeriodErrorRatio = Math.sqrt(loopErrorPower / loopComparedSamples) / Math.max(loopSignalRms, 1e-8);
      console.log('STANDARD_LOOP_PCM_DIAGNOSTICS:', JSON.stringify({
        sampleRate: loopPcm.sampleRate,
        loopPeriodSec,
        loopPeriodFrames,
        signalRms: loopSignalRms,
        periodErrorRatio: loopPeriodErrorRatio,
        firstFrame: loopPcm.firstFrame,
        readyFrame: loopPcm.readyFrame,
      }));
      assert(loopSignalRms > 1e-5,
        `standard-loop PCM output contains measurable programme signal (rms=${loopSignalRms.toExponential(3)})`);
      assert(loopPeriodErrorRatio < 0.05,
        `standard-loop waveform repeats within 5% normalized RMS error after settling (ratio=${loopPeriodErrorRatio.toFixed(4)})`);
      engine.toggleLoop(1);
      assert(latest?.deckA.isLooping === false && latest?.deckB.isLooping === false,
        'standard-loop PCM fixture releases the production loop after waveform capture');
    } finally {
      await loopPcmTap.stop().catch(() => undefined);
    }

    // Trigger a fresh Echo Freeze immediately before measuring. The earlier
    // lifecycle checks can take several beats; measuring their old echo would
    // sample after Echo Freeze's four-beat send ramp has closed.
    const fxBeatSec = 60 / track.bpm;
    const fxDelaySec = fxBeatSec * 0.75; // selected 1/8D dotted-eighth delay
    await engine.triggerLiveFxPad('echo_freeze');
    assert(latest?.activePad === 'echo_freeze',
      'Echo Freeze activates on the production delay/send graph');
    const fxTriggerCtxTime = capturedContext!.currentTime;
    await wait((fxDelaySec * 2 + 0.05) * 1000);
    engine.pause();
    const captureFxBusMetrics = async (): Promise<{ rms: number; peak: number; startCtx: number; endCtx: number; state: string }> => {
      const samples = new Float32Array(fxTap.fftSize);
      let power = 0;
      let peak = 0;
      const startCtx = capturedContext!.currentTime;
      for (let i = 0; i < 8; i += 1) {
        await wait(35);
        fxTap.getFloatTimeDomainData(samples);
        let sum = 0;
        for (const sample of samples) {
          sum += sample * sample;
          peak = Math.max(peak, Math.abs(sample));
        }
        power += sum / samples.length;
      }
      return {
        rms: Math.sqrt(power / 8),
        peak,
        startCtx,
        endCtx: capturedContext!.currentTime,
        state: capturedContext!.state,
      };
    };
    const fxTailWithDryMuted = await captureFxBusMetrics();
    engine.setCrossfader(fxDeckId === 'A' ? -1 : 1);
    await wait(100);
    const fxTailAfterCrossfaderMove = await captureFxBusMetrics();
    const fxDiagnostics = {
      triggerCtx: fxTriggerCtxTime,
      delaySec: fxDelaySec,
      contextState: capturedContext!.state,
      before: fxTailWithDryMuted,
      after: fxTailAfterCrossfaderMove,
    };
    console.log('ECHO_TAIL_DIAGNOSTICS:', JSON.stringify(fxDiagnostics));
    assert(fxTailWithDryMuted.rms > 1e-7 && fxTailAfterCrossfaderMove.rms > 1e-7,
      `post-filter Echo tail survives dry-gain mute, pause and crossfader movement (beforeRms=${fxTailWithDryMuted.rms.toExponential(2)}, beforePeak=${fxTailWithDryMuted.peak.toExponential(2)}, afterRms=${fxTailAfterCrossfaderMove.rms.toExponential(2)}, afterPeak=${fxTailAfterCrossfaderMove.peak.toExponential(2)}, triggerCtx=${fxTriggerCtxTime.toFixed(3)}, delaySec=${fxDelaySec.toFixed(3)}, context=${capturedContext!.state})`);
    fxTap.disconnect();
    await engine.togglePlay(null);
    await wait(80);

    // The two deck low-cut ConstantSourceNodes are intentionally long-lived
    // graph controls. Capture that baseline so this assertion measures only
    // the two additional Chopper sources, not unrelated deck infrastructure.
    const auxActiveBeforeChopper = new Set(activeAuxSources);
    const auxStartedBeforeChopper = auxSourcesStarted;
    const auxDisconnectedBeforeChopper = auxSourcesDisconnected;
    await engine.triggerLiveFxPad('chopper');
    assert(auxSourcesStarted - auxStartedBeforeChopper === 2 &&
      [...activeAuxSources].filter((source) => !auxActiveBeforeChopper.has(source)).length === 2,
      `Chopper starts exactly its oscillator and ConstantSource modulation (new=${auxSourcesStarted - auxStartedBeforeChopper}, activeNew=${[...activeAuxSources].filter((source) => !auxActiveBeforeChopper.has(source)).length})`);
    engine.pause();
    await wait(80);
    assert([...activeAuxSources].every((source) => auxActiveBeforeChopper.has(source)) &&
      auxSourcesDisconnected - auxDisconnectedBeforeChopper === 2,
      `pause disconnects both Chopper sources while preserving deck controls (active=${activeAuxSources.size}, baseline=${auxActiveBeforeChopper.size}, disconnectedNew=${auxSourcesDisconnected - auxDisconnectedBeforeChopper})`);
    await engine.togglePlay(null);
    await wait(80);
    assert(Boolean(latest?.isPlaying), 'playback resumes cleanly after FX and loop stress');

    // A screen-wake-lock request can resolve after playback has already stopped.
    // It must be released, never retained by the now-idle engine.
    engine.pause();
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    const priorWakeLockDescriptor = Object.getOwnPropertyDescriptor(nav, 'wakeLock');
    let resolveDeferredWakeLock!: (lock: { release: () => Promise<void> }) => void;
    const deferredWakeLock = new Promise<{ release: () => Promise<void> }>((resolve) => {
      resolveDeferredWakeLock = resolve;
    });
    let wakeLockRequests = 0;
    let staleWakeLockReleases = 0;
    Object.defineProperty(nav, 'wakeLock', {
      configurable: true,
      value: {
        request: async () => {
          wakeLockRequests += 1;
          return deferredWakeLock;
        },
      },
    });
    await engine.playTrack(track, 3);
    assert(wakeLockRequests === 1, 'playback starts exactly one deferred screen-wake-lock request');
    engine.pause();
    resolveDeferredWakeLock({
      release: async () => { staleWakeLockReleases += 1; },
    });
    await wait(30);
    assert(staleWakeLockReleases === 1,
      'wake lock resolving after pause is released instead of being retained');
    assert((engine as unknown as { wakeLock: unknown }).wakeLock === null,
      'stale wake-lock completion leaves no lock attached to the stopped engine');
    if (priorWakeLockDescriptor) {
      Object.defineProperty(nav, 'wakeLock', priorWakeLockDescriptor);
    } else {
      Reflect.deleteProperty(nav, 'wakeLock');
    }
    await engine.togglePlay(null);
    await wait(80);
    assert(Boolean(latest?.isPlaying),
      'playback is restored after the deferred wake-lock race fixture');

    // Simulate the browser releasing its screen lock while the page is hidden,
    // then returning to the foreground. The engine must request a fresh lock
    // only after visibility is restored.
    engine.pause();
    const visibilityNavDescriptor = Object.getOwnPropertyDescriptor(nav, 'wakeLock');
    const priorVisibilityDescriptor = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    let visibilityWakeLockRequests = 0;
    const visibilityReleaseListeners: Array<() => void> = [];
    Object.defineProperty(nav, 'wakeLock', {
      configurable: true,
      value: {
        request: async () => {
          visibilityWakeLockRequests += 1;
          return {
            release: async () => {},
            addEventListener: (_type: 'release', listener: () => void) => {
              visibilityReleaseListeners.push(listener);
            },
          };
        },
      },
    });
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    await engine.playTrack(track, 3);
    await wait(20);
    assert(visibilityWakeLockRequests === 1,
      'foreground lifecycle fixture obtains its initial screen wake lock');
    visibilityReleaseListeners[0]?.();
    assert((engine as unknown as { wakeLock: unknown }).wakeLock === null,
      'browser wake-lock release while hidden clears the stale lock reference');
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
    await wait(30);
    assert(visibilityWakeLockRequests === 2,
      'returning to the foreground requests a fresh screen wake lock');
    engine.pause();
    if (visibilityNavDescriptor) {
      Object.defineProperty(nav, 'wakeLock', visibilityNavDescriptor);
    } else {
      Reflect.deleteProperty(nav, 'wakeLock');
    }
    if (priorVisibilityDescriptor) {
      Object.defineProperty(document, 'visibilityState', priorVisibilityDescriptor);
    } else {
      Reflect.deleteProperty(document, 'visibilityState');
    }

    // The visibility lifecycle probe deliberately paused transport. Resume before
    // exercising live FX: triggerLiveFxPad correctly refuses to create sources
    // while paused, so otherwise the timer and transient-disposal checks are vacuous.
    await engine.togglePlay(null);
    assert(latest?.isPlaying === true,
      'playback resumes before live FX timer and transient-source disposal checks');

    // Repeated FX completion timers must remove themselves from the engine's
    // registry instead of accumulating stale timeout IDs during long sessions.
    for (let cycle = 0; cycle < 5; cycle += 1) {
      await engine.triggerLiveFxPad('fakeout_cut');
      await wait(10);
    }
    await wait(900);
    const pendingFxTimers = (engine as unknown as { pendingTimers: number[] }).pendingTimers;
    assert(pendingFxTimers.length === 0,
      `completed FX timers are removed from the pending registry (remaining=${pendingFxTimers.length})`);

    // Leave multiple scheduled Slip Roll one-shots active at disposal. They
    // must be stopped and disconnected even though their future onended times
    // have not arrived yet.
    const deckControlState = engine as unknown as {
      deckA: { nodes: { lowCut: ConstantSourceNode } };
      deckB: { nodes: { lowCut: ConstantSourceNode } };
    };
    // Only the two deck low-cut ConstantSourceNodes are persistent. Other
    // auxiliary sources may have naturally completed but remain connected;
    // Pause must clean those up rather than treating them as graph baseline.
    const persistentAuxSources = [
      deckControlState.deckA.nodes.lowCut,
      deckControlState.deckB.nodes.lowCut,
    ];
    const transientRegistry = engine as unknown as { transientSources: Set<AudioScheduledSourceNode> };
    const persistentAuxSourcesPreserved = () =>
      activeAuxSources.size === persistentAuxSources.length &&
      persistentAuxSources.every((source) => activeAuxSources.has(source));
    await engine.triggerLiveFxPad('slip_roll');
    assert(activeSourceNodes.size > 2,
      `Slip Roll leaves scheduled transient sources active for cancellation coverage (active=${activeSourceNodes.size})`);
    engine.pause();
    await wait(40);
    assert(activeSourceNodes.size === 0 && transientRegistry.transientSources.size === 0 &&
      persistentAuxSourcesPreserved(),
      `Pause stops all one-shot FX sources while preserving the deck's persistent graph sources (bufferSources=${activeSourceNodes.size}, transientRegistry=${transientRegistry.transientSources.size}, auxiliaryGraphSources=${activeAuxSources.size}, persistentAuxIds=[${persistentAuxSources.map((source) => `${auxSourceIds.get(source) ?? 'unknown'}:${auxSourceDiagnostics.get(source) ?? 'unknown'}`).join(' | ')}], activeAuxIds=[${[...activeAuxSources].map((source) => `${auxSourceIds.get(source) ?? 'unknown'}:${auxSourceDiagnostics.get(source) ?? 'unknown'}`).join(' | ')}], auxStarted=${auxSourcesStarted}, auxDisconnected=${auxSourcesDisconnected})`);
    assert(sourceNodesStarted === sourceNodesDisconnected,
      'Pause disconnects every started buffer source, including the active deck and one-shot FX');
    await engine.togglePlay(null);
    await wait(40);
    assert(latest?.isPlaying === true, 'playback resumes after the one-shot cancellation fixture');

    // F2 also covers seek/restart: cancel the currently scheduled one-shots,
    // but keep exactly the replacement deck source started by the seek.
    await engine.triggerLiveFxPad('slip_roll');
    assert(activeSourceNodes.size > 2, 'Slip Roll sources are active before seek cancellation');
    engine.seekActiveDeck(10);
    await wait(40);
    const seekState = engine as unknown as {
      activeDeckId: 'A' | 'B';
      deckA: { source: AudioBufferSourceNode | null };
      deckB: { source: AudioBufferSourceNode | null };
    };
    const restartedDeckAfterSeek = seekState.activeDeckId === 'A' ? seekState.deckA : seekState.deckB;
    assert(activeSourceNodes.size === 1 && restartedDeckAfterSeek.source !== null &&
      activeSourceNodes.has(restartedDeckAfterSeek.source) && transientRegistry.transientSources.size === 0 &&
      persistentAuxSourcesPreserved(),
      `seek cancels prior one-shot FX while retaining only the restarted deck source (bufferSources=${activeSourceNodes.size}, transientRegistry=${transientRegistry.transientSources.size}, auxiliaryGraphSources=${activeAuxSources.size})`);

    // An unreadable local file must be reported once, excluded from future
    // automatic selection by the app callback, and never reported as a handoff.
    const unreadableTrack: Track = {
      ...track,
      id: 'browser-engine-unreadable-local',
      title: 'Unreadable Local Fixture',
      source: 'local',
      demoKey: undefined,
    };
    const failedBufferFirst = await engine.ensureBuffer(unreadableTrack);
    const failedBufferSecond = await engine.ensureBuffer(unreadableTrack);
    assert(failedBufferFirst === null && failedBufferSecond === null,
      'unreadable local track resolves as unavailable without throwing');
    assert(unavailableReports.filter((item) => item.trackId === unreadableTrack.id).length === 1,
      'unreadable local track is reported exactly once and is not retried on subsequent buffer requests');
    const activeBeforeFailedMix = latest?.activeDeck === 'A' ? latest?.deckA.trackId : latest?.deckB.trackId;
    const handoffsBeforeFailedMix = advancedCount;
    await engine.executeTransition(unreadableTrack, transitionPlan, 1.2);
    assert(advancedCount === handoffsBeforeFailedMix &&
      (latest?.activeDeck === 'A' ? latest?.deckA.trackId : latest?.deckB.trackId) === activeBeforeFailedMix,
      'failed next-track decode does not announce a handoff or replace the currently playing song');

    // The manual brake changes the audible playback rate. The public playhead
    // must follow the integral of that same rate curve instead of drifting at 1x.
    const beforeBrake = latest?.activeDeck === 'A' ? latest.deckA.positionSec : latest?.deckB.positionSec ?? 0;
    await engine.triggerLiveFxPad('vinyl_brake_hold');
    await wait(1200);
    const afterBrake = latest?.activeDeck === 'A' ? latest.deckA.positionSec : latest?.deckB.positionSec ?? 0;
    const brakeAdvance = afterBrake - beforeBrake;
    assert(brakeAdvance > 0.48 && brakeAdvance < 0.82,
      `manual brake playhead follows slowed source time (advanced=${brakeAdvance.toFixed(3)}s; expected about 0.69s)`);

    // Reproduce the UI's Mix Now-while-paused sequence: resume the selected
    // current song, then request the mix. The engine must not reject the mix
    // because the previous snapshot was paused.
    engine.pause();
    await engine.playTrack(track, 8);
    assert(Boolean(latest?.isPlaying), 'Mix Now paused fixture resumes the selected track before requesting a mix');
    plannedNext = { nextTrack, plan: transitionPlan };
    const state = engine as unknown as {
      deckA: { isLooping: boolean; source: AudioBufferSourceNode | null; nodes: { gain: GainNode } };
      deckB: { isLooping: boolean; source: AudioBufferSourceNode | null; nodes: { gain: GainNode } };
      levels: Map<string, number>;
      transitionStartCtx: number;
    };
    state.levels.set(track.id, 0.5);
    const outgoingDeck = latest?.activeDeck === 'A' ? state.deckA : state.deckB;
    const incomingDeck = latest?.activeDeck === 'A' ? state.deckB : state.deckA;
    incomingDeck.isLooping = true; // stale inactive-deck loop state must not leak into the new song.
    const gainWriteStart = gainAutomationWrites.length;
    await engine.mixNowWith('phrase_cut');
    assert(latest?.isTransitioning === true, 'Mix Now after paused playback successfully schedules a real transition');
    const incomingLoopWasCleared = () => incomingDeck.isLooping === false && incomingDeck.source?.loop === false;
    assert(incomingLoopWasCleared(),
      'incoming deck clears stale deck and AudioBufferSource loop state when the next track source is installed');
    const transitionStartCtx = state.transitionStartCtx;
    const outgoingProgrammeParam = outgoingDeck.nodes.gain.gain;
    const fadeStartAnchored = gainAutomationWrites.slice(gainWriteStart).some((write) =>
      write.param === outgoingProgrammeParam && write.method === 'setValueAtTime' &&
      Math.abs(write.value - 0.5) < 0.001 && Math.abs(write.time - transitionStartCtx) < 0.001
    );
    assert(fadeStartAnchored,
      'outgoing programme gain is explicitly anchored at its matched level at transition start (no pre-mix fade dip)');

    // Force the outgoing source to end while the transition still owns the handoff.
    outgoingDeck.source?.stop(capturedContext!.currentTime + 0.04);
    await wait(120);
    assert(latest?.isPlaying === true && latest?.isTransitioning === true,
      'outgoing source ending during an active transition does not clear global playing state');

    // Recreate a live scheduled transition after the forced outgoing-source end.
    engine.pause();
    await engine.playTrack(track, 8);
    await engine.executeTransition(nextTrack, transitionPlan, 12);
    assert(latest?.isTransitioning === true, 'second transition is scheduled for disposal-race coverage');

    // Pausing while a first-track decode is pending must clear both the spinner
    // and the loading label; the stale decode completion must not restore them.
    engine.pause();
    const pendingFirstPlay = engine.playTrack({ ...track, id: 'browser-engine-loading-cancel', title: 'Loading Cancel Fixture' });
    engine.pause();
    await pendingFirstPlay;
    assert(latest?.initializing === false && latest?.loadingLabel === null && latest?.isPlaying === false,
      'pause during first-track loading clears initializing/loading state after the stale decode resolves');

    // A Mix Now request while paused is rejected without leaving the engine's
    // preparation lock set; the next normal playback can still transition.
    plannedNext = { nextTrack, plan: transitionPlan };
    await engine.mixNowWith('phrase_cut');
    const pausedMixState = engine as unknown as { preparing: boolean; isTransitioning: boolean };
    assert(pausedMixState.preparing === false && pausedMixState.isTransitioning === false,
      'Mix Now while paused cannot strand the engine in preparing/transitioning state');
    await engine.playTrack(track, 8);

    // F1: delete the incoming track during a real, already-started Phrase Fade.
    // This fixture deliberately has no key-locked copy; cancellation must not
    // depend on pitch correction being present.
    const deleteIncomingNoKeyLock: Track = {
      ...nextTrack, id: 'browser-engine-delete-incoming-no-key-lock',
      title: 'Delete Incoming Without Key Lock',
    };
    const deletePlan = { ...transitionPlan, technique: 'phrase_fade' as const, toTrackId: deleteIncomingNoKeyLock.id };
    await engine.executeTransition(deleteIncomingNoKeyLock, deletePlan, 8.6);
    const deleteState = engine as unknown as {
      activeDeckId: 'A' | 'B'; deckA: { track: Track | null; source: AudioBufferSourceNode | null; nodes: { gain: GainNode } };
      deckB: { track: Track | null; source: AudioBufferSourceNode | null; nodes: { gain: GainNode } };
      transitionStartCtx: number; transitionTargetTrackId: string | null; levels: Map<string, number>;
    };
    const outgoingBeforeDelete = deleteState.activeDeckId === 'A' ? deleteState.deckA : deleteState.deckB;
    const incomingBeforeDelete = deleteState.activeDeckId === 'A' ? deleteState.deckB : deleteState.deckA;
    assert(deleteState.transitionTargetTrackId === deleteIncomingNoKeyLock.id,
      'transition records the incoming track identity before scheduled playback begins');
    await wait(Math.max(0, (deleteState.transitionStartCtx - capturedContext!.currentTime + 0.12) * 1000));
    engine.removeTrackCache(deleteIncomingNoKeyLock.id);
    await wait(40);
    const restoredGainWrite = gainAutomationWrites.filter((write) => write.param === outgoingBeforeDelete.nodes.gain.gain).at(-1);
    const noKeyLockAbortDiagnostic = JSON.stringify({
      snapshot: latest,
      activeDeckId: deleteState.activeDeckId,
      outgoingTrackId: outgoingBeforeDelete.track?.id ?? null,
      outgoingSourcePresent: outgoingBeforeDelete.source !== null,
      incomingTrackId: incomingBeforeDelete.track?.id ?? null,
      incomingSourcePresent: incomingBeforeDelete.source !== null,
      transitionTargetTrackId: deleteState.transitionTargetTrackId,
      preparing: (engine as unknown as { preparing: boolean }).preparing,
      isTransitioning: (engine as unknown as { isTransitioning: boolean }).isTransitioning,
      contextTime: capturedContext!.currentTime,
      transitionStartCtx: deleteState.transitionStartCtx,
    });
    assert(latest?.isPlaying === true && latest?.isTransitioning === false &&
      (latest?.activeDeck === 'A' ? latest?.deckA.trackId : latest?.deckB.trackId) === track.id,
      `deleting an incoming track without key lock cancels the active mix and keeps the outgoing song playing (diagnostic=${noKeyLockAbortDiagnostic})`);
    assert(outgoingBeforeDelete.source !== null && incomingBeforeDelete.source === null &&
      restoredGainWrite?.method === 'setValueAtTime' &&
      Math.abs(restoredGainWrite.value - (deleteState.levels.get(track.id) ?? track.gainTrim ?? 1)) < 0.001,
      'deleting incoming track restores the outgoing source and matched programme gain, and stops the incoming source');

    // Drop Swap schedules the outgoing source to stop at its handoff. Deleting
    // the incoming song just before that point must recreate the outgoing source.
    await engine.playTrack(track, 8);
    const dropSwapIncoming: Track = {
      ...nextTrack, id: 'browser-engine-delete-drop-swap-incoming',
      title: 'Delete Drop Swap Incoming',
    };
    await engine.executeTransition(dropSwapIncoming,
      { ...deletePlan, technique: 'drop_swap' as const, toTrackId: dropSwapIncoming.id }, 8.6);
    const dropSwapState = engine as unknown as {
      activeDeckId: 'A' | 'B';
      deckA: { track: Track | null; source: AudioBufferSourceNode | null; isPlaying: boolean; nodes: { gain: GainNode } };
      deckB: { track: Track | null; source: AudioBufferSourceNode | null; isPlaying: boolean; nodes: { gain: GainNode } };
      transitionStartCtx: number;
      transitionDurSec: number;
    };
    const outgoingDropSwap = dropSwapState.activeDeckId === 'A' ? dropSwapState.deckA : dropSwapState.deckB;
    const sourceBeforeDropSwapAbort = outgoingDropSwap.source;
    assert(sourceBeforeDropSwapAbort !== null, 'Drop Swap has an outgoing source before cancellation');
    const cancelBeforeDropSwapHandoffMs = Math.max(0,
      (dropSwapState.transitionStartCtx + dropSwapState.transitionDurSec -
        capturedContext!.currentTime - 0.12) * 1000);
    await wait(cancelBeforeDropSwapHandoffMs);
    engine.removeTrackCache(dropSwapIncoming.id);
    await wait(40);
    const dropSwapAbortDiagnostic = JSON.stringify({
      snapshot: latest,
      activeDeckId: dropSwapState.activeDeckId,
      outgoingTrackId: outgoingDropSwap.track?.id ?? null,
      outgoingIsPlaying: outgoingDropSwap.isPlaying,
      outgoingSourcePresent: outgoingDropSwap.source !== null,
      outgoingSourceReplaced: outgoingDropSwap.source !== sourceBeforeDropSwapAbort,
      outgoingGainParam: outgoingDropSwap.nodes.gain.gain.value,
      transitionTargetTrackId: (engine as unknown as { transitionTargetTrackId: string | null }).transitionTargetTrackId,
      preparing: (engine as unknown as { preparing: boolean }).preparing,
      isTransitioning: (engine as unknown as { isTransitioning: boolean }).isTransitioning,
    });
    assert(latest?.isPlaying === true && latest?.isTransitioning === false &&
      outgoingDropSwap.track?.id === track.id && outgoingDropSwap.isPlaying &&
      outgoingDropSwap.source !== null && outgoingDropSwap.source !== sourceBeforeDropSwapAbort &&
      outgoingDropSwap.nodes.gain.gain.value > 0.95,
      `deleting incoming during Drop Swap recreates the scheduled-to-stop outgoing source and restores full gain (diagnostic=${dropSwapAbortDiagnostic})`);

    // F1 also covers Vinyl Brake: its source playbackRate is automated directly,
    // so cancellation must cancel that ramp and restore the pre-transition rate.
    await engine.playTrack(track, 8);
    const deleteBrakeIncoming: Track = {
      ...nextTrack, id: 'browser-engine-delete-vinyl-brake-incoming',
      title: 'Delete Vinyl Brake Incoming',
    };
    await engine.executeTransition(deleteBrakeIncoming,
      { ...deletePlan, technique: 'vinyl_brake' as const, toTrackId: deleteBrakeIncoming.id }, 8.6);
    const brakeState = engine as unknown as {
      activeDeckId: 'A' | 'B';
      deckA: { source: AudioBufferSourceNode | null; playbackRate: number; rampStartCtx: number; rampEndCtx: number };
      deckB: { source: AudioBufferSourceNode | null; playbackRate: number; rampStartCtx: number; rampEndCtx: number };
      transitionStartCtx: number;
    };
    const outgoingBrake = brakeState.activeDeckId === 'A' ? brakeState.deckA : brakeState.deckB;
    const incomingBrake = brakeState.activeDeckId === 'A' ? brakeState.deckB : brakeState.deckA;
    assert(outgoingBrake.source !== null && incomingBrake.source !== null,
      'Vinyl Brake has both production deck sources before incoming-track deletion');
    await wait(Math.max(0, (brakeState.transitionStartCtx - capturedContext!.currentTime + 0.12) * 1000));
    const brakeSource = outgoingBrake.source!;
    engine.removeTrackCache(deleteBrakeIncoming.id);
    await wait(40);
    const restoredRateWrite = playbackRateAutomationWrites.filter((write) =>
      write.param === brakeSource.playbackRate && write.method === 'setValueAtTime').at(-1);
    assert(latest?.isPlaying === true && latest?.isTransitioning === false &&
      outgoingBrake.source !== null && outgoingBrake.source !== brakeSource &&
      activeSourceNodes.has(outgoingBrake.source) && !activeSourceNodes.has(brakeSource) &&
      incomingBrake.source === null &&
      restoredRateWrite?.value !== undefined && Math.abs(restoredRateWrite.value - 1) < 0.001 &&
      Math.abs(outgoingBrake.source.playbackRate.value - 1) < 0.001 &&
      outgoingBrake.playbackRate > 0.99 && outgoingBrake.rampEndCtx === 0,
      'deleting the incoming track during Vinyl Brake cancels the old source-rate ramp, replaces the scheduled source safely, and resumes the outgoing song at its pre-transition speed');

    // Also exercise the key-lock-owned cancellation path with a simulated
    // already-rendered copy, matching the audit's pre-existing-copy scenario.
    await engine.playTrack(track, 8);
    const deleteIncomingWithKeyLock: Track = {
      ...nextTrack, id: 'browser-engine-delete-incoming-with-key-lock',
      title: 'Delete Incoming With Key Lock',
    };
    await engine.executeTransition(deleteIncomingWithKeyLock,
      { ...deletePlan, toTrackId: deleteIncomingWithKeyLock.id }, 8.6);
    const keyLockController = new AbortController();
    (engine as unknown as { keyLocked: unknown }).keyLocked = {
      key: 'verification-key', trackId: deleteIncomingWithKeyLock.id, rate: 1.02,
      buffer: {} as AudioBuffer, promise: null, controller: keyLockController,
    };
    engine.removeTrackCache(deleteIncomingWithKeyLock.id);
    await wait(30);
    assert(keyLockController.signal.aborted &&
      latest?.isPlaying === true && latest?.isTransitioning === false,
      'deleting an incoming track with a key-locked copy aborts the render and restores the current song');

    // Force a setup failure through the public transition wrapper and verify
    // that its cleanup path restores a usable transport state.
    const transitionInternals = engine as unknown as { executeTransitionInternal: (...args: unknown[]) => Promise<void> };
    const originalTransitionInternal = transitionInternals.executeTransitionInternal;
    transitionInternals.executeTransitionInternal = async () => { throw new Error('verification-only setup failure'); };
    await engine.executeTransition(nextTrack, transitionPlan);
    transitionInternals.executeTransitionInternal = originalTransitionInternal;
    const failedTransitionState = engine as unknown as { preparing: boolean; isTransitioning: boolean };
    assert(failedTransitionState.preparing === false && failedTransitionState.isTransitioning === false,
      'transition setup exception clears preparing/mixing state and leaves the player recoverable');

    // Verify user channel EQ against PCM rendered by the actual DjAudioEngine
    // deck/master graph. The separate OfflineAudioContext topology check above
    // remains useful for diagnosis, but this test exercises the production
    // setDeckEq() API and the nodes created by createDeckState().
    const eqInternals = engine as unknown as {
      masterGain: GainNode;
      outputGraphNodes: AudioNode[];
      activeDeckId: 'A' | 'B';
      isTransitioning: boolean;
      preparing: boolean;
      bufferCache: Map<string, AudioBuffer>;
      deckA: {
        startedAtCtx: number;
        source: AudioBufferSourceNode | null;
        nodes: {
          channelLow: BiquadFilterNode; crossover: BiquadFilterNode; bassLp: BiquadFilterNode;
          bass: GainNode; filter: BiquadFilterNode; sweepDryGain: GainNode;
          gain: GainNode; crossfaderGain: GainNode; chopperGate: GainNode;
        };
      };
      deckB: {
        startedAtCtx: number;
        source: AudioBufferSourceNode | null;
        nodes: {
          channelLow: BiquadFilterNode; crossover: BiquadFilterNode; bassLp: BiquadFilterNode;
          bass: GainNode; filter: BiquadFilterNode; sweepDryGain: GainNode;
          gain: GainNode; crossfaderGain: GainNode; chopperGate: GainNode;
        };
      };
    };
    // This long lifecycle fixture exercised auto-transition earlier. Disable
    // that plan before EQ so the 60 ms engine ticker cannot schedule an
    // unrelated transition over this deterministic tone.
    plannedNext = null;
    assert(plannedNext === null, 'production EQ fixture has no pending auto-transition plan');
    const eqContext = capturedContext;
    assert(Boolean(eqContext && eqInternals.masterGain),
      'production EQ PCM test has a live DjAudioEngine context and master graph');
    const eqFixture: Track = {
      ...track,
      id: 'browser-engine-channel-eq-tone-fixture',
      title: 'Channel EQ PCM Tone Fixture',
      duration: 12,
      bpm: 120,
      gainTrim: 1,
      analysisVersion: ANALYSIS_VERSION,
    };
    const eqBuffer = eqContext!.createBuffer(2, Math.ceil(eqContext!.sampleRate * 12), eqContext!.sampleRate);
    assert(Math.abs(eqFixture.duration - eqBuffer.duration) <= 1 / eqBuffer.sampleRate,
      `production EQ fixture metadata matches its injected AudioBuffer duration (${eqFixture.duration.toFixed(3)}s vs ${eqBuffer.duration.toFixed(3)}s)`);
    const eqFrequencies = [80, 1000, 10000] as const;
    for (let channel = 0; channel < 2; channel++) {
      const data = eqBuffer.getChannelData(channel);
      for (let frame = 0; frame < data.length; frame++) {
        const time = frame / eqContext!.sampleRate;
        data[frame] = eqFrequencies.reduce((sum, frequency, index) =>
          sum + [0.035, 0.03, 0.025][index] * Math.sin(2 * Math.PI * frequency * time + channel * 0.11), 0);
      }
    }
    // Inject the deterministic tone buffer into the engine cache, then use the
    // public playTrack path for every measurement. Calling the private source
    // starter bypassed public transport state and produced a silent deck.
    eqInternals.bufferCache.set(eqFixture.id, eqBuffer);
    await engine.playTrack(eqFixture);
    engine.pause();
    const eqDeckId = eqInternals.activeDeckId;
    const eqDeck = eqDeckId === 'A' ? eqInternals.deckA : eqInternals.deckB;
    await wait(120);
    assert(latest?.activeDeck === eqDeckId,
      `production EQ fixture uses the snapshot's active deck (internal=${eqDeckId}, snapshot=${latest?.activeDeck})`);
    assert(eqDeck.nodes.gain.gain.value > 0.9 &&
      eqDeck.nodes.crossfaderGain.gain.value > 0.9 &&
      eqDeck.nodes.chopperGate.gain.value > 0.9,
      `production EQ fixture deck is routed audibly (deck=${eqDeckId}, gain=${eqDeck.nodes.gain.gain.value.toFixed(3)}, crossfader=${eqDeck.nodes.crossfaderGain.gain.value.toFixed(3)}, gate=${eqDeck.nodes.chopperGate.gain.value.toFixed(3)})`);
    let lowNeutralRouteDiagnostic = 'not captured';
    const measureProductionEqTone = async (band: 'low' | 'mid' | 'high', gainDb: number) => {
      engine.pause();
      engine.setDeckEq(eqDeckId, 'low', 0);
      engine.setDeckEq(eqDeckId, 'mid', 0);
      engine.setDeckEq(eqDeckId, 'high', 0);
      engine.setDeckReverbSend(eqDeckId, 0);
      engine.setDeckEq(eqDeckId, band, gainDb);
      const tap = await PcmCaptureTap.attach(eqContext!, eqDeck.nodes.chopperGate, {
        maxFrames: eqContext!.sampleRate * 2,
        timeoutMs: 15000,
        copySamples: true,
        // Match the empirically validated observer gate used by the Stage 1
        // capture-integrity A/B: 1 second warm-up and 128 contiguous callbacks.
        // A shorter gate passed at 44.1 kHz but produced a one-quantum gap at
        // 48 kHz, invalidating the EQ PCM measurement (not proving an EQ fault).
        readyWarmupMs: 1000,
        readyConsecutiveCallbacks: 128,
      });
      try {
        const ready = await tap.waitUntilReady();
        assert(ready.consecutiveCallbacks >= 128,
          `production ${band} EQ PCM observer reaches the configured 128-callback readiness gate (actual=${ready.consecutiveCallbacks}, gain=${gainDb} dB)`);
        assert(plannedNext === null && !eqInternals.isTransitioning && !eqInternals.preparing,
          `production ${band} EQ measurement starts without a transition plan or active transition (gain=${gainDb} dB)`);
        tap.start();
        await wait(50);
        await engine.playTrack(eqFixture);
        const sourceDeckId = eqInternals.activeDeckId;
        const sourceDeck = sourceDeckId === 'A' ? eqInternals.deckA : eqInternals.deckB;
        assert(sourceDeckId === eqDeckId,
          `production EQ public playTrack retains the selected deck (expected=${eqDeckId}, actual=${sourceDeckId})`);
        const sourceStartCtx = sourceDeck.startedAtCtx;
        await wait(950);
        if (band === 'low' && gainDb === 0) {
          // If the master projection is unexpectedly silent, measure the same
          // 80 Hz component at each production graph boundary. Analyser taps
          // are observers only: they do not replace or reroute the programme.
          const masterGraph = eqInternals.outputGraphNodes;
          // createMasterGraph records nodes in a stable diagnostic order:
          // liveFilter, compressor, peakGuard, masterGain, ..., headroom.
          const masterLiveFilter = masterGraph[0] ?? null;
          const masterCompressor = masterGraph[1] as DynamicsCompressorNode | undefined;
          const masterPeakGuard = masterGraph[2] as WaveShaperNode | undefined;
          const masterOutputGain = masterGraph[3] as GainNode | undefined;
          const masterHeadroom = masterGraph[10] as GainNode | undefined;
          assert(masterLiveFilter && masterCompressor instanceof DynamicsCompressorNode &&
            masterPeakGuard instanceof WaveShaperNode && masterOutputGain === eqInternals.masterGain &&
            masterHeadroom instanceof GainNode,
            `master graph diagnostic nodes are present with expected Web Audio types (count=${masterGraph.length})`);
          // assert() throws on failure but is not a TypeScript assertion function.
          // Bind narrowed aliases only after the runtime type guard above.
          const compressorNode = masterCompressor as DynamicsCompressorNode;
          const peakGuardNode = masterPeakGuard as WaveShaperNode;
          const outputGainNode = masterOutputGain as GainNode;
          const headroomNode = masterHeadroom as GainNode;
          const routeNodes: Array<[string, AudioNode | null]> = [
            ['source', sourceDeck.source],
            ['channelLow', sourceDeck.nodes.channelLow],
            ['crossover', sourceDeck.nodes.crossover],
            ['bassLp', sourceDeck.nodes.bassLp],
            ['bass', sourceDeck.nodes.bass],
            ['filter', sourceDeck.nodes.filter],
            ['sweepDryGain', sourceDeck.nodes.sweepDryGain],
            ['programmeGain', sourceDeck.nodes.gain],
            ['crossfaderGain', sourceDeck.nodes.crossfaderGain],
            ['chopperGate', sourceDeck.nodes.chopperGate],
            ['liveFilter', (engine as unknown as { liveFilter: BiquadFilterNode | null }).liveFilter],
            ['headroom', headroomNode],
            ['compressor', compressorNode],
            ['peakGuard', peakGuardNode],
            ['masterGain', outputGainNode],
          ];
          const observers = routeNodes.map(([name, node]) => {
            if (!node) return { name, analyser: null as AnalyserNode | null };
            const analyser = eqContext!.createAnalyser();
            analyser.fftSize = 8192;
            node.connect(analyser);
            return { name, analyser };
          });
          // AnalyserNode exposes a rolling fftSize-frame window. Warm it for
          // one full window after attachment before projecting the 80 Hz tone.
          await wait(Math.ceil((8192 / eqContext!.sampleRate) * 1000) + 50);
          const routeValues = observers.map(({ name, analyser }) => {
            if (!analyser) return { name, amplitude80Hz: null };
            const samples = new Float32Array(analyser.fftSize);
            analyser.getFloatTimeDomainData(samples);
            let sinProjection = 0, cosProjection = 0, sinEnergy = 0, cosEnergy = 0, sinCos = 0;
            for (let index = 0; index < samples.length; index++) {
              const phase = 2 * Math.PI * 80 * index / eqContext!.sampleRate;
              const sin = Math.sin(phase), cos = Math.cos(phase);
              sinProjection += samples[index] * sin;
              cosProjection += samples[index] * cos;
              sinEnergy += sin * sin;
              cosEnergy += cos * cos;
              sinCos += sin * cos;
            }
            const determinant = sinEnergy * cosEnergy - sinCos * sinCos;
            const re = (sinProjection * cosEnergy - cosProjection * sinCos) / determinant;
            const im = (cosProjection * sinEnergy - sinProjection * sinCos) / determinant;
            const amplitude = estimateSineAmplitude(samples, eqContext!.sampleRate, 80);
            analyser.disconnect();
            return { name, amplitude80Hz: Number(amplitude.toFixed(8)) };
          });
          lowNeutralRouteDiagnostic = JSON.stringify({
            sourceBufferMatches: sourceDeck.source?.buffer === eqBuffer,
            sourcePlaybackRate: sourceDeck.source?.playbackRate.value ?? null,
            sourceStartedAtCtx: sourceStartCtx,
            contextTime: eqContext!.currentTime,
            compressorReductionDb: Number(compressorNode.reduction.toFixed(4)),
            compressorParameters: {
              thresholdDb: compressorNode.threshold.value,
              kneeDb: compressorNode.knee.value,
              ratio: compressorNode.ratio.value,
              attackSec: compressorNode.attack.value,
              releaseSec: compressorNode.release.value,
            },
            masterGraphNodeOrder: masterGraph.map((node) => node.constructor.name),
            nodes: routeValues,
          });
        }
        const capture = await tap.stop();
        assert(plannedNext === null && !eqInternals.isTransitioning && !eqInternals.preparing,
          `production ${band} EQ measurement ends without an auto-transition (gain=${gainDb} dB)`);
        assert(capture.contiguous && capture.droppedFrames === 0 && !capture.limitExceeded,
          `production ${band} EQ PCM capture is contiguous (gain=${gainDb} dB, dropped=${capture.droppedFrames})`);
        const first = Math.round((sourceStartCtx + 0.15) * capture.sampleRate) - capture.armFrame;
        const last = Math.round((sourceStartCtx + 0.85) * capture.sampleRate) - capture.armFrame;
        assert(first >= 0 && last > first && last <= capture.frames,
          `production ${band} EQ measurement window is inside PCM capture (gain=${gainDb} dB)`);
        const targetFrequency = band === 'low' ? 80 : band === 'mid' ? 1000 : 10000;
        const channelAmplitudes = [0, 1].map((channel) => {
          let sinProjection = 0;
          let cosProjection = 0;
          let sinEnergy = 0;
          let cosEnergy = 0;
          let sinCos = 0;
          for (let frame = first; frame < last; frame++) {
            const absoluteTime = (capture.armFrame + frame) / capture.sampleRate - sourceStartCtx;
            const phase = 2 * Math.PI * targetFrequency * absoluteTime;
            const sin = Math.sin(phase);
            const cos = Math.cos(phase);
            const sample = capture.samples[frame * 2 + channel];
            sinProjection += sample * sin;
            cosProjection += sample * cos;
            sinEnergy += sin * sin;
            cosEnergy += cos * cos;
            sinCos += sin * cos;
          }
          const determinant = sinEnergy * cosEnergy - sinCos * sinCos;
          const re = (sinProjection * cosEnergy - cosProjection * sinCos) / determinant;
          const im = (cosProjection * sinEnergy - sinProjection * sinCos) / determinant;
          return estimateSineAmplitude(capture.samples, capture.sampleRate, targetFrequency, {
            firstFrame: first,
            lastFrame: last,
            frameStride: 2,
            channelOffset: channel,
            frameOffset: capture.armFrame,
            timeOriginSeconds: sourceStartCtx,
          });
        });
        const inputAmplitude = band === 'low' ? 0.035 : band === 'mid' ? 0.03 : 0.025;
        return channelAmplitudes.map((amplitude) =>
          20 * Math.log10(Math.max(1e-12, amplitude / inputAmplitude)));
      } finally {
        tap.dispose();
        engine.pause();
      }
    };
    for (const band of ['low', 'mid', 'high'] as const) {
      const neutralDb = await measureProductionEqTone(band, 0);
      const boostDb = await measureProductionEqTone(band, 6);
      const cutDb = await measureProductionEqTone(band, -12);
      const frequency = band === 'low' ? 80 : band === 'mid' ? 1000 : 10000;
      for (const [channelIndex, channelLabel] of [[0, 'L'], [1, 'R']] as const) {
        const boostDeltaDb = boostDb[channelIndex] - neutralDb[channelIndex];
        const cutDeltaDb = cutDb[channelIndex] - neutralDb[channelIndex];
        const expectedNeutralDb = 0;
        assert(Math.abs(neutralDb[channelIndex] - expectedNeutralDb) < 0.45,
          `actual production ${band} EQ neutral reconstruction matches the ${expectedNeutralDb.toFixed(3)} dB post-channel-EQ deck-output baseline before master processing within ±0.45 dB on ${channelLabel} (measured=${neutralDb[channelIndex].toFixed(3)} dB)${band === 'low' ? `; 80 Hz route diagnostic=${lowNeutralRouteDiagnostic}` : ''}`);
        assert(Math.abs(boostDeltaDb - 6) < 0.55,
          `actual production ${band} EQ renders +6 dB within ±0.55 dB on ${channelLabel} (measured=${boostDeltaDb.toFixed(3)} dB)`);
        assert(Math.abs(cutDeltaDb + 12) < 0.55,
          `actual production ${band} EQ renders -12 dB within ±0.55 dB on ${channelLabel} (measured=${cutDeltaDb.toFixed(3)} dB)`);
        details.push(`PRODUCTION CHANNEL EQ ${band} ${channelLabel}: ${frequency} Hz neutral=${neutralDb[channelIndex].toFixed(3)} dB, boost=${boostDeltaDb.toFixed(3)} dB, cut=${cutDeltaDb.toFixed(3)} dB.`);
      }
    }

    // Verify the public per-deck manual reverb send through the actual engine/master graph.
    const reverbInternals = engine as unknown as {
      masterGain: GainNode;
      activeDeckId: 'A' | 'B';
      delayFeedback: GainNode;
      deckA: { nodes: { delaySend: GainNode; manualReverbSend: GainNode } };
      deckB: { nodes: { delaySend: GainNode; manualReverbSend: GainNode } };
    };
    const reverbDeckA = reverbInternals.deckA;
    const reverbDeckB = reverbInternals.deckB;
    assert(reverbDeckA.nodes.manualReverbSend !== reverbDeckB.nodes.manualReverbSend,
      'Deck A and Deck B own distinct manual-reverb send nodes');
    engine.pause();
    engine.setDeckReverbSend('A', 0);
    engine.setDeckReverbSend('B', 0);
    const isolationNow = capturedContext!.currentTime;
    reverbDeckA.nodes.delaySend.gain.setValueAtTime(0, isolationNow);
    reverbDeckB.nodes.delaySend.gain.setValueAtTime(0, isolationNow);
    reverbInternals.delayFeedback.gain.setValueAtTime(0, isolationNow);
    await wait(100);
    engine.setDeckReverbSend('A', 0.2);
    engine.setDeckReverbSend('B', 0.4);
    await wait(120);
    assert(Math.abs(reverbDeckA.nodes.manualReverbSend.gain.value - 0.2) < 0.02 &&
      Math.abs(reverbDeckB.nodes.manualReverbSend.gain.value - 0.4) < 0.02,
      'manual reverb send AudioParams retain independent Deck A=0.2 and Deck B=0.4 values');
    assert(Math.abs((latest?.deckA.reverbSend ?? -1) - 0.2) < 0.001 &&
      Math.abs((latest?.deckB.reverbSend ?? -1) - 0.4) < 0.001,
      'manual reverb send snapshots retain independent Deck A and Deck B values');
    engine.setDeckReverbSend('A', 0);
    engine.setDeckReverbSend('B', 0);
    await wait(1700);

    const captureManualReverbTail = async (amount: number) => {
      engine.pause();
      engine.setDeckReverbSend('A', 0);
      engine.setDeckReverbSend('B', 0);
      const delayOffAt = capturedContext!.currentTime;
      reverbDeckA.nodes.delaySend.gain.setValueAtTime(0, delayOffAt);
      reverbDeckB.nodes.delaySend.gain.setValueAtTime(0, delayOffAt);
      reverbInternals.delayFeedback.gain.setValueAtTime(0, delayOffAt);
      await wait(1600);
      const ctx = capturedContext;
      assert(Boolean(ctx && reverbInternals.masterGain), 'manual reverb test has a live production master graph');
      assert(Math.abs(reverbDeckA.nodes.delaySend.gain.value) < 1e-6 &&
        Math.abs(reverbDeckB.nodes.delaySend.gain.value) < 1e-6 &&
        Math.abs(reverbInternals.delayFeedback.gain.value) < 1e-6,
        'both deck delay sends and shared delay feedback are explicitly zero during manual-reverb capture');
      const tap = await PcmCaptureTap.attach(ctx!, reverbInternals.masterGain, {
        maxFrames: ctx!.sampleRate * 4,
        timeoutMs: 15000,
        copySamples: true,
        // Match the experimentally validated Stage 1 observer gate: a full
        // 1-second warm-up plus 128 contiguous render callbacks. The weaker
        // 250ms/32-callback gate was the remaining cause of intermittent
        // one-quantum capture gaps under 4x CPU emulation.
        readyWarmupMs: 1000,
        readyConsecutiveCallbacks: 128,
      });
      const timelineProbe = await PcmTimelineProbe.attach(ctx!, reverbInternals.masterGain, 20000);
      try {
        const ready = await tap.waitUntilReady();
        assert(ready.consecutiveCallbacks >= 128, `manual reverb PCM observer reaches the configured 128-callback readiness gate (actual=${ready.consecutiveCallbacks})`);
        timelineProbe.start();
        tap.start();
        await wait(100);
        const reverbFixture: Track = {
          ...nextTrack,
          id: `manual-reverb-tail-${amount}`,
          bpm: 126,
          duration: (40 * 4 * 60) / 126,
        };
        await engine.playTrack(reverbFixture);
        const deckId = latest?.activeDeck ?? reverbInternals.activeDeckId;
        const otherDeckId = deckId === 'A' ? 'B' : 'A';
        engine.setDeckReverbSend(otherDeckId, 0);
        engine.setDeckReverbSend(deckId, amount);
        await wait(1000);
        const pauseAtCtx = ctx!.currentTime;
        engine.pause();
        // Record enough of the convolution tail to compare its envelope, not just
        // one aggregate window. 1.5 s is within the configured 2.4 s impulse.
        await wait(1700);
        const capture = await tap.stop();
        const timeline = await timelineProbe.stop();
        const callbackGapRows: Array<{ index: number; frame: number; quantum: number; previousEnd: number; delta: number; flags: number }> = [];
        for (let index = 0; index < capture.callbackCount; index += 1) {
          const offset = index * 6;
          const frame = capture.callbackTelemetry[offset + 1];
          const delta = capture.callbackTelemetry[offset + 4];
          const nearGap = capture.gapRanges.some((gap) =>
            frame >= gap.startFrame - 256 && frame <= gap.endFrame + 256);
          if ((delta !== 0 || nearGap) && callbackGapRows.length < 24) {
            callbackGapRows.push({
              index: capture.callbackTelemetry[offset],
              frame,
              quantum: capture.callbackTelemetry[offset + 2],
              previousEnd: capture.callbackTelemetry[offset + 3],
              delta,
              flags: capture.callbackTelemetry[offset + 5],
            });
          }
        }
        // Store diagnostics in the page result consumed by CI. Browser console
        // output is not reliably forwarded by the Playwright runner.
        details.push(`MANUAL_REVERB_PCM_TIMELINE_PROBE: ${JSON.stringify({
          send: amount,
          captureGaps: capture.gapRanges,
          captureDroppedFrames: capture.droppedFrames,
          captureArmFrame: capture.armFrame,
          captureArmCallbackIndex: capture.armCallbackIndex,
          callbackGapRows,
          probeObservedGapCount: timeline.observedGapCount,
          probeObservedDroppedFrames: timeline.observedDroppedFrames,
          probeObservedFirstGap: timeline.observedFirstGap,
          probeObservedLastGap: timeline.observedLastGap,
          probeObservedOverlapCount: timeline.observedOverlapCount,
          probeArmFrame: timeline.armFrame,
          probeArmCallbackIndex: timeline.armCallbackIndex,
          contextState: ctx!.state,
          pageVisibility: document.visibilityState,
          performanceNowMs: performance.now(),
        })}`);
        report('running');
        assert(capture.contiguous && capture.droppedFrames === 0 && !capture.limitExceeded,
          `manual reverb PCM capture is contiguous (send=${amount}, dropped=${capture.droppedFrames})`);
        const windows = [
          { start: 0.08, end: 0.25, label: 'early' },
          { start: 0.25, end: 0.5, label: 'short' },
          { start: 0.5, end: 0.9, label: 'middle' },
          { start: 0.9, end: 1.5, label: 'late' },
        ] as const;
        const metrics = windows.map((window) => {
          const first = Math.round((pauseAtCtx + window.start) * capture.sampleRate) - capture.armFrame;
          const last = Math.round((pauseAtCtx + window.end) * capture.sampleRate) - capture.armFrame;
          assert(first >= 0 && last > first && last <= capture.frames,
            `manual reverb ${window.label} window is inside captured PCM (send=${amount}, start=${first}, end=${last})`);
          let energy = 0;
          let peak = 0;
          let leftEnergy = 0;
          let rightEnergy = 0;
          let crossEnergy = 0;
          for (let frame = first; frame < last; frame++) {
            const left = capture.samples[frame * 2];
            const right = capture.samples[frame * 2 + 1];
            energy += left * left + right * right;
            leftEnergy += left * left;
            rightEnergy += right * right;
            crossEnergy += left * right;
            peak = Math.max(peak, Math.abs(left), Math.abs(right));
          }
          return {
            label: window.label,
            rms: Math.sqrt(energy / Math.max(1, (last - first) * 2)),
            peak,
            stereoCorrelation: crossEnergy / Math.sqrt(Math.max(1e-20, leftEnergy * rightEnergy)),
          };
        });
        const deckSnapshot = deckId === 'A' ? latest?.deckA : latest?.deckB;
        const otherDeckSnapshot = otherDeckId === 'A' ? latest?.deckA : latest?.deckB;
        assert(Math.abs((deckSnapshot?.reverbSend ?? -1) - amount) < 0.001,
          `manual reverb send state remains at the commanded value after pause (deck=${deckId}, send=${deckSnapshot?.reverbSend})`);
        assert(Math.abs((otherDeckSnapshot?.reverbSend ?? -1)) < 0.001,
          `inactive deck manual reverb send remains zero (deck=${otherDeckId}, send=${otherDeckSnapshot?.reverbSend})`);
        return { amount, deckId, metrics, frames: capture.frames, sampleRate: capture.sampleRate };
      } finally {
        await timelineProbe.stop().catch(() => undefined);
        tap.dispose();
      }
    };
    const dryReverbTail = await captureManualReverbTail(0);
    const wetReverbTail = await captureManualReverbTail(0.7);
    const dryEarly = dryReverbTail.metrics[0].rms;
    const wetEarly = wetReverbTail.metrics[0].rms;
    assert(wetEarly > Math.max(0.00005, dryEarly * 3),
      `manual reverb send creates a measurable early post-pause tail (dry=${dryEarly.toFixed(6)}, wet=${wetEarly.toFixed(6)})`);
    details.push(`DIAGNOSTIC: manual reverb multi-window production PCM metrics; dry=${JSON.stringify(dryReverbTail.metrics)}, wet=${JSON.stringify(wetReverbTail.metrics)}. Decay-shape thresholds remain diagnostic pending observed browser baselines.`);


    // Audible Echo Out PCM acceptance. Observe the production outgoing dry path
    // and shared wet-return path while the public transition actually renders.
    const echoInternals = engine as unknown as {
      ctx: AudioContext | null;
      activeDeckId: 'A' | 'B';
      transitionStartCtx: number;
      transitionDurSec: number;
      delayNode: DelayNode;
      delayFilter: BiquadFilterNode;
      delayFeedback: GainNode;
      deckA: { nodes: { chopperGate: GainNode; delaySend: GainNode } };
      deckB: { nodes: { chopperGate: GainNode; delaySend: GainNode } };
    };
    engine.pause();
    const echoContext = echoInternals.ctx;
    assert(Boolean(echoContext && echoInternals.delayNode && echoInternals.delayFilter),
      'Echo Out PCM fixture has the production context, delay and wet-return graph');
    const flushAt = echoContext!.currentTime;
    for (const deck of [echoInternals.deckA, echoInternals.deckB]) {
      deck.nodes.delaySend.gain.cancelScheduledValues(flushAt);
      deck.nodes.delaySend.gain.setValueAtTime(0, flushAt);
    }
    echoInternals.delayFeedback.gain.cancelScheduledValues(flushAt);
    echoInternals.delayFeedback.gain.setValueAtTime(0, flushAt);
    await wait(4300);
    await engine.playTrack(track);
    await wait(300);

    // Negative control: with both deck sends and shared feedback at zero, the
    // production wet-return observer must remain silent while the dry deck plays.
    // This distinguishes an actual Echo Out return from unrelated programme
    // leakage at the shared delay-return measurement point.
    const controlDeckId = latest?.activeDeck ?? echoInternals.activeDeckId;
    const controlDeck = controlDeckId === 'A' ? echoInternals.deckA : echoInternals.deckB;
    const controlDryTap = await PcmCaptureTap.attach(echoContext!, controlDeck.nodes.chopperGate, {
      maxFrames: Math.ceil(echoContext!.sampleRate * 2), timeoutMs: 12000, copySamples: true,
      readyWarmupMs: 1000, readyConsecutiveCallbacks: 128,
    });
    const controlWetTap = await PcmCaptureTap.attach(echoContext!, echoInternals.delayFilter, {
      maxFrames: Math.ceil(echoContext!.sampleRate * 2), timeoutMs: 12000, copySamples: true,
      readyWarmupMs: 1000, readyConsecutiveCallbacks: 128,
    });
    try {
      const [controlDryReady, controlWetReady] = await Promise.all([
        controlDryTap.waitUntilReady(), controlWetTap.waitUntilReady(),
      ]);
      assert(controlDryReady.consecutiveCallbacks >= 128 && controlWetReady.consecutiveCallbacks >= 128,
        'Echo Out negative-control dry and wet observers reach 128-callback stable readiness');
      controlDryTap.start();
      controlWetTap.start();
      await wait(350);
      const [controlDry, controlWet] = await Promise.all([controlDryTap.stop(), controlWetTap.stop()]);
      const controlValid = (capture: Awaited<ReturnType<PcmCaptureTap['stop']>>) =>
        capture.ready && capture.contiguous && capture.droppedFrames === 0 &&
        !capture.limitExceeded && !capture.telemetryOverflow;
      assert(controlValid(controlDry) && controlValid(controlWet),
        `Echo Out negative-control PCM captures are complete: dry=${JSON.stringify({
          contiguous: controlDry.contiguous, droppedFrames: controlDry.droppedFrames,
          telemetryOverflow: controlDry.telemetryOverflow, frames: controlDry.frames,
        })}, wet=${JSON.stringify({
          contiguous: controlWet.contiguous, droppedFrames: controlWet.droppedFrames,
          telemetryOverflow: controlWet.telemetryOverflow, frames: controlWet.frames,
        })}`);
      const captureRms = (capture: Awaited<ReturnType<PcmCaptureTap['stop']>>) => {
        let energy = 0;
        for (let frame = 0; frame < capture.frames; frame += 1) {
          const left = capture.samples[frame * 2];
          const right = capture.samples[frame * 2 + 1];
          energy += left * left + right * right;
        }
        return Math.sqrt(energy / Math.max(1, capture.frames * 2));
      };
      const controlDryRms = captureRms(controlDry);
      const controlWetRms = captureRms(controlWet);
      console.log('ECHO_OUT_NEGATIVE_CONTROL_PCM:', JSON.stringify({
        sampleRate: echoContext!.sampleRate, dryRms: controlDryRms, wetRms: controlWetRms,
        dryFrames: controlDry.frames, wetFrames: controlWet.frames,
      }));
      assert(controlDryRms > 1e-5,
        `Echo Out negative control has a measurable dry programme (rms=${controlDryRms.toExponential(3)})`);
      assert(controlWetRms < Math.max(1e-6, controlDryRms * 0.005),
        `Echo Out wet return remains silent with sends and feedback disabled (dry=${controlDryRms.toExponential(3)}, wet=${controlWetRms.toExponential(3)})`);
      details.push(`DIAGNOSTIC: Echo Out negative control with zero sends/feedback; ${JSON.stringify({ controlDryRms, controlWetRms })}.`);
    } finally {
      controlDryTap.dispose();
      controlWetTap.dispose();
    }

    engine.setEchoDivision('1/4');
    engine.setEchoFeedback(0.68);
    const echoOutgoingId = latest?.activeDeck ?? echoInternals.activeDeckId;
    const echoOutgoingDeck = echoOutgoingId === 'A' ? echoInternals.deckA : echoInternals.deckB;
    assert(echoOutgoingDeck.nodes.chopperGate !== echoInternals.delayFilter,
      'Echo Out dry and wet PCM observation points are distinct production graph nodes');
    const echoDryTap = await PcmCaptureTap.attach(echoContext!, echoOutgoingDeck.nodes.chopperGate, {
      maxFrames: Math.ceil(echoContext!.sampleRate * 24), timeoutMs: 45000, copySamples: true,
      readyWarmupMs: 1000, readyConsecutiveCallbacks: 128,
    });
    const echoWetTap = await PcmCaptureTap.attach(echoContext!, echoInternals.delayFilter, {
      maxFrames: Math.ceil(echoContext!.sampleRate * 24), timeoutMs: 45000, copySamples: true,
      readyWarmupMs: 1000, readyConsecutiveCallbacks: 128,
    });
    try {
      const [dryReady, wetReady] = await Promise.all([
        echoDryTap.waitUntilReady(), echoWetTap.waitUntilReady(),
      ]);
      assert(dryReady.consecutiveCallbacks >= 128 && wetReady.consecutiveCallbacks >= 128,
        'Echo Out dry and wet PCM observers both reach 128-callback stable readiness before transition');
      const echoContextBefore = echoContext!.currentTime;
      echoDryTap.start();
      echoWetTap.start();
      const echoPlan: TransitionPlan = {
        fromTrackId: track.id, toTrackId: nextTrack.id, technique: 'echo_out',
        bars: 1, mixOutSec: 1.2, mixInSec: 0, syncRate: 1, punch: false,
        midCutDb: 0, showcase: false, scratchPattern: 'baby', entryPoint: 'auto',
        fx: { riserRoll: false, subBoom: false, reverseSwell: false },
        reason: 'audible Echo Out PCM acceptance fixture',
        isManualOverride: true, bpmRatio: 1, harmonicLabel: 'compatible',
        check: { verdict: 'works', items: [], penalty: 0 },
        cueShift: { applied: 0, canEarlier: false, canLater: false },
        inShift: { applied: 0, canEarlier: false, canLater: false }, alternatives: [],
      };
      await engine.executeTransition(nextTrack, echoPlan, 1.2);
      assert(Boolean(engine.getRunningMix()) && latest?.activeTransition === 'echo_out',
        'Echo Out PCM fixture schedules the public production Echo Out transition');
      const echoStartCtx = echoInternals.transitionStartCtx;
      const echoBeatSec = 60 / nextTrack.bpm;
      const echoDelaySec = echoBeatSec;
      const echoThrowCtx = Math.max(echoContextBefore, echoStartCtx - (60 / track.bpm));
      const echoFirstRepeatCtx = echoThrowCtx + echoDelaySec;
      const echoTailEndCtx = echoStartCtx + echoBeatSec * 8;
      await wait(Math.max(100, (echoTailEndCtx + 0.25 - echoContext!.currentTime) * 1000));
      const [echoDry, echoWet] = await Promise.all([echoDryTap.stop(), echoWetTap.stop()]);
      const validEchoCapture = (capture: Awaited<ReturnType<PcmCaptureTap['stop']>>) =>
        capture.ready && capture.contiguous && capture.droppedFrames === 0 &&
        !capture.limitExceeded && !capture.telemetryOverflow;
      const echoCaptureIntegrity = (capture: Awaited<ReturnType<PcmCaptureTap['stop']>>) => ({
        ready: capture.ready, contiguous: capture.contiguous, droppedFrames: capture.droppedFrames,
        gapRanges: capture.gapRanges, gapRangesTruncated: capture.gapRangesTruncated,
        limitExceeded: capture.limitExceeded, telemetryOverflow: capture.telemetryOverflow,
        frames: capture.frames, sampleRate: capture.sampleRate, callbackCount: capture.callbackCount,
        totalCallbackCount: capture.totalCallbackCount, readyCallbackIndex: capture.readyCallbackIndex,
        readyFrame: capture.readyFrame, readyConsecutiveCallbacks: capture.readyConsecutiveCallbacks,
        armCallbackIndex: capture.armCallbackIndex, armFrame: capture.armFrame,
        firstFrame: capture.firstFrame, lastFrameExclusive: capture.lastFrameExclusive,
      });
      const echoDryIntegrity = echoCaptureIntegrity(echoDry);
      const echoWetIntegrity = echoCaptureIntegrity(echoWet);
      console.log('ECHO_OUT_CAPTURE_INTEGRITY:', JSON.stringify({ dry: echoDryIntegrity, wet: echoWetIntegrity }));
      assert(validEchoCapture(echoDry) && validEchoCapture(echoWet),
        `Echo Out dry/wet PCM capture integrity failed: ${JSON.stringify({ dry: echoDryIntegrity, wet: echoWetIntegrity })}`);
      const rmsWindow = (capture: Awaited<ReturnType<PcmCaptureTap['stop']>>, startCtx: number, endCtx: number) => {
        const first = Math.max(0, Math.round(startCtx * capture.sampleRate) - capture.armFrame);
        const last = Math.min(capture.frames, Math.round(endCtx * capture.sampleRate) - capture.armFrame);
        if (last <= first) return 0;
        let energy = 0;
        for (let frame = first; frame < last; frame += 1) {
          const left = capture.samples[frame * 2];
          const right = capture.samples[frame * 2 + 1];
          energy += left * left + right * right;
        }
        return Math.sqrt(energy / ((last - first) * 2));
      };
      const dryBefore = rmsWindow(echoDry, echoStartCtx - 0.22, echoStartCtx - 0.06);
      const dryAfter = rmsWindow(echoDry, echoStartCtx + echoBeatSec * 0.65, echoStartCtx + echoBeatSec * 0.9);
      const repeatWindows = [0, 1, 2].map((repeat) => ({
        start: echoFirstRepeatCtx + repeat * echoDelaySec,
        end: echoFirstRepeatCtx + repeat * echoDelaySec + 0.09,
      }));
      const repeatRms = repeatWindows.map((window) => rmsWindow(echoWet, window.start, window.end));
      console.log('ECHO_OUT_PCM_DIAGNOSTICS:', JSON.stringify({
        sampleRate: echoWet.sampleRate, division: '1/4', incomingBpm: nextTrack.bpm,
        expectedDelaySec: echoDelaySec, transitionStartCtx: echoStartCtx,
        throwCtx: echoThrowCtx, firstRepeatCtx: echoFirstRepeatCtx, tailEndCtx: echoTailEndCtx,
        dryBeforeRms: dryBefore, dryAfterRms: dryAfter, repeatWindowRms: repeatRms,
        dryFrames: echoDry.frames, wetFrames: echoWet.frames,
      }));
      assert(dryBefore > 1e-5,
        `Echo Out outgoing dry programme is measurable before transition (rms=${dryBefore.toExponential(3)})`);
      assert(dryAfter < dryBefore * 0.35,
        `Echo Out outgoing dry programme is substantially reduced after its scheduled fade (before=${dryBefore.toFixed(6)}, after=${dryAfter.toFixed(6)})`);
      assert(repeatRms.slice(0, 2).every((value) => value > 1e-6),
        `Echo Out wet return contains measurable first and second quarter-note repeat windows (rms=${repeatRms.map((value) => value.toExponential(2)).join(',')})`);
      details.push(`DIAGNOSTIC: Echo Out wet repeat windows and dry fade; ${JSON.stringify({ repeatRms, dryBefore, dryAfter, expectedDelaySec: echoDelaySec })}. Repeat decay shape remains diagnostic pending listening-verified reference fixtures.`);
    } finally {
      await Promise.all([
        echoDryTap.stop().catch(() => undefined),
        echoWetTap.stop().catch(() => undefined),
      ]);
    }

    // Echo Out consumes/replaces deck sources. Restore a known live deck before
    // the later disposal fixture so that its source-ownership precondition remains
    // independent of the transition's intended deck lifecycle.
    await engine.playTrack(track);
    await wait(100);
    assert(activeSourceNodes.size >= 1,
      `Echo Out fixture restores a live deck source before disposal coverage (active=${activeSourceNodes.size})`);

    // playTrack() above has already restored active playback. Toggling here
    // would pause that source and invalidate the disposal fixture precondition.
    assert(latest?.isPlaying === true && activeSourceNodes.size >= 1,
      `deck playback source remains live after Echo Out restoration (playing=${latest?.isPlaying}, active=${activeSourceNodes.size})`);
    engine.startScrub();
    engine.scrubMove(1.1);
    assert(activeSourceNodes.size >= 2,
      `deck and scrub sources are both live immediately before disposal (active=${activeSourceNodes.size})`);
    const handoffsBeforeDispose = advancedCount;
    engine.dispose();
    await wait(2500);
    assert(advancedCount === handoffsBeforeDispose, 'dispose cancels the scheduled handoff without a late callback');
    assert(activeSourceNodes.size === 0,
      `dispose disconnects every started AudioBufferSourceNode (active=${activeSourceNodes.size}, started=${sourceNodesStarted}, disconnected=${sourceNodesDisconnected})`);
    assert(sourceNodesStarted === sourceNodesDisconnected,
      `all started AudioBufferSourceNodes are disconnected exactly once (started=${sourceNodesStarted}, disconnected=${sourceNodesDisconnected})`);
    assert(activeAuxSources.size === 0,
      `dispose disconnects all started oscillator/constant sources (active=${activeAuxSources.size}, started=${auxSourcesStarted}, disconnected=${auxSourcesDisconnected})`);
    assert(auxSourcesStarted === auxSourcesDisconnected,
      `all started oscillator/constant sources are disconnected exactly once (started=${auxSourcesStarted}, disconnected=${auxSourcesDisconnected})`);
    assert(createdGraphNodes.size === disconnectedGraphNodes.size,
      `all created Web Audio graph nodes are disconnected on disposal (created=${createdGraphNodes.size}, disconnected=${disconnectedGraphNodes.size})`);
    assert(capturedContext?.state === 'closed',
      `engine-owned AudioContext closes on disposal (state=${capturedContext?.state})`);
    report('passed');
  } catch (error) {
    report('failed', error instanceof Error ? error.stack ?? error.message : String(error));
  } finally {
    engine.dispose();
  }
}

report('running');
void run();
