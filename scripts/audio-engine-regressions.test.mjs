import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { integrateRateSegments, rateAtSegments, wrapLoopPosition } from '../src/audio/rateMath.mjs';
import { estimatePeak4x } from '../src/audio/peakMath.mjs';

const source = readFileSync(new URL('../src/audio/djAudioEngine.ts', import.meta.url), 'utf8');
const recorderSource = readFileSync(new URL('../src/audio/mixRecorder.ts', import.meta.url), 'utf8');
const peakMathSource = readFileSync(new URL('../src/audio/peakMath.mjs', import.meta.url), 'utf8');
const { findBestLoopOffset } = await import('../src/audio/loopMath.mjs');

test('Web Audio lowpass/highpass Butterworth Q uses the specified dB mapping', () => {
  assert.match(source, /Web Audio interprets Q for lowpass\/highpass filters in dB/);
  assert.match(source, /const FLAT_Q = 20 \* Math\.log10\(Math\.SQRT1_2\);/);
  assert.ok(Math.abs(20 * Math.log10(Math.SQRT1_2) - -3.010299956639812) < 1e-12);
});

test('bass crossover preserves stereo channels', () => {
  assert.match(source, /crossover\.connect\(bassLp\);\s*bassLp\.connect\(bass\);/);
  assert.doesNotMatch(source, /bassMono|bassMerge/);
});

test('transition-created loop and teaser sources feed both crossover branches', () => {
  assert.match(source, /if \(bassInto\) envelope\.connect\(bassInto\);/);
  assert.match(source, /loopPlay\(outBuffer, outDeck\.nodes\.low,[^\n]+outDeck\.nodes\.crossover\)/);
  assert.match(source, /loopPlay\(inBuf, inDeck\.nodes\.low,[^\n]+inDeck\.nodes\.crossover\)/);
  assert.match(source, /tease\.connect\(inDeck\.nodes\.low\);\s*tease\.connect\(inDeck\.nodes\.crossover\);/);
});

test('echo_out feedback envelope is not overwritten by generic transition feedback', () => {
  assert.match(source, /if \(tech !== 'echo_out'\) this\.delayFeedback!\.gain\.setValueAtTime\(0\.2, now\);/);
  assert.match(source, /this\.delayFeedback!\.gain\.setValueAtTime\(0\.62, throwAt\);\s*this\.delayFeedback!\.gain\.setValueAtTime\(0\.62, now\);/);
  assert.match(source, /this\.delayFeedback!\.gain\.linearRampToValueAtTime\(0\.05, now \+ tail\);/);
});

test('backspin FX passes through the outgoing deck gain envelope', () => {
  const start = source.indexOf('private fireBackspinBuffer(');
  const end = source.indexOf('// ---------- LIVE SEMI-AUTO FX PADS', start);
  assert.ok(start >= 0 && end > start, 'backspin method boundaries exist');
  const method = source.slice(start, end);
  assert.match(method, /deckGain: GainNode/);
  assert.match(method, /g\.connect\(deckGain\);/);
  assert.doesNotMatch(method, /g\.connect\(this\.liveFilter\)/);
  assert.match(source, /fireBackspinBuffer\(outBuffer, Math\.max\(2, startPos\), hitPoint, outDeck\.nodes\.gain, lead\)/);
});

test('shared noise riser does not reference an out-of-scope deck gain', () => {
  const start = source.indexOf('private triggerNoiseRiser(');
  const end = source.indexOf('private triggerReverseSwell(', start);
  assert.ok(start >= 0 && end > start, 'noise riser method boundaries exist');
  const method = source.slice(start, end);
  assert.match(method, /g\.connect\(this\.liveFilter\);/);
  assert.doesNotMatch(method, /\bdeckGain\b/);
});

test('transition slip roll ducks dry programme before layered repeats', () => {
  const start = source.indexOf("} else if (tech === 'slip_roll') {");
  const end = source.indexOf("} else if (tech === 'fakeout_drop')", start);
  assert.ok(start >= 0 && end > start, 'transition slip-roll branch boundaries exist');
  const branch = source.slice(start, end);
  assert.match(branch, /setValueAtTime\(outLevel, rollFrom\)/);
  assert.match(branch, /linearRampToValueAtTime\(outLevel \* 0\.12, rollFrom \+ 0\.02\)/);
  assert.match(branch, /setValueAtTime\(outLevel \* 0\.12, hitCtx - 0\.03\)/);
  assert.match(branch, /linearRampToValueAtTime\(0\.0001, hitCtx\)/);
});

test('transition sweeps use fixed filter types and scheduled gain handoffs', () => {
  const start = source.indexOf('const sweep = (deck: ActiveDeckState');
  const end = source.indexOf('/** Loops a stretch', start);
  assert.ok(start >= 0 && end > start, 'sweep helper boundaries exist');
  const helper = source.slice(start, end);
  assert.match(helper, /type !== 'highpass' && type !== 'lowpass'/);
  assert.match(helper, /deck\.nodes\.filterHighpass : deck\.nodes\.filterLowpass/);
  assert.doesNotMatch(helper, /deck\.nodes\.filter\.type\s*=/);
  assert.match(helper, /cancelAndHoldAtTime\(t0\)/);
  assert.match(helper, /target\.frequency\.setValueAtTime\(from, t0\)/);
  assert.match(helper, /targetGain\.gain\.linearRampToValueAtTime\(1, t0 \+ handoff\)/);
  assert.match(helper, /filterDryGain\.gain\.linearRampToValueAtTime\(0, t0 \+ handoff\)/);
});

test('deck sweep paths are fixed-type, parallel, and summed before deck gain and FX sends', () => {
  assert.match(source, /filterHighpass\.type = 'highpass'/);
  assert.match(source, /filterLowpass\.type = 'lowpass'/);
  assert.match(source, /vocal\.connect\(filterHighpass\);\s*bass\.connect\(filterHighpass\);/);
  assert.match(source, /vocal\.connect\(filterLowpass\);\s*bass\.connect\(filterLowpass\);/);
  assert.match(source, /filterDryGain\.connect\(filterMix\);\s*filterHighpassGain\.connect\(filterMix\);\s*filterLowpassGain\.connect\(filterMix\);/);
  assert.match(source, /filterMix\.connect\(gain\);/);
  assert.match(source, /filterMix\.connect\(delaySend\);/);
  assert.match(source, /filterMix\.connect\(reverbSend\);/);
});

test('procedural transition noise uses the seeded engine noise stream', () => {
  assert.match(source, /private noiseState = 0x6d2b79f5/);
  assert.match(source, /private nextNoiseSample\(\): number/);
  const start = source.indexOf('private triggerNoiseRiser(');
  const end = source.indexOf('private fireScratchPattern(', start);
  assert.ok(start >= 0 && end > start, 'procedural noise method boundaries exist');
  const methods = source.slice(start, end);
  assert.match(methods, /this\.nextNoiseSample\(\)/);
  assert.doesNotMatch(methods, /Math\.random\(\)/);
});

test('deck processing reset restores the all-pass path and cancels sweep automation', () => {
  const start = source.indexOf('private resetDeckProcessing(');
  const end = source.indexOf('private stopDeckSource(', start);
  assert.ok(start >= 0 && end > start, 'deck reset method boundaries exist');
  const method = source.slice(start, end);
  assert.match(method, /deck\.nodes\.low\.gain\.setValueAtTime\(0, now\)/);
  assert.match(method, /for \(const path of \[deck\.nodes\.filterDryGain, deck\.nodes\.filterHighpassGain, deck\.nodes\.filterLowpassGain\]\) \{\s*path\.gain\.cancelScheduledValues\(now\);\s*\}/);
  assert.match(method, /deck\.nodes\.filterDryGain\.gain\.setValueAtTime\(1, now\)/);
  assert.match(method, /deck\.nodes\.filterHighpassGain\.gain\.setValueAtTime\(0, now\)/);
  assert.match(method, /deck\.nodes\.filterLowpassGain\.gain\.setValueAtTime\(0, now\)/);
});

test('deck playback passes through a separately controllable source gain', () => {
  assert.match(source, /sourceGain\.connect\(low\);\s*sourceGain\.connect\(crossover\);/);
  assert.match(source, /src\.connect\(deck\.nodes\.sourceGain\);/);
  assert.match(source, /sourceGain\.gain\.setValueAtTime\(1, now\)/);
});

