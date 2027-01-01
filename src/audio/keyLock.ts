/**
 * Key lock: a song that is sped up or slowed down to match the beat keeps its own notes.
 * Before the mix, a copy of the next song is made with the pitch shifted the opposite way
 * (Signalsmith Stretch, MIT licence). Played at the matching speed, the copy sounds in the
 * original key. Positions in the copy are the same as in the song, so no timing changes.
 */
import SignalsmithStretch from 'signalsmith-stretch';
import { isKeyLockRenderAborted, isValidKeyLockRenderOutput, resolveKeyLockRenderWindow } from './keyLockSchedule.js';

export interface KeyLockSpan {
  /** where the song is entered, in song seconds */
  entrySec: number;
  /** speed during the mix */
  rate: number;
  /** real seconds at that speed, then real seconds gliding back to normal speed */
  holdSec: number;
  glideSec: number;
}

const FADE = 0.05;
const STEPS = 8;

function throwIfAborted(signal?: AbortSignal): void {
  if (isKeyLockRenderAborted(signal)) {
    const error = new Error('Key-lock render was invalidated');
    error.name = 'AbortError';
    throw error;
  }
}

export async function keyLockedCopy(
  ctx: BaseAudioContext,
  buffer: AudioBuffer,
  span: KeyLockSpan,
  signal?: AbortSignal
): Promise<AudioBuffer> {
  throwIfAborted(signal);
  const { entrySec, rate, holdSec, glideSec } = span;
  const sr = buffer.sampleRate;
  const channels = buffer.numberOfChannels;
  const window = resolveKeyLockRenderWindow({
    entrySec, rate, holdSec, glideSec,
    durationSec: buffer.duration, sampleRate: sr,
  });
  if (!window) throw new RangeError('Key-lock render window is invalid or too short');
  const { fromSec: from, holdEndSec: holdEnd, toSec: to, firstSample: firstSample, lengthSamples: length } = window;

  const offline = new OfflineAudioContext(channels, length, sr);
  const stretch = await SignalsmithStretch(offline, { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [channels] });
  let shifted: AudioBuffer;
  const first = firstSample;
  const stretchWithBufferRelease = stretch as typeof stretch & { dropBuffers?: () => void | Promise<void> };
  try {
    throwIfAborted(signal);
    // a second of extra input, so the last block has something to read
    const last = Math.min(buffer.length, first + length + sr);
    await stretch.addBuffers(Array.from({ length: channels }, (_, c) => buffer.getChannelData(c).slice(first, last)));
    throwIfAborted(signal);
    const semitones = (r: number) => -12 * Math.log2(r);
    // the shift follows the speed: steady through the mix, then in small steps back to nothing
    stretch.schedule({ output: 0, active: true, input: 0, rate: 1, semitones: semitones(rate) });
    const step = (to - holdEnd) / STEPS;
    for (let i = 0; i < STEPS && step > 0; i++) {
      const at = holdEnd - from + i * step;
      stretch.schedule({ output: at, active: true, input: at, rate: 1, semitones: semitones(rate + (1 - rate) * ((i + 0.5) / STEPS)) });
    }
    stretch.connect(offline.destination);
    throwIfAborted(signal);
    shifted = await offline.startRendering();
    // OfflineAudioContext rendering itself cannot be interrupted by the Web Audio API.
    // Discard stale output before allocating/copying another full-track AudioBuffer.
    throwIfAborted(signal);
  } finally {
    // Signalsmith keeps its input samples inside the AudioWorklet/WASM node.
    // Explicitly drop those copies and disconnect the node after each offline
    // render; otherwise repeated key-lock preparations can retain full-track
    // buffers until the worklet/context is collected.
    try { await stretchWithBufferRelease.dropBuffers?.(); } catch { /* best-effort release after render failure */ }
    try { stretch.disconnect(); } catch { /* node may already be detached */ }
  }

  throwIfAborted(signal);
  if (!isValidKeyLockRenderOutput(shifted, channels, length, sr)) {
    throw new Error('Key-lock stretcher returned an invalid or non-finite render');
  }

  const out = ctx.createBuffer(channels, buffer.length, sr);
  const fade = Math.floor(FADE * sr);
  for (let c = 0; c < channels; c++) {
    const data = out.getChannelData(c);
    data.set(buffer.getChannelData(c));
    const wet = shifted.getChannelData(c);
    const count = Math.min(wet.length, buffer.length - first);
    // cross-fade in and out of the shifted part; no fade at the very start or end of the file
    for (let i = 0; i < count; i++) {
      const rise = first === 0 ? 1 : Math.min(1, i / fade);
      const fall = first + count >= buffer.length ? 1 : Math.min(1, (count - 1 - i) / fade);
      const mix = Math.min(rise, fall);
      data[first + i] = data[first + i] * (1 - mix) + wet[i] * mix;
    }
  }
  return out;
}
