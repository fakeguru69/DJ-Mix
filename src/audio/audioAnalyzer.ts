/**
 * On-device music analysis (nothing is uploaded).
 *
 * 1. Onsets: spectral flux of a 11 kHz mono copy.
 * 2. Tempo and beat grid: the constant tempo + phase whose beat positions
 *    collect the most onset strength (assumes a steady tempo).
 * 3. Downbeat: the beat of the bar where bass hits and section changes land.
 * 4. Phrases: the bar offset (in 8-bar blocks) where the music changes most.
 * 5. Key: whole-track chroma matched against Krumhansl key profiles.
 */

export const ANALYSIS_VERSION = 11;

const CAMELOT_MINOR = ['5A', '12A', '7A', '2A', '9A', '4A', '11A', '6A', '1A', '8A', '3A', '10A']; // C, C#, D...
const CAMELOT_MAJOR = ['8B', '3B', '10B', '5B', '12B', '7B', '2B', '9B', '4B', '11B', '6B', '1B'];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];

export interface AnalyzedAudio {
  duration: number;
  bpm: number;
  musicalKey: string;
  energyScore: number;
  cueInSec: number;
  dropSec: number;
  breakdownSec: number;
  /** Whether the song has a real drop */
  hasDrop: boolean;
  outroStartSec: number;
  waveformPeaks: number[];
  analysisVersion: number;
  /** Time of the first bar line */
  gridOffsetSec: number;
  /** Which bar (0-7) starts an 8-bar phrase */
  phraseBar: number;
  /** Loudness of each bar, 0..1 relative to the loudest bars */
  barEnergy: number[];
  /** Bass level of each bar, 0..1 */
  barBass: number[];
  /** How much of each bar sounds sung (wavering tones), 0..1. An estimate, not a voice detector. */
  barVocal: number[];
  /** Level correction so songs play at a similar loudness */
  gainTrim: number;
  /** How sure the tempo detection is (0–1). Higher means half/double alternatives were weaker. */
  tempoConfidence: number;
  /** Established intelligent cue points (seconds) */
  intelligentCues: { label: string; sec: number }[];
}

export function extractWaveformPeaks(buffer: AudioBuffer, buckets = 240): number[] {
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : ch0;
  const step = Math.max(1, Math.floor(ch0.length / buckets));
  const peaks: number[] = [];
  let maxVal = 0.001;

  for (let b = 0; b < buckets; b++) {
    let peak = 0;
    const start = b * step;
    const stride = Math.max(1, Math.floor(step / 120));
    for (let i = 0; i < step; i += stride) {
      const idx = start + i;
      if (idx >= ch0.length) break;
      const amp = Math.max(Math.abs(ch0[idx]), Math.abs(ch1[idx]));
      if (amp > peak) peak = amp;
    }
    peaks.push(peak);
    if (peak > maxVal) maxVal = peak;
  }

  return peaks.map((p) => Number((p / maxVal).toFixed(3)));
}

/** In-place radix-2 FFT */
function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const vr = re[b] * cr - im[b] * ci;
        const vi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - vr;
        im[b] = im[a] - vi;
        re[a] += vr;
        im[a] += vi;
        const next = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = next;
      }
    }
  }
}

function toMono(buffer: AudioBuffer): { data: Float32Array; rate: number } {
  const factor = Math.max(1, Math.round(buffer.sampleRate / 11025));
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : ch0;
  const out = new Float32Array(Math.floor(ch0.length / factor));
  for (let i = 0; i < out.length; i++) {
    let s = 0;
    for (let k = 0; k < factor; k++) s += ch0[i * factor + k] + ch1[i * factor + k];
    out[i] = s / (2 * factor);
  }
  return { data: out, rate: buffer.sampleRate / factor };
}

interface Frames {
  fps: number;
  onset: Float32Array;
  lowOnset: Float32Array;
  energy: Float32Array;
  low: Float32Array;
  mid: Float32Array;
  /** Per-frame strength of tones whose pitch wavers, and of all clear tones: singing wavers, keyboards hold still */
  wobble: Float32Array;
  tones: Float32Array;
  chroma: Float64Array;
  /** Per-frame pitch content, 12 values per frame */
  notes: Float32Array;
  /** Seconds from a frame's start index to the time it describes */
  lag: number;
}