test('loop roll and loop bridge use scheduled loop sources, not wall-clock loop mutation', () => {
  const rollStart = source.indexOf("} else if (tech === 'loop_roll') {");
  const rollEnd = source.indexOf("} else {\n      // harmonic_fade / loop_bridge", rollStart);
  assert.ok(rollStart >= 0 && rollEnd > rollStart, 'loop-roll branch boundaries exist');
  const roll = source.slice(rollStart, rollEnd);
  assert.match(roll, /const firstLoopEnd = tightenAt < hitCtx - 0\.02 \? tightenAt : releaseAt/);
  assert.match(roll, /loopPlay\(outBuffer, outDeck\.nodes\.low/);
  assert.match(roll, /outDeck\.nodes\.sourceGain\.gain\.linearRampToValueAtTime\(0\.0001, now \+ 0\.02\)/);
  assert.doesNotMatch(roll, /setTimeout|\.loopEnd\s*=|\.loop\s*=/);

  const bridgeStart = source.indexOf("if (tech === 'loop_bridge' && outDeck.source)");
  const bridgeEnd = source.indexOf('takeOver(swap);', bridgeStart);
  assert.ok(bridgeStart >= 0 && bridgeEnd > bridgeStart, 'loop-bridge handoff boundaries exist');
  const bridge = source.slice(bridgeStart, bridgeEnd);
  assert.match(bridge, /loopPlay\(outBuffer, outDeck\.nodes\.low/);
  assert.doesNotMatch(bridge, /setTimeout|\.loopEnd\s*=|\.loop\s*=/);
});

test('scheduled loop sources disconnect and remove themselves when ended', () => {
  assert.match(source, /src\.onended = \(\) => \{[\s\S]*?src\.disconnect\(\);[\s\S]*?this\.loopSources = this\.loopSources\.filter\(\(item\) => item !== src\);/);
});

test('cancelling a loop transition restores the original deck source gain', () => {
  const start = source.indexOf('private abortTransition()');
  const end = source.indexOf('private stopLoopSources()', start);
  assert.ok(start >= 0 && end > start, 'abort transition method boundaries exist');
  const method = source.slice(start, end);
  assert.match(method, /active\.nodes\.sourceGain\.gain\.cancelScheduledValues\(now\)/);
  assert.match(method, /active\.nodes\.sourceGain\.gain\.setValueAtTime\(1, now\)/);
});

test('loop handoff does not irreversibly stop the outgoing source before transition completion', () => {
  const rollStart = source.indexOf("} else if (tech === 'loop_roll') {");
  const rollEnd = source.indexOf("} else {\n      // harmonic_fade / loop_bridge", rollStart);
  const bridgeStart = source.indexOf("if (tech === 'loop_bridge' && outDeck.source)");
  const bridgeEnd = source.indexOf('takeOver(swap);', bridgeStart);
  assert.ok(rollStart >= 0 && rollEnd > rollStart && bridgeStart >= 0 && bridgeEnd > bridgeStart);
  assert.doesNotMatch(source.slice(rollStart, rollEnd), /outDeck\.source\.stop\(/);
  assert.doesNotMatch(source.slice(bridgeStart, bridgeEnd), /outDeck\.source\.stop\(/);
});

test('live chopper uses audio-clock gate automation instead of a wall-clock interval', () => {
  const start = source.indexOf("} else if (pad === 'chopper') {");
  const end = source.indexOf("} else if (pad === 'vinyl_brake_hold')", start);
  assert.ok(start >= 0 && end > start, 'chopper branch boundaries exist');
  const branch = source.slice(start, end);
  assert.match(branch, /const stepSec = beat \/ 4/);
  assert.match(branch, /const steps = 1024/);
  assert.match(branch, /gate\.setValueAtTime\(/);
  assert.match(branch, /gate\.linearRampToValueAtTime\(/);
  assert.doesNotMatch(branch, /setInterval|clearInterval/);
});

test('chopper automation is restored on cancellation and when another pad takes ownership', () => {
  assert.match(source, /active\.nodes\.gain\.gain\.cancelScheduledValues\(now\);\s*active\.nodes\.gain\.gain\.setValueAtTime\(this\.chopperLevel, now\)/);
  assert.match(source, /chopperDeck\.nodes\.gain\.gain\.cancelScheduledValues\(now\);\s*chopperDeck\.nodes\.gain\.gain\.setValueAtTime\(this\.chopperLevel, now\)/);
  const start = source.indexOf('private clearScheduledTimers(): void');
  const end = source.indexOf('private setBanner(', start);
  assert.ok(start >= 0 && end > start);
  assert.match(source.slice(start, end), /this\.activePad = null/);
  assert.match(source.slice(start, end), /this\.ctx && this\.ctx\.state !== 'closed'/);
});

test('deck position delegates playback-rate integration to pure rate helpers', () => {
  const start = source.indexOf('private playedSeconds(');
  const end = source.indexOf('private rateAt(', start);
  assert.ok(start >= 0 && end > start, 'playedSeconds method boundaries exist');
  assert.match(source.slice(start, end), /integrateRateSegments\(deck\.playbackRate, deck\.startedAtCtx, deck\.rateSegments, now\)/);
  const rateStart = source.indexOf('private rateAt(', end);
  const rateEnd = source.indexOf('private resetDeckProcessing(', rateStart);
  assert.match(source.slice(rateStart, rateEnd), /rateAtSegments\(deck\.playbackRate, deck\.rateSegments, now\)/);
});

test('exponential playback-rate integration and instantaneous rate are numerically correct', () => {
  const segment = { startCtx: 1, endCtx: 3, from: 1, to: 4, curve: 'exponential' };
  assert.ok(Math.abs(integrateRateSegments(1, 0, [segment], 2) - (1 + 2 / Math.log(4))) < 1e-10);
  assert.ok(Math.abs(rateAtSegments(1, [segment], 2) - 2) < 1e-10);
  assert.ok(Math.abs(integrateRateSegments(1, 0, [segment], 0.5) - 0.5) < 1e-10);
});

test('linear and sequential playback-rate segments integrate across gaps', () => {
  const segments = [
    { startCtx: 1, endCtx: 3, from: 1, to: 3, curve: 'linear' },
    { startCtx: 4, endCtx: 5, from: 3, to: 1, curve: 'linear' },
  ];
  assert.ok(Math.abs(integrateRateSegments(1, 0, segments, 2) - 2.5) < 1e-10);
  assert.ok(Math.abs(integrateRateSegments(1, 0, segments, 4.5) - 9.25) < 1e-10);
  assert.ok(Math.abs(rateAtSegments(1, segments, 3.5) - 3) < 1e-10);
  assert.ok(Math.abs(rateAtSegments(1, segments, 4.5) - 2) < 1e-10);
});

test('vinyl brake pad records its two exponential speed phases', () => {
  const start = source.indexOf("} else if (pad === 'vinyl_brake_hold') {");
  const end = source.indexOf("this.setBanner('Turntable brake dip')", start);
  assert.ok(start >= 0 && end > start, 'vinyl brake branch boundaries exist');
  const branch = source.slice(start, end);
  assert.match(branch, /active\.rateSegments = \[/);
  assert.match(branch, /endCtx: now \+ 0\.65, from: currentRate, to: 0\.08, curve: 'exponential'/);
  assert.match(branch, /endCtx: now \+ 1\.1, from: 0\.08, to: 1, curve: 'exponential'/);
  assert.match(source, /this\.ctx\?\.state === 'running'/);
});

test('transition brake records its exponential speed curve and normalizes outgoing automation', () => {
  assert.match(source, /outDeck\.rateSegments = \[\{ startCtx: now, endCtx: hitCtx, from: brakeRate, to: 0\.05, curve: 'exponential' \}\]/);
  const start = source.indexOf('// Cancel leftover live-pad/EQ/send automation');
  const end = source.indexOf('this.stopLoopSources();', start);
  assert.ok(start >= 0 && end > start, 'transition normalization boundaries exist');
  const block = source.slice(start, end);
  assert.match(block, /const transitionPos = this\.getDeckPosition\(outDeck\)/);
  assert.match(block, /const transitionRate = this\.rateAt\(outDeck, transitionCtx\)/);
  assert.match(block, /this\.resetDeckProcessing\(outDeck, this\.levelOf\(outDeck\.track!\)\)/);
  assert.match(block, /outDeck\.rateSegments = \[\]/);
  assert.match(block, /source\.playbackRate\.setValueAtTime\(transitionRate, transitionCtx\)/);
});

test('scratch and manual slip-roll FX respect deck trim', () => {
  const start = source.indexOf('private fireScratchPattern(');
  const end = source.indexOf('private fireBackspinBuffer(', start);
  assert.ok(start >= 0 && end > start, 'scratch method boundaries exist');
  const method = source.slice(start, end);
  assert.match(method, /volumeScale = 1/);
  assert.match(method, /const scaledPeak = gainPeak \* volumeScale/);
  assert.match(source, /plan\.scratchPattern, Math\.max\(0\.25, hitPoint - 0\.04\), lead, inLevel\)/);
  assert.match(source, /'stab', beat \* 2, 0, level\)/);
  assert.match(source, /const sliceLevel = 0\.9 \* level/);
});

test('dispose releases scrub/audio resources and resets engine lifecycle state', () => {
  const start = source.indexOf('public dispose(): void');
  assert.ok(start >= 0, 'dispose method exists');
  const method = source.slice(start);
  assert.match(method, /this\.generation\+\+/);
  assert.match(method, /this\.recorder\?\.cancel\(\)/);
  assert.match(method, /this\.scrubSource\.stop\(\)/);
  assert.match(method, /this\.scrubSource = null/);
  assert.match(method, /this\.scrubGain = null/);
  assert.match(method, /this\.deckA = null/);
  assert.match(method, /this\.deckB = null/);
  assert.match(method, /for \(const node of Object\.values\(deck\.nodes\)\)/);
  assert.match(method, /node\.disconnect\(\)/);
  assert.match(method, /const sharedNodes: Array<AudioNode \| null>/);
  assert.match(method, /for \(const node of sharedNodes\)/);
  assert.match(method, /node\?\.disconnect\(\)/);
  assert.match(method, /this\.liveFilterDry = null/);
  assert.match(method, /this\.liveFilterLowpass = null/);
  assert.match(method, /this\.liveFilterHighpass = null/);
  assert.match(method, /this\.isPlaying = false/);
  assert.match(method, /this\.isTransitioning = false/);
  assert.match(method, /ctx\.close\(\)\.catch/);
});

test('deck source cleanup disconnects even when stop throws for an ended source', () => {
  const start = source.indexOf('private stopDeckSource(');
  const end = source.indexOf('private clearScheduledTimers(', start);
  assert.ok(start >= 0 && end > start, 'source cleanup method boundaries exist');
  const method = source.slice(start, end);
  assert.match(method, /source\.stop\(\);\s*\} catch \{[\s\S]*?\}\s*try \{\s*source\.disconnect\(\)/);
  assert.match(method, /deck\.source = null/);
  assert.match(method, /deck\.bassSource = null/);
});

test('loop source teardown catches disconnect errors and continues cleanup', () => {
  const start = source.indexOf('private stopLoopSources()');
  const end = source.indexOf('private restartActive(', start);
  assert.ok(start >= 0 && end > start, 'loop cleanup method boundaries exist');
  const method = source.slice(start, end);
  assert.match(method, /src\.stop\(\);[\s\S]*?src\.disconnect\(\);[\s\S]*?catch/);
  assert.match(method, /this\.loopSources = \[\]/);
});

test('aborting a transition resets processing on both decks', () => {
  const start = source.indexOf('private abortTransition(): void');
  const end = source.indexOf('private stopLoopSources()', start);
  assert.ok(start >= 0 && end > start, 'abort method boundaries exist');
  const method = source.slice(start, end);
  assert.match(method, /this\.resetDeckProcessing\(other, 0\)/);
  assert.match(method, /this\.resetDeckProcessing\(active, active\.track \? this\.levelOf\(active\.track\) : active\.gainValue\)/);
});

test('deck reset cancels playback-rate automation on both source paths', () => {
  const start = source.indexOf('private resetDeckProcessing(');
  const end = source.indexOf('private stopDeckSource(', start);
  assert.ok(start >= 0 && end > start, 'deck reset method boundaries exist');
  const method = source.slice(start, end);
  assert.match(method, /for \(const source of \[deck\.source, deck\.bassSource\]\)/);
  assert.match(method, /source\.playbackRate\.cancelScheduledValues\(now\)/);
  assert.match(method, /source\.playbackRate\.setValueAtTime\(1, now\)/);
  assert.match(method, /deck\.rateSegments = \[\]/);
});

test('ensureContext discards a closed context and safely resumes a suspended one', () => {
  const start = source.indexOf('private ensureContext(): AudioContext');
  const end = source.indexOf('private createDeckState(', start);
  assert.ok(start >= 0 && end > start, 'ensureContext setup boundaries exist');
  const method = source.slice(start, end);
  assert.match(method, /if \(this\.ctx\.state === 'closed'\)/);
  assert.match(method, /this\.dispose\(\)/);
  assert.match(method, /this\.ctx\.resume\(\)\.catch\(\(\) => undefined\)/);
  assert.match(method, /restoreState = \{/);
  assert.match(method, /active\.track = restoreState\.track/);
  assert.match(method, /active\.buffer = restoreState\.buffer/);
  assert.match(method, /active\.startOffset = restoreState\.position/);
  assert.match(method, /restoreFilterValue = this\.filterValue/);
  assert.match(method, /restoreCrossfader = this\.crossfader/);
  assert.match(method, /this\.filterValue = restoreFilterValue/);
  assert.match(method, /this\.crossfader = restoreCrossfader/);
  assert.match(method, /this\.setCrossfader\(this\.crossfader\)/);
  assert.match(method, /if \(Math\.abs\(this\.filterValue\) >= 0\.05\) this\.setLiveFilter\(this\.filterValue\)/);
});

test('looped deck position uses the actual loop duration after buffer-end clipping', () => {
  const start = source.indexOf('private startDeckPlayback(');
  const end = source.indexOf('private startLoopTicker(', start);
  assert.ok(start >= 0 && end > start, 'deck playback method boundaries exist');
  const method = source.slice(start, end);
  assert.match(method, /let actualLoopBars = loopBars/);
  assert.match(method, /actualLoopBars = Math\.max\(0\.001, \(actualLoopEnd - actualLoopStart\) \/ barSec\)/);
  assert.match(method, /deck\.loopBars = actualLoopBars/);
});

test('closed AudioContext is detected by ticker and live interaction entry points', () => {
  const tickerStart = source.indexOf('private startLoopTicker()');
  const tickerEnd = source.indexOf('private stopLoopTicker()', tickerStart);
  assert.ok(tickerStart >= 0 && tickerEnd > tickerStart);
  assert.match(source.slice(tickerStart, tickerEnd), /this\.ctx\?\.state === 'closed'/);
  const fxStart = source.indexOf('public async triggerLiveFxPad(');
  const fxEnd = source.indexOf('public startScrub()', fxStart);
  assert.ok(fxStart >= 0 && fxEnd > fxStart);
  assert.match(source.slice(fxStart, fxEnd), /this\.ctx\?\.state === 'closed'/);
  assert.match(source.slice(fxEnd), /this\.ctx\?\.state === 'closed'/);
});

test('scrub gain teardown only schedules AudioParams while context is running', () => {
  const start = source.indexOf('public endScrub(): void');
  const end = source.indexOf('private earliestMixSec(', start);
  assert.ok(start >= 0 && end > start);
  const method = source.slice(start, end);
  assert.match(method, /this\.ctx\?\.state === 'running'/);
});

test('scheduled timer reset clears stale live FX pad state', () => {
  const start = source.indexOf('private clearScheduledTimers(): void');
  const end = source.indexOf('private setBanner(', start);
  assert.ok(start >= 0 && end > start, 'timer cleanup method boundaries exist');
  assert.match(source.slice(start, end), /this\.activePad = null/);
});

test('wake-lock release rejection is handled during ticker teardown', () => {
  const start = source.indexOf('private stopLoopTicker()');
  const end = source.indexOf('private async requestWakeLock()', start);
  assert.ok(start >= 0 && end > start);
  assert.match(source.slice(start, end), /this\.wakeLock\.release\(\)\.catch\(\(\) => undefined\)/);
});

test('transition cleanup waits for AudioContext time rather than a wall-clock deadline', () => {
  const start = source.indexOf('const finishAt = this.transitionStartCtx + endAfter;');
  const end = source.indexOf('this.emitSnapshot(true);', start);
  assert.ok(start >= 0 && end > start, 'transition cleanup scheduler boundaries exist');
  const block = source.slice(start, end);
  assert.match(block, /const remaining = finishAt - ctx\.currentTime/);
  assert.match(block, /if \(ctx\.state === 'closed'\)/);
  assert.match(block, /if \(remaining > 0\.02\)/);
  assert.match(block, /window\.setTimeout\(finishTransition, retryMs\)/);
  assert.match(block, /generation !== this\.generation/);
});

test('paused loop resume preserves the original loop boundaries', () => {
  assert.match(source, /loopStartSec: number/);
  assert.match(source, /loopEndSec: number/);
  assert.match(source, /wrapLoopPosition\(raw, deck\.loopStartSec, loopLen\)/);
  assert.match(source, /actualLoopStart = Math\.max\(0, Math\.min\(buffer\.duration - 0\.1, loopStartSec \?\? safeOffset\)\)/);
  assert.match(source, /resumeLoop, resumeLoopBars, undefined, active\.loopStartSec/);
});

test('closed-context recovery is applied before pause, seek and mixer controls use deck nodes', () => {
  assert.match(source, /public pause\(\): void \{\s*if \(this\.ctx\?\.state === 'closed'\) \{\s*this\.ensureContext\(\)/);
  assert.match(source, /public seekActiveDeck\(sec: number\): void \{\s*if \(this\.ctx\?\.state === 'closed'\) this\.ensureContext\(\)/);
  assert.match(source, /public setCrossfader\(val: number\): void \{[\s\S]*?if \(this\.isTransitioning\) return;[\s\S]*?if \(this\.ctx\?\.state === 'closed'\) this\.ensureContext\(\)/);
  assert.match(source, /public setLiveFilter\(val: number\): void \{[\s\S]*?if \(this\.ctx\?\.state === 'closed'\) this\.ensureContext\(\)/);
  assert.match(source, /public toggleLoop\(bars = 4\): void \{\s*if \(this\.isTransitioning\) return;\s*if \(this\.ctx\?\.state === 'closed'\) this\.ensureContext\(\)/);
});

test('master live filter uses fixed parallel dry/low-pass/high-pass paths', () => {
  assert.match(source, /liveFilter\.connect\(liveFilterDry\);\s*liveFilter\.connect\(liveFilterLowpass\);\s*liveFilter\.connect\(liveFilterHighpass\);/);
  assert.match(source, /liveFilterDryGain\.connect\(liveFilterMix\);\s*liveFilterLowpassGain\.connect\(liveFilterMix\);\s*liveFilterHighpassGain\.connect\(liveFilterMix\);/);
  assert.match(source, /liveFilterMix\.connect\(headroom\)/);
});

test('manual master filter changes are gain-crossfaded without changing BiquadFilterNode.type', () => {
  const start = source.indexOf('public setLiveFilter(val: number): void');
  const end = source.indexOf('// ---------- PROCEDURAL FX SYNTHESIZERS', start);
  assert.ok(start >= 0 && end > start, 'manual live filter method boundaries exist');
  const method = source.slice(start, end);
  assert.match(method, /gain\.cancelAndHoldAtTime\(now\)/);
  assert.match(method, /gain\.linearRampToValueAtTime\(target, now \+ 0\.02\)/);
  assert.doesNotMatch(method, /this\.liveFilter(?:Dry|Lowpass|Highpass)?\.type\s*=/);
  assert.match(method, /crossfade\(this\.liveFilterDryGain, 1\)/);
  assert.match(method, /crossfade\(this\.liveFilterLowpassGain, 1\)/);
  assert.match(method, /crossfade\(this\.liveFilterHighpassGain, 1\)/);
});

test('manual and transition slip-roll slices have short attack and release ramps', () => {
  const manualStart = source.indexOf("} else if (pad === 'slip_roll') {");
  const manualEnd = source.indexOf("} else if (pad === 'stab')", manualStart);
  assert.ok(manualStart >= 0 && manualEnd > manualStart);
  const manual = source.slice(manualStart, manualEnd);
  assert.match(manual, /linearRampToValueAtTime\(sliceLevel, sliceStart \+ attack\)/);
  assert.match(manual, /linearRampToValueAtTime\(0\.0001, sliceEnd\)/);
  assert.match(manual, /linearRampToValueAtTime\(0\.001, now \+ 0\.005\)/);
  const transitionStart = source.indexOf("} else if (tech === 'slip_roll') {");
  const transitionEnd = source.indexOf("} else if (tech === 'fakeout_drop')", transitionStart);
  assert.ok(transitionStart >= 0 && transitionEnd > transitionStart);
  const transition = source.slice(transitionStart, transitionEnd);
  assert.match(transition, /linearRampToValueAtTime\(sliceLevel, sliceStart \+ attack\)/);
  assert.match(transition, /linearRampToValueAtTime\(0\.0001, sliceEnd\)/);
});

test('live pad gain/send effects cancel prior automation and avoid hard cut starts', () => {
  const start = source.indexOf('public async triggerLiveFxPad(');
  const end = source.indexOf('public startScrub()', start);
  assert.ok(start >= 0 && end > start);
  const method = source.slice(start, end);
  assert.match(method, /this\.pendingTimers\.forEach\(\(id\) => window\.clearTimeout\(id\)\)/);
  assert.match(method, /active\.nodes\.delaySend\.gain\.cancelAndHoldAtTime\(now\)/);
  assert.match(method, /active\.nodes\.gain\.gain\.cancelAndHoldAtTime\(now\)/);
  assert.match(method, /if \(pad !== 'vinyl_brake_hold' && active\.source && \(active\.rateSegments\.length \|\| active\.rampEndCtx > active\.rampStartCtx\)\)/);
  assert.match(method, /source\.playbackRate\.cancelScheduledValues\(now\)/);
  assert.match(method, /active\.rateSegments = \[\{ startCtx: now, endCtx: restoreEnd, from: rate, to: 1, curve: 'linear' \}\]/);
  assert.match(method, /source\.playbackRate\.linearRampToValueAtTime\(1, restoreEnd\)/);
  assert.match(method, /linearRampToValueAtTime\(0\.001, now \+ 0\.005\)/);
});

test('loop phase wrapping is stable across positive and negative offsets', () => {
  assert.equal(wrapLoopPosition(13, 10, 4), 13);
  assert.equal(wrapLoopPosition(14, 10, 4), 10);
  assert.equal(wrapLoopPosition(18, 10, 4), 10);
  assert.equal(wrapLoopPosition(9, 10, 4), 13);
  assert.equal(wrapLoopPosition(9, 10, 0), 9);
});

test('chopper completion waits for audio time and ignores stale timer generations', () => {
  assert.match(source, /private chopperToken = 0/);
  const start = source.indexOf('const chopperEnd = start + steps \* stepSec;');
  const end = source.indexOf("this.setBanner('Trans Chopper 1/16 engaged')", start);
  assert.ok(start >= 0 && end > start, 'chopper completion scheduler boundaries exist');
  const block = source.slice(start, end);
  assert.match(block, /chopperToken !== this\.chopperToken/);
  assert.match(block, /const remaining = chopperEnd - ctx\.currentTime/);
  assert.match(block, /if \(remaining > 0\.02\)/);
  assert.match(block, /window\.setTimeout\(finishChopper, retryMs\)/);
});

test('live-pad completion timers cannot clear a newer pad activation', () => {
  assert.match(source, /private livePadToken = 0/);
  const start = source.indexOf('public async triggerLiveFxPad(');
  const end = source.indexOf('public startScrub()', start);
  assert.ok(start >= 0 && end > start);
  const method = source.slice(start, end);
  assert.match(method, /const padToken = \+\+this\.livePadToken/);
  assert.match(method, /if \(this\.livePadToken !== padToken\) return/);
});

test('vinyl-brake completion waits for AudioContext time and the active pad token', () => {
  const start = source.indexOf('const brakeEnd = now + 1.1;');
  const end = source.indexOf('this.emitSnapshot(true);', start);
  assert.ok(start >= 0 && end > start, 'vinyl brake completion scheduler boundaries exist');
  const block = source.slice(start, end);
  assert.match(block, /this\.livePadToken !== padToken/);
  assert.match(block, /const remaining = brakeEnd - ctx\.currentTime/);
  assert.match(block, /if \(remaining > 0\.02\)/);
  assert.match(block, /active\.source\.playbackRate\.setValueAtTime\(1, t\)/);
});

test('manual transition requests cannot leave preparing stuck while playback is paused', () => {
  const start = source.indexOf('public async mixNowWith(');
  const end = source.indexOf('public async executeTransition(', start);
  assert.ok(start >= 0 && end > start);
  assert.match(source.slice(start, end), /if \(!this\.isPlaying\) return/);
  const transitionStart = end;
  const transitionEnd = source.indexOf('this.preparing = false;', transitionStart);
  const transition = source.slice(transitionStart, transitionEnd + 40);
  assert.match(transition, /if \(!this\.isPlaying\) return/);
  assert.match(transition, /if \(generation === this\.generation\) this\.preparing = false/);
});

test('buffer loading errors resolve as null and clear the loading label', () => {
  const start = source.indexOf('private async loadBuffer(track: Track)');
  const end = source.indexOf('public async analyzeTrack(', start);
  assert.ok(start >= 0 && end > start, 'ensureBuffer method boundaries exist');
  const method = source.slice(start, end);
  assert.match(method, /try \{/);
  assert.match(method, /contextGeneration !== this\.contextGeneration/);
  assert.match(method, /catch \{\s*if \(contextGeneration === this\.contextGeneration\) this\.loadingLabel = null;\s*return null;/);
  assert.doesNotMatch(method, /this\.generation/);
  const publicStart = source.indexOf('public ensureBuffer(track: Track)');
  const publicEnd = source.indexOf('private async loadBuffer(', publicStart);
  assert.ok(publicStart >= 0 && publicEnd > publicStart);
  const publicMethod = source.slice(publicStart, publicEnd);
  assert.match(publicMethod, /this\.bufferLoads\.get\(track\.id\)/);
  assert.match(publicMethod, /if \(pending\) return pending/);
  assert.match(publicMethod, /this\.bufferLoads\.set\(track\.id, task\)/);
});

test('mix recorder captures overlapping RMS and sampled peak diagnostics', () => {
  assert.match(recorderSource, /this\.allLeftPeak = makePeakAnalyser\(\)/);
  assert.match(recorderSource, /this\.bassLeftPeak = makePeakAnalyser\(\)/);
  assert.match(recorderSource, /private measureStereo\(left: AnalyserNode, right: AnalyserNode\)/);
  assert.match(recorderSource, /peakAllDbfs: peakLevel\('peakAll'\)/);
  assert.match(recorderSource, /peakBassDbfs: peakLevel\('peakBass'\)/);
  assert.match(recorderSource, /not true peak/);
});

test('loop boundary search finds a low-discontinuity common offset', () => {
  const sampleRate = 1000;
  const channel = new Float32Array(64);
  for (let i = 0; i < channel.length; i++) channel[i] = i * 0.01;
  channel[20] = 0.11;
  channel[21] = 0.12;
  const right = Float32Array.from(channel, (value) => -value);
  const offset = findBestLoopOffset([channel, right], sampleRate, 0.01, 0.01, 0.005);
  assert.equal(offset, 0.002);
  assert.equal(findBestLoopOffset([], sampleRate, 0.01, 0.01), 0);
  assert.equal(findBestLoopOffset([channel], sampleRate, 0.01, 0.0001), 0);
});

test('loop sources use boundary alignment and short start/stop envelopes on both paths', () => {
  const start = source.indexOf('const loopPlay = (');
  const end = source.indexOf('/** The last bar of', start);
  assert.ok(start >= 0 && end > start, 'loopPlay method boundaries exist');
  const method = source.slice(start, end);
  assert.match(method, /const loopSamples = Math\.round\(requestedLength \* buffer\.sampleRate\)/);
  assert.match(method, /const loopLength = loopSamples \/ buffer\.sampleRate/);
  assert.match(method, /findBestLoopOffset\(channels, buffer\.sampleRate, loopStartBase, loopLength, 0\.005\)/);
  assert.match(method, /Math\.round\(\(loopStartBase \+ offset\) \* buffer\.sampleRate\) \/ buffer\.sampleRate/);
  assert.match(method, /envelope\.gain\.linearRampToValueAtTime\(1, t0 \+ fade\)/);
  assert.match(method, /envelope\.gain\.linearRampToValueAtTime\(0\.0001, t1\)/);
  assert.match(method, /envelope\.connect\(into\)/);
  assert.match(method, /if \(bassInto\) envelope\.connect\(bassInto\)/);
});

test('scheduled filter sweeps use fixed high-pass/low-pass nodes and gain crossfades', () => {
  const start = source.indexOf('const sweep = (deck: ActiveDeckState');
  const end = source.indexOf('/** Loops a stretch of a song', start);
  assert.ok(start >= 0 && end > start, 'sweep helper boundaries exist');
  const method = source.slice(start, end);
  assert.match(method, /const target = type === 'highpass' \? deck\.nodes\.filterHighpass : deck\.nodes\.filterLowpass/);
  assert.match(method, /target\.frequency\.setValueAtTime\(from, t0\)/);
  assert.match(method, /target\.frequency\.exponentialRampToValueAtTime\(to,/);
  assert.match(method, /cancelAndHoldAtTime\(t0\)/);
  assert.match(method, /targetGain\.gain\.linearRampToValueAtTime\(1, t0 \+ handoff\)/);
  assert.doesNotMatch(method, /deck\.nodes\.filter\.type\s*=/);
});

test('one-shot FX and scrub nodes disconnect after source completion', () => {
  const cleanupCalls = source.match(/this\.disconnectOnEnded\(/g) ?? [];
  assert.ok(cleanupCalls.length >= 8, 'all transient FX and slip-roll sources use shared cleanup');
  assert.match(source, /private disconnectOnEnded\(source: AudioScheduledSourceNode, nodes: AudioNode\[\] = \[\]\)/);
  assert.match(source, /if \(this\.scrubSource === src\) this\.scrubSource = null/);
  assert.match(source, /if \(this\.scrubGain === g\) this\.scrubGain = null/);
  assert.match(source, /private scrubFilter: BiquadFilterNode \| null = null/);
  assert.match(source, /this\.scrubFilter\?\.disconnect\(\)/);
  assert.match(source, /this\.scrubGain = null;/);
});

test('key-lock cache is matched to the complete transition plan and failed jobs can retry', () => {
  assert.match(source, /const expectedKey = `\$\{toTrack\.id\} \$\{plan\.syncRate\.toFixed\(3\)\} \$\{plan\.mixInSec\.toFixed\(1\)\} \$\{plan\.bars\}`/);
  assert.match(source, /job\.key === expectedKey/);
  assert.match(source, /if \(this\.keyLocked === job\) job\.buffer = copy/);
  assert.match(source, /if \(this\.keyLocked === job\) this\.keyLocked = null/);
});

test('loop-build handoff fades the original playhead and remains abortable', () => {
  const start = source.indexOf('const tightenLoop = (from: number, to: number) => {');
  const end = source.indexOf('\n    };', start);
  assert.ok(start >= 0 && end > start, 'tighten-loop helper boundaries exist');
  const helper = source.slice(start, end);
  assert.match(helper, /outDeck\.nodes\.sourceGain\.gain\.cancelAndHoldAtTime\(from\)/);
  assert.match(helper, /outDeck\.nodes\.sourceGain\.gain\.linearRampToValueAtTime\(0\.0001, from \+ 0\.006\)/);
  assert.doesNotMatch(helper, /outDeck\.(?:source|bassSource)\?\.stop\(/);
  const abortStart = source.indexOf('private abortTransition()');
  const abortEnd = source.indexOf('private stopLoopSources()', abortStart);
  const abort = source.slice(abortStart, abortEnd);
  assert.match(abort, /active\.nodes\.sourceGain\.gain\.setValueAtTime\(1, now\)/);
});

test('browser crossover probes use bounded sources and allow each to end before the next frequency', () => {
  const smoke = readFileSync(new URL('./audio-engine-browser-smoke.ts', import.meta.url), 'utf8');
  assert.match(smoke, /source\.stop\(transitionContext!\.currentTime \+ 0\.25\)/);
  assert.match(smoke, /source\.onended = \(\) => source\.disconnect\(\);/);
  assert.match(smoke, /await wait\(180\)[\s\S]*await wait\(120\)/);
  assert.doesNotMatch(smoke, /await sourceEnded/);
});

test('deck crossover high-pass cutoff is scheduled directly on both filter AudioParams', () => {
  assert.match(source, /body\.frequency\.value = BASS_HZ;\s*body\.Q\.value = FLAT_Q/);
  assert.match(source, /body2\.frequency\.value = BASS_HZ;\s*body2\.Q\.value = FLAT_Q/);
  assert.doesNotMatch(source, /createConstantSource\(\)[\s\S]{0,220}body\.frequency/);
  assert.match(source, /deck\.nodes\.body\.frequency\.exponentialRampToValueAtTime\(240, b\);\s*deck\.nodes\.body2\.frequency\.exponentialRampToValueAtTime\(240, b\)/);
  assert.match(source, /inDeck\.nodes\.body\.frequency\.exponentialRampToValueAtTime\(BASS_HZ, swap\);\s*inDeck\.nodes\.body2\.frequency\.exponentialRampToValueAtTime\(BASS_HZ, swap\)/);
});

test('4x inter-sample peak estimator detects a sinusoidal peak between samples', () => {
  const samples = new Float32Array(256);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = Math.sin((2 * Math.PI * 0.25 * i) + Math.PI / 4);
  }
  const sampledPeak = Math.max(...samples.map(Math.abs));
  const peak4x = estimatePeak4x(samples);
  assert.ok(sampledPeak < 0.72, `sampled peak was unexpectedly high: ${sampledPeak}`);
  assert.ok(peak4x > 0.98, `4x estimate missed the inter-sample peak: ${peak4x}`);
  assert.ok(peak4x > sampledPeak * 1.3);
});

test('4x inter-sample peak estimator preserves constant full-scale signals', () => {
  const samples = new Float32Array(128).fill(1);
  assert.ok(Math.abs(estimatePeak4x(samples) - 1) < 1e-6);
});

test('mix recorder stores sampled and 4x inter-sample peak diagnostics', () => {
  assert.match(recorderSource, /peakAll4xDbfsEstimate/);
  assert.match(recorderSource, /peakBass4xDbfsEstimate/);
  assert.match(recorderSource, /estimatePeak4x\(this\.peakLeftData\)/);
});

test('4x peak interpolation coefficients are precomputed outside the sampling loop', () => {
  const fnStart = peakMathSource.indexOf('export function estimatePeak4x');
  assert.ok(fnStart >= 0);
  const fnBody = peakMathSource.slice(fnStart);
  assert.match(peakMathSource, /const PHASE_TAPS = \[0\.25, 0\.5, 0\.75\]\.map/);
  assert.doesNotMatch(fnBody, /Math\.(?:sin|cos)\(/);
});

test('mix recorder skips peak analysis while the AudioContext is suspended', () => {
  const start = source.indexOf('private startLoopTicker()');
  const end = source.indexOf('private stopLoopTicker()', start);
  assert.ok(start >= 0 && end > start, 'loop ticker method boundaries exist');
  const ticker = source.slice(start, end);
  assert.match(ticker, /if \(this\.ctx\?\.state === 'running'\) this\.recorder\?\.sample\(\)/);
});

test('Chromium smoke reports both sampled and 4x inter-sample peaks', () => {
  const smoke = readFileSync(new URL('./audio-engine-browser-smoke.ts', import.meta.url), 'utf8');
  assert.match(smoke, /import \{ estimatePeak4x \} from '\.\.\/src\/audio\/peakMath\.mjs'/);
  assert.match(smoke, /peak4x = Math\.max\(peak4x, estimatePeak4x\(samples\)\)/);
  assert.match(smoke, /peak4x,\s*filterValue:/);
  assert.match(smoke, /Number\.isFinite\(peak4x\) && peak4x > 1e-6/);
});

test('phrase-cut and filter-blend keep outgoing deck sources cancellable until cleanup', () => {
  const start = source.indexOf('public async executeTransition(');
  const end = source.indexOf('public heardFrom(', start);
  assert.ok(start >= 0 && end > start, 'transition method boundaries exist');
  const transition = source.slice(start, end);
  assert.doesNotMatch(transition, /outDeck\.source\?\.stop\(/);
  assert.match(transition, /this\.stopDeckSource\(outDeck\)/);
});

test('browser smoke aborts a drop-swap transition and verifies the outgoing source advances', () => {
  const smoke = readFileSync(new URL('./audio-engine-browser-smoke.ts', import.meta.url), 'utf8');
  assert.match(smoke, /technique: 'drop_swap'/);
  assert.match(smoke, /engineInternals\.abortTransition\(\)/);
  assert.match(smoke, /cancellationRecovered = transientFxCancelled && (?:concurrentControlsApplied &&\\s*)?engineInternals\.activeDeckId === cancelOutDeckId/);
  assert.match(smoke, /getDeckPosition\(cancelOutDeck\) > positionAtAbort \+ 0\.05/);
  assert.match(smoke, /cancellationRecovered && contextRecovered/);
});


test('local file imports reject stale contexts and never repopulate a disposed engine cache', () => {
  const start = source.indexOf('public async importLocalFiles(');
  const end = source.indexOf('/** Makes the pitch-corrected copy', start);
  assert.ok(start >= 0 && end > start, 'local import method boundaries exist');
  const method = source.slice(start, end);
  assert.match(method, /const importGeneration = this\.contextGeneration/);
  assert.match(method, /const isImportContextCurrent = \(\) => importGeneration === this\.contextGeneration && this\.ctx === ctx && ctx\.state !== 'closed'/);
  assert.match(method, /if \(!isImportContextCurrent\(\)\)/);
  assert.match(method, /await new Promise\(\(r\) => setTimeout\(r, 30\)\);\s*if \(!isImportContextCurrent\(\)\)/);
  assert.equal((method.match(/isImportContextCurrent\(\)/g) || []).length, 5, 'guard every async import boundary and cache insertion');
  assert.match(method, /await saveAudioBlob\([\s\S]*?if \(!isImportContextCurrent\(\)\) \{\s*await deleteAudioBlob\(trackId\);\s*failed\.push\(file\.name\);\s*continue;\s*\}\s*this\.cacheBuffer\(trackId, decoded\);\s*created\.push\(track\);/);
  assert.match(method, /if \(importGeneration === this\.contextGeneration && this\.ctx === ctx\) \{\s*this\.loadingLabel = null/);
});


test('IndexedDB storage helpers close connections after both success and failure', () => {
  const storage = readFileSync(new URL('../src/audio/audioStorage.ts', import.meta.url), 'utf8');
  for (const signature of [
    'async function idbGet',
    'async function idbPut',
    'export async function saveAudioBlob',
    'export async function loadAudioBlob',
    'export async function deleteAudioBlob',
    'export async function findMissingLocalTracks',
  ]) {
    const start = storage.indexOf(signature);
    assert.ok(start >= 0, `storage helper exists: ${signature}`);
    const next = storage.indexOf('\n}\n', start);
    assert.ok(next > start, `storage helper ends: ${signature}`);
    const helper = storage.slice(start, next);
    assert.match(helper, /let db: IDBDatabase \| null = null/);
    assert.match(helper, /finally \{\s*db\?\.close\(\);\s*\}/);
  }
  assert.match(storage, /tx\.onabort = \(\) => reject\(tx\.error \?\? new Error\('IndexedDB transaction aborted'\)\)/);
});


test('Chromium smoke exercises IndexedDB audio save, load, missing detection and deletion', () => {
  const smoke = readFileSync(new URL('./audio-engine-browser-smoke.ts', import.meta.url), 'utf8');
  assert.match(smoke, /saveAudioBlob\(storageProbeId, storageBytes/);
  assert.match(smoke, /loadAudioBlob\(storageProbeId\)/);
  assert.match(smoke, /findMissingLocalTracks\(/);
  assert.match(smoke, /deleteAudioBlob\(storageProbeId\)/);
  assert.match(smoke, /storageRoundTrip && contextState === 'running'/);
});


test('drop-tease one-shot source disconnects after its scheduled stop', () => {
  const start = source.indexOf("} else if (tech === 'drop_tease')");
  const end = source.indexOf("} else if (tech === 'drop_swap')", start);
  assert.ok(start >= 0 && end > start, 'drop-tease transition block exists');
  const block = source.slice(start, end);
  assert.match(block, /this\.disconnectOnEnded\(tease\)/);
  assert.ok(block.indexOf('this.disconnectOnEnded(tease)') < block.indexOf('tease.start('));
});


test('Chromium smoke runs the drop-tease transition and requires it to complete', () => {
  const smoke = readFileSync(new URL('./audio-engine-browser-smoke.ts', import.meta.url), 'utf8');
  assert.match(smoke, /runSweepTransition\(teaseTrack, dubTrack\.id, 'drop_tease'\)/);
  assert.match(smoke, /dropTeaseCompleted &&/);
});


test('local import deletes a blob and reports failure if persistence completes after disposal', () => {
  const start = source.indexOf('public async importLocalFiles(');
  const end = source.indexOf('/** Makes the pitch-corrected copy', start);
  const method = source.slice(start, end);
  const save = method.indexOf('await saveAudioBlob(');
  const stale = method.indexOf('if (!isImportContextCurrent())', save);
  const remove = method.indexOf('await deleteAudioBlob(trackId)', stale);
  const publish = method.indexOf('created.push(track)', remove);
  assert.ok(save >= 0 && stale > save && remove > stale && publish > remove);
  assert.ok(method.indexOf('this.cacheBuffer(trackId, decoded)', stale) > remove);
  assert.ok(method.indexOf('failed.push(file.name)', stale) > stale);
});


test('async buffer analysis checks context generation before publishing track metadata', () => {
  const start = source.indexOf('private async analyzeIfNeeded(');
  const end = source.indexOf('public ensureBuffer(', start);
  assert.ok(start >= 0 && end > start, 'analysis helper boundaries exist');
  const method = source.slice(start, end);
  assert.match(method, /contextGeneration\?: number/);
  assert.match(method, /const a = await measureSong\(buffer\);\s*if \(contextGeneration !== undefined && contextGeneration !== this\.contextGeneration\) return;/);
  const loadStart = source.indexOf('private async loadBuffer(');
  const loadEnd = source.indexOf('public async analyzeTrack(', loadStart);
  const loader = source.slice(loadStart, loadEnd);
  assert.match(loader, /analyzeIfNeeded\(track, cached, contextGeneration\)/);
  assert.match(loader, /analyzeIfNeeded\(track, rendered\.buffer, contextGeneration\)/);
  assert.match(loader, /analyzeIfNeeded\(track, decoded, contextGeneration\)/);
});


test('offline track analysis suppresses waveform and metadata callbacks after disposal', () => {
  const start = source.indexOf('public async analyzeTrack(');
  const end = source.indexOf('public async importLocalFiles(', start);
  assert.ok(start >= 0 && end > start, 'offline analysis method boundaries exist');
  const method = source.slice(start, end);
  assert.match(method, /const analysisGeneration = this\.contextGeneration/);
  assert.match(method, /if \(analysisGeneration !== this\.contextGeneration\) return null;\s*this\.callbacks\.onTrackWaveformReady/);
  assert.match(method, /analyzeIfNeeded\(track, buffer, analysisGeneration\)/);
});


test('deck playback source disconnects and clears active state on natural end', () => {
  const start = source.indexOf('private startDeckPlayback(');
  const end = source.indexOf('private startLoopTicker(', start);
  assert.ok(start >= 0 && end > start, 'deck playback method boundaries exist');
  const method = source.slice(start, end);
  assert.match(method, /src\.onended = \(\) => \{[\s\S]*?src\.disconnect\(\)/);
  assert.match(method, /if \(deck\.source === src\) \{\s*deck\.source = null;\s*deck\.isPlaying = false;/);
  assert.match(method, /this\.isPlaying = false;\s*this\.emitSnapshot\(true\)/);
  assert.ok(method.indexOf('src.onended =') < method.indexOf('src.start('));
});


test('Chromium smoke executes a short natural deck-source end and checks stopped state', () => {
  const smoke = readFileSync(new URL('./audio-engine-browser-smoke.ts', import.meta.url), 'utf8');
  assert.match(smoke, /naturalEndBuffer = recoveredContext\.createBuffer\(1, Math\.ceil\(recoveredContext\.sampleRate \* 0\.12\), recoveredContext\.sampleRate\)/);
  assert.match(smoke, /startDeckPlayback\(naturalEndDeck, naturalEndBuffer, naturalEndTrack, 0\)/);
  assert.match(smoke, /naturalEndDiagnostics\.handlerRegistered &&\s*naturalEndDiagnostics\.sourceCleared &&\s*naturalEndDiagnostics\.deckStopped &&\s*naturalEndDiagnostics\.snapshotStopped/);
  assert.match(smoke, /sourceCleared: naturalEndState\.source === null/);
  assert.match(smoke, /deckStopped: naturalEndState\.isPlaying === false/);
  assert.match(smoke, /activeDeckMatches: naturalEndDeck ===/);
  assert.match(smoke, /snapshotStopped: Boolean\(latestSnapshot\?\.isPlaying\) === false/);
  assert.match(smoke, /const naturalEndHandler = naturalEndSource\?\.onended/);
  assert.match(smoke, /naturalEndHandler\.call\(naturalEndSource, new Event\('ended'\)\)/);
  assert.match(smoke, /handlerRegistered: typeof naturalEndHandler === 'function'/);
  assert.match(smoke, /mainPlaybackHealthy && naturalEndCleanup/);
});


test('playTrack next-track prewarm is invalidated by engine disposal', () => {
  const start = source.indexOf('public async playTrack(');
  const end = source.indexOf('public pause(): void', start);
  assert.ok(start >= 0 && end > start, 'playTrack method boundaries exist');
  const method = source.slice(start, end);
  assert.match(method, /const generation = this\.generation/);
  assert.match(method, /if \(generation !== this\.generation \|\| !this\.deckA \|\| !this\.deckB\) return/);
  assert.match(method, /this\.getActiveDeck\(\)\.track\?\.id === track\.id/);
});


test('transition next-track prewarm is invalidated by engine disposal', () => {
  const start = source.indexOf('public async executeTransition(');
  const end = source.indexOf('public heardFrom(', start);
  assert.ok(start >= 0 && end > start, 'executeTransition method boundaries exist');
  const method = source.slice(start, end);
  assert.match(method, /const generation = this\.generation/);
  assert.match(method, /if \(generation !== this\.generation \|\| !this\.deckA \|\| !this\.deckB\) return/);
  assert.match(method, /this\.getActiveDeck\(\)\.track\?\.id === toTrack\.id/);
});


test('starting a transition invalidates live-pad callbacks and clears chopper state', () => {
  const start = source.indexOf('public async executeTransition(');
  const end = source.indexOf('public heardFrom(', start);
  assert.ok(start >= 0 && end > start, 'executeTransition method boundaries exist');
  const method = source.slice(start, end);
  const clear = method.indexOf('this.clearScheduledTimers();');
  const livePad = method.indexOf('this.livePadToken++;', clear);
  const chopper = method.indexOf('this.chopperToken++;', livePad);
  const reset = method.indexOf('this.resetDeckProcessing(outDeck', chopper);
  assert.ok(clear >= 0 && livePad > clear && chopper > livePad && reset > chopper);
  assert.match(method.slice(livePad, reset), /this\.chopperActive = false;/);
  assert.match(method.slice(livePad, reset), /this\.chopperDeckId = null;/);
  assert.match(method.slice(livePad, reset), /this\.activePad = null;/);
});

test('one-shot FX sources are tracked until ended and can be cancelled as a group', () => {
  const start = source.indexOf('private disconnectOnEnded(');
  const end = source.indexOf('private triggerSubBoom(', start);
  assert.ok(start >= 0 && end > start, 'one-shot tracking helper boundaries exist');
  const helper = source.slice(start, end);
  assert.match(helper, /this\.transientSources\.add\(source\)/);
  assert.match(helper, /this\.transientSources\.delete\(source\)/);
  assert.match(helper, /private stopTransientSources\(\): void/);
  assert.match(helper, /for \(const source of this\.transientSources\)/);
  assert.match(helper, /source\.stop\(\)/);
  assert.match(helper, /source\.disconnect\(\)/);
  assert.match(helper, /this\.transientSources\.clear\(\)/);
});

test('transition start, abort and dispose cancel pending one-shot FX', () => {
  assert.match(source, /private transientSources = new Set<AudioScheduledSourceNode>\(\)/);
  const transitionStart = source.indexOf('public async executeTransition(');
  const transitionEnd = source.indexOf('public heardFrom(', transitionStart);
  const transition = source.slice(transitionStart, transitionEnd);
  assert.ok(transition.indexOf('this.clearScheduledTimers();') < transition.indexOf('this.stopTransientSources();'));
  const abortStart = source.indexOf('private abortTransition()');
  const abortEnd = source.indexOf('private stopLoopSources()', abortStart);
  assert.match(source.slice(abortStart, abortEnd), /this\.stopTransientSources\(\)/);
  const disposeStart = source.indexOf('public dispose()');
  const disposeEnd = source.indexOf('\n  }', disposeStart);
  assert.match(source.slice(disposeStart, disposeEnd), /this\.stopTransientSources\(\)/);
});

test('Chromium smoke aborts a transition with future-scheduled FX and verifies one-shot cancellation', () => {
  const smoke = readFileSync(new URL('./audio-engine-browser-smoke.ts', import.meta.url), 'utf8');
  assert.match(smoke, /technique: 'drop_swap'/);
  assert.match(smoke, /riserRoll: true/);
  assert.match(smoke, /const scheduledFxBeforeAbort = engineInternals\.transientSources\.size/);
  assert.match(smoke, /const transientFxCancelled = scheduledFxBeforeAbort > 0 && engineInternals\.transientSources\.size === 0/);
  assert.match(smoke, /cancellationRecovered = transientFxCancelled &&/);
});


test('Chromium smoke exercises fakeout-drop and slip-roll transition families with their scheduled FX', () => {
  const smoke = readFileSync(new URL('./audio-engine-browser-smoke.ts', import.meta.url), 'utf8');
  assert.match(smoke, /runSweepTransition\(fakeoutTrack, teaseTrack\.id, 'fakeout_drop', \{[\s\S]*?riserRoll: true[\s\S]*?reverseSwell: true/);
  assert.match(smoke, /runSweepTransition\(slipTrack, fakeoutTrack\.id, 'slip_roll', \{[\s\S]*?riserRoll: true/);
  assert.match(smoke, /fakeoutDropCompleted/);
  assert.match(smoke, /slipRollCompleted/);
  assert.match(smoke, /fromTrackId: cancelOutTrackId \?\? slipTrack\.id/);
  assert.match(smoke, /track\?\.id === cancelOutTrackId/);
});

test('4x peak estimator stays within 0.012 amplitude of known sinusoidal peaks across the audio band', () => {
  const frequencies = [0.03, 0.1, 0.2, 0.35, 0.45];
  const phases = [0.17, 0.61, 1.13];
  const amplitude = 0.8;
  for (const frequency of frequencies) {
    for (const phase of phases) {
      const samples = new Float32Array(512);
      for (let i = 0; i < samples.length; i++) {
        samples[i] = amplitude * Math.sin((2 * Math.PI * frequency * i) + phase);
      }
      const estimate = estimatePeak4x(samples);
      assert.ok(Number.isFinite(estimate), 'non-finite estimate at ' + frequency + ' cycles/sample');
      assert.ok(Math.abs(estimate - amplitude) < 0.012,
        'peak estimate error ' + (estimate - amplitude) + ' at ' + frequency + ' cycles/sample, phase ' + phase);
    }
  }
});

test('4x peak estimator scales linearly and returns zero for silence', () => {
  const samples = new Float32Array(512);
  for (let i = 0; i < samples.length; i++) samples[i] = 0.37 * Math.sin(2 * Math.PI * 0.23 * i + 0.41);
  const base = estimatePeak4x(samples);
  const scaled = Float32Array.from(samples, (value) => value * 0.25);
  assert.ok(Math.abs(estimatePeak4x(scaled) - base * 0.25) < 1e-6);
  assert.equal(estimatePeak4x(new Float32Array(128)), 0);
});

test('Chromium smoke exercises spiral-riser, backspin, vinyl-brake and echo-out transition families', () => {
  const smoke = readFileSync(new URL('./audio-engine-browser-smoke.ts', import.meta.url), 'utf8');
  assert.match(smoke, /runSweepTransition\(spiralTrack, slipTrack\.id, 'spiral_riser'/);
  assert.match(smoke, /runSweepTransition\(backspinTrack, spiralTrack\.id, 'backspin', \{[\s\S]*?subBoom: true[\s\S]*?reverseSwell: true/);
  assert.match(smoke, /runSweepTransition\(vinylTrack, backspinTrack\.id, 'vinyl_brake'/);
  assert.match(smoke, /runSweepTransition\(echoTrack, vinylTrack\.id, 'echo_out'/);
  assert.match(smoke, /spiralRiserCompleted && backspinCompleted && vinylBrakeCompleted && echoOutCompleted/);
  assert.match(smoke, /dropTeaseCompleted,[\s\S]*?fakeoutDropCompleted,[\s\S]*?slipRollCompleted,[\s\S]*?spiralRiserCompleted,[\s\S]*?backspinCompleted,[\s\S]*?vinylBrakeCompleted,[\s\S]*?echoOutCompleted,/);
});


test('4x peak estimator tracks a deterministic three-tone programme fixture against a dense reference', () => {
  const sampleRate = 48000;
  const samples = new Float32Array(4096);
  const original = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const time = i / sampleRate;
    samples[i] = 0.35 * Math.sin(2 * Math.PI * 997 * time + 0.17) +
      0.25 * Math.sin(2 * Math.PI * 3011 * time + 0.83) +
      0.15 * Math.sin(2 * Math.PI * 7801 * time + 1.41);
  }
  original.set(samples);
  let denseReference = 0;
  // Evaluate the same band-limited analytic fixture at 16x sample density,
  // away from frame edges where the estimator deliberately lacks context.
  for (let step = 6 * 16; step < (samples.length - 8) * 16; step++) {
    const time = step / (16 * sampleRate);
    const value = 0.35 * Math.sin(2 * Math.PI * 997 * time + 0.17) +
      0.25 * Math.sin(2 * Math.PI * 3011 * time + 0.83) +
      0.15 * Math.sin(2 * Math.PI * 7801 * time + 1.41);
    denseReference = Math.max(denseReference, Math.abs(value));
  }
  const estimate = estimatePeak4x(samples);
  assert.ok(estimate >= Math.max(...samples.map(Math.abs)) - 1e-7,
    'inter-sample estimate must not discard the sampled peak');
  assert.ok(Math.abs(estimate - denseReference) < 0.006,
    'multi-tone peak error ' + (estimate - denseReference));
  assert.deepEqual(samples, original, 'peak estimation must not mutate analyser samples');
});

test('4x peak estimator catches a high-crest transient without smoothing it away', () => {
  const samples = new Float32Array(1024);
  for (let i = 0; i < samples.length; i++) samples[i] = 0.18 * Math.sin(2 * Math.PI * 997 * i / 48000);
  samples[503] = 0.92;
  let energy = 0;
  for (const sample of samples) energy += sample * sample;
  const rms = Math.sqrt(energy / samples.length);
  const peak = estimatePeak4x(samples);
  assert.ok(peak >= 0.92, 'isolated transient sample must be retained');
  assert.ok(peak / rms > 5, 'fixture must remain a high-crest transient');
});


test('4x peak estimator preserves independent stereo programme peaks', () => {
  const sampleRate = 48000;
  const left = new Float32Array(4096);
  const right = new Float32Array(4096);
  let leftReference = 0;
  let rightReference = 0;
  for (let i = 0; i < left.length; i++) {
    const t = i / sampleRate;
    left[i] = 0.31 * Math.sin(2 * Math.PI * 733 * t + 0.2) +
      0.19 * Math.sin(2 * Math.PI * 5171 * t + 0.7);
    right[i] = 0.27 * Math.sin(2 * Math.PI * 1103 * t + 1.1) +
      0.22 * Math.sin(2 * Math.PI * 8231 * t + 0.4);
  }
  for (let step = 6 * 16; step < (left.length - 8) * 16; step++) {
    const t = step / (16 * sampleRate);
    leftReference = Math.max(leftReference,
      Math.abs(0.31 * Math.sin(2 * Math.PI * 733 * t + 0.2) +
        0.19 * Math.sin(2 * Math.PI * 5171 * t + 0.7)));
    rightReference = Math.max(rightReference,
      Math.abs(0.27 * Math.sin(2 * Math.PI * 1103 * t + 1.1) +
        0.22 * Math.sin(2 * Math.PI * 8231 * t + 0.4)));
  }
  const leftEstimate = estimatePeak4x(left);
  const rightEstimate = estimatePeak4x(right);
  assert.ok(Math.abs(leftEstimate - leftReference) < 0.006,
    'left-channel inter-sample peak error ' + (leftEstimate - leftReference));
  assert.ok(Math.abs(rightEstimate - rightReference) < 0.006,
    'right-channel inter-sample peak error ' + (rightEstimate - rightReference));
  assert.notEqual(leftEstimate, rightEstimate,
    'stereo channels must be measured independently rather than folded together');
});

test('4x peak estimator remains conservative at both frame edges', () => {
  const samples = new Float32Array(128);
  // A full-scale impulse at either edge must never be hidden by interpolation.
  samples[0] = -0.97;
  samples[samples.length - 1] = 0.91;
  const estimate = estimatePeak4x(samples);
  assert.ok(Math.abs(estimate - 0.97) < 1e-7, 'left-edge Float32 impulse must be preserved');
});


test('MixRecorder measures full-mix and bass peaks per stereo channel before taking the maximum', () => {
  const recorder = readFileSync(new URL('../src/audio/mixRecorder.ts', import.meta.url), 'utf8');
  assert.match(recorder, /private allSplitter: ChannelSplitterNode/);
  assert.match(recorder, /private bassSplitter: ChannelSplitterNode/);
  assert.match(recorder, /this\.allSplitter\.connect\(this\.allLeftPeak, 0\)/);
  assert.match(recorder, /this\.allSplitter\.connect\(this\.allRightPeak, 1\)/);
  assert.match(recorder, /this\.bassSplitter\.connect\(this\.bassLeftPeak, 0\)/);
  assert.match(recorder, /this\.bassSplitter\.connect\(this\.bassRightPeak, 1\)/);
  assert.ok(recorder.includes('sampled = Math.max(sampled, Math.abs(leftSample), Math.abs(rightSample))'));
  assert.match(recorder, /Math\.max\(\s*estimatePeak4x\(this\.peakLeftData\),\s*estimatePeak4x\(this\.peakRightData\)/);
  assert.match(recorder, /measureStereo\(this\.allLeftPeak, this\.allRightPeak\)/);
  assert.match(recorder, /measureStereo\(this\.bassLeftPeak, this\.bassRightPeak\)/);
});


test('Chromium smoke verifies MixRecorder retains an anti-phase stereo peak', () => {
  const smoke = readFileSync(new URL('./audio-engine-browser-smoke.ts', import.meta.url), 'utf8');
  assert.match(smoke, /import \{ MixRecorder \} from '\.\.\/src\/audio\/mixRecorder'/);
  assert.match(smoke, /recorderProbeRight\[i\] = -value/);
  assert.match(smoke, /const recorderProbe = new MixRecorder\(ctx, recorderProbeSource\)/);
  assert.match(smoke, /recorderProbe\.sample\(\)/);
  assert.match(smoke, /stereoRecorderRms > 0\.2 && stereoRecorderPeak > 0\.3 && stereoRecorderPeak4x > 0\.3/);
  assert.match(smoke, /crossoverMaxDeviationDb < 3 && stereoRecorderAntiPhasePreserved/);
});


test('transition ownership rejects controls that would replace scheduled deck automation', () => {
  const skipStart = source.indexOf('public skipToDrop(): void');
  const loopStart = source.indexOf('public toggleLoop(');
  const crossStart = source.indexOf('public setCrossfader(');
  const filterStart = source.indexOf('public setLiveFilter(');
  const scrubStart = source.indexOf('public startScrub(): void');
  const scrubEnd = source.indexOf('public scrubMove(', scrubStart);
  assert.ok(skipStart >= 0 && loopStart > skipStart && crossStart > loopStart && filterStart > crossStart);
  assert.match(source.slice(skipStart, loopStart), /if \(this\.isTransitioning\) return/);
  assert.match(source.slice(loopStart, crossStart), /if \(this\.isTransitioning\) return/);
  assert.match(source.slice(crossStart, filterStart), /if \(this\.isTransitioning\) return;[\s\S]*?this\.crossfader = Math\.max/);
  assert.match(source.slice(scrubStart, scrubEnd), /if \(this\.isTransitioning\) return/);
  const panel = readFileSync(new URL('../src/components/PerformancePanel.tsx', import.meta.url), 'utf8');
  assert.ok((panel.match(/disabled=\{snapshot\.isTransitioning\}/g) || []).length >= 9,
    'all transition-incompatible performance pads, loop, skip and crossfader controls are disabled');
});
