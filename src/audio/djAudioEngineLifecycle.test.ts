import test from 'node:test';
import assert from 'node:assert/strict';
import { DjAudioEngine } from './djAudioEngine.ts';

test('deleting an incoming track cancels a transition without a key-locked copy', () => {
  const engine = Object.create(DjAudioEngine.prototype) as any;
  engine.bufferCache = new Map([['incoming', {}]]);
  engine.keyLockFailure = null;
  engine.keyLocked = null;
  engine.transitionTargetTrackId = 'incoming';
  engine.preparing = false;
  engine.isTransitioning = true;
  engine.abortCalled = false;
  const snapshots: boolean[] = [];
  engine.abortTransition = () => { engine.abortCalled = true; };
  engine.emitSnapshot = (force: boolean) => { snapshots.push(force); };
  engine.removeTrackCache('incoming');
  assert.equal(engine.abortCalled, true);
  assert.equal(engine.bufferCache.has('incoming'), false);
  assert.deepEqual(snapshots, [true]);
});

test('deleting an incoming track cancels while it is still preparing', () => {
  const engine = Object.create(DjAudioEngine.prototype) as any;
  engine.bufferCache = new Map();
  engine.keyLockFailure = null;
  engine.keyLocked = null;
  engine.transitionTargetTrackId = 'incoming';
  engine.preparing = true;
  engine.isTransitioning = false;
  engine.abortCalled = false;
  const snapshots: boolean[] = [];
  engine.abortTransition = () => { engine.abortCalled = true; };
  engine.emitSnapshot = (force: boolean) => { snapshots.push(force); };
  engine.removeTrackCache('incoming');
  assert.equal(engine.abortCalled, true);
  assert.deepEqual(snapshots, [true]);
});

test('abort restores the outgoing deck level and neutral processing state', () => {
  const engine = Object.create(DjAudioEngine.prototype) as any;
  const playbackEvents: Array<{ method: string; value?: number; time: number }> = [];
  const active = {
    track: { id: 'current' }, buffer: {}, role: 'outgoing',
    source: { playbackRate: {
      cancelScheduledValues(time: number) { playbackEvents.push({ method: 'cancel', time }); },
      setValueAtTime(value: number, time: number) { playbackEvents.push({ method: 'set', value, time }); },
    } },
    bassSource: null, playbackRate: 1, rampRate: 1, rampStartCtx: 0, rampEndCtx: 2,
    rateCurve: { startCtx: 0, segments: [] },
  };
  const incoming = { track: { id: 'incoming' }, buffer: {}, role: 'incoming' };
  const resetCalls: Array<{ deck: unknown; gain: number }> = [];
  const stopped: unknown[] = [];
  Object.assign(engine, {
    recorder: null, stopChopper() {}, transientCleanupCalls: 0, stopTransientSources() { this.transientCleanupCalls += 1; }, generation: 1,
    preparing: false, transitionTargetTrackId: 'incoming', clearKeyLockJob() {},
    pendingLoopRollStop: null, stopLoopSources() {}, clearScheduledTimers() {},
    deckA: active, deckB: incoming, activeDeckId: 'A', ctx: { currentTime: 4 },
    getActiveDeck: () => active, getOtherDeck: () => incoming, levelOf: () => 0.73, rateAt: () => 0.91,
    resetDeckProcessing: (deck: unknown, gain: number) => resetCalls.push({ deck, gain }),
    restoreActiveDeckCrossfader() {}, stopDeckSource: (deck: unknown) => stopped.push(deck),
    isTransitioning: true, activeTransition: 'phrase_fade', activeTransitionLabel: 'Phrase Fade',
  });
  engine.abortTransition();
  assert.deepEqual(resetCalls, [{ deck: active, gain: 0.73 }, { deck: incoming, gain: 0 }]);
  assert.deepEqual(stopped, [incoming]);
  assert.equal(engine.transientCleanupCalls, 1);
  assert.deepEqual(playbackEvents, [
    { method: 'cancel', time: 4 },
    { method: 'set', value: 0.91, time: 4 },
  ]);
  assert.equal(active.playbackRate, 0.91);
  assert.equal(active.rampRate, 0.91);
  assert.equal(active.rampStartCtx, 0);
  assert.equal(active.rampEndCtx, 0);
  assert.equal(active.rateCurve, null);
  assert.equal(active.role, 'playing');
  assert.equal(incoming.role, 'idle');
  assert.equal(engine.transitionTargetTrackId, null);
  assert.equal(engine.isTransitioning, false);
  assert.equal(engine.activeTransition, null);
});

test('aborting one-shots stops sources and disconnects their processing nodes', () => {
  const engine = Object.create(DjAudioEngine.prototype) as any;
  let stopCount = 0, sourceDisconnectCount = 0, nodeDisconnectCount = 0;
  const source = {
    onended: () => {},
    stop() { stopCount += 1; },
    disconnect() { sourceDisconnectCount += 1; },
  };
  const node = { disconnect() { nodeDisconnectCount += 1; } };
  engine.transientSources = new Set([source]);
  engine.transientNodes = new Set([node]);
  engine.stopTransientSources();
  assert.equal(stopCount, 1);
  assert.equal(sourceDisconnectCount, 1);
  assert.equal(nodeDisconnectCount, 1);
  assert.equal(source.onended, null);
  assert.equal(engine.transientSources.size, 0);
  assert.equal(engine.transientNodes.size, 0);
});