function computeFrames(mono: Float32Array, rate: number): Frames {
  const size = 1024;
  const hop = 128;
  const count = Math.max(1, Math.floor((mono.length - size) / hop));
  const onset = new Float32Array(count);
  const lowOnset = new Float32Array(count);
  const energy = new Float32Array(count);
  const low = new Float32Array(count);
  const mid = new Float32Array(count);
  const wobble = new Float32Array(count);
  const tones = new Float32Array(count);
  // tone positions of the last few frames, compared about a tenth of a second apart
  const history: number[][] = [];
  const LAG = 8;
  const chroma = new Float64Array(12);
  const notes = new Float32Array(count * 12);
  const window = new Float32Array(size);
  for (let i = 0; i < size; i++) window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1));

  const hzPerBin = rate / size;
  const lowTop = Math.ceil(180 / hzPerBin);
  const midFrom = Math.floor(300 / hzPerBin);
  const midTo = Math.ceil(3000 / hzPerBin);
  let prev = new Float32Array(size / 2);
  let cur = new Float32Array(size / 2);
  const re = new Float32Array(size);
  const im = new Float32Array(size);

  for (let f = 0; f < count; f++) {
    const base = f * hop;
    let sq = 0;
    for (let i = 0; i < size; i++) {
      const s = mono[base + i] || 0;
      sq += s * s;
      re[i] = s * window[i];
      im[i] = 0;
    }
    fft(re, im);
    let flux = 0;
    let lowFlux = 0;
    let lowSum = 0;
    let midSum = 0;
    for (let k = 1; k < size / 2; k++) {
      const mag = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
      cur[k] = Math.log1p(mag * 4);
      const diff = cur[k] - prev[k];
      if (diff > 0) {
        flux += diff;
        if (k <= lowTop) lowFlux += diff;
      }
      if (k <= lowTop) lowSum += mag * mag;
      if (k >= midFrom && k <= midTo) midSum += mag * mag;
      const hz = k * hzPerBin;
      // chroma: only spectral peaks between A2 and C7 (avoids kick/noise smear)
      if (f % 2 === 0 && hz >= 110 && hz <= 2100) {
        const l = Math.hypot(re[k - 1], im[k - 1]);
        const r = Math.hypot(re[k + 1], im[k + 1]);
        if (mag > l && mag >= r) {
          const a = Math.log(l + 1e-9);
          const b = Math.log(mag + 1e-9);
          const c = Math.log(r + 1e-9);
          const shift = Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / (a - 2 * b + c || 1)));
          const midi = 69 + 12 * Math.log2(((k + shift) * hzPerBin) / 440);
          const pc = ((Math.round(midi) % 12) + 12) % 12;
          chroma[pc] += Math.sqrt(mag);
          notes[f * 12 + pc] += Math.sqrt(mag);
        }
      }
    }
    const peaks: number[] = [];
    const before = history.length >= LAG ? history[history.length - LAG] : null;
    for (let k = Math.max(4, midFrom); k <= midTo && k < size / 2 - 4; k++) {
      const c = Math.hypot(re[k], im[k]);
      const l = Math.hypot(re[k - 1], im[k - 1]);
      const r = Math.hypot(re[k + 1], im[k + 1]);
      if (c <= l || c < r) continue;
      // a clear tone stands well above its surroundings; drum noise does not
      const floor = (Math.hypot(re[k - 4], im[k - 4]) + Math.hypot(re[k + 4], im[k + 4])) / 2;
      if (c < floor * 4 || c < 0.5) continue;
      const a = Math.log(l + 1e-9);
      const b = Math.log(c + 1e-9);
      const d = Math.log(r + 1e-9);
      const at = k + Math.max(-0.5, Math.min(0.5, (0.5 * (a - d)) / (a - 2 * b + d || 1)));
      peaks.push(at);
      tones[f] += c;
      if (!before) continue;
      let moved = Infinity;
      for (const q of before) moved = Math.min(moved, Math.abs(at - q) / at);
      // more than a held note drifts, less than a jump to another note
      if (moved > 0.003 && moved < 0.02) wobble[f] += c;
    }
    history.push(peaks);
    if (history.length > LAG) history.shift();
    onset[f] = f === 0 ? 0 : flux;
    lowOnset[f] = f === 0 ? 0 : lowFlux;
    energy[f] = Math.sqrt(sq / size);
    low[f] = Math.sqrt(lowSum) / size;
    mid[f] = Math.sqrt(midSum) / size;
    const t = prev;
    prev = cur;
    cur = t;
  }
  return { fps: rate / hop, onset, lowOnset, energy, low, mid, wobble, tones, chroma, notes, lag: (size * 0.75) / rate };
}

