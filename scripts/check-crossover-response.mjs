#!/usr/bin/env node
/**
 * Deterministic crossover invariant check.
 *
 * This verifies the configured Q and the ideal RBJ biquad response for two
 * cascaded Butterworth low-pass/high-pass sections. It is a mathematical
 * regression check, not a measurement of a browser's rendered Web Audio graph.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildLoopRollCycleEnvelope, buildLoopRollSchedule, findActiveLoopRollSource, getLoopRollResumeState, resolveLoopRollAbortDecision, preserveLoopRollOriginalSource } from '../src/audio/loopRollSchedule.js';
import { awaitKeyLockReady, buildKeyLockCacheKey, isKeyLockRenderAborted, isValidKeyLockRenderOutput, resolveKeyLockRenderWindow } from '../src/audio/keyLockSchedule.js';
import { createKeyLockFailure, isKeyLockRetryBlocked } from '../src/audio/keyLockRetry.js';
import { isCurrentWakeLockRequest } from '../src/audio/wakeLockSchedule.js';
import { measureChannelLoudness } from '../src/audio/channelLoudness.js';
import { resolveAudioClockDelayMs, scheduleAudioClockTask } from '../src/audio/audioClockSchedule.js';
import { resolveEchoOutSchedule } from '../src/audio/echoOutSchedule.js';
import { ECHO_DIVISIONS, isEchoDivision, resolveEchoDelaySeconds, resolveEchoFeedback } from '../src/audio/echoDivision.js';
import { LOOP_ROLL_RATES, isLoopRollRate, resolveLoopRollSubdivisionSec } from '../src/audio/loopRollSchedule.js';
import { resolveChopperModulation } from '../src/audio/chopperModulation.js';
import { DJ_LOOP_LENGTHS, formatLoopLength, isSupportedLoopLength, resolveLoopWindow } from '../src/audio/loopLength.js';




assert.equal(resolveAudioClockDelayMs(12, 10), 2000,
  'transition cleanup must wait for the remaining AudioContext-clock duration');
assert.equal(resolveAudioClockDelayMs(12, 12), 0,
  'transition cleanup may run once the audio clock reaches its target');
assert.equal(resolveAudioClockDelayMs(12, 12.1), 0,
  'a late wall-clock callback must not be delayed again after the audio target');
assert.equal(resolveAudioClockDelayMs(12, 11.999, 25), 25,
  'near-target callbacks must use a bounded poll rather than a zero-delay timer');
assert.equal(resolveAudioClockDelayMs(12, 10, 0), 2000,
  'an invalid polling interval must fall back to the safe default');
assert.equal(resolveAudioClockDelayMs(12, Number.NaN), 25,
  'an invalid audio-clock reading must defer cleanup rather than assume completion');

let fakeAudioTime = 4;
let fakeTimerId = 0;
const fakeTimers = new Map();
const scheduledDelays = [];
let completionCount = 0;
scheduleAudioClockTask(5, () => fakeAudioTime, () => { completionCount += 1; },
  (callback, delayMs) => {
    const id = ++fakeTimerId;
    fakeTimers.set(id, callback);
    scheduledDelays.push(delayMs);
    return id;
  }, (id) => fakeTimers.delete(id));
const fireNextFakeTimer = () => {
  const first = fakeTimers.entries().next().value;
  assert.ok(first, 'expected a scheduled audio-clock recheck');
  fakeTimers.delete(first[0]);
  first[1]();
};
fireNextFakeTimer();
assert.equal(completionCount, 0, 'suspended audio clock must not complete the transition');
assert.equal(scheduledDelays.at(-1), 1000, 'suspended clock must defer by the remaining audio duration');
fakeAudioTime = 4.99;
fireNextFakeTimer();
assert.equal(completionCount, 0, 'partially resumed clock before target must still defer');
assert.equal(scheduledDelays.at(-1), 25, 'near-target clock must use minimum polling interval');
fakeAudioTime = 5;
fireNextFakeTimer();
assert.equal(completionCount, 1, 'completion must run once the audio clock reaches target');
assert.equal(fakeTimers.size, 0, 'completed task must leave no pending timer');

let cancelledCompletionCount = 0;
const cancelledTask = scheduleAudioClockTask(9, () => 8, () => { cancelledCompletionCount += 1; },
  (callback) => {
    const id = ++fakeTimerId;
    fakeTimers.set(id, callback);
    return id;
  }, (id) => fakeTimers.delete(id));
cancelledTask.cancel();
assert.equal(fakeTimers.size, 0, 'cancellation must clear the pending timer');
assert.equal(cancelledCompletionCount, 0, 'cancelled task must not complete');
console.log('PASS: audio-clock scheduler suspension, resume, completion and cancellation.');


assert.equal(isCurrentWakeLockRequest(4, 4), true,
  'a wake-lock request from the active playback generation may be retained');
assert.equal(isCurrentWakeLockRequest(3, 4), false,
  'a late wake-lock request from a stopped playback generation must be rejected');
assert.equal(isCurrentWakeLockRequest(Number.NaN, 4), false,
  'invalid wake-lock generations must never be treated as current');
assert.equal(isCurrentWakeLockRequest(4, Number.NaN), false,
  'an invalid current wake-lock generation must reject pending requests');
const wakeLockEngineSource = await readFile(new URL('../src/audio/djAudioEngine.ts', import.meta.url), 'utf8');
assert.match(wakeLockEngineSource, /private wakeLockGeneration = 0/);
assert.match(wakeLockEngineSource, /this\.wakeLockGeneration\+\+/,
  'stopping the playback ticker must invalidate every pending screen-wake-lock request');
assert.match(wakeLockEngineSource, /if \(!isCurrentWakeLockRequest\(requestGeneration, this\.wakeLockGeneration\)\)[\s\S]{0,220}await lock\?\.release\(\)/,
  'a screen lock resolving after stop must be immediately released instead of retained');
console.log('PASS: stale asynchronous screen-wake-lock requests are rejected and released.');

const silent = new Float32Array(1000);
const full = new Float32Array(1000).fill(1);
const stereoBuffer = (channels) => ({
  sampleRate: 1000,
  numberOfChannels: channels.length,
  length: channels[0].length,
  getChannelData: (index) => channels[index],
});
assert.equal(measureChannelLoudness(stereoBuffer([silent, full]), 0, 1), Math.SQRT1_2,
  'transition level matching must include energy from a non-silent right channel');
assert.equal(measureChannelLoudness(stereoBuffer([full, Float32Array.from(full, (v) => -v)]), 0, 1), 1,
  'anti-phase stereo must retain full per-channel energy rather than cancel');
assert.equal(measureChannelLoudness(stereoBuffer([full]), 0, 1), 1,
  'mono transition level matching must retain its original RMS meaning');
assert.equal(measureChannelLoudness(stereoBuffer([full]), 0, 0.25), 0,
  'incomplete half-second windows must not produce a misleading level');
assert.equal(measureChannelLoudness(stereoBuffer([full]), Number.NaN, 1), 0,
  'invalid measurement bounds must safely return zero');
const loudnessEngineSource = await readFile(new URL('../src/audio/djAudioEngine.ts', import.meta.url), 'utf8');
assert.match(loudnessEngineSource, /function loudness\(buffer: AudioBuffer, fromSec: number, toSec: number\): number\s*\{\s*return measureChannelLoudness\(buffer, fromSec, toSec\);/,
  'production transition gain matching must use the channel-aware level estimator');
console.log('PASS: transition level matching measures every channel, including anti-phase stereo.');

const chopper = resolveChopperModulation(0.5);
assert.deepEqual(chopper, {
  frequencyHz: 4,
  offset: 0.52,
  depth: 0.48,
  highGain: 1,
  lowGain: 0.04,
  stepSec: 0.125,
}, '1/16 chopper must derive its gate frequency and gain range from the beat duration');
assert.equal(resolveChopperModulation(0), null, 'chopper must reject an invalid beat duration');
assert.equal(resolveChopperModulation(Number.NaN), null, 'chopper must reject a non-finite beat duration');
assert.equal(resolveChopperModulation(0.5, 0.04, 1), null, 'chopper must reject an inverted gate range');
assert.equal(resolveChopperModulation(0.5, 1.2, 0.04), null, 'chopper must reject a gate level above unity');

assert.deepEqual(DJ_LOOP_LENGTHS.map((option) => option.bars), [0.125, 0.25, 0.5, 1, 2, 4, 8],
  'DJ loop controls must expose half-beat through eight-bar lengths');
assert.equal(formatLoopLength(0.125), '½ beat', 'half-beat loop label must be human-readable');
assert.equal(formatLoopLength(0.25), '1 beat', 'one-beat loop label must be human-readable');
assert.equal(formatLoopLength(0.5), '2 beats', 'two-beat loop label must be human-readable');
assert.equal(isSupportedLoopLength(4), true, 'four-bar loop must be supported');
assert.equal(isSupportedLoopLength(0), false, 'zero-length loop must be rejected');
assert.equal(isSupportedLoopLength(-1), false, 'negative loop length must be rejected');
assert.equal(isSupportedLoopLength(Number.NaN), false, 'non-finite loop length must be rejected');
assert.equal(isSupportedLoopLength(3), false, 'arbitrary unsupported loop length must be rejected');
assert.deepEqual(resolveLoopWindow(10, 100, 120, 1), {
  startSec: 10, endSec: 12, durationSec: 2,
}, 'one-bar loop window must use four beats at the track BPM');
assert.equal(resolveLoopWindow(99, 100, 120, 1), null,
  'loop must be rejected rather than silently truncated at the track end');
assert.equal(resolveLoopWindow(0, 100, 0, 1), null,
  'loop window must reject invalid BPM');
assert.equal(resolveLoopWindow(0, 100, 120, 3), null,
  'loop window must reject unsupported lengths');
for (const option of DJ_LOOP_LENGTHS) {
  const window = resolveLoopWindow(0, 100, 120, option.bars);
  assert.ok(window, `supported loop length ${option.label} must resolve`);
  assert.ok(Math.abs(window.durationSec - option.bars * 2) < 1e-9,
    `loop length ${option.label} must resolve to the expected duration at 120 BPM`);
}
assert.ok(Math.abs(resolveLoopWindow(0, 100, 128, 1).durationSec - 1.875) < 1e-9,
  'one-bar loop must follow non-round track tempos without rounding its duration');
assert.equal(Object.isFrozen(DJ_LOOP_LENGTHS), true,
  'UI and engine loop-length options must not be mutated at runtime');


const loopEngineSource = await readFile(new URL('../src/audio/djAudioEngine.ts', import.meta.url), 'utf8');
assert.match(loopEngineSource, /resolveLoopWindow\(loopStart, active\.buffer\.duration, active\.track\.bpm, bars\)/,
  'engine must reject beat-quantized loops that would be truncated at the end of the track');
assert.match(loopEngineSource, /fitLocalBeat\(active\.buffer, pos, beatSec\)/,
  'manual loops must prefer a locally fitted beat rather than the arbitrary button-press position');
assert.match(loopEngineSource, /gridBeat/,
  'manual loops must fall back to the analysed beat grid when local fitting is unreliable');
assert.match(loopEngineSource, /!isSupportedLoopLength\(bars\)/,
  'engine must reject unsupported loop lengths before restarting playback');
assert.match(loopEngineSource, /Locked \$\{formatLoopLength\(bars\)\} loop/,
  'engine loop banner must report the selected beat/bar length');
const performancePanelSource = await readFile(new URL('../src/components/PerformancePanel.tsx', import.meta.url), 'utf8');
assert.match(performancePanelSource, /DJ_LOOP_LENGTHS\.map/,
  'performance panel must render the shared loop length choices');
assert.match(performancePanelSource, /activeDeck\.isLooping && activeDeck\.loopBars === bars/,
  'performance panel must reflect the actual active deck loop length');

const echoSource = await readFile(new URL('../src/audio/djAudioEngine.ts', import.meta.url), 'utf8');
assert.ok(echoSource.includes('resolveEchoOutSchedule({'),
  'production echo-out transition must use the validated audio-clock schedule');
assert.ok(echoSource.includes('if (echoDelaySec === null || !echoSchedule)'),
  'invalid echo timing must abort and restore the transition rather than leave the engine stuck transitioning');
assert.match(echoSource, /setValueAtTime\(this\.echoFeedback, feedbackHoldUntil\)[\s\S]{0,180}linearRampToValueAtTime\(feedbackEnd, tail\)/,
  'echo feedback must hold for two incoming bars then decay through the bounded eight-beat tail');


assert.deepEqual(ECHO_DIVISIONS.map((option) => option.value), ['1/2', '1/4', '1/8', '1/8D', '1/8T', '1/16'],
  'echo timing controls must expose common musical note divisions');
assert.equal(Object.isFrozen(ECHO_DIVISIONS), true, 'echo timing catalogue must be immutable');
assert.equal(isEchoDivision('1/8D'), true, 'dotted-eighth echo division must be supported');
assert.equal(isEchoDivision('1/3'), false, 'unsupported echo divisions must be rejected');
assert.equal(resolveEchoDelaySeconds(0.5, '1/8D'), 0.375,
  'default dotted-eighth delay must preserve the previous 3/8-second interval at 120 BPM');
assert.equal(resolveEchoDelaySeconds(0.5, '1/4'), 0.5, 'quarter-note division must resolve to one beat');
assert.equal(resolveEchoDelaySeconds(0.5, '1/8T'), 1 / 6, 'triplet division must resolve to one third of a beat');
assert.equal(resolveEchoDelaySeconds(1.5, '1/2'), 3, 'half-note division must remain valid at 40 BPM');
assert.equal(resolveEchoDelaySeconds(2.5, '1/2'), null, 'delay longer than the configured node range must be rejected, not clamped');
assert.equal(resolveEchoDelaySeconds(Number.NaN, '1/8'), null, 'non-finite beat duration must be rejected');
assert.equal(resolveEchoDelaySeconds(0.5, 'unsupported'), null, 'unknown divisions must be rejected');
const echoEngineSource = await readFile(new URL('../src/audio/djAudioEngine.ts', import.meta.url), 'utf8');
assert.match(echoEngineSource, /resolveEchoDelaySeconds\(beat, this\.echoDivision\)/,
  'Echo Freeze must use the selected musical division');
assert.match(echoEngineSource, /resolveEchoDelaySeconds\(newBeat, this\.echoDivision\)/,
  'Echo Out must use the same selected musical division');
assert.match(echoEngineSource, /setTargetAtTime\(delaySec, now, 0\.02\)/,
  'live echo division changes must glide on the audio clock rather than jump');
const echoPanelSource = await readFile(new URL('../src/components/PerformancePanel.tsx', import.meta.url), 'utf8');
assert.match(echoPanelSource, /ECHO_DIVISIONS\.map/,
  'performance panel must expose the shared echo timing catalogue');
assert.match(echoPanelSource, /snapshot\.echoDivision === value/,
  'echo timing selector must reflect the current engine setting');


assert.deepEqual(LOOP_ROLL_RATES.map((option) => option.value), ['1/4', '1/8', '1/16'],
  'slip-roll start-rate control must expose quarter, eighth and sixteenth-note starts');
assert.equal(isLoopRollRate('1/8'), true, 'eighth-note slip-roll start must be supported');
assert.equal(isLoopRollRate('1/32'), false, 'unsupported slip-roll start rates must be rejected');
assert.equal(resolveLoopRollSubdivisionSec(0.5, '1/4'), 0.5,
  'quarter-note start rate must resolve to one beat at 120 BPM');
assert.equal(resolveLoopRollSubdivisionSec(0.5, '1/8'), 0.25,
  'default eighth-note start rate must preserve the current initial slice length');
assert.equal(resolveLoopRollSubdivisionSec(0.5, '1/16'), 0.125,
  'sixteenth-note start rate must resolve to a quarter-beat slice');
assert.equal(resolveLoopRollSubdivisionSec(0, '1/8'), null, 'invalid beat durations must be rejected');
const rollEngineSource = await readFile(new URL('../src/audio/djAudioEngine.ts', import.meta.url), 'utf8');
assert.match(rollEngineSource, /resolveLoopRollSubdivisionSec\(beat, this\.loopRollRate\)/,
  'production slip roll must use the selected start subdivision');
assert.match(rollEngineSource, /firstSliceSec \/ 2[\s\S]{0,100}firstSliceSec \/ 4/,
  'slip roll must accelerate through two successively shorter subdivisions');
const rollPanelSource = await readFile(new URL('../src/components/PerformancePanel.tsx', import.meta.url), 'utf8');
assert.match(rollPanelSource, /LOOP_ROLL_RATES\.map/,
  'performance panel must expose selectable slip-roll start rates');
assert.match(rollPanelSource, /snapshot\.loopRollRate === value/,
  "slip-roll selector must display the engine's selected start rate");


assert.equal(resolveEchoFeedback(0.62), 0.62, 'default Echo Out feedback must preserve the previous 62% value');
assert.equal(resolveEchoFeedback(0.2), 0.2, 'minimum supported Echo Out feedback must be accepted');
assert.equal(resolveEchoFeedback(0.78), 0.78, 'maximum supported Echo Out feedback must be accepted');
assert.equal(resolveEchoFeedback(0.624), 0.62, 'feedback precision must be normalized to one-percent steps within the supported range');
assert.equal(resolveEchoFeedback(0.19), null, 'feedback below the safe range must be rejected');
assert.equal(resolveEchoFeedback(0.79), null, 'feedback above the safe range must be rejected');
assert.equal(resolveEchoFeedback(Number.NaN), null, 'non-finite feedback must be rejected');
const feedbackEngineSource = await readFile(new URL('../src/audio/djAudioEngine.ts', import.meta.url), 'utf8');
assert.match(feedbackEngineSource, /setValueAtTime\(this\.echoFeedback, throwAt\)/,
  'Echo Out must use the user-selected feedback at the throw');
assert.match(feedbackEngineSource, /setValueAtTime\(this\.echoFeedback, feedbackHoldUntil\)/,
  'Echo Out must hold the selected feedback through the configured hold window');
const feedbackPanelSource = await readFile(new URL('../src/components/PerformancePanel.tsx', import.meta.url), 'utf8');
assert.match(feedbackPanelSource, /onEchoFeedbackChange\(value\)/,
  'Echo Out feedback slider must update the engine setting');
assert.match(feedbackPanelSource, /min="20"[\s\S]{0,80}max="78"/,
  'Echo Out feedback UI must expose only the bounded feedback range');

const echo = resolveEchoOutSchedule({
  now: 20, contextNow: 19.5, outgoingBeatSec: 0.5, incomingBeatSec: 0.48,
});
assert.deepEqual(echo, {
  throwAt: 19.5,
  tailEnd: 23.84,
  feedbackStart: 0.62,
  feedbackHoldUntil: 20.96,
  feedbackEnd: 0.05,
  sendPeak: 1.3,
  sendPeakAt: 19.52,
  sendEnd: 20.24,
}, 'echo-out must hold bounded feedback for two incoming bars and fade it over an eight-beat tail');
assert.equal(resolveEchoOutSchedule({
  now: 20, contextNow: 19.5, outgoingBeatSec: 0, incomingBeatSec: 0.48,
}), null, 'zero outgoing beat duration must reject echo-out scheduling');
assert.equal(resolveEchoOutSchedule({
  now: Number.NaN, contextNow: 19.5, outgoingBeatSec: 0.5, incomingBeatSec: 0.48,
}), null, 'non-finite audio-clock values must reject echo-out scheduling');
assert.equal(resolveEchoOutSchedule({
  now: 20, contextNow: 19.5, outgoingBeatSec: 0.5, incomingBeatSec: Number.POSITIVE_INFINITY,
}), null, 'non-finite incoming tempo must reject echo-out scheduling');
console.log('PASS: echo-out feedback/send automation uses a finite, bounded, beat-relative schedule.');
const browserAudioVerification = await readFile(new URL('./verification/run-crossover-browser.mjs', import.meta.url), 'utf8');
assert.match(browserAudioVerification, /buildMasterPeakGuardCurve\(\)/,
  'browser master stress render must use the same transfer curve as production');
assert.match(browserAudioVerification, /MASTER_OUTPUT_CONFIG/,
  'browser master stress render must use the same compressor/headroom settings as production');
assert.match(browserAudioVerification, /const echoTailSchedule = resolveEchoOutSchedule\(/,
  'browser verification must render the same validated echo-out schedule used by production');
assert.match(browserAudioVerification, /new OfflineAudioContext\(1, Math\.ceil\(sampleRate \* durationSec\), sampleRate\)/,
  'echo-out regression must use a real browser OfflineAudioContext render');
assert.match(browserAudioVerification, /echoTail\.lateTail\.rms < echoTail\.earlyTail\.rms/,
  'echo-out regression must verify that the rendered feedback tail decays');
assert.match(browserAudioVerification, /finalTail: measure\(4\.1, schedule\.tailEnd\)/,
  'echo-out regression must measure a non-empty final tail window');
assert.match(browserAudioVerification, /echoTail\.finalTail\.rms > 1e-8/,
  'echo-out regression must reject a zero-length or silent final-tail measurement');
assert.match(browserAudioVerification, /createIIRFilter\([\s\S]{0,300}1\.53512485958697[\s\S]{0,500}1\.99004745483398/,
  'integrated transition verification must include both BS.1770 K-weighting stages');
assert.match(browserAudioVerification, /beforeLkfs: loudnessWindow\(0\.3, 0\.7\)[\s\S]{0,120}transitionLkfs: loudnessWindow\(1\.05, 1\.45\)[\s\S]{0,120}afterLkfs: loudnessWindow\(1\.5, 1\.9\)/,
  'transition loudness must compare three full 400 ms windows');
assert.match(browserAudioVerification, /Math\.abs\(integratedTransitionSafety\.transitionLkfs - integratedTransitionSafety\.beforeLkfs\) <= 3/,
  'bass-swap K-weighted loudness must stay within the ±3 LU acceptance band');


assert.equal(isKeyLockRenderAborted({ aborted: true }), true, 'cancelled key-lock owner must be detected');
assert.equal(isKeyLockRenderAborted({ aborted: false }), false, 'active key-lock owner must remain valid');
assert.equal(isKeyLockRenderAborted(null), false, 'missing signal preserves direct-call behaviour');

const keyLockSource = await readFile(new URL('../src/audio/keyLock.ts', import.meta.url), 'utf8');
assert.ok(keyLockSource.includes('resolveKeyLockRenderWindow('),
  'production key-lock renderer must validate and bound its offline render window');
assert.match(keyLockSource, /throwIfAborted\(signal\);[\s\S]{0,260}offline\.startRendering\(\)[\s\S]{0,260}throwIfAborted\(signal\)/, 'stale offline output must be discarded after render');
assert.match(keyLockSource, /throwIfAborted\(signal\);[\s\S]{0,180}const out = ctx\.createBuffer/, 'cancelled job must not allocate full-track output copy');
assert.ok(keyLockSource.includes('isValidKeyLockRenderOutput(shifted, channels, length, sr)'),
  'production key-lock renderer must reject malformed or non-finite offline output before copying it');
assert.match(keyLockSource, /finally \{[\s\S]{0,900}stretchWithBufferRelease\.dropBuffers\?\.\(\)[\s\S]{0,300}stretch\.disconnect\(\)/,
  'key-lock renderer must release Signalsmith input buffers and disconnect its worklet after success or failure');

const validKeyLockOutput = {
  numberOfChannels: 2,
  length: 4,
  sampleRate: 48000,
  getChannelData: (channel) => channel === 0
    ? new Float32Array([0, 0.25, -0.25, 0])
    : new Float32Array([0, 0.1, -0.1, 0]),
};
assert.equal(isValidKeyLockRenderOutput(validKeyLockOutput, 2, 4, 48000), true,
  'stereo finite output with the expected sample format must be accepted');
assert.equal(isValidKeyLockRenderOutput(validKeyLockOutput, 1, 4, 48000), false,
  'key-lock output with the wrong channel count must be rejected');
assert.equal(isValidKeyLockRenderOutput(validKeyLockOutput, 2, 5, 48000), false,
  'key-lock output with the wrong rendered length must be rejected');
assert.equal(isValidKeyLockRenderOutput(validKeyLockOutput, 2, 4, 44100), false,
  'key-lock output with a mismatched sample rate must be rejected');
assert.equal(isValidKeyLockRenderOutput({
  ...validKeyLockOutput,
  getChannelData: (channel) => channel === 0
    ? new Float32Array([0, 0.25, Number.NaN, 0])
    : new Float32Array([0, 0.1, -0.1, 0]),
}, 2, 4, 48000), false, 'non-finite stretcher samples must be rejected');
assert.equal(isValidKeyLockRenderOutput({
  ...validKeyLockOutput,
  getChannelData: () => { throw new Error('detached channel'); },
}, 2, 4, 48000), false, 'unreadable stretcher channels must be rejected');

const keyWindow = resolveKeyLockRenderWindow({
  entrySec: 12, rate: 1.06, holdSec: 8, glideSec: 16,
  durationSec: 180, sampleRate: 48000,
});
assert.ok(keyWindow, 'valid key-lock render span must produce a bounded window');
assert.equal(keyWindow.firstSample, Math.floor(keyWindow.fromSec * 48000));
assert.equal(keyWindow.firstSample, Math.round(keyWindow.fromSec * 48000),
  'key-lock render origin must be exactly aligned to its decoded-buffer sample index');
assert.equal(keyWindow.lengthSamples,
  Math.ceil(keyWindow.toSec * 48000) - keyWindow.firstSample,
  'key-lock render length must include every sample up to the clamped end boundary');
const fractionalKeyWindow = resolveKeyLockRenderWindow({
  entrySec: 12.00001, rate: 1.06, holdSec: 8, glideSec: 16,
  durationSec: 180, sampleRate: 48000,
});
assert.ok(fractionalKeyWindow, 'fractional-sample key-lock entry must remain renderable');
assert.equal(fractionalKeyWindow.fromSec * 48000, fractionalKeyWindow.firstSample,
  'fractional entry must snap the render origin down to the exact sample clock');
assert.equal(fractionalKeyWindow.lengthSamples,
  Math.ceil(fractionalKeyWindow.toSec * 48000) - fractionalKeyWindow.firstSample,
  'fractional entry must not shorten the render by the discarded sub-sample offset');
assert.ok(keyWindow.fromSec >= 0 && keyWindow.toSec <= 180 && keyWindow.lengthSamples > 48000,
  'key-lock window must stay inside the decoded buffer and exceed the minimum render length');
assert.equal(resolveKeyLockRenderWindow({
  entrySec: 181, rate: 1.06, holdSec: 8, glideSec: 16,
  durationSec: 180, sampleRate: 48000,
}), null, 'key-lock entry beyond the decoded buffer must be rejected');
assert.equal(resolveKeyLockRenderWindow({
  entrySec: 12, rate: 0, holdSec: 8, glideSec: 16,
  durationSec: 180, sampleRate: 48000,
}), null, 'zero playback rate must be rejected before offline rendering');
assert.equal(resolveKeyLockRenderWindow({
  entrySec: 12, rate: 1.06, holdSec: -1, glideSec: 16,
  durationSec: 180, sampleRate: 48000,
}), null, 'negative hold duration must be rejected');
assert.equal(resolveKeyLockRenderWindow({
  entrySec: 12, rate: 1.06, holdSec: 8, glideSec: Number.NaN,
  durationSec: 180, sampleRate: 48000,
}), null, 'non-finite glide duration must be rejected');
assert.equal(resolveKeyLockRenderWindow({
  entrySec: 12, rate: 1.06, holdSec: 0, glideSec: 0,
  durationSec: 180, sampleRate: 48000,
}), null, 'too-short key-lock window must safely use the original buffer');
assert.equal(resolveKeyLockRenderWindow({
  entrySec: 178, rate: 1.06, holdSec: 10, glideSec: 20,
  durationSec: 180, sampleRate: 48000,
})?.toSec, 180, 'key-lock hold and glide must clamp at the decoded buffer end');
assert.equal(resolveKeyLockRenderWindow({
  entrySec: Number.NaN, rate: 1.06, holdSec: 8, glideSec: 16,
  durationSec: 180, sampleRate: 48000,
}), null, 'non-finite entry must be rejected');
assert.equal(resolveKeyLockRenderWindow({
  entrySec: 12, rate: 1.06, holdSec: 8, glideSec: 16,
  durationSec: 180, sampleRate: -48000,
}), null, 'invalid sample rate must be rejected');

console.log('PASS: key-lock render windows reject invalid spans and remain inside decoded-buffer bounds.');

const retryFailure = createKeyLockFailure('key-a', 'track-a', 1000, 5000);
assert.deepEqual(retryFailure, { key: 'key-a', trackId: 'track-a', retryAt: 6000 },
  'key-lock failure must create a deterministic five-second retry cooldown');
assert.equal(isKeyLockRetryBlocked(retryFailure, 'key-a', 5999), true,
  'the same failed key-lock identity must be blocked during its cooldown');
assert.equal(isKeyLockRetryBlocked(retryFailure, 'key-a', 6000), false,
  'the same key-lock identity must become retryable when the cooldown expires');
assert.equal(isKeyLockRetryBlocked(retryFailure, 'key-b', 2000), false,
  'a different key-lock identity must not inherit another request failure');
assert.equal(createKeyLockFailure('', 'track-a', 1000), null,
  'invalid key-lock failure identities must not create retry blocks');

const keyLockIdentity = {
  incomingTrackId: 'incoming',
  outgoingTrackId: 'outgoing',
  rate: 1.06,
  entrySec: 12.25,
  bars: 4,
  outgoingBpm: 124,
  holdSec: 7.84,
  glideSec: 15.48,
  sampleRate: 48000,
  bufferLength: 8640000,
};
const prewarmKey = buildKeyLockCacheKey(keyLockIdentity);
const transitionKey = buildKeyLockCacheKey({ ...keyLockIdentity });
assert.ok(prewarmKey, 'valid prewarm key-lock inputs must produce a cache identity');
assert.equal(prewarmKey, transitionKey,
  'prewarm and execution must share one canonical identity for the same render inputs');
assert.notEqual(prewarmKey, buildKeyLockCacheKey({ ...keyLockIdentity, outgoingTrackId: 'different' }),
  'outgoing track identity must invalidate a key-lock render');
assert.notEqual(prewarmKey, buildKeyLockCacheKey({ ...keyLockIdentity, outgoingBpm: 125 }),
  'outgoing tempo must invalidate a key-lock render');
assert.notEqual(prewarmKey, buildKeyLockCacheKey({ ...keyLockIdentity, entrySec: 12.3 }),
  'entry position must invalidate a key-lock render');
assert.notEqual(prewarmKey, buildKeyLockCacheKey({ ...keyLockIdentity, sampleRate: 44100 }),
  'decoded-buffer sample rate must invalidate a key-lock render');
assert.equal(buildKeyLockCacheKey({ ...keyLockIdentity, rate: 0 }), null,
  'invalid rate must not create a reusable key-lock identity');
assert.equal(await awaitKeyLockReady(Promise.resolve('ready'), 50), 'ready',
  'a completed key-lock render must be accepted before the readiness deadline');
await assert.rejects(
  awaitKeyLockReady(new Promise(() => {}), 10),
  /Key-lock render timed out/,
  'a stalled key-lock render must time out rather than blocking a transition forever'
);

assert.equal(buildKeyLockCacheKey({ ...keyLockIdentity, bufferLength: Number.NaN }), null,
  'non-finite buffer length must not create a reusable key-lock identity');


const source = await readFile(new URL('../src/audio/djAudioEngine.ts', import.meta.url), 'utf8');
const masterOutputSource = await readFile(new URL('../src/audio/masterOutput.js', import.meta.url), 'utf8');
const audioClockEngineSource = await readFile(new URL('../src/audio/djAudioEngine.ts', import.meta.url), 'utf8');
assert.match(audioClockEngineSource, /scheduleAudioClockTask\(\s*finishAtCtx,\s*\(\) => ctx\.currentTime/,
  'production transition must use the tested AudioContext-clock scheduler');

assert.ok(source.includes('gain.connect(crossfaderGain)') &&
  source.includes('crossfaderGain.connect(chopperGate)') &&
  source.includes('chopperGate.connect(this.liveFilter!)'),
  'programme gain, independent crossfader gain and chopper gate must be separate serial stages');
const crossfaderMethod = source.slice(source.indexOf('public setCrossfader('), source.indexOf('public setLiveFilter('));
assert.ok(crossfaderMethod.includes('this.setCrossfaderStage(gA, gB, now)') &&
  !crossfaderMethod.includes('nodes.gain.gain'),
  'manual crossfader must automate only the dedicated crossfader stage');
assert.match(source, /resolveChopperModulation\(beat\)/,
  'chopper tempo must be resolved from the active deck beat duration');
assert.match(source, /oscillator\.type = 'square'/,
  'chopper must use an audio-clock oscillator rather than wall-clock interval toggles');
assert.ok(!source.includes('this.chopperTimer'),
  'chopper must not use a wall-clock interval to schedule audible gate changes');
assert.match(source, /depth\.gain\.linearRampToValueAtTime\(0, releaseEnd\)/,
  'chopper release must ramp modulation depth to zero rather than disconnect abruptly');
assert.match(source, /offset\.offset\.linearRampToValueAtTime\(1, releaseEnd\)/,
  'chopper release must ramp its offset to unity over the same short envelope');
assert.match(source, /this\.stopChopper\(\);[\s\S]{0,120}this\.isTransitioning = true/,
  'starting a transition must release the active chopper modulator');
const chopperDisposeStart = source.indexOf('public dispose(): void');
const chopperDisposeEnd = source.indexOf('\n  }', chopperDisposeStart);
assert.ok(chopperDisposeStart >= 0 && chopperDisposeEnd > chopperDisposeStart &&
  source.slice(chopperDisposeStart, chopperDisposeEnd).includes('this.stopChopper(true);'),
  'engine disposal must synchronously stop and disconnect chopper modulation before closing its AudioContext');


assert.match(source, /isKeyLockRetryBlocked\(this\.keyLockFailure, key, Date\.now\(\)\)/,
  'key-lock prewarm must suppress repeated retries for the same failed render identity');
assert.match(source, /keyLockFailure = createKeyLockFailure\(key, track\.id, Date\.now\(\)\)/,
  'failed key-lock prewarm must establish a bounded retry cooldown');
assert.match(source, /keyLockFailure = createKeyLockFailure\(key, toTrack\.id, Date\.now\(\)\)/,
  'failed or timed-out transition key-lock render must establish a bounded retry cooldown');
assert.match(source, /if \(this\.keyLockFailure\?\.trackId === trackId\) this\.keyLockFailure = null/,
  'removing a track must clear its key-lock retry failure');
const prewarmStart = source.indexOf('private prepareKeyLock(');
const prewarmEnd = source.indexOf('public removeTrackCache(', prewarmStart);
assert.ok(prewarmStart >= 0 && prewarmEnd > prewarmStart, 'key-lock prewarm method must exist');
const prewarmBlock = source.slice(prewarmStart, prewarmEnd);
const noPitchLockStart = prewarmBlock.indexOf("if (Math.abs(12 * Math.log2(rate || 1)) < 0.3)");
const noPitchLockEnd = prewarmBlock.indexOf("return;", noPitchLockStart);
assert.ok(noPitchLockStart >= 0 && noPitchLockEnd > noPitchLockStart &&
  prewarmBlock.slice(noPitchLockStart, noPitchLockEnd).includes("this.clearKeyLockJob();"),
  'a prewarm plan below the pitch-correction threshold must release the previously cached full-track copy');
const invalidKeyStart = prewarmBlock.indexOf("if (!key)");
const invalidKeyEnd = prewarmBlock.indexOf("return;", invalidKeyStart);
assert.ok(invalidKeyStart >= 0 && invalidKeyEnd > invalidKeyStart &&
  prewarmBlock.slice(invalidKeyStart, invalidKeyEnd).includes("this.clearKeyLockJob();"),
  'an invalid replacement prewarm identity must not retain a stale key-lock copy');
assert.match(source, /private clearKeyLockJob\(\): void[\s\S]{0,180}this\.keyLocked\?\.controller\.abort\(\)/, 'cache invalidation must abort the render owner');
assert.match(source, /keyLockedCopy\(ctx, inBuf, \{[\s\S]{0,180}job\.controller\.signal\)/, 'transition render must receive owner signal');
assert.match(source, /keyLockedCopy\(this\.ensureContext\(\), buffer, \{[\s\S]{0,180}job\.controller\.signal\)/, 'prewarm render must receive owner signal');
assert.match(source, /awaitKeyLockReady\(job\.promise, KEY_LOCK_READY_TIMEOUT_MS\)/,
  'transition readiness must have a bounded key-lock wait');
const keyLockReadinessStart = source.indexOf('if (needsKeyLock && key && job?.key === key && job.promise && !job.buffer)');
const keyLockReadinessEnd = source.indexOf('const lockedBuf', keyLockReadinessStart);
assert.ok(keyLockReadinessStart >= 0 && keyLockReadinessEnd > keyLockReadinessStart,
  'key-lock readiness block must exist');
const keyLockReadinessBlock = source.slice(keyLockReadinessStart, keyLockReadinessEnd);
assert.ok(keyLockReadinessBlock.includes('this.abortTransition();') && keyLockReadinessBlock.includes('return;'),
  'a stale key-lock identity must abort rather than leave the transition stuck');

const transitionKeyLockStart = source.indexOf('const needsKeyLock = overlaps &&');
const transitionKeyLockEnd = source.indexOf('let keyLockFailed = false;', transitionKeyLockStart);
assert.ok(transitionKeyLockStart >= 0 && transitionKeyLockEnd > transitionKeyLockStart,
  'transition key-lock decision block must exist');
assert.match(source.slice(transitionKeyLockStart, transitionKeyLockEnd), /if \(!needsKeyLock\) \{[\s\S]{0,220}this\.clearKeyLockJob\(\);\s*job = null;/,
  'a transition that does not require key-lock must release an unrelated prewarmed full-track copy');

assert.ok(source.includes("this.clearKeyLockJob();\n          this.keyLockFailure = createKeyLockFailure(key, track.id") &&
  source.includes("this.clearKeyLockJob();\n            this.keyLockFailure = createKeyLockFailure(key, toTrack.id"),
  'failed prewarm and transition jobs must clear their own cache entry so a later attempt can retry');
assert.ok((source.match(/if \(this\.keyLocked === job\) \{[\s\S]{0,120}job!?\.buffer = copy;/g) ?? []).length >= 2,
  'prewarm and transition completions must populate only the still-current key-lock cache entry');
assert.match(source, /trackId: track\.id/,
  'prewarm key-lock jobs must retain the incoming track identity for invalidation');
assert.match(source, /trackId: toTrack\.id/,
  'transition key-lock jobs must retain the incoming track identity for invalidation');
const removeCacheStart = source.indexOf('public removeTrackCache(');
const removeCacheEnd = source.indexOf('private startDeckPlayback(', removeCacheStart);
assert.ok(removeCacheStart >= 0 && removeCacheEnd > removeCacheStart, 'track-cache removal method must exist');
const removeCacheBlock = source.slice(removeCacheStart, removeCacheEnd);
assert.ok(removeCacheBlock.includes('if (this.keyLocked?.trackId === trackId) this.clearKeyLockJob();') &&
  removeCacheBlock.includes('this.transitionIncomingTrackId === trackId') &&
  removeCacheBlock.includes('this.abortTransition();'),
  'removing an incoming track must invalidate its key-lock cache entry and abort preparation or an active transition regardless of key-lock use');
assert.match(source, /this\.generation \+= 1;[\s\S]{0,160}this\.clearKeyLockJob\(\);/,
  'disposing the engine must invalidate pending key-lock work and transition continuations');
const keyLockCacheAbortStart = source.indexOf('private abortTransition(): void');
const keyLockCacheAbortEnd = source.indexOf('private stopLoopSources(): void', keyLockCacheAbortStart);
assert.ok(keyLockCacheAbortStart >= 0 && keyLockCacheAbortEnd > keyLockCacheAbortStart, 'transition abort method must exist');
const abortBlock = source.slice(keyLockCacheAbortStart, keyLockCacheAbortEnd);
assert.ok(abortBlock.includes('this.stopTransientSources();') &&
  abortBlock.includes('this.transitionIncomingTrackId = null;') &&
  abortBlock.includes('this.startDeckPlayback(deck, buffer, track, offset, rate, false);'),
  'transition abort must cancel one-shot FX, clear incoming ownership and recreate the outgoing source at its playhead');
const seekStart = source.indexOf('public seekActiveDeck(');
const seekEnd = source.indexOf('public skipToDrop(', seekStart);
assert.ok(seekStart >= 0 && seekEnd > seekStart &&
  source.slice(seekStart, seekEnd).includes('this.stopTransientSources();'),
  'seek must stop one-shot FX from the previous playhead');
assert.match(source.slice(keyLockCacheAbortStart, keyLockCacheAbortEnd), /this\.generation\+\+;[\s\S]{0,180}this\.preparing = false;[\s\S]{0,180}this\.clearKeyLockJob\(\);/,
  'aborting a transition must invalidate and release its prewarm/cache reference');
assert.match(source, /this\.stopDeckSource\(outDeck\);\s*\/\/ The scheduled source now owns the AudioBuffer reference; the engine cache must not pin a second full-track copy\.\s*if \(job && this\.keyLocked === job\) this\.clearKeyLockJob\(\);/,
  'normal transition completion must release only its own completed key-lock cache entry');
assert.ok(keyLockReadinessBlock.includes('if (!keyLockFailed && this.keyLocked !== job) {') &&
  keyLockReadinessBlock.includes('this.abortTransition();'),
  'an invalidated successful render must abort rather than be used by a transition');
assert.ok(keyLockReadinessBlock.includes('keyLockFailed = true;') &&
  keyLockReadinessBlock.includes('Key lock unavailable — transition will use pitch-shifted playback'),
  'a genuine render failure or timeout must retain the explicit pitch-shift fallback path');



assert.match(source, /const FLAT_Q = 20 \* Math\.log10\(Math\.SQRT1_2\);/, 'lowpass/highpass Q must be Butterworth magnitude expressed in Web Audio dB units');
assert.ok(Math.abs(20 * Math.log10(Math.SQRT1_2) + 3.01029995664) < 1e-9, 'Butterworth Web Audio Q must be approximately -3.0103 dB');

const deckGraphStart = source.indexOf('private createDeckState(id:');
const deckGraphEnd = source.indexOf('private ', deckGraphStart + 20);
assert.ok(deckGraphStart >= 0 && deckGraphEnd > deckGraphStart, 'production deck graph builder must exist');
const deckGraphBlock = source.slice(deckGraphStart, deckGraphEnd);
assert.match(deckGraphBlock, /low\.connect\(body\);\s*body\.connect\(body2\);\s*body2\.connect\(mid\)/,
  'production high branch must retain both cascaded high-pass sections');
assert.match(deckGraphBlock, /crossover\.connect\(bassLp\);\s*bassLp\.connect\(bass\)/,
  'production bass branch must retain both cascaded low-pass sections');
assert.match(deckGraphBlock, /lowCut\.connect\(body\.frequency\);\s*lowCut\.connect\(body2\.frequency\)/,
  'both high-pass sections must share the production crossover frequency');

assert.match(deckGraphBlock, /filter\.connect\(sweepDryGain\);\s*filter\.connect\(sweepHighpass\);\s*sweepHighpass\.connect\(sweepHighGain\);\s*filter\.connect\(sweepLowpass\);\s*sweepLowpass\.connect\(sweepLowGain\);/,
  'production sweep must retain separate dry, high-pass and low-pass branches');
assert.match(deckGraphBlock, /sweepDryGain\.connect\(gain\);\s*sweepHighGain\.connect\(gain\);\s*sweepLowGain\.connect\(gain\);/,
  'all production sweep branches must converge at the deck gain');
const sweepStart = source.indexOf('const sweep = (deck: ActiveDeckState, type: BiquadFilterType');
const sweepEnd = source.indexOf('/** Loops a stretch of a song from one moment to another */', sweepStart);
assert.ok(sweepStart >= 0 && sweepEnd > sweepStart, 'production sweep automation helper must exist');
const sweepBlock = source.slice(sweepStart, sweepEnd);
assert.ok(sweepBlock.includes('branch.frequency.exponentialRampToValueAtTime(to, end)') &&
  sweepBlock.includes('deck.nodes.sweepDryGain.gain.linearRampToValueAtTime(0, start + 0.01)') &&
  sweepBlock.includes('selected.linearRampToValueAtTime(1, start + 0.01)'),
  'production sweep must automate filter frequency and crossfade dry/filtered branches over 10 ms');

