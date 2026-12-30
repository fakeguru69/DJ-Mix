/**
 * Finds every beat and every first beat of a bar (downbeat) with the small "Beat This!" model.
 * Features and peak picking follow github.com/jgorset/beat-this (MIT): see public/models/beats/NOTICE.txt.
 */
import FFT from 'fft.js';
import * as ort from 'onnxruntime-web/wasm';
import constants from './beatConstants.json';

const FFT_SIZE = 1024;
const HOP = 441; // at 22,050 Hz: 50 frames a second
const BANDS = 128;
const CHUNK = 1500;
const BORDER = 6;

export interface Beats {
  beats: number[];
  downbeats: number[];
}

/** 44.1 kHz to 22.05 kHz, filtering out what the lower rate cannot hold */
export function halve(x: Float32Array): Float32Array {
  const TAPS = 31;
  const sinc = Float32Array.from({ length: TAPS }, (_, i) => {
    const n = i - (TAPS - 1) / 2;
    const ideal = n === 0 ? 0.5 : Math.sin((Math.PI * n) / 2) / (Math.PI * n);
    return ideal * (0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (TAPS - 1)));
  });
  const out = new Float32Array(Math.floor(x.length / 2));
  for (let i = 0; i < out.length; i++) {
    let sum = 0;
    for (let t = 0; t < TAPS; t++) sum += (x[2 * i + t - (TAPS - 1) / 2] || 0) * sinc[t];
    out[i] = sum;
  }
  return out;
}

/** Log-mel features, `BANDS` values for each frame */
function features(pcm: Float32Array): Float32Array {
  const fft = new FFT(FFT_SIZE);
  const samples = new Float64Array(FFT_SIZE);
  const spectrum = new Float64Array(FFT_SIZE * 2);
  const magnitude = new Float32Array(FFT_SIZE / 2 + 1);
  const window = constants.window as number[];
  const filters = constants.filters as [number, number][][];
  const frames = Math.floor(pcm.length / HOP) + 1;
  const out = new Float32Array(frames * BANDS);
  for (let frame = 0; frame < frames; frame++) {
    const start = frame * HOP - FFT_SIZE / 2;
    for (let i = 0; i < FFT_SIZE; i++) {
      let at = start + i;
      // mirror the ends, as the model was trained
      if (at < 0) at = -at;
      if (at >= pcm.length) at = 2 * pcm.length - 2 - at;
      samples[i] = (pcm[at] || 0) * window[i];
    }
    fft.realTransform(spectrum, samples);
    for (let bin = 0; bin < magnitude.length; bin++) magnitude[bin] = Math.hypot(spectrum[2 * bin], spectrum[2 * bin + 1]);
    for (let band = 0; band < BANDS; band++) {
      let value = 0;
      for (const [bin, weight] of filters[band]) value += magnitude[bin] * weight;
      out[frame * BANDS + band] = Math.log1p((value * 1000) / Math.sqrt(FFT_SIZE));
    }
  }
  return out;
}

/** Times (s) of the clear peaks in the model's scores */
function peaks(scores: Float32Array): number[] {
  const found: number[] = [];
  for (let i = 0; i < scores.length; i++) {
    if (scores[i] <= 0) continue;
    let top = true;
    for (let j = Math.max(0, i - 3); j <= Math.min(scores.length - 1, i + 3); j++) if (scores[j] > scores[i]) top = false;
    // two equal neighbouring frames are one beat
    if (top && !(found.length && i - found[found.length - 1] <= 1)) found.push(i);
  }
  return found.map((i) => i / 50);
}

export async function findBeats(mono22k: Float32Array, base: string, onProgress?: (done: number) => void): Promise<Beats> {
  const res = await fetch(`${base}models/beats/beat_this_small0.onnx`);
  if (!res.ok) throw new Error(`beat model: ${res.status}`);
  const session = await ort.InferenceSession.create(new Uint8Array(await res.arrayBuffer()), {
    executionProviders: ['wasm'],
    enableCpuMemArena: false,
    enableMemPattern: false,
  });
  try {
    const all = features(mono22k);
    const frames = all.length / BANDS;
    const beat = new Float32Array(frames).fill(-1000);
    const downbeat = new Float32Array(frames).fill(-1000);
    // 30 second windows that overlap by their unreliable edges
    for (let start = -BORDER; start < frames - BORDER; start += CHUNK - 2 * BORDER) {
      const first = Math.max(0, start);
      const stop = Math.min(start + CHUNK, frames);
      const length = Math.min(CHUNK, stop - start + BORDER);
      const window = new Float32Array(length * BANDS);
      window.set(all.subarray(first * BANDS, stop * BANDS), (first - start) * BANDS);
      const out = await session.run({ spect: new ort.Tensor('float32', window, [1, length, BANDS]) });
      const b = out.beat.data as Float32Array;
      const d = out.downbeat.data as Float32Array;
      for (let i = BORDER; i < length - BORDER && start + i < frames; i++) {
        beat[start + i] = b[i];
        downbeat[start + i] = d[i];
      }
      onProgress?.(Math.min(1, stop / frames));
    }
    const beats = peaks(beat);
    // a bar starts on a beat
    const nearest = (t: number) => beats.reduce((best, b) => (Math.abs(b - t) < Math.abs(best - t) ? b : best), beats[0] ?? t);
    return { beats, downbeats: [...new Set(peaks(downbeat).map(nearest))] };
  } finally {
    await session.release();
  }
}