function sampleAt(arr: Float32Array, idx: number): number {
  const i = Math.floor(idx);
  if (i < 0 || i >= arr.length - 1) return 0;
  return arr[i] + (arr[i + 1] - arr[i]) * (idx - i);
}

/** Best phase (in frames) and mean onset strength for one beat period */
function combScore(onset: Float32Array, period: number): { score: number; phase: number } {
  let best = -1;
  let phase = 0;
  for (let p = 0; p < period; p += 1) {
    let sum = 0;
    let n = 0;
    for (let x = p; x < onset.length - 1; x += period) {
      sum += sampleAt(onset, x);
      n++;
    }
    const s = n ? sum / n : 0;
    if (s > best) {
      best = s;
      phase = p;
    }
  }
  return { score: best, phase };
}

function findBeatGrid(frames: Frames): { bpm: number; phaseSec: number; confidence: number } {
  const { fps, onset } = frames;
  if (onset.length < fps * 8) return { bpm: 120, phaseSec: 0, confidence: 0.3 };

  // Remove the slow-moving floor so only real hits remain
  const clean = new Float32Array(onset.length);
  const half = Math.round(fps * 0.25);
  let run = 0;
  for (let i = 0; i < Math.min(half, onset.length); i++) run += onset[i];
  for (let i = 0; i < onset.length; i++) {
    if (i + half < onset.length) run += onset[i + half];
    if (i - half - 1 >= 0) run -= onset[i - half - 1];
    const mean = run / (half * 2 + 1);
    clean[i] = Math.max(0, onset[i] + frames.lowOnset[i] - mean);
  }

  // Coarse tempo by autocorrelation
  const candidates: { bpm: number; score: number }[] = [];
  const ac = (lag: number) => {
    let s = 0;
    for (let i = 0; i + lag < clean.length - 1; i++) s += clean[i] * sampleAt(clean, i + lag);
    return s / (clean.length - lag);
  };
  for (let bpm = 72; bpm <= 180; bpm += 0.5) {
    const lag = (60 / bpm) * fps;
    // A true beat also repeats after 2 and 4 beats
    const score = ac(lag) + 0.6 * ac(lag * 2) + 0.4 * ac(lag * 4);
    // Mild preference for common dance/hip-hop tempos
    const prior = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 122) / 0.7, 2));
    candidates.push({ bpm, score: score * prior });
  }
  candidates.sort((a, b) => b.score - a.score);
  const coarse = candidates[0].bpm;

  // Fine tempo + phase over the whole track
  let bestBpm = coarse;
  let bestScore = -1;
  let bestPhase = 0;
  for (let bpm = coarse - 1; bpm <= coarse + 1; bpm += 0.02) {
    const { score, phase } = combScore(clean, (60 / bpm) * fps);
    if (score > bestScore) {
      bestScore = score;
      bestBpm = bpm;
      bestPhase = phase;
    }
  }
  // Half / double-time correction (established method)
  // Compare the winning tempo against half and double.
  // Only a tempo outside the common dance range (90–150) is halved or doubled into it.
  // Half speed always lines up with half the hits, so its score alone proves nothing.
  const halfBpm = bestBpm / 2;
  const dbl = bestBpm * 2;
  const scoreAt = (bpm: number) => {
    if (bpm < 60 || bpm > 200) return -1;
    return combScore(clean, (60 / bpm) * fps).score;
  };
  const sMain = bestScore;
  const sHalf = scoreAt(halfBpm);
  const sDbl = scoreAt(dbl);
  const inRange = (b: number) => b >= 90 && b <= 150;
  let chosen = bestBpm;
  if (sHalf > sMain * 0.92 && inRange(halfBpm) && !inRange(bestBpm)) chosen = halfBpm;
  else if (sDbl > sMain * 0.92 && inRange(dbl) && !inRange(bestBpm)) chosen = dbl;
  if (chosen !== bestBpm) {
    const r = combScore(clean, (60 / chosen) * fps);
    bestBpm = chosen;
    bestPhase = r.phase;
    bestScore = r.score;
  }

  // Confidence: how dominant the chosen tempo is versus its nearest rivals
  const rivals = [sMain, sHalf, sDbl].filter((s) => s > 0);
  const top = Math.max(...rivals);
  const second = rivals.sort((a, b) => b - a)[1] || 0;
  const confidence = Math.max(0.1, Math.min(0.99, (top - second) / (top || 1) * 1.4 + 0.3));

  const beat = 60 / bestBpm;
  // Off-beat hats and bass can out-shout the beat; the kick (a sudden jump in
  // low-end level) decides between the on-beat and the off-beat.
  const kick = new Float32Array(frames.low.length);
  for (let i = 3; i < kick.length; i++) kick[i] = Math.max(0, frames.low[i] - frames.low[i - 3]);
  const period = beat * fps;
  const at = (phase: number) => {
    let sum = 0;
    for (let x = phase; x < kick.length - 4; x += period) {
      let peak = 0;
      for (let d = -3; d <= 3; d++) peak = Math.max(peak, sampleAt(kick, x + d));
      sum += peak;
    }
    return sum;
  };
  if (at(bestPhase + period / 2) > at(bestPhase) * 1.15) bestPhase += period / 2;
  let phaseSec = bestPhase / fps + frames.lag;
  phaseSec = ((phaseSec % beat) + beat) % beat;
  if (beat - phaseSec < 0.05) phaseSec = 0;
  return { bpm: Number(bestBpm.toFixed(2)), phaseSec, confidence: Number(confidence.toFixed(2)) };
}