const bassSwapStart = source.indexOf("} else if (tech === 'bass_swap' || tech === 'filter_blend') {");
const bassSwapEnd = source.indexOf('// Blends get their impact on the bar where the bass changes over', bassSwapStart);
assert.ok(bassSwapStart >= 0 && bassSwapEnd > bassSwapStart, 'production bass-swap transition block must exist');
const bassSwapBlock = source.slice(bassSwapStart, bassSwapEnd);
assert.ok(bassSwapBlock.includes('inDeck.nodes.bass.gain.setValueAtTime(0.005, now)') &&
  bassSwapBlock.includes('inDeck.nodes.bass.gain.linearRampToValueAtTime(1, swap)') &&
  bassSwapBlock.includes('outDeck.nodes.bass.gain.setValueAtTime(1, now)') &&
  bassSwapBlock.includes('outDeck.nodes.bass.gain.linearRampToValueAtTime(0.005, swap)'),
  'production bass swap must use complementary outgoing/incoming bass gain ramps');
assert.ok(bassSwapBlock.includes('const x = beatSec * 0.5;') &&
  bassSwapBlock.includes('inDeck.nodes.lowCut.offset.exponentialRampToValueAtTime(BASS_HZ, swap)'),
  'production bass swap must time the crossover handoff and incoming kick release on the scheduled beat');
