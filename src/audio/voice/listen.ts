import { loadAudioBlob } from '../audioStorage';

let worker: Worker | null = null;

/** The voice map of a stored song, or null if the song or the model cannot be read */
export async function listenForVoice(trackId: string, onProgress?: (pct: number) => void): Promise<string | null> {
  try {
    const stored = await loadAudioBlob(trackId);
    if (!stored) return null;
    // the model was trained on 44.1 kHz; decoding in such a context resamples to it
    const audio = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(stored);
    const left = audio.getChannelData(0).slice();
    const right = audio.getChannelData(Math.min(1, audio.numberOfChannels - 1)).slice();
    worker ??= new Worker(new URL('./voiceWorker.ts', import.meta.url), { type: 'module' });
    const running = worker;
    return await new Promise<string | null>((resolve) => {
      running.onmessage = (e: MessageEvent<{ map?: string; error?: string; progress?: number }>) => {
        if (typeof e.data.progress === 'number') {
          onProgress?.(e.data.progress);
          return;
        }
        if (e.data.error) console.warn('Listening failed:', e.data.error);
        resolve(e.data.map ?? null);
      };
      running.onerror = (e) => {
        console.warn('Listening failed:', e.message);
        worker = null;
        resolve(null);
      };
      running.postMessage({ left, right, rate: audio.sampleRate, base: new URL(import.meta.env.BASE_URL, window.location.href).href }, [left.buffer, right.buffer]);
    });
  } catch (error) {
    console.warn('Listening failed:', error);
    return null;
  }
}