function meanBetween(arr: Float32Array, fps: number, from: number, to: number): number {
  const a = Math.max(0, Math.floor(from * fps));
  const b = Math.min(arr.length, Math.ceil(to * fps));
  let s = 0;
  for (let i = a; i < b; i++) s += arr[i];
  return b > a ? s / (b - a) : 0;
}

/** Pick the downbeat among the 4 beats of a bar */
function findDownbeat(frames: Frames, phaseSec: number, beat: number, duration: number): number {
  const beats: { e: number; low: number; kick: number }[] = [];
  for (let t = phaseSec; t < duration - beat; t += beat) {
    let kick = 0;
    const c = Math.round((t - frames.lag) * frames.fps);
    for (let i = c - 3; i <= c + 3; i++) kick = Math.max(kick, frames.lowOnset[i] || 0);
    beats.push({
      e: meanBetween(frames.energy, frames.fps, t, t + beat),
      low: meanBetween(frames.low, frames.fps, t, t + beat),
      kick,
    });
  }
  // Chords and bass notes usually change on the first beat of a bar
  const noteWindow = (from: number) => {
    const v = new Array(12).fill(0);
    const a = Math.max(0, Math.floor((phaseSec + from * beat) * frames.fps));
    const b = Math.min(frames.onset.length, Math.floor((phaseSec + (from + 2) * beat) * frames.fps));
    for (let f = a; f < b; f++) for (let p = 0; p < 12; p++) v[p] += frames.notes[f * 12 + p];
    const len = Math.hypot(...v) || 1;
    return v.map((x) => x / len);
  };
  const scores = [0, 0, 0, 0];
  const harmony = [0, 0, 0, 0];
  for (let i = 2; i < beats.length - 2; i++) {
    const a = noteWindow(i - 2);
    const b = noteWindow(i);
    harmony[i % 4] += 1 - a.reduce((sum, x, p) => sum + x * b[p], 0);
  }
  const maxE = Math.max(1e-6, ...beats.map((b) => b.e));
  const maxLow = Math.max(1e-6, ...beats.map((b) => b.low));
  const maxKick = Math.max(1e-6, ...beats.map((b) => b.kick));
  const avg = (from: number, key: 'e' | 'low') => {
    let s = 0;
    for (let i = from; i < from + 4; i++) s += beats[i]?.[key] ?? 0;
    return s / 4;
  };
  for (let i = 4; i < beats.length - 4; i++) {
    // Sections change on bar lines, so a jump here is strong evidence
    const change =
      Math.abs(avg(i, 'e') - avg(i - 4, 'e')) / maxE + Math.abs(avg(i, 'low') - avg(i - 4, 'low')) / maxLow;
    scores[i % 4] += change * change * 3 + 0.15 * (beats[i].kick / maxKick) + 0.1 * (beats[i].low / maxLow);
  }
  const maxScore = Math.max(1e-6, ...scores);
  const maxHarmony = Math.max(1e-6, ...harmony);
  for (let k = 0; k < 4; k++) scores[k] = scores[k] / maxScore + 1.2 * (harmony[k] / maxHarmony);
  let best = 0;
  for (let k = 1; k < 4; k++) if (scores[k] > scores[best]) best = k;
  return phaseSec + best * beat;
}

