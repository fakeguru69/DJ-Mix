import { decodeSong } from '../analyze';
import { loadAudioBlob } from '../audioStorage';
import type { Beats } from './beatModel';
import type { Structure } from './sectionModel';

export interface Heard {
  /** null when only the beats were asked for */
  map: string | null;
  beats: Beats | null;
  /** the second opinion on the key, as a Camelot code */
  key: string | null;
  structure: Structure | null;
  /** why something is missing, for the mix report */
  problem?: string;
}

export interface Wanted {
  voice: boolean;
  sections: boolean;
}

let worker: Worker | null = null;

/** The voice map, beats, key and sections of a stored song, or null if the song or the model cannot be read */
export async function listenForVoice(trackId: string, onProgress?: (pct: number) => void, want: Wanted = { voice: true, sections: true }): Promise<Heard | null> {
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
      let partial: Heard | null = null;
      // A finished worker keeps its memory, so each song gets a new one and it is closed afterwards.
      // If it fails part way, what it had already found is kept.
      const resolve = (heard: Heard | null) => {
        clearTimeout(quiet);
        running.terminate();
        worker = null;
        done(heard ?? (partial && { ...partial, problem: 'stopped before it finished (stuck or out of memory)' }));
      };
      // five minutes without a word means it is stuck: give up on this song
      const stillThere = () => {
        clearTimeout(quiet);
        quiet = setTimeout(() => resolve(null), 300_000);
      };
      stillThere();
      running.onmessage = (e: MessageEvent<{ progress?: number; partial?: Heard; result?: Heard; error?: string }>) => {
        if (typeof e.data.progress === 'number') {
          stillThere();
          onProgress?.(e.data.progress);
          return;
        }
        if (e.data.partial) {
          stillThere();
          partial = e.data.partial;
          return;
        }
        if (e.data.error) console.warn('Listening failed:', e.data.error);
        resolve(e.data.result ?? null);
      };
      running.onerror = (e) => {
        console.warn('Listening failed:', e.message);
        resolve(null);
      };
      running.postMessage({ left, right, rate: audio.sampleRate, want, base: new URL(import.meta.env.BASE_URL, window.location.href).href }, [left.buffer, right.buffer]);
    });
  } catch (error) {
    console.warn('Listening failed:', error);
    return null;
  }
}
