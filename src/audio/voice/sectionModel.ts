/**
 * Finds where a song's sections change (verse, chorus, break …) and where its bars start, with the
 * All-In-One model. The model wants the song in four parts (bass, drums, other, voice). A phone cannot
 * afford the separator it was trained with, so the voice comes from Spleeter and the rest is split
 * roughly from the spectrum: short hits are drums, sustained low sound is bass.
 * Read in one-minute pieces to keep memory down; tested to find the same changes as reading it whole.
 */
import * as ort from 'onnxruntime-web/wasm';

const FRAME = 2048;
const HOP = 441; // 100 frames a second
const BANDS = 81;
const WINDOW = 6000;
const CONTEXT = 800;

let model: Promise<ort.InferenceSession> | null = null;
function load(base: string) {
  return (model ??= (async () => {
    const res = await fetch(`${base}models/sections/allin1.onnx`);
    if (!res.ok) throw new Error(`section model: ${res.status}`);
    return ort.InferenceSession.create(new Uint8Array(await res.arrayBuffer()), {
      executionProviders: ['wasm'],
      // give memory back between pieces instead of hoarding it
      enableCpuMemArena: false,
      enableMemPattern: false,
    });
  })());
}

/** Triangular filters, 12 a octave from 30 Hz to 17 kHz, over 2048-point FFT bins */
function filters(): { start: number; weights: number[] }[] {
  const centres: number[] = [];
  for (let n = -48; n <= 64; n++) {
    const hz = 440 * 2 ** (n / 12);
    if (hz < 30 || hz > 17000) continue;
    const bin = Math.round((hz * FRAME) / 44100);
    if (centres[centres.length - 1] !== bin) centres.push(bin);
  }
  return centres.slice(2).map((end, k) => {
    const start = centres[k];
    const mid = centres[k + 1];
    const weights = Array.from({ length: end - start }, (_, j) => {
      const i = start + j;
      return i < mid ? (i - start) / (mid - start) : (end - i) / (end - mid);
    });
    const sum = weights.reduce((a, b) => a + b, 0);
    return { start, weights: weights.map((w) => w / sum) };
  });
}

function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j |= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const wr = Math.cos((-2 * Math.PI) / len);
    const wi = Math.sin((-2 * Math.PI) / len);
    for (let i = 0; i < n; i += len) {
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
}

const median = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1];

export interface Structure {
  /** Seconds at which a new section starts */
  sections: number[];
  /** Seconds of the first beat of each bar */
  downbeats: number[];
}

/**
 * @param mono the song at 44.1 kHz
 * @param voiceShare how much of the power is voice, for a time (seconds) and frequency (Hz)
 */
export async function findStructure(
  mono: Float32Array,
  voiceShare: (sec: number, hz: number) => number,
  base: string,
  onProgress: (share: number) => void
): Promise<Structure> {
  const session = await load(base);
  const bank = filters();
  const T = Math.ceil(mono.length / HOP);
  const voice = new Float32Array(T * BANDS);
  const rest = new Float32Array(T * BANDS);
  const hann = Float32Array.from({ length: FRAME }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FRAME - 1)));
  const re = new Float32Array(FRAME);
  const im = new Float32Array(FRAME);
  const mag = new Float32Array(FRAME / 2);
  for (let t = 0; t < T; t++) {
    for (let i = 0; i < FRAME; i++) {
      re[i] = (mono[t * HOP - FRAME / 2 + i] || 0) * hann[i];
      im[i] = 0;
    }
    fft(re, im);
    for (let k = 0; k < FRAME / 2; k++) mag[k] = Math.hypot(re[k], im[k]);
    bank.forEach(({ start, weights }, b) => {
      let total = 0;
      for (let j = 0; j < weights.length; j++) total += weights[j] * mag[start + j];
      const share = voiceShare((t * HOP) / 44100, ((start + weights.length / 2) * 44100) / FRAME);
      voice[t * BANDS + b] = total * Math.sqrt(share);
      rest[t * BANDS + b] = total * Math.sqrt(1 - share);
    });
  }

  // bands 0..lowBands-1 are under 200 Hz
  const lowBands = bank.filter((f) => ((f.start + f.weights.length / 2) * 44100) / FRAME < 200).length;
  const stems = new Float32Array(4 * T * BANDS); // bass, drums, other, voice
  for (let t = 0; t < T; t++) {
    for (let b = 0; b < BANDS; b++) {
      const overTime: number[] = [];
      for (let d = -8; d <= 8; d++) overTime.push(rest[Math.min(T - 1, Math.max(0, t + d)) * BANDS + b]);
      const overBands: number[] = [];
      for (let d = -4; d <= 4; d++) overBands.push(rest[t * BANDS + Math.min(BANDS - 1, Math.max(0, b + d))]);
      const held = median(overTime) ** 2;
      const hit = median(overBands) ** 2;
      const drums = rest[t * BANDS + b] * (hit / (hit + held + 1e-9));
      const tonal = rest[t * BANDS + b] - drums;
      const at = t * BANDS + b;
      const log = (x: number) => Math.log10(1 + x);
      stems[at] = log(b < lowBands ? tonal : 0);
      stems[T * BANDS + at] = log(drums);
      stems[2 * T * BANDS + at] = log(b < lowBands ? 0 : tonal);
      stems[3 * T * BANDS + at] = log(voice[at]);
    }
  }

  const boundary = new Float32Array(T);
  const downbeat = new Float32Array(T);
  for (let done = 0; done < T; ) {
    let from = Math.max(0, done - CONTEXT);
    const to = Math.min(T, from + WINDOW);
    from = Math.max(0, to - WINDOW);
    const len = to - from;
    const piece = new Float32Array(4 * len * BANDS);
    for (let s = 0; s < 4; s++) piece.set(stems.subarray((s * T + from) * BANDS, (s * T + to) * BANDS), s * len * BANDS);
    const out = await session.run({ spectrogram: new ort.Tensor('float32', piece, [1, 4, len, BANDS]) });
    const end = to === T ? T : to - CONTEXT;
    for (let t = done; t < end; t++) {
      boundary[t] = 1 / (1 + Math.exp(-(out.boundary.data as Float32Array)[t - from]));
      downbeat[t] = 1 / (1 + Math.exp(-(out.downbeat.data as Float32Array)[t - from]));
    }
    done = end;
    onProgress(done / T);
  }

  const isPeak = (v: Float32Array, i: number, r: number) => {
    for (let j = Math.max(0, i - r); j <= Math.min(T - 1, i + r); j++) if (v[j] > v[i]) return false;
    return true;
  };
  const peaks = new Float32Array(T);
  for (let i = 0; i < T; i++) if (isPeak(boundary, i, 48)) peaks[i] = boundary[i];
  // a change is the strongest peak within 12 seconds either side
  const sections: number[] = [];
  for (let i = 1; i < T; i++) if (peaks[i] > 0 && isPeak(peaks, i, 1200)) sections.push(i / 100);
  const downbeats: number[] = [];
  for (let i = 0; i < T; i++) if (downbeat[i] > 0.2 && isPeak(downbeat, i, 70)) downbeats.push(i / 100);
  return { sections, downbeats };
}