function findPhraseBar(barEnergy: number[], barBass: number[], barVocal: number[]): number {
  const scores = new Array(8).fill(0);
  for (let i = 1; i < barEnergy.length; i++) {
    const d =
      Math.abs(barEnergy[i] - barEnergy[i - 1]) +
      Math.abs(barBass[i] - barBass[i - 1]) +
      0.5 * Math.abs(barVocal[i] - barVocal[i - 1]);
    scores[i % 8] += d * d;
  }
  let best = 0;
  for (let k = 1; k < 8; k++) if (scores[k] > scores[best] * 1.05) best = k;
  return best;
}

function estimateKey(chroma: Float64Array): string {
  const mean = (a: ArrayLike<number>) => Array.from(a).reduce((s, v) => s + v, 0) / a.length;
  const correlate = (profile: number[], root: number) => {
    const mx = mean(chroma);
    const my = mean(profile);
    let num = 0;
    let dx = 0;
    let dy = 0;
    for (let i = 0; i < 12; i++) {
      const x = chroma[(i + root) % 12] - mx;
      const y = profile[i] - my;
      num += x * y;
      dx += x * x;
      dy += y * y;
    }
    return num / (Math.sqrt(dx * dy) || 1);
  };
  let best = -2;
  let key = '8A';
  for (let root = 0; root < 12; root++) {
    const min = correlate(MINOR_PROFILE, root);
    const maj = correlate(MAJOR_PROFILE, root);
    if (min > best) {
      best = min;
      key = CAMELOT_MINOR[root];
    }
    if (maj > best) {
      best = maj;
      key = CAMELOT_MAJOR[root];
    }
  }
  return key;
}

function percentile(values: number[], p: number): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
}