const deckSourceStart = source.indexOf('private startDeckPlayback(');
const deckSourceEnd = source.indexOf('private startLoopTicker()', deckSourceStart);
assert.ok(deckSourceStart >= 0 && deckSourceEnd > deckSourceStart, 'production deck source starter must exist');
const deckSourceBlock = source.slice(deckSourceStart, deckSourceEnd);

const masterStart = source.indexOf('const compressor = ctx.createDynamicsCompressor();');
const masterEnd = source.indexOf('const masterGain = ctx.createGain();', masterStart);
assert.ok(masterStart >= 0 && masterEnd > masterStart, 'production master compressor graph must exist');
const masterBlock = source.slice(masterStart, masterEnd);
assert.match(masterBlock, /MASTER_OUTPUT_CONFIG\.compressorThresholdDb/, 'production master compressor threshold must use shared settings');
assert.match(masterBlock, /MASTER_OUTPUT_CONFIG\.compressorKneeDb/, 'production master compressor knee must use shared settings');
assert.match(masterBlock, /MASTER_OUTPUT_CONFIG\.compressorRatio/, 'production master compressor ratio must use shared settings');
assert.match(masterBlock, /MASTER_OUTPUT_CONFIG\.compressorAttackSec/, 'production master compressor attack must use shared settings');
assert.match(masterBlock, /MASTER_OUTPUT_CONFIG\.compressorReleaseSec/, 'production master compressor release must use shared settings');
const peakGuardStart = source.indexOf('const peakGuard = ctx.createWaveShaper();', masterStart);
const peakGuardEnd = source.indexOf('const masterGain = ctx.createGain();', peakGuardStart);
assert.ok(peakGuardStart >= 0 && peakGuardEnd > peakGuardStart, 'production oversampled peak guard must exist');
const peakGuardBlock = source.slice(peakGuardStart, peakGuardEnd);
assert.match(peakGuardBlock, /MASTER_OUTPUT_CONFIG\.peakGuardOversample/, 'production peak guard must use shared oversampling settings');
assert.match(peakGuardBlock, /buildMasterPeakGuardCurve\(\)/, 'production master must use the shared peak-guard transfer curve');
assert.match(masterOutputSource, /peakGuardKneeStart: 0\.72/,'shared peak guard must use the conservative soft-knee start');
assert.match(masterOutputSource, /peakGuardCeiling: 0\.86/,'shared peak guard must use the conservative curve ceiling');
assert.match(masterOutputSource, /headroomGain: 0\.75/, 'shared master headroom must remain 0.75');
assert.match(masterOutputSource, /compressorThresholdDb: -4/, 'shared compressor threshold must remain -4 dB');
assert.match(masterOutputSource, /compressorKneeDb: 4/, 'shared compressor knee must remain 4 dB');
assert.match(masterOutputSource, /compressorRatio: 12/, 'shared compressor ratio must remain 12:1');
assert.match(masterOutputSource, /compressorAttackSec: 0\.003/, 'shared compressor attack must remain 3 ms');
assert.match(masterOutputSource, /compressorReleaseSec: 0\.25/, 'shared compressor release must remain 250 ms');
assert.match(masterOutputSource, /peakGuardOversample: '4x'/, 'shared peak guard must remain 4x oversampled');
assert.match(masterOutputSource, /peakGuardKneeStart: 0\.72/, 'shared peak guard must begin its knee at 0.72');
assert.match(masterOutputSource, /peakGuardCeiling: 0\.86/, 'shared peak guard must use the conservative 0.86 curve ceiling');

