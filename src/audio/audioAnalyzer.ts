/**
 * Client-side audio DSP analyzer for local uploaded audio files.
 * Extracts waveform peaks, BPM (autocorrelation on energy onsets),
 * structural energy cues (cue-in, drop, breakdown, outro), and a rough
 * Camelot musical key estimate—zero cloud uploads, 100% private on-device.
 */

const CAMELOT_MINOR = ['5A', '12A', '7A', '2A', '9A', '4A', '11A', '6A', '1A', '8A', '3A', '10A']; // C, C#, D...
const CAMELOT_MAJOR = ['8B', '3B', '10B', '5B', '12B', '7B', '2B', '9B', '4B', '11B', '6B', '1B'];

export interface AnalyzedAudio {
  duration: number;
  bpm: number;
  musicalKey: string;
  energyScore: number;
  cueInSec: number;
  dropSec: number;
  breakdownSec: number;
  outroStartSec: number;
  waveformPeaks: number[];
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

function estimateBpm(buffer: AudioBuffer): number {
  const sr = buffer.sampleRate;
  const ch0 = buffer.getChannelData(0);
  // Analyze up to 45s from the middle of the track for strongest beat presence
  const startSample = Math.floor(Math.min(buffer.length * 0.2, sr * 15));
  const maxSamples = Math.min(buffer.length - startSample, sr * 45);
  if (maxSamples < sr * 4) return 120;

  const hop = Math.floor(sr / 100); // ~100Hz envelope
  const frameCount = Math.floor(maxSamples / hop);
  const env = new Float32Array(frameCount);

  for (let f = 0; f < frameCount; f++) {
    let sum = 0;
    const base = startSample + f * hop;
    for (let i = 0; i < hop; i += 4) {
      const s = ch0[base + i] || 0;
      sum += s * s;
    }
    env[f] = Math.sqrt(sum / (hop / 4));
  }

  // Onset strength (positive half-wave rectified delta)
  const onset = new Float32Array(frameCount);
  for (let f = 1; f < frameCount; f++) {
    const diff = env[f] - env[f - 1];
    onset[f] = diff > 0 ? diff : 0;
  }

  // Autocorrelate across lags corresponding to 75..158 BPM
  const fps = sr / hop;
  let bestLag = Math.round((60 / 120) * fps);
  let bestScore = -1;

  for (let bpm = 76; bpm <= 158; bpm += 1) {
    const lag = Math.round((60 / bpm) * fps);
    if (lag >= frameCount) continue;
    let score = 0;
    for (let i = 0; i < frameCount - lag; i++) {
      score += onset[i] * onset[i + lag];
    }
    // Slight preference prior toward common dance/hip-hop range (90–140)
    const prior = bpm >= 90 && bpm <= 140 ? 1.06 : 0.96;
    if (score * prior > bestScore) {
      bestScore = score * prior;
      bestLag = lag;
    }
  }

  let estimated = Math.round((60 * fps) / bestLag);
  while (estimated < 76) estimated *= 2;
  while (estimated > 160) estimated = Math.round(estimated / 2);
  return estimated;
}

function estimateKey(buffer: AudioBuffer): string {
  // Lightweight Goertzel chroma energy scan on a 6s slice from track center
  const sr = buffer.sampleRate;
  const ch = buffer.getChannelData(0);
  const start = Math.floor(buffer.length * 0.35);
  const sliceLen = Math.min(ch.length - start, Math.floor(sr * 1.5));
  if (sliceLen < 1024) return '8A';

  const chroma = new Float32Array(12);
  // Check octaves 3 & 4
  for (let pc = 0; pc < 12; pc++) {
    let energy = 0;
    for (const octave of [3, 4]) {
      const midi = 12 * (octave + 1) + pc;
      const freq = 440 * Math.pow(2, (midi - 69) / 12);
      const omega = (2 * Math.PI * freq) / sr;
      const coeff = 2 * Math.cos(omega);
      let s1 = 0;
      let s2 = 0;
      const N = Math.min(sliceLen, 8192);
      for (let i = 0; i < N; i++) {
        const s0 = ch[start + i] + coeff * s1 - s2;
        s2 = s1;
        s1 = s0;
      }
      energy += s1 * s1 + s2 * s2 - coeff * s1 * s2;
    }
    chroma[pc] = Math.max(0, energy);
  }

  let bestPc = 9; // default A
  let bestVal = -1;
  let minorBias = 0;
  for (let pc = 0; pc < 12; pc++) {
    const minScore = chroma[pc] + 0.65 * chroma[(pc + 3) % 12] + 0.85 * chroma[(pc + 7) % 12];
    const majScore = chroma[pc] + 0.65 * chroma[(pc + 4) % 12] + 0.85 * chroma[(pc + 7) % 12];
    if (minScore > bestVal) {
      bestVal = minScore;
      bestPc = pc;
      minorBias = 1;
    }
    if (majScore > bestVal) {
      bestVal = majScore;
      bestPc = pc;
      minorBias = 0;
    }
  }

  return minorBias ? CAMELOT_MINOR[bestPc] : CAMELOT_MAJOR[bestPc];
}

export function analyzeAudioBuffer(buffer: AudioBuffer): AnalyzedAudio {
  const duration = buffer.duration;
  const peaks = extractWaveformPeaks(buffer, 240);
  const bpm = estimateBpm(buffer);
  const musicalKey = estimateKey(buffer);

  // Cue-in: first peak > 0.14
  let cueInIdx = peaks.findIndex((p) => p > 0.14);
  if (cueInIdx < 0) cueInIdx = 0;
  const cueInSec = (cueInIdx / peaks.length) * duration;

  // Overall energy score from upper-half peaks
  const avgEnergy = peaks.reduce((acc, p) => acc + p, 0) / peaks.length;
  const energyScore = Number(Math.min(0.99, Math.max(0.28, avgEnergy * 1.18)).toFixed(2));

  // Find strongest energy jump in first 45% for Drop
  let bestDropIdx = Math.floor(peaks.length * 0.22);
  let bestJump = -1;
  for (let i = Math.floor(peaks.length * 0.08); i < Math.floor(peaks.length * 0.48); i++) {
    const before = (peaks[i - 3] + peaks[i - 2] + peaks[i - 1]) / 3;
    const after = (peaks[i] + peaks[i + 1] + peaks[i + 2] + peaks[i + 3]) / 4;
    const jump = after - before * 0.65;
    if (jump > bestJump) {
      bestJump = jump;
      bestDropIdx = i;
    }
  }
  const dropSec = Math.max(cueInSec + 4, (bestDropIdx / peaks.length) * duration);

  // Breakdown: lowest energy pocket between 48% and 78%
  let breakIdx = Math.floor(peaks.length * 0.6);
  let minVal = 999;
  for (let i = Math.floor(peaks.length * 0.48); i < Math.floor(peaks.length * 0.78); i++) {
    const local = (peaks[i - 1] + peaks[i] + peaks[i + 1]) / 3;
    if (local < minVal) {
      minVal = local;
      breakIdx = i;
    }
  }
  const breakdownSec = (breakIdx / peaks.length) * duration;

  // Outro: 18–22% from end or where sustained energy drops
  const outroStartSec = Math.max(dropSec + 8, duration * 0.78);

  return {
    duration,
    bpm,
    musicalKey,
    energyScore,
    cueInSec,
    dropSec,
    breakdownSec,
    outroStartSec,
    waveformPeaks: peaks,
  };
}