export function analyzeAudioBuffer(buffer: AudioBuffer): AnalyzedAudio {
  const duration = buffer.duration;
  const { data, rate } = toMono(buffer);
  const frames = computeFrames(data, rate);
  const { bpm, phaseSec, confidence } = findBeatGrid(frames);
  const beat = 60 / bpm;
  const bar = beat * 4;
  const gridOffsetSec = findDownbeat(frames, phaseSec, beat, duration) % bar;

  const rawE: number[] = [];
  const rawLow: number[] = [];
  const rawVocal: number[] = [];
  for (let t = gridOffsetSec; t + bar * 0.5 < duration; t += bar) {
    const e = meanBetween(frames.energy, frames.fps, t, t + bar);
    const low = meanBetween(frames.low, frames.fps, t, t + bar);
    const tone = meanBetween(frames.tones, frames.fps, t, t + bar);
    const wavering = meanBetween(frames.wobble, frames.fps, t, t + bar);
    rawE.push(e);
    rawLow.push(low);
    // share of the tones that waver; a third of them or more counts as fully sung
    rawVocal.push(Math.min(1, (wavering / (tone + 1e-9)) * 3));
  }
  const refE = percentile(rawE, 0.95) || 1;
  const refLow = percentile(rawLow, 0.95) || 1;
  const norm = (v: number, ref: number) => Number(Math.min(1, v / ref).toFixed(3));
  const barEnergy = rawE.map((v) => norm(v, refE));
  const barBass = rawLow.map((v) => norm(v, refLow));
  const barVocal = rawVocal.map((v) => Number(v.toFixed(3)));
  const phraseBar = findPhraseBar(barEnergy, barBass, barVocal);

  const n = barEnergy.length;
  const barTime = (i: number) => Math.min(duration, gridOffsetSec + i * bar);
  const avg = (from: number, len: number) => {
    let s = 0;
    let c = 0;
    for (let i = Math.max(0, from); i < Math.min(n, from + len); i++) {
      s += barEnergy[i] * 0.6 + barBass[i] * 0.4;
      c++;
    }
    return c ? s / c : 0;
  };

  // Cue-in: first bar that is audible
  let cueBar = barEnergy.findIndex((e) => e > 0.12);
  if (cueBar < 0) cueBar = 0;

  // Phrase boundaries after the cue-in
  const bounds: number[] = [];
  for (let i = phraseBar; i < n; i += 8) if (i > cueBar) bounds.push(i);

  // Drop: biggest lift on a phrase boundary in the first 60%
  let dropBar = bounds[0] ?? cueBar;
  let bestLift = -9;
  for (const i of bounds) {
    if (i > n * 0.6) break;
    const lift = avg(i, 8) - avg(i - 8, 8) + 0.35 * avg(i, 8) - (i / n) * 0.15;
    if (lift > bestLift) {
      bestLift = lift;
      dropBar = i;
    }
  }

  // many songs have no drop: the best section is then only a little louder than the one before
  // A drop is a section change AND the low end arriving. Louder mids alone are a filter opening, not a drop.
  const avgBass = (from: number, len: number) => {
    let s = 0;
    let c = 0;
    for (let i = Math.max(0, from); i < Math.min(n, from + len); i++) {
      s += barBass[i];
      c++;
    }
    return c ? s / c : 0;
  };
  const hasDrop =
    avg(dropBar, 8) - avg(dropBar - 8, 8) >= 0.16 &&
    avg(dropBar, 8) >= 0.55 &&
    avgBass(dropBar, 4) >= 0.48 &&
    avgBass(dropBar, 4) - avgBass(dropBar - 4, 4) >= 0.15 &&
    avg(dropBar, 8) >= avg(dropBar - 8, 8) * 1.25;

  const section = new Float64Array(12);
  const fromFrame = Math.max(0, Math.floor((barTime(dropBar) - frames.lag) * frames.fps));
  const toFrame = Math.min(frames.notes.length / 12, Math.floor((barTime(dropBar) + 8 * bar - frames.lag) * frames.fps));
  for (let f = fromFrame; f < toFrame; f++) {
    for (let p = 0; p < 12; p++) section[p] += frames.notes[f * 12 + p];
  }
  const sectionLoud = section.reduce((s, v) => s + v, 0);
  const musicalKey = sectionLoud > 8 ? estimateKey(section) : estimateKey(frames.chroma);

  // Breakdown: quietest phrase after the drop
  let breakBar = Math.floor(n * 0.6);
  let quiet = 9;
  for (const i of bounds) {
    if (i <= dropBar || i + 8 > n * 0.85) continue;
    if (avg(i, 8) < quiet) {
      quiet = avg(i, 8);
      breakBar = i;
    }
  }

  // Outro: last big fall in energy on a phrase boundary, else last 16 bars
  let outroBar = 0;
  for (const i of bounds) {
    if (i >= n * 0.6 && i <= n - 4 && avg(i, 8) < avg(i - 8, 8) * 0.85) outroBar = i;
  }
  if (!outroBar) outroBar = [...bounds].reverse().find((i) => i <= n - 12) ?? Math.floor(n * 0.8);

  // Target a consistent perceived loudness across tracks.
  // Use a higher percentile so peaks do not dominate, and clamp more tightly.
  const loud = percentile(rawE, 0.82);
  const target = 0.18;
  const gainTrim = Number(Math.max(0.45, Math.min(2.2, target / (loud || target))).toFixed(2));
  const bassShare = barBass.reduce((s, v) => s + v, 0) / (n || 1);
  const energyScore = Number(
    Math.max(0.1, Math.min(0.99, loud * 1.8 + bassShare * 0.2 + (bpm - 70) / 400)).toFixed(2)
  );

  return {
    duration,
    bpm,
    musicalKey,
    energyScore,
    cueInSec: barTime(cueBar),
    dropSec: barTime(dropBar),
    breakdownSec: barTime(breakBar),
    outroStartSec: barTime(outroBar),
    waveformPeaks: extractWaveformPeaks(buffer, 240),
    analysisVersion: ANALYSIS_VERSION,
    gridOffsetSec,
    phraseBar,
    barEnergy,
    barBass,
    barVocal,
    gainTrim,
    hasDrop,
    tempoConfidence: confidence,
    intelligentCues: [
      { label: 'First phrase', sec: barTime(cueBar) },
      { label: 'Drop', sec: barTime(dropBar) },
      { label: 'Breakdown', sec: barTime(breakBar) },
      { label: 'Outro', sec: barTime(outroBar) },
    ],
  };
}