const fxStart = source.indexOf('// Shared tempo-synced Delay FX bus');
const fxEnd = source.indexOf('// Leave headroom', fxStart);
assert.ok(fxStart >= 0 && fxEnd > fxStart, 'production delay and reverb buses must exist');
const fxBlock = source.slice(fxStart, fxEnd);
assert.match(fxBlock, /delayNode\.connect\(delayFilter\);\s*delayFilter\.connect\(delayFeedback\);\s*delayFeedback\.connect\(delayNode\);\s*delayFilter\.connect\(liveFilter\);/,
  'production delay feedback must return through the filtered master bus');
assert.match(fxBlock, /reverbNode\.connect\(reverbHp\);\s*reverbHp\.connect\(reverbWet\);\s*reverbWet\.connect\(liveFilter\);/,
  'production reverb tail must return through the master bus');
const sendStart = source.indexOf('// Post-filter FX sends so echo/reverb tails persist cleanly when deck gain cuts!');
const sendEnd = source.indexOf('return {', sendStart);
assert.ok(sendStart >= 0 && sendEnd > sendStart, 'production deck FX send routing must exist');
const sendBlock = source.slice(sendStart, sendEnd);
assert.ok(sendBlock.includes('filter.connect(delaySend);') && sendBlock.includes('delaySend.connect(this.delayNode!);') &&
  sendBlock.includes('filter.connect(reverbSend);') && sendBlock.includes('reverbSend.connect(this.reverbNode!);'),
  'production deck must feed both delay and reverb send buses');