test('per-deck channel EQ clamps dB and schedules independent filter parameters', () => {
  const engine = Object.create(DjAudioEngine.prototype) as any;
  const writes: Array<{ value: number; time: number; constant: number }> = [];
  const param = () => ({
    cancelScheduledValues() {},
    setTargetAtTime(value: number, time: number, constant: number) { writes.push({ value, time, constant }); },
  });
  const channelLow = { gain: param() };
  const channelMid = { gain: param() };
  const channelHigh = { gain: param() };
  const manualReverbSend = { gain: param() };
  engine.ctx = { currentTime: 12 };
  engine.deckA = {
    eq: { lowDb: 0, midDb: 0, highDb: 0 },
    reverbSendValue: 0,
    nodes: { channelLow, channelMid, channelHigh, manualReverbSend },
  };
  engine.deckB = null;
  const snapshots: boolean[] = [];
  engine.emitSnapshot = (force: boolean) => snapshots.push(force);

  engine.setDeckEq('A', 'low', 12);
  engine.setDeckEq('A', 'mid', -42);
  engine.setDeckEq('A', 'high', 3.5);

  assert.deepEqual(engine.deckA.eq, { lowDb: 6, midDb: -36, highDb: 3.5 });
  assert.deepEqual(writes, [
    { value: 6, time: 12, constant: 0.02 },
    { value: -36, time: 12, constant: 0.02 },
    { value: 3.5, time: 12, constant: 0.02 },
  ]);
  assert.deepEqual(snapshots, [false, false, false]);
});

test('per-deck manual reverb send is clamped and independent of transition send', () => {
  const engine = Object.create(DjAudioEngine.prototype) as any;
  const writes: Array<{ value: number; time: number; constant: number }> = [];
  const manualReverbSend = {
    gain: {
      cancelScheduledValues() {},
      setTargetAtTime(value: number, time: number, constant: number) { writes.push({ value, time, constant }); },
    },
  };
  engine.ctx = { currentTime: 7 };
  engine.deckA = null;
  engine.deckB = { reverbSendValue: 0, nodes: { manualReverbSend, reverbSend: { gain: { value: 0.4 } } } };
  const snapshots: boolean[] = [];
  engine.emitSnapshot = (force: boolean) => snapshots.push(force);

  engine.setDeckReverbSend('B', 1.4);
  engine.setDeckReverbSend('B', -0.2);

  assert.equal(engine.deckB.reverbSendValue, 0);
  assert.deepEqual(writes, [
    { value: 1, time: 7, constant: 0.02 },
    { value: 0, time: 7, constant: 0.02 },
  ]);
  assert.equal(engine.deckB.nodes.reverbSend.gain.value, 0.4,
    'manual reverb control must not overwrite transition-owned reverb automation');
  assert.deepEqual(snapshots, [false, false]);
});


test('transition processing reset preserves user channel EQ and manual reverb settings', () => {
  const engine = Object.create(DjAudioEngine.prototype) as any;
  const param = (value = 0) => ({
    value,
    cancelScheduledValues() {},
    setValueAtTime(next: number) { this.value = next; },
    setTargetAtTime(next: number) { this.value = next; },
  });
  const gain = (value = 0) => ({ gain: param(value) });
  const filter = (value = 0) => ({ gain: param(value), frequency: param(), Q: param(), type: 'allpass' });
  const deck = {
    eq: { lowDb: 5, midDb: -4, highDb: 2 },
    reverbSendValue: 0.65,
    gainValue: 0.8,
    playbackRate: 1,
    rampEndCtx: 0,
    rampStartCtx: 0,
    nodes: {
      sweepDryGain: gain(0.5), sweepHighGain: gain(0.2), sweepLowGain: gain(0.1),
      sweepHighpass: filter(), sweepLowpass: filter(), vocal: gain(0.2), low: filter(),
      channelLow: filter(5), channelMid: filter(-4), channelHigh: filter(2),
      manualReverbSend: gain(0.65), crossover: filter(), bassLp: filter(), bass: gain(0.2),
      mid: filter(-8), high: filter(3), filter: filter(), lowCut: { offset: param(120) },
      delaySend: gain(0.4), reverbSend: gain(0.7), gain: gain(0.8), chopperGate: gain(0.5),
    },
  };
  engine.ctx = { currentTime: 9 };
  engine.chopperModulator = null;

  engine.resetDeckProcessing(deck, 1);

  assert.deepEqual(deck.eq, { lowDb: 5, midDb: -4, highDb: 2 });
  assert.equal(deck.nodes.channelLow.gain.value, 5);
  assert.equal(deck.nodes.channelMid.gain.value, -4);
  assert.equal(deck.nodes.channelHigh.gain.value, 2);
  assert.equal(deck.reverbSendValue, 0.65);
  assert.equal(deck.nodes.manualReverbSend.gain.value, 0.65);
  assert.equal(deck.nodes.reverbSend.gain.value, 0,
    'transition-owned reverb send is reset independently');
});
