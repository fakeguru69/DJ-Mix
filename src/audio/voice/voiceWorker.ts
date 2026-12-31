/**
 * Listens to one song for singing, rapping, beats, key and section changes, off the main thread so the music never waits.
 * Spleeter splits each stretch of the song into voice and backing; where the voice is a large
 * enough share of the sound, someone is singing.
 */
import * as ort from 'onnxruntime-web/wasm';
import { findBeats, halve, type Beats } from './beatModel';
import { findKey } from './keyModel';
import { findStructure, type Structure } from './sectionModel';
import type { Wanted } from './listen';
import { VOICE_STEP } from './voiceMap';

const SIZE = 4096;
const HOP = 1024;
const BINS = 1024;
const FRAMES = 512;
/** Voice level as a share of the whole, above which there is a voice. Checked against a much larger model on three songs. */
const SHARE = 0.25;

ort.env.wasm.numThreads = 1;
let models: Promise<[ort.InferenceSession, ort.InferenceSession]> | null = null;

async function load(base: string): Promise<[ort.InferenceSession, ort.InferenceSession]> {
  const one = async (name: string) => {
    const res = await fetch(`${base}models/voice/${name}.fp16.onnx`);
    if (!res.ok) throw new Error(`voice model ${name}: ${res.status}`);
    return ort.InferenceSession.create(new Uint8Array(await res.arrayBuffer()), { executionProviders: ['wasm'] });
  };
  return [await one('vocals'), await one('accompaniment')];
}

const hann = Float32Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE));
const re = new Float32Array(SIZE);
const im = new Float32Array(SIZE);

/** Magnitudes of one windowed stretch, into `out` (radix-2 FFT) */
function spectrum(x: Float32Array, start: number, out: Float32Array, at: number): void {
  for (let i = 0; i < SIZE; i++) {
    re[i] = (x[start + i] || 0) * hann[i];
    im[i] = 0;
  }
  for (let i = 1, j = 0; i < SIZE; i++) {
    let bit = SIZE >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j |= bit;
    if (i < j) [re[i], re[j]] = [re[j], re[i]];
  }
  for (let len = 2; len <= SIZE; len <<= 1) {
    const angle = (-2 * Math.PI) / len;
    const wr = Math.cos(angle);
    const wi = Math.sin(angle);
    for (let i = 0; i < SIZE; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = i, h = i + len / 2; k < i + len / 2; k++, h++) {
        const tr = re[h] * cr - im[h] * ci;
        const ti = re[h] * ci + im[h] * cr;
        re[h] = re[k] - tr;
        im[h] = im[k] - ti;
        re[k] += tr;
        im[k] += ti;
        const next = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = next;
      }
    }
  }
  for (let k = 0; k < BINS; k++) out[at + k] = Math.hypot(re[k], im[k]);
}

type Result = { map: string | null; beats: Beats | null; key: string | null; structure: Structure | null; problem?: string };