const masterRouteStart = source.indexOf('liveFilter.connect(headroom);', peakGuardEnd);
const masterRouteEnd = source.indexOf('masterGain.connect(ctx.destination);', masterRouteStart);
assert.ok(masterRouteStart >= 0 && masterRouteEnd > masterRouteStart, 'production master output route must exist');
const masterRoute = source.slice(masterRouteStart, masterRouteEnd);
assert.match(masterRoute, /liveFilter\.connect\(headroom\);\s*headroom\.connect\(compressor\);\s*compressor\.connect\(peakGuard\);\s*peakGuard\.connect\(masterGain\);/,
  'production master route must preserve headroom, compression, peak guard and output ordering');
assert.ok(deckSourceBlock.includes('src.connect(deck.nodes.low);') &&
  deckSourceBlock.includes('src.connect(deck.nodes.crossover);'),
  'the production source must feed both the high and bass crossover branches from one playhead');


const loopStart = source.indexOf('const loopPlay = (');
const loopEnd = source.indexOf('this.loopSources.push(managed);', loopStart);
assert.ok(loopStart >= 0 && loopEnd > loopStart, 'loopPlay helper must exist');
const loopBlock = source.slice(loopStart, loopEnd);
assert.ok(loopBlock.includes('gainNode.connect(deck.nodes.low)'), 'loop sources must feed the full-band deck path through the envelope');
assert.ok(loopBlock.includes('gainNode.connect(deck.nodes.crossover)'), 'loop sources must feed the bass crossover path through the envelope');
assert.ok(loopBlock.includes('buildLoopRollCycleEnvelope({'),
  'each loop cycle must derive its pre-rolled one-shot timing and gain curves from the shared helper');
assert.ok(loopBlock.includes('src.start(sourceStart, sourceOffset, sourceDurationSec)') &&
  loopBlock.includes('src.stop(cycleEnd)'),
  'pre-rolled one-shot sources must remain bounded by the nominal cycle end');
assert.ok(loopBlock.includes('Float32Array.from(handoffFadeInCurve)') &&
  loopBlock.includes('Float32Array.from(fadeInCurve)') &&
  loopBlock.includes('Float32Array.from(fadeOutCurve)'),
  'production loop sources must apply the shared helper fade-in and fade-out curves');
assert.ok(loopBlock.includes('gainNode.gain.setValueCurveAtTime(') &&
  loopBlock.includes('fadeInDuration') && loopBlock.includes('fadeOutDuration'),
  'production loop sources must schedule both shared envelope durations');
