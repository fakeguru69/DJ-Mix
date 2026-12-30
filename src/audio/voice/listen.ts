import { decodeSong } from '../analyze';
import { loadAudioBlob } from '../audioStorage';
import type { Structure } from './sectionModel';

export interface Heard {
  map: string;
  structure: Structure | null;
}

let worker: Worker | null = null;

/** The voice map and sections of a stored song, or null if the song or the model cannot be read */
export async function listenForVoice(trackId: string, onProgress?: (pct: number) => void, withSections = true): Promise<Heard | null> {
  try {
    const stored = await loadAudioBlob(trackId);
    if (!stored) return null;
    // the model was trained on 44.1 kHz; decoding in such a context resamples to it
    const audio = await decodeSong(new OfflineAudioContext(2, 1, 44100), stored);
    const left = audio.getChannelData(0).slice();
    const right = audio.getChannelData(Math.min(1, audio.numberOfChannels - 1)).slice();
    worker ??= new Worker(new URL('./voiceWorker.ts', import.meta.url), { type: 'module' });
    const running = worker;
    return await new Promise<Heard | null>((done) => {
      let quiet: ReturnType<typeof setTimeout>;
      let voiceOnly: Heard | null = null;
      // A finished worker keeps its memory, so each song gets a new one and it is closed afterwards.
      // If it fails after the singing was found, that much is kept.
      const resolve = (heard: Heard | null) => {
        clearTimeout(quiet);
        running.terminate();
        worker = null;
        done(heard ?? voiceOnly);
      };
      // five minutes without a word means it is stuck: give up on this song
      const stillThere = () => {
        clearTimeout(quiet);
        quiet = setTimeout(() => resolve(null), 300_000);
      };
      stillThere();
      running.onmessage = (e: MessageEvent<{ map?: string; voiceOnly?: string; structure?: Structure | null; error?: string; progress?: number }>) => {
        if (typeof e.data.progress === 'number') {
          stillThere();
          onProgress?.(e.data.progress);
          return;
        }
        if (e.data.voiceOnly !== undefined) {
          stillThere();
          voiceOnly = { map: e.data.voiceOnly, structure: null };
          return;
        }
        if (e.data.error) console.warn('Listening failed:', e.data.error);
        resolve(e.data.map === undefined ? null : { map: e.data.map, structure: e.data.structure ?? null });
      };
      running.onerror = (e) => {
        console.warn('Listening failed:', e.message);
        resolve(null);
      };
      running.postMessage({ left, right, rate: audio.sampleRate, withSections, base: new URL(import.meta.env.BASE_URL, window.location.href).href }, [left.buffer, right.buffer]);
    });
  } catch (error) {
    console.warn('Listening failed:', error);
    return null;
  }
}
