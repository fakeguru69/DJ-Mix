import type { AnalyzedAudio } from './audioAnalyzer';

/** Longer than this (a recorded mix, an album in one file) runs a phone out of memory */
export const MAX_SONG_SEC = 15 * 60;
const DECODE_LIMIT_MS = 90_000;
const MEASURE_LIMIT_MS = 180_000;

let worker: Worker | null = null;
let abort: ((reason: Error) => void) | null = null;
let line: Promise<unknown> = Promise.resolve();

function stopWorker(): void {
  worker?.terminate();
  worker = null;
}

/** Gives up on the song being measured */
export function cancelAnalysis(): void {
  abort?.(new Error('skipped'));
}

/** Rejects instead of waiting for ever */
function within<T>(work: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(what)), ms);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

/** Length of a sound file read from its header, without unpacking it. 0 if unknown. */
function lengthOf(data: ArrayBuffer): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(new Blob([data]));
    const audio = new Audio();
    const done = (sec: number) => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(sec) ? sec : 0);
    };
    const timer = setTimeout(() => done(0), 5000);
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => done(audio.duration);
    audio.onerror = () => done(0);
    audio.src = url;
  });
}

/** Unpacks a stored song, refusing ones that would freeze the phone */
export async function decodeSong(ctx: BaseAudioContext, data: ArrayBuffer): Promise<AudioBuffer> {
  if ((await lengthOf(data)) > MAX_SONG_SEC) throw new Error('longer than 15 minutes');
  return within(ctx.decodeAudioData(data), DECODE_LIMIT_MS, 'the file would not open');
}

function measureNow(buffer: AudioBuffer): Promise<AnalyzedAudio> {
  const channels: Float32Array[] = [];
  for (let i = 0; i < Math.min(2, buffer.numberOfChannels); i++) channels.push(buffer.getChannelData(i).slice());
  return new Promise<AnalyzedAudio>((resolve, reject) => {
    worker ??= new Worker(new URL('./analysisWorker.ts', import.meta.url), { type: 'module' });
    const fail = (error: Error) => {
      clearTimeout(timer);
      abort = null;
      stopWorker();
      reject(error);
    };
    const timer = setTimeout(() => fail(new Error('took too long to measure')), MEASURE_LIMIT_MS);
    abort = fail;
    worker.onerror = (e) => fail(new Error(e.message || 'the phone ran out of memory'));
    worker.onmessage = (e: MessageEvent<{ result?: AnalyzedAudio; error?: string }>) => {
      if (!e.data.result) return fail(new Error(e.data.error ?? 'could not be measured'));
      clearTimeout(timer);
      abort = null;
      resolve(e.data.result);
    };
    worker.postMessage({ channels, sampleRate: buffer.sampleRate, duration: buffer.duration }, channels.map((c) => c.buffer));
  });
}

/** Measures a song off the main thread, one song at a time */
export function measureSong(buffer: AudioBuffer): Promise<AnalyzedAudio> {
  const next = line.then(() => measureNow(buffer));
  line = next.catch(() => undefined);
  return next;
}