assert.match(loopBlock, /src\.onended = \(\) => \{/,
  'scheduled loop sources must release their graph connections when playback ends');
assert.ok(loopBlock.includes('this.loopSources.splice(index, 1);'),
  'ended loop sources must remove themselves from the managed source collection');
const keyLockAbortStart = source.indexOf('private abortTransition(): void {');
const keyLockAbortEnd = source.indexOf('private stopLoopSources(): void {', keyLockAbortStart);
assert.ok(keyLockAbortStart >= 0 && keyLockAbortEnd > keyLockAbortStart, 'transition abort handler must exist');
const abortBlock = source.slice(keyLockAbortStart, keyLockAbortEnd);
assert.ok(abortBlock.includes('preserveLoopRollOriginalSource(decision.source, now)'),
  'abort before loop-roll handoff must call the guarded original-source stop preservation seam');
assert.ok(abortBlock.includes('resolveLoopRollAbortDecision('),
  'production abort must use the shared executable before/after-handoff decision seam');
assert.ok(abortBlock.includes("decision.kind === 'restore-original'") &&
  abortBlock.includes("decision.kind === 'resume-roll'"),
  'production abort must execute both decision branches returned by the shared seam');
assert.ok(abortBlock.includes('this.startDeckPlayback(') && abortBlock.includes('loopRollResume.rate'),
  'abort after handoff must restart the outgoing deck at the recovered position');
assert.ok(abortBlock.includes('restore.source.loop = restore.loop;') &&
  abortBlock.includes('restore.source.loopStart = restore.loopStart;') &&
  abortBlock.includes('restore.source.loopEnd = restore.loopEnd;'),
  'aborting a loop technique must restore all prior loop settings');
assert.ok(abortBlock.includes('this.getActiveDeck()?.source === restore.source'),
  'abort must only restore the same still-active source');
const stopLoopsStart = source.indexOf('private stopLoopSources(): void {');
const stopLoopsEnd = source.indexOf('private restartActive(', stopLoopsStart);
assert.ok(stopLoopsStart >= 0 && stopLoopsEnd > stopLoopsStart, 'loop-source cleanup helper must exist');
const stopLoopsBlock = source.slice(stopLoopsStart, stopLoopsEnd);
assert.ok(stopLoopsBlock.includes('const sources = this.loopSources;'),
  'bulk loop cleanup must snapshot the collection before stopping sources');
assert.ok(stopLoopsBlock.includes('managed.source.onended = null;'),
  'bulk loop cleanup must detach per-source callbacks before stopping');
assert.ok(stopLoopsBlock.includes('managed.source.disconnect();') && stopLoopsBlock.includes('managed.gain.disconnect();'),
  'aborting loop cycles must disconnect both source and envelope nodes');

const teaseStart = source.indexOf("} else if (tech === 'drop_tease') {");
const teaseEnd = source.indexOf("} else if (tech === 'drop_swap') {", teaseStart);
assert.ok(teaseStart >= 0 && teaseEnd > teaseStart, 'drop_tease branch must exist');
const teaseBlock = source.slice(teaseStart, teaseEnd);
assert.ok(teaseBlock.includes('tease.connect(inDeck.nodes.low);'), 'drop tease must feed full-band path');
assert.ok(teaseBlock.includes('tease.connect(inDeck.nodes.crossover);'), 'drop tease must feed bass crossover path');

assert.ok(source.includes('bassLp.connect(bass);'), 'bass crossover must preserve its stereo output into the bass gain stage');

assert.doesNotMatch(source, /bassMono|bassMerge/, 'bass path must not force a mono fold-down');
const reverbStart = source.indexOf('function createReverbImpulse(');
const reverbEnd = source.indexOf('\n}\n', reverbStart);
assert.ok(reverbStart >= 0 && reverbEnd > reverbStart, 'synthetic reverb impulse generator must exist');
const reverbBlock = source.slice(reverbStart, reverbEnd);
assert.match(reverbBlock, /let state = 0x[0-9a-f]+;/i, 'reverb noise must use a fixed seed');
assert.doesNotMatch(reverbBlock, /Math\.random\(/, 'reverb impulse must be deterministic');

const bridgeStart = source.indexOf("if (tech === 'loop_bridge' && outDeck.source)");
const bridgeEnd = source.indexOf("startUnder();", bridgeStart);
assert.ok(bridgeStart >= 0 && bridgeEnd > bridgeStart, 'loop_bridge source setup must exist');
assert.match(source.slice(bridgeStart, bridgeEnd), /outDeck\.source\.loop = true;/, 'loop_bridge must arm its loop on the audio source, not a timer');

const rollStart = source.indexOf("} else if (tech === 'loop_roll') {");
const rollEnd = source.indexOf("} else {", rollStart);
assert.ok(rollStart >= 0 && rollEnd > rollStart, 'loop_roll branch must exist');
const rollBlock = source.slice(rollStart, rollEnd);
assert.match(rollBlock, /tightenLoop\(now \+ rawDur \/ 2, hitCtx\)/,
  'loop_roll must schedule the shrinking roll segments on the AudioContext clock');
assert.doesNotMatch(rollBlock, /setTimeout|loopEnd\s*=/,
  'loop_roll must not mutate loopEnd from a wall-clock timer');

assert.deepEqual(buildLoopRollSchedule(4, 0.5, 2).map((stage) => stage.beats), [2, 1, 0.5],
  'short buffers must use the longest supported loop cycle');
assert.deepEqual(buildLoopRollSchedule(4, 0.5, 1).map((stage) => stage.beats), [1, 0.5],
  'buffers shorter than two beats must fall back to a one-beat maximum loop');
assert.deepEqual(buildLoopRollSchedule(4, 0.5, 0.5).map((stage) => stage.beats), [0.5],
  'half-beat buffers must use only a half-beat loop');
assert.deepEqual(buildLoopRollSchedule(4, 0.5, 0.25), [],
  'buffers shorter than a half-beat loop must reject roll scheduling');


for (const maxLoopBeats of [0.5, 1, 2, 4]) {
  for (let availableBeats = 0.5; availableBeats <= 32; availableBeats += 0.125) {
    const beatSec = 0.47;
    const availableSec = availableBeats * beatSec;
    const schedule = buildLoopRollSchedule(availableSec, beatSec, maxLoopBeats);
    assert.ok(schedule.length > 0, 'every valid half-beat-or-longer window must have a safe schedule');
    assert.ok(schedule[0].beats <= maxLoopBeats + 1e-9,
      'selected loop cycle must not exceed decoded-buffer capability');
    assert.equal(schedule[0].startOffsetSec, 0, 'generated schedule must start at the handoff');
    assert.ok(Math.abs(schedule.at(-1).endOffsetSec - availableSec) < 1e-8,
      'generated schedule must cover the entire transition window');
    for (let i = 0; i < schedule.length; i += 1) {
      const stage = schedule[i];
      assert.ok(stage.endOffsetSec > stage.startOffsetSec,
        'generated stages must have positive duration');
      if (i > 0) assert.ok(Math.abs(schedule[i - 1].endOffsetSec - stage.startOffsetSec) < 1e-8,
        'generated stages must be contiguous');
      if (i < schedule.length - 1) {
        assert.ok(Math.abs((stage.endOffsetSec - stage.startOffsetSec) -
          stage.beats * beatSec) < 1e-8,
          'every non-final generated stage must complete one full loop cycle');
      }
    }
  }
}

const tightenStart = source.indexOf('const tightenLoop = (from: number, to: number) => {');
const tightenEnd = source.indexOf('holdOut();', tightenStart);
assert.ok(tightenStart >= 0 && tightenEnd > tightenStart, 'audio-clock loop tightening helper must exist');
const tightenBlock = source.slice(tightenStart, tightenEnd);
assert.ok(tightenBlock.includes('const canOverlap = loopFrom / rollRate > 1e-6'),
  'loop-roll stage handoffs must only overlap when there is enough pre-cue buffer material');
assert.ok(tightenBlock.includes('canOverlap && index < schedule.length - 1'),
  'successive musical loop stages must overlap at their handoff when buffer bounds permit');
assert.ok(tightenBlock.includes('const rollRate = this.rateAt(outDeck, from)'), 'loop roll must sample the future handoff rate');
assert.ok(tightenBlock.includes('buildLoopRollSchedule(to - from, beat / rollRate, maxLoopBeats)'), 'loop roll must schedule musical cycles using the future handoff rate');
assert.ok(tightenBlock.includes('          rollRate,'), 'loop sources must use the same future handoff rate as the scheduler');
assert.ok(tightenBlock.includes('Math.min(4, outBuffer.duration / beat)'), 'loop length must adapt to short decoded buffers');
assert.ok(tightenBlock.includes('if (schedule.length === 0) return;'), 'invalid or too-short loop windows must leave the original deck playing');
assert.ok(tightenBlock.includes('outBuffer.duration - longestLoopSec'), 'selected loop range must remain inside the decoded track buffer');
assert.ok(tightenBlock.includes('this.pendingLoopRollStop = { deck: outDeck, source: outDeck.source, stopAt: from }'),
  'loop-roll must retain ownership of the original source stop so abort can restore it');
assert.match(tightenBlock, /outDeck\.source\.stop\(from\)/, 'original deck source must stop at the first scheduled roll segment');
assert.match(tightenBlock, /loopPlay\(\s*outBuffer,\s*outDeck/, 'roll segments must use the managed loop-source helper');

assert.match(source, /job\.buffer = await awaitKeyLockReady\(job\.promise, KEY_LOCK_READY_TIMEOUT_MS\)/, 'transition must await key-lock rendering with a bounded readiness timeout before using a corrected buffer');
assert.match(source, /buildKeyLockCacheKey\(\{[\s\S]{0,180}incomingTrackId: track\.id[\s\S]{0,100}outgoingTrackId: sourceTrack\?\.id/, 'prewarm must use the canonical cache identity with both track IDs');
assert.match(source, /buildKeyLockCacheKey\(\{[\s\S]{0,180}incomingTrackId: toTrack\.id[\s\S]{0,100}outgoingTrackId: fromTrack\.id/, 'transition must use the canonical cache identity with both track IDs');
assert.match(source, /outgoingBpm: sourceBpm/, 'prewarm key-lock identity must include outgoing tempo');
assert.match(source, /outgoingBpm: fromTrack\.bpm/, 'transition key-lock identity must include outgoing tempo');
assert.match(source, /Key lock unavailable — transition will use pitch-shifted playback/, 'key-lock fallback must be disclosed rather than silently treated as locked');
assert.match(source, /sweepHighpass: BiquadFilterNode/, 'deck must have a dedicated highpass sweep branch');
assert.match(source, /sweepLowpass: BiquadFilterNode/, 'deck must have a dedicated lowpass sweep branch');
assert.match(source, /selected\.linearRampToValueAtTime\(1, start \+ 0\.01\)/, 'sweep branch must fade in on the audio clock');
assert.doesNotMatch(source, /deck\.nodes\.filter\.type = type/, 'sweep must not mutate BiquadFilterNode.type immediately');


const resetStart = source.indexOf('private resetDeckProcessing(');
const resetEnd = source.indexOf('\n  private stopDeckSource(', resetStart);
assert.ok(resetStart >= 0 && resetEnd > resetStart, 'deck processing reset must exist');
const resetBlock = source.slice(resetStart, resetEnd);
assert.match(resetBlock, /for \(const node of \[deck\.nodes\.sweepDryGain, deck\.nodes\.sweepHighGain, deck\.nodes\.sweepLowGain\]\)/, 'deck reset must cancel automation on every parallel sweep gain');
for (const token of [
  'node.gain.cancelScheduledValues(now)',
  'sweepDryGain.gain.setValueAtTime(1, now)',
  'sweepHighGain.gain.setValueAtTime(0, now)',
  'sweepLowGain.gain.setValueAtTime(0, now)',
  'sweepHighpass.frequency.setValueAtTime(20, now)',
  'sweepLowpass.frequency.setValueAtTime(20000, now)',
]) assert.ok(resetBlock.includes(token), `deck reset must restore sweep state: ${token}`);

const backspinStart = source.indexOf('private fireBackspinBuffer(');
const backspinEnd = source.indexOf('// ---------- LIVE SEMI-AUTO FX PADS ----------', backspinStart);
assert.ok(backspinStart >= 0 && backspinEnd > backspinStart, 'backspin buffer helper must exist');
const backspinBlock = source.slice(backspinStart, backspinEnd);
assert.ok(backspinBlock.includes('initialGain = 0.85'), 'backspin helper must accept transition-relative gain');
assert.ok(backspinBlock.includes('startGain * 0.012'), 'backspin tail must decay relative to its initial gain');
assert.ok(source.includes('fireBackspinBuffer(outBuffer, Math.max(2, startPos), hitPoint, lead, outLevel * 0.24)'), 'backspin FX must respect the outgoing deck attenuation');

const liveSlipStart = source.indexOf("} else if (pad === 'slip_roll') {");
const liveSlipEnd = source.indexOf("} else if (pad === 'stab') {", liveSlipStart);
assert.ok(liveSlipStart >= 0 && liveSlipEnd > liveSlipStart, 'live slip-roll pad branch must exist');
const liveSlipBlock = source.slice(liveSlipStart, liveSlipEnd);
assert.ok(liveSlipBlock.includes('active.nodes.gain.gain.cancelScheduledValues(now)'), 'slip-roll must cancel conflicting deck-gain automation');
assert.ok(liveSlipBlock.includes('linearRampToValueAtTime(level, now + dur + 0.012)'), 'slip-roll must restore deck gain with a short audio-clock ramp');

const echoStart = source.indexOf("} else if (tech === 'echo_out') {");
const echoEnd = source.indexOf("} else if (tech === 'double_drop') {", echoStart);
assert.ok(echoStart >= 0 && echoEnd > echoStart, 'echo_out transition branch must exist');
const echoBlock = source.slice(echoStart, echoEnd);
assert.match(echoBlock, /delayFeedback!\.gain\.setValueAtTime\(this\.echoFeedback, throwAt\)/, 'echo_out must arm its validated feedback level at the throw point');
assert.match(echoBlock, /delayFeedback!\.gain\.setValueAtTime\(this\.echoFeedback, now\)/, 'echo_out must reassert its validated feedback at transition start after generic feedback setup');
assert.match(echoBlock, /delayFeedback!\.gain\.linearRampToValueAtTime\(feedbackEnd, tail\)/, 'echo_out feedback must decay to its validated end level over the scheduled tail');

const Q = Math.SQRT1_2;
const fc = 1000;
const sampleRate = 48000;

function multiply([ar, ai], [br, bi]) {
  return [ar * br - ai * bi, ar * bi + ai * br];
}
function add([ar, ai], [br, bi]) {
  return [ar + br, ai + bi];
}
function divide([ar, ai], [br, bi]) {
  const d = br * br + bi * bi;
  return [(ar * br + ai * bi) / d, (ai * br - ar * bi) / d];
}
function response(type, frequency) {
  const w = 2 * Math.PI * fc / sampleRate;
  const c = Math.cos(w);
  const alpha = Math.sin(w) / (2 * Q);
  const a0 = 1 + alpha;
  const a1 = -2 * c / a0;
  const a2 = (1 - alpha) / a0;
  let b0;
  let b1;
  let b2;
  if (type === 'lowpass') {
    b0 = (1 - c) / (2 * a0);
    b1 = (1 - c) / a0;
    b2 = b0;
  } else {
    b0 = (1 + c) / (2 * a0);
    b1 = -(1 + c) / a0;
    b2 = b0;
  }
  const angle = 2 * Math.PI * frequency / sampleRate;
  const z1 = [Math.cos(-angle), Math.sin(-angle)];
  const z2 = multiply(z1, z1);
  const numerator = add(add([b0, 0], multiply([b1, 0], z1)), multiply([b2, 0], z2));
  const denominator = add(add([1, 0], [a1 * z1[0], a1 * z1[1]]), [a2 * z2[0], a2 * z2[1]]);
  return divide(numerator, denominator);
}
function cascade(type, frequency) {
  const h = response(type, frequency);
  return multiply(h, h);
}
function magnitude([re, im]) {
  return Math.hypot(re, im);
}

let maxSummedDeviationDb = 0;
for (let i = 0; i <= 240; i++) {
  const ratio = 10 ** (-1 + (2 * i) / 240); // 0.1 fc through 10 fc
  const frequency = fc * ratio;
  const sum = add(cascade('lowpass', frequency), cascade('highpass', frequency));
  const db = 20 * Math.log10(Math.max(1e-12, magnitude(sum)));
  maxSummedDeviationDb = Math.max(maxSummedDeviationDb, Math.abs(db));
}
assert.ok(
  maxSummedDeviationDb < 0.15,
  `ideal LR4 summed response deviates by ${maxSummedDeviationDb.toFixed(3)} dB`,
);

const atCrossover = add(cascade('lowpass', fc), cascade('highpass', fc));
const crossoverDb = 20 * Math.log10(magnitude(atCrossover));
assert.ok(Math.abs(crossoverDb) < 0.05, `crossover sum should be approximately 0 dB, got ${crossoverDb.toFixed(3)} dB`);

console.log('PASS: FLAT_Q uses Web Audio dB Butterworth resonance (-3.0103 dB).');
console.log(`PASS: ideal cascaded LP4 + HP4 sum; max magnitude deviation ${maxSummedDeviationDb.toFixed(3)} dB over 0.1fc–10fc.`);
console.log(`PASS: summed response at crossover is ${crossoverDb.toFixed(3)} dB.`);
console.log('NOTE: browser/device AudioContext rendering and phase/stereo routing still require separate integration measurements.');

const deckPlaybackStart = wakeLockEngineSource.indexOf('private startDeckPlayback(');
const deckPlaybackEnd = wakeLockEngineSource.indexOf('\n  private ', deckPlaybackStart + 1);
assert.ok(deckPlaybackStart >= 0 && deckPlaybackEnd > deckPlaybackStart,
  'production deck playback method must exist');
const deckPlaybackBlock = wakeLockEngineSource.slice(deckPlaybackStart, deckPlaybackEnd);
assert.match(deckPlaybackBlock, /src\.onended = \(\) => \{[\s\S]{0,220}src\.disconnect\(\)[\s\S]{0,180}if \(deck\.source === src\)[\s\S]{0,100}deck\.source = null/,
  'naturally ended deck sources must disconnect and clear only their own current reference');
assert.match(deckPlaybackBlock, /if \(!this\.isTransitioning\) deck\.isPlaying = false/,
  'natural track completion must update deck playback state without interrupting scheduled transitions');
const stopTickerStart = wakeLockEngineSource.indexOf('private stopLoopTicker(): void');
const stopTickerEnd = wakeLockEngineSource.indexOf('\n  private ', stopTickerStart + 1);
assert.ok(stopTickerStart >= 0 && stopTickerEnd > stopTickerStart, 'wake-lock stop method must exist');
assert.match(wakeLockEngineSource.slice(stopTickerStart, stopTickerEnd), /lock\.release\(\)\.catch\(\(\) => \{\}\)/,
  'a browser-revoked wake lock must not cause an unhandled release rejection on stop');

const fxCleanupMethods = [
  { method: "private triggerSubBoom", label: "sub-boom oscillator" },
  { method: "private triggerNoiseRiser", label: "noise-riser source" },
  { method: "private triggerReverseSwell", label: "reverse-swell source" },
  { method: "private triggerSnareRoll", label: "snare-roll source" },
  { method: "private fireScratchPattern", label: "scratch-stroke source" },
  { method: "private fireBackspinBuffer", label: "backspin source" },
];
for (const { method, label } of fxCleanupMethods) {
  const start = source.indexOf(method);
  const next = source.indexOf('\n  private ', start + method.length);
  assert.ok(start >= 0 && next > start, `${label} method must exist`);
  assert.ok(source.slice(start, next).includes("this.trackTransient("), `${label} must register owned transient cleanup`);
}
assert.ok(source.includes("private trackTransient(") && source.includes("source.onended = () => {"), "shared transient helper must disconnect ended sources and companion nodes");
console.log("PASS: transient synth and scratch FX are owned until onended or disposal.");

const transientCleanupChecks = [
  { start: source.indexOf("} else if (pad === 'slip_roll') {"), end: source.indexOf("} else if (pad === 'stab') {", source.indexOf("} else if (pad === 'slip_roll') {")), label: 'live slip-roll pad' },
  { start: source.indexOf("} else if (tech === 'slip_roll') {"), end: source.indexOf("} else if (tech === 'fakeout_drop') {", source.indexOf("} else if (tech === 'slip_roll') {")), label: 'transition slip-roll' },
];
for (const { start, end, label } of transientCleanupChecks) {
  assert.ok(start >= 0 && end > start, `${label} block must exist`);
  assert.ok(source.slice(start, end).includes("this.trackTransient("), `${label} must register its transient graph for disposal`);
}

const scrubCleanupStart = source.indexOf('public scrubMove(');
const scrubCleanupEnd = source.indexOf('public endScrub(', scrubCleanupStart);
assert.ok(scrubCleanupStart >= 0 && scrubCleanupEnd > scrubCleanupStart, 'scrub source block must exist');
assert.ok(source.slice(scrubCleanupStart, scrubCleanupEnd).includes('src.onended = () => {'),
  'the active scrub source must clear its dedicated engine-owned reference when it ends');

const dropTeaseCleanupStart = source.indexOf("} else if (tech === 'drop_tease') {");
const dropTeaseCleanupEnd = source.indexOf("} else if (tech === 'drop_swap') {", dropTeaseCleanupStart);
assert.ok(dropTeaseCleanupStart >= 0 && dropTeaseCleanupEnd > dropTeaseCleanupStart, 'drop-tease block must exist');
assert.ok(source.slice(dropTeaseCleanupStart, dropTeaseCleanupEnd).includes('this.trackTransient(tease)'), 'drop-tease source must be owned through disposal');

const stopDeckStart = source.indexOf('private stopDeckSource(');
const stopDeckEnd = source.indexOf('private clearScheduledTimers(', stopDeckStart);
assert.ok(stopDeckStart >= 0 && stopDeckEnd > stopDeckStart, 'deck source stop helper must exist');
const stopDeckBlock = source.slice(stopDeckStart, stopDeckEnd);
assert.equal((stopDeckBlock.match(/finally \{/g) || []).length, 2, 'both deck source types must disconnect even when stop throws');
const scrubStart = source.indexOf('public scrubMove(');
const scrubEnd = source.indexOf('public endScrub(', scrubStart);
assert.ok(scrubStart >= 0 && scrubEnd > scrubStart, 'scrub methods must exist');
assert.ok(source.slice(scrubStart, scrubEnd).includes('finally {\n        previous.disconnect();'), 'replaced scrub source must disconnect even when stop throws');

const loopSnapshot = source.indexOf('this.transitionLoopRestore = {');
assert.ok(loopSnapshot >= 0, 'loop techniques must snapshot the prior active-source loop state');
const loopRollStart = source.indexOf("} else if (tech === 'loop_roll') {");
const loopRollEnd = source.indexOf('// harmonic_fade / loop_bridge', loopRollStart);
assert.ok(loopRollStart >= 0 && loopRollEnd > loopRollStart, 'loop-roll block must exist');
const loopRollBlock = source.slice(loopRollStart, loopRollEnd);
assert.match(loopRollBlock, /tightenLoop\(now \+ rawDur \/ 2, hitCtx\)/, 'loop-roll must use scheduled shrinking loop segments');
assert.doesNotMatch(loopRollBlock, /transitionLoopRestore|loopStart\s*=|loopEnd\s*=|setTimeout/, 'loop-roll must not mutate the existing source loop or use wall-clock scheduling');
const loopBridgeStart = source.indexOf("if (tech === 'loop_bridge' && outDeck.source)");
const loopBridgeEnd = source.indexOf('\n      }', loopBridgeStart);
assert.ok(loopBridgeStart >= 0 && loopBridgeEnd > loopBridgeStart, 'loop-bridge block must exist');
assert.ok(source.slice(loopBridgeStart, loopBridgeEnd).includes('this.transitionLoopRestore = {'), 'loop-bridge must snapshot the prior active-source loop state');
const rollCases = [
  { availableBeats: 8, expected: [4, 2, 1, 0.5] },
  { availableBeats: 4, expected: [2, 1, 0.5] },
  { availableBeats: 2, expected: [1, 0.5] },
];
for (const testCase of rollCases) {
  const beatSec = 0.5;
  const schedule = buildLoopRollSchedule(testCase.availableBeats * beatSec, beatSec);
  assert.deepEqual(schedule.map((stage) => stage.beats), testCase.expected,
    `loop roll should select a complete descending cycle sequence for ${testCase.availableBeats} beats`);
  assert.equal(schedule[0].startOffsetSec, 0, 'loop roll must start exactly at the handoff');
  assert.ok(Math.abs(schedule.at(-1).endOffsetSec - testCase.availableBeats * beatSec) < 1e-9,
    'final roll stage must reach the transition hit without a silent gap');
  for (let i = 1; i < schedule.length; i += 1) {
    assert.ok(Math.abs(schedule[i - 1].endOffsetSec - schedule[i].startOffsetSec) < 1e-9,
      'loop-roll stages must be contiguous with no timing gap or overlap');
    assert.ok(Math.abs((schedule[i - 1].endOffsetSec - schedule[i - 1].startOffsetSec) -
      schedule[i - 1].beats * beatSec) < 1e-9,
      'each non-final stage must complete one full loop cycle');
  }
  assert.ok(schedule.at(-1).endOffsetSec > schedule.at(-1).startOffsetSec,
    'final shortest loop must remain active through the hit');
}
assert.deepEqual(buildLoopRollSchedule(0, 0.5), [], 'zero-length roll windows must be rejected');
assert.deepEqual(buildLoopRollSchedule(0.2, 0.5), [], 'windows shorter than the minimum half-beat loop must be rejected');
assert.deepEqual(buildLoopRollSchedule(Number.NaN, 0.5), [], 'non-finite timing must be rejected');
console.log('PASS: loop-roll stages complete musical cycles, remain contiguous, and cover the hit window.');

const productionHandoff = buildLoopRollCycleEnvelope({
  fromSec: 1, rate: 1, cycleStart: 1.5, cycleEnd: 3.5,
  t0: 1.5, t1: 3.5, allowHandoffOverlap: true,
});
assert.ok(productionHandoff, 'initial production loop-roll handoff envelope must be valid');
assert.equal(productionHandoff.sourceStart, 1.492, 'handoff must pre-roll by the bounded 8 ms crossfade');
assert.equal(productionHandoff.sourceOffset, 0.992, 'pre-roll must advance the decoded cue consistently');
assert.equal(productionHandoff.fadeInDuration, 0.012, 'handoff fade-in includes the 4 ms post-roll');
assert.equal(productionHandoff.handoffFadeInCurve.length, 33, 'handoff envelope resolution must remain stable');
assert.ok(Math.abs(productionHandoff.handoffFadeInCurve[0]) < 1e-12 &&
  Math.abs(productionHandoff.handoffFadeInCurve.at(-1) - 1) < 1e-12,
  'handoff envelope must start at silence and reach unity');
assert.equal(buildLoopRollCycleEnvelope({
  fromSec: 0.001, rate: 1, cycleStart: 0, cycleEnd: 1,
  t0: 0, t1: 1, allowHandoffOverlap: true,
}), null, 'invalid negative source pre-roll must be rejected');
console.log('PASS: production and Chromium share the same loop-roll handoff envelope helper.');

const activeDeck = {};
const activeLoopSources = [
  { deck: activeDeck, startAt: 1, stopAt: 2, offset: 4, rate: 1 },
  { deck: activeDeck, startAt: 1.5, stopAt: 2.5, offset: 8, rate: 1.25 },
  { deck: {}, startAt: 1.6, stopAt: 2.6, offset: 12, rate: 1 },
];
assert.equal(findActiveLoopRollSource(activeLoopSources, activeDeck, 1.75), activeLoopSources[1],
  'abort recovery must select the latest-started audible loop source for the active deck');
assert.equal(findActiveLoopRollSource(activeLoopSources, activeDeck, 2.6), null,
  'abort recovery must not select a source after its scheduled stop');
const resumeState = getLoopRollResumeState(activeLoopSources[1], 1.75, 0, 1);
assert.deepEqual(resumeState, { offset: 8.3125, rate: 1.25 },
  'abort recovery must resume at the exact decoded-buffer position using the source playback rate');
assert.deepEqual(getLoopRollResumeState(null, 1.75, 9, 1),
  { offset: 9, rate: 1 }, 'abort before a managed source is audible must retain the deck-position fallback');
assert.equal(getLoopRollResumeState(activeLoopSources[1], 1.4, 0, 1), null,
  'abort recovery must reject a clock time before the selected source starts');

const pendingRoll = { deck: activeDeck, source: { id: 'original' }, stopAt: 1.7 };
assert.deepEqual(resolveLoopRollAbortDecision({
  pendingRoll, activeDeck, now: 1.5, sources: activeLoopSources,
  fallbackOffset: 9, fallbackRate: 1,
}), { kind: 'restore-original', source: pendingRoll.source },
'before-handoff abort must choose to preserve and reschedule the original source');
assert.deepEqual(resolveLoopRollAbortDecision({
  pendingRoll, activeDeck, now: 1.75, sources: activeLoopSources,
  fallbackOffset: 9, fallbackRate: 1,
}), { kind: 'resume-roll', deck: activeDeck, offset: 8.3125, rate: 1.25 },
'after-handoff abort must choose the latest audible loop cycle and exact resume position');
assert.deepEqual(resolveLoopRollAbortDecision({
  pendingRoll, activeDeck: {}, now: 1.75, sources: activeLoopSources,
  fallbackOffset: 9, fallbackRate: 1,
}), { kind: 'ignore' },
'abort must not take ownership of a loop-roll belonging to a non-active deck');
assert.deepEqual(resolveLoopRollAbortDecision({
  pendingRoll, activeDeck, now: 2.6, sources: activeLoopSources,
  fallbackOffset: 9, fallbackRate: 1,
}), { kind: 'resume-roll', deck: activeDeck, offset: 9, rate: 1 },
'after all managed cycles expire, abort must use the deck-position fallback');
console.log('PASS: production loop-roll abort branch decisions and resume positions are deterministic.');

const stopCalls = [];
const stoppableOriginal = { stop: (when) => stopCalls.push(when) };
assert.equal(preserveLoopRollOriginalSource(stoppableOriginal, 12.5), true,
  'abort-before-handoff must preserve a still-live original source');
assert.deepEqual(stopCalls, [86412.5],
  'original source stop must be moved to a future audio-clock time, not stopped immediately');
assert.equal(preserveLoopRollOriginalSource({ stop: () => { throw new Error('already ended'); } }, 12.5), false,
  'an already-ended source must be treated as an expected no-op');
assert.equal(preserveLoopRollOriginalSource(stoppableOriginal, Number.NaN), false,
  'invalid audio-clock time must not be passed to AudioBufferSourceNode.stop');
assert.equal(preserveLoopRollOriginalSource(null, 12.5), false,
  'missing source must not be treated as successfully preserved');
const loopRollAbortStart = echoSource.indexOf('private abortTransition(): void');
const loopRollAbortEnd = echoSource.indexOf('private restartActive(', loopRollAbortStart);
assert.ok(loopRollAbortStart >= 0 && loopRollAbortEnd > loopRollAbortStart, 'production abort method must exist');
const loopRollAbortBlock = echoSource.slice(loopRollAbortStart, loopRollAbortEnd);
assert.ok(loopRollAbortBlock.includes('preserveLoopRollOriginalSource(decision.source, now)'),
  'production abort must execute the tested source-stop preservation boundary');
assert.ok(loopRollAbortBlock.indexOf('preserveLoopRollOriginalSource') < loopRollAbortBlock.indexOf('this.stopLoopSources()'),
  'original source stop must be preserved before managed roll sources are cleaned up');
console.log('PASS: loop-roll abort preserves a live original source before managed-source cleanup.');





const transitionTimerCleanupStart = echoSource.indexOf('private clearScheduledTimers(): void');
const transitionTimerCleanupEnd = echoSource.indexOf('private setBanner(', transitionTimerCleanupStart);
assert.ok(transitionTimerCleanupStart >= 0 && transitionTimerCleanupEnd > transitionTimerCleanupStart,
  'production transition timer cleanup helper must exist');
const transitionTimerCleanup = echoSource.slice(transitionTimerCleanupStart, transitionTimerCleanupEnd);
assert.match(transitionTimerCleanup, /this\.transitionTimer\.cancel\(\)/,
  'transition timer cleanup must cancel a pending audio-clock recheck');
assert.match(transitionTimerCleanup, /this\.transitionTimer = null/,
  'transition timer cleanup must clear the stored timer handle');
const transitionAbortStart = echoSource.indexOf('private abortTransition(): void');
const transitionAbortEnd = echoSource.indexOf('private restartActive(', transitionAbortStart);
assert.ok(transitionAbortStart >= 0 && transitionAbortEnd > transitionAbortStart,
  'production transition abort method must exist');
assert.ok(echoSource.slice(transitionAbortStart, transitionAbortEnd).includes('this.clearScheduledTimers()'),
  'aborting a transition must cancel any pending audio-clock completion recheck');
const disposeStart = echoSource.indexOf('public dispose(): void');
assert.ok(disposeStart >= 0 && echoSource.slice(disposeStart).includes('this.clearScheduledTimers()'),
  'disposing the engine must cancel any pending audio-clock completion recheck');
console.log('PASS: transition completion rechecks are cancelled safely on abort and disposal.');