async function listen(left: Float32Array, right: Float32Array, rate: number, base: string, want: Wanted): Promise<Result> {
  // mix down in place rather than hold a third copy of the song
  const mixDown = () => {
    for (let i = 0; i < left.length; i++) left[i] = (left[i] + right[i]) / 2;
    return left;
  };
  // beats and key both listen at half the sample rate
  // what could not be found, and why, goes into the mix report
  const problems: string[] = [];
  const beatsAndKey = async (mono: Float32Array, from: number, to: number) => {
    const half = halve(mono);
    let beats: Beats | null = null;
    let key: string | null = null;
    try {
      beats = await findBeats(half, base, (done) => self.postMessage({ progress: Math.round(from + done * (to - from)) }));
    } catch (error) {
      console.warn('Beat finding failed:', error);
      problems.push(`beats: ${String(error).slice(0, 80)}`);
    }
    try {
      key = await findKey(half, base);
    } catch (error) {
      console.warn('Key finding failed:', error);
      problems.push(`second key: ${String(error).slice(0, 80)}`);
    }
    return { beats, key };
  };
  // a song already listened to for singing only needs its beats and key
  if (!want.voice) {
    const found = await beatsAndKey(mixDown(), 0, 100);
    return { map: null, ...found, structure: null, problem: problems.join('; ') };
  }

  const [voice, backing] = await (models ??= load(base));
  const frames = Math.max(1, Math.ceil(left.length / HOP));
  const steps = Math.ceil(left.length / (rate * VOICE_STEP));
  const sung = new Float64Array(steps);
  const all = new Float64Array(steps);
  // share of the power that is voice, per frame and pair of frequency bins, for the section finder
  const share = new Uint8Array(frames * (BINS / 2));
  for (let first = 0; first < frames; first += FRAMES) {
    // report progress through this song (windows done / total windows)
    if (first % FRAMES === 0 || first + FRAMES >= frames) {
      self.postMessage({ progress: Math.min(99, Math.round((first / frames) * 45)) });
    }
    const mag = new Float32Array(2 * FRAMES * BINS);
    const count = Math.min(FRAMES, frames - first);
    [left, right].forEach((x, c) => {
      for (let f = 0; f < count; f++) spectrum(x, (first + f) * HOP, mag, (c * FRAMES + f) * BINS);
    });
    const feed = { x: new ort.Tensor('float32', mag, [2, 1, FRAMES, BINS]) };
    const v = Object.values(await voice.run(feed))[0].data as Float32Array;
    const b = Object.values(await backing.run(feed))[0].data as Float32Array;
    for (let c = 0; c < 2; c++) {
      for (let f = 0; f < count; f++) {
        const step = Math.min(steps - 1, Math.floor((((first + f) * HOP + SIZE / 2) / rate) / VOICE_STEP));
        for (let k = 0; k < BINS; k++) {
          const i = (c * FRAMES + f) * BINS + k;
          const mask = (v[i] * v[i] + 1e-10) / (v[i] * v[i] + b[i] * b[i] + 2e-10);
          const power = mag[i] * mag[i];
          all[step] += power;
          sung[step] += power * mask * mask;
          share[(first + f) * (BINS / 2) + (k >> 1)] += Math.round(mask * mask * 63); // 2 channels × 2 bins
        }
      }
    }
  }
  // near silence has no voice, whatever its share
  const loud = [...all].sort((a, b) => a - b)[Math.floor(steps * 0.95)] || 1;
  const map = Array.from({ length: steps }, (_, i) => (all[i] > loud * 0.005 && Math.sqrt(sung[i] / all[i]) > SHARE ? '1' : '0')).join('');

  // keep the singing even if a later step runs out of memory or never finishes
  self.postMessage({ partial: { map, beats: null, key: null, structure: null } });
  // the voice models are done with: free them before the section model is loaded
  await Promise.all([voice.release(), backing.release()]);
  models = null;

  const mono = mixDown();
  const found = await beatsAndKey(mono, 45, want.sections ? 60 : 99);
  self.postMessage({ partial: { map, ...found, structure: null } });

  let structure: Structure | null = null;
  if (want.sections) try {
    const binHz = (2 * rate) / SIZE;
    const voiceShare = (sec: number, hz: number) => {
      const f = Math.min(frames - 1, Math.max(0, Math.round((sec * rate - SIZE / 2) / HOP)));
      const bin = Math.round(hz / binHz);
      return bin < BINS / 2 ? share[f * (BINS / 2) + bin] / 252 : 0;
    };
    structure = await findStructure(mono, voiceShare, base, (done) => self.postMessage({ progress: 60 + Math.round(done * 39) }));
  } catch (error) {
    console.warn('Section finding failed:', error); // the voice map is still good
    problems.push(`sections: ${String(error).slice(0, 80)}`);
  }
  self.postMessage({ progress: 100 });
  return { map, ...found, structure, problem: problems.join('; ') };
}

self.onmessage = async (e: MessageEvent<{ left: Float32Array; right: Float32Array; rate: number; base: string; want: Wanted }>) => {
  try {
    const { left, right, rate, base, want } = e.data;
    self.postMessage({ result: await listen(left, right, rate, base, want) });
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
