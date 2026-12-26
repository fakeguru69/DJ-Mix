/**
 * Generates 5 genuinely musical, full-phrase electronic / hip-hop demo tracks
 * directly into Web Audio buffers so users can immediately hear beat-synced
 * creative DJ transitions, scratches, backspins, risers, and drops.
 */

type DemoKey = 'hiphop' | 'deephouse' | 'techhouse' | 'festival' | 'dnb';

const DEMO_SAMPLE_RATE = 22050; // Crisp, fast offline rendering, tiny memory footprint

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function addKick(
  L: Float32Array,
  R: Float32Array,
  startSec: number,
  sr: number,
  vol: number,
  pitchStart = 148,
  pitchEnd = 42,
  decay = 0.24
): void {
  const start = Math.floor(startSec * sr);
  const len = Math.floor(decay * sr);
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const idx = start + i;
    if (idx < 0 || idx >= L.length) continue;
    const t = i / sr;
    const freq = pitchEnd + (pitchStart - pitchEnd) * Math.exp(-t * 28);
    phase += (2 * Math.PI * freq) / sr;
    const env = Math.exp(-t * (6.5 / decay)) * (1 - Math.exp(-t * 600));
    const click = Math.sin(2 * Math.PI * 1200 * t) * Math.exp(-t * 140) * 0.16;
    const sample = Math.tanh((Math.sin(phase) + click) * 1.4) * env * vol;
    L[idx] += sample;
    R[idx] += sample;
  }
}

function addSnare(
  L: Float32Array,
  R: Float32Array,
  startSec: number,
  sr: number,
  vol: number,
  tight = 1
): void {
  const start = Math.floor(startSec * sr);
  const decay = 0.18 / tight;
  const len = Math.floor(decay * sr);
  let seed = start * 1664525 + 1013904223;
  for (let i = 0; i < len; i++) {
    const idx = start + i;
    if (idx < 0 || idx >= L.length) continue;
    const t = i / sr;
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const noise = (seed / 0xffffffff) * 2 - 1;
    const body = Math.sin(2 * Math.PI * (195 + 120 * Math.exp(-t * 35)) * t) * Math.exp(-t * 26 * tight);
    const env = Math.exp(-t * 18 * tight);
    const s = (noise * 0.65 * env + body * 0.5) * vol;
    L[idx] += s * 0.96;
    R[idx] += s * 1.04;
  }
}

function addHat(
  L: Float32Array,
  R: Float32Array,
  startSec: number,
  sr: number,
  vol: number,
  open = false,
  pan = 0
): void {
  const start = Math.floor(startSec * sr);
  const len = Math.floor((open ? 0.16 : 0.045) * sr);
  let seed = start * 22695477 + 1;
  let prev = 0;
  for (let i = 0; i < len; i++) {
    const idx = start + i;
    if (idx < 0 || idx >= L.length) continue;
    const t = i / sr;
    seed = (seed * 22695477 + 1) >>> 0;
    const n = (seed / 0xffffffff) * 2 - 1;
    const hp = n - prev * 0.86; // simple crisp high-pass
    prev = n;
    const env = Math.exp(-t * (open ? 18 : 68));
    const s = hp * env * vol;
    L[idx] += s * (1 - Math.max(0, pan) * 0.5);
    R[idx] += s * (1 + Math.min(0, pan) * 0.5);
  }
}

function addBass(
  L: Float32Array,
  R: Float32Array,
  startSec: number,
  durSec: number,
  sr: number,
  midi: number,
  vol: number,
  style: 'sub' | 'pluck' | 'growl' | 'wobble'
): void {
  const start = Math.floor(startSec * sr);
  const len = Math.floor(durSec * sr);
  const f = midiToFreq(midi);
  let lp = 0;
  for (let i = 0; i < len; i++) {
    const idx = start + i;
    if (idx < 0 || idx >= L.length) continue;
    const t = i / sr;
    const env = Math.min(1, t / 0.008) * Math.exp(-t * (style === 'pluck' ? 7.5 : style === 'sub' ? 2.4 : 3.2));
    const p = (f * t) % 1;
    let raw = 0;
    if (style === 'sub') {
      raw = Math.sin(2 * Math.PI * f * t) * 0.85 + Math.sin(4 * Math.PI * f * t) * 0.18;
    } else if (style === 'pluck') {
      const saw = p * 2 - 1;
      const cutoff = 0.08 + 0.35 * Math.exp(-t * 14);
      lp += cutoff * (saw - lp);
      raw = lp * 0.9 + Math.sin(2 * Math.PI * f * t) * 0.55;
    } else if (style === 'growl') {
      const saw1 = p * 2 - 1;
      const saw2 = ((f * 1.007 * t) % 1) * 2 - 1;
      const lfo = 0.12 + 0.25 * (0.5 + 0.5 * Math.sin(2 * Math.PI * 3.5 * t));
      lp += lfo * ((saw1 + saw2) * 0.5 - lp);
      raw = Math.tanh(lp * 2.2) * 0.65 + Math.sin(2 * Math.PI * f * 0.5 * t) * 0.45;
    } else {
      const saw = p * 2 - 1;
      const cutoff = 0.06 + 0.32 * (0.5 + 0.5 * Math.sin(2 * Math.PI * 6 * t));
      lp += cutoff * (saw - lp);
      raw = Math.tanh(lp * 2.0) * 0.7 + Math.sin(2 * Math.PI * f * t) * 0.45;
    }
    const s = raw * env * vol;
    L[idx] += s;
    R[idx] += s;
  }
}

function addChordPad(
  L: Float32Array,
  R: Float32Array,
  startSec: number,
  durSec: number,
  sr: number,
  notes: number[],
  vol: number,
  bright = 0.12
): void {
  const start = Math.floor(startSec * sr);
  const len = Math.floor(durSec * sr);
  let lpL = 0;
  let lpR = 0;
  const freqs = notes.map(midiToFreq);
  for (let i = 0; i < len; i++) {
    const idx = start + i;
    if (idx < 0 || idx >= L.length) continue;
    const t = i / sr;
    const att = Math.min(1, t / Math.min(0.18, durSec * 0.25));
    const rel = Math.min(1, (durSec - t) / Math.min(0.28, durSec * 0.3));
    const env = att * rel;
    let sumL = 0;
    let sumR = 0;
    for (let n = 0; n < freqs.length; n++) {
      const f = freqs[n];
      const s1 = ((f * 0.996 * t) % 1) * 2 - 1;
      const s2 = ((f * 1.004 * t) % 1) * 2 - 1;
      sumL += s1;
      sumR += s2;
    }
    lpL += bright * (sumL / freqs.length - lpL);
    lpR += bright * (sumR / freqs.length - lpR);
    L[idx] += lpL * env * vol;
    R[idx] += lpR * env * vol;
  }
}

function addLead(
  L: Float32Array,
  R: Float32Array,
  startSec: number,
  durSec: number,
  sr: number,
  midi: number,
  vol: number,
  detune = 0.006
): void {
  const start = Math.floor(startSec * sr);
  const len = Math.floor(durSec * sr);
  const f = midiToFreq(midi);
  let lpL = 0;
  let lpR = 0;
  for (let i = 0; i < len; i++) {
    const idx = start + i;
    if (idx < 0 || idx >= L.length) continue;
    const t = i / sr;
    const env = Math.min(1, t / 0.01) * Math.exp(-t * 3.8);
    const sL = ((f * (1 - detune) * t) % 1) * 2 - 1;
    const sR = ((f * (1 + detune) * t) % 1) * 2 - 1;
    const cut = 0.1 + 0.42 * Math.exp(-t * 8);
    lpL += cut * (sL - lpL);
    lpR += cut * (sR - lpR);
    L[idx] += lpL * env * vol;
    R[idx] += lpR * env * vol;
  }
}

function addRiser(
  L: Float32Array,
  R: Float32Array,
  startSec: number,
  durSec: number,
  sr: number,
  vol: number
): void {
  const start = Math.floor(startSec * sr);
  const len = Math.floor(durSec * sr);
  let seed = 987654321;
  let bp = 0;
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const idx = start + i;
    if (idx < 0 || idx >= L.length) continue;
    const p = i / len;
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const n = (seed / 0xffffffff) * 2 - 1;
    const cut = 0.03 + 0.55 * p * p;
    bp += cut * (n - bp);
    const toneFreq = 220 + 1320 * p * p;
    phase += (2 * Math.PI * toneFreq) / sr;
    const env = Math.pow(p, 1.8) * (1 - Math.max(0, (p - 0.96) / 0.04));
    const s = (bp * 0.65 + Math.sin(phase) * 0.25) * env * vol;
    L[idx] += s * (0.9 + 0.2 * Math.sin(p * 12));
    R[idx] += s * (0.9 - 0.2 * Math.sin(p * 12));
  }
}

function computePeaks(L: Float32Array, R: Float32Array, buckets = 240): number[] {
  const step = Math.floor(L.length / buckets);
  const peaks: number[] = [];
  let maxVal = 0.001;
  for (let b = 0; b < buckets; b++) {
    let peak = 0;
    const start = b * step;
    for (let i = 0; i < step; i += 4) {
      const idx = start + i;
      if (idx >= L.length) break;
      const amp = Math.max(Math.abs(L[idx]), Math.abs(R[idx]));
      if (amp > peak) peak = amp;
    }
    peaks.push(peak);
    if (peak > maxVal) maxVal = peak;
  }
  return peaks.map((p) => Number((p / maxVal).toFixed(3)));
}

export interface RenderedDemo {
  buffer: AudioBuffer;
  peaks: number[];
  duration: number;
}

export function renderDemoTrack(ctx: AudioContext, demoKey: DemoKey): RenderedDemo {
  const sr = DEMO_SAMPLE_RATE;

  if (demoKey === 'hiphop') {
    const bpm = 92;
    const beat = 60 / bpm;
    const bar = beat * 4;
    const bars = 32;
    const duration = bars * bar;
    const len = Math.ceil(duration * sr);
    const L = new Float32Array(len);
    const R = new Float32Array(len);

    // Am7 - Fmaj7 - Dm7 - E7 boom-trap progression
    const chords = [
      [57, 60, 64, 67],
      [53, 57, 60, 64],
      [50, 53, 57, 60],
      [52, 56, 59, 62],
    ];
    const bassRoots = [33, 29, 38, 40];

    for (let b = 0; b < bars; b++) {
      const t = b * bar;
      const isIntro = b < 4;
      const isBuild = b >= 4 && b < 8;
      const isDrop1 = b >= 8 && b < 16;
      const isBreak = b >= 16 && b < 20;
      const isDrop2 = b >= 20 && b < 24;
      const isOutro = b >= 24;

      const chord = chords[b % 4];
      const root = bassRoots[b % 4];

      if (!isOutro || b < 28) {
        addChordPad(L, R, t, bar * 0.96, sr, chord, isBreak ? 0.22 : 0.14, isDrop1 || isDrop2 ? 0.18 : 0.08);
      }

      if (isIntro) {
        addHat(L, R, t + beat * 0.5, sr, 0.12, false, -0.2);
        addHat(L, R, t + beat * 2.5, sr, 0.14, true, 0.2);
        if (b >= 2) {
          addKick(L, R, t, sr, 0.42, 130, 44, 0.26);
          addSnare(L, R, t + beat * 2, sr, 0.28);
        }
      }

      if (isBuild) {
        addKick(L, R, t, sr, 0.5);
        addSnare(L, R, t + beat * 2, sr, 0.36);
        if (b === 7) {
          addRiser(L, R, t, bar, sr, 0.26);
          for (let s = 0; s < 8; s++) addSnare(L, R, t + s * (beat / 2), sr, 0.18 + s * 0.04, 1.8);
        }
      }

      if (isDrop1 || isDrop2) {
        // Hard boom-trap kick + 808 sub
        addKick(L, R, t, sr, 0.68, 155, 38, 0.3);
        addKick(L, R, t + beat * 1.75, sr, 0.52, 145, 42, 0.22);
        addKick(L, R, t + beat * 2.5, sr, 0.6, 150, 40, 0.26);
        addSnare(L, R, t + beat * 1, sr, 0.46);
        addSnare(L, R, t + beat * 3, sr, 0.48);
        addBass(L, R, t, beat * 1.6, sr, root, 0.38, 'sub');
        addBass(L, R, t + beat * 2.5, beat * 1.4, sr, root + 7, 0.3, 'sub');
        for (let h = 0; h < 8; h++) {
          const triplet = b % 2 === 1 && h === 6;
          addHat(L, R, t + h * beat * 0.5, sr, h % 2 === 0 ? 0.14 : 0.09, false, h % 2 === 0 ? -0.3 : 0.3);
          if (triplet) {
            addHat(L, R, t + h * beat * 0.5 + beat * 0.16, sr, 0.1, false, 0.2);
            addHat(L, R, t + h * beat * 0.5 + beat * 0.32, sr, 0.09, false, -0.2);
          }
        }
        addLead(L, R, t + beat * 0.5, beat * 0.6, sr, chord[3] + 12, 0.16);
        addLead(L, R, t + beat * 2.0, beat * 0.5, sr, chord[1] + 12, 0.15);
      }

      if (isBreak) {
        addLead(L, R, t, beat * 1.2, sr, chord[2] + 12, 0.16);
        if (b === 19) addRiser(L, R, t, bar, sr, 0.28);
      }

      if (isOutro) {
        const fade = Math.max(0.2, 1 - (b - 24) / 10);
        addKick(L, R, t, sr, 0.45 * fade);
        addSnare(L, R, t + beat * 2, sr, 0.3 * fade);
        addHat(L, R, t + beat * 1, sr, 0.12 * fade);
        addHat(L, R, t + beat * 3, sr, 0.12 * fade);
      }
    }

    const buf = ctx.createBuffer(2, len, sr);
    buf.copyToChannel(L, 0);
    buf.copyToChannel(R, 1);
    return { buffer: buf, peaks: computePeaks(L, R), duration };
  }

  if (demoKey === 'deephouse') {
    const bpm = 118;
    const beat = 60 / bpm;
    const bar = beat * 4;
    const bars = 40;
    const duration = bars * bar;
    const len = Math.ceil(duration * sr);
    const L = new Float32Array(len);
    const R = new Float32Array(len);

    // 9A = Em7 - Cmaj7 - Am7 - Bm7
    const chords = [
      [64, 67, 71, 74],
      [60, 64, 67, 71],
      [57, 60, 64, 67],
      [59, 62, 66, 69],
    ];
    const bass = [40, 36, 33, 35];

    for (let b = 0; b < bars; b++) {
      const t = b * bar;
      const isDrop = (b >= 8 && b < 24) || (b >= 28 && b < 32);
      const isBuild = b >= 4 && b < 8;
      const isBreak = b >= 24 && b < 28;
      const chord = chords[Math.floor(b / 2) % 4];
      const root = bass[Math.floor(b / 2) % 4];

      if (!isBreak) {
        for (let k = 0; k < 4; k++) {
          const kt = t + k * beat;
          addKick(L, R, kt, sr, isDrop ? 0.62 : 0.45, 138, 46, 0.22);
          addHat(L, R, kt + beat * 0.5, sr, isDrop ? 0.16 : 0.1, true, k % 2 === 0 ? -0.35 : 0.35);
          if (isDrop && (k === 1 || k === 3)) addSnare(L, R, kt, sr, 0.26, 1.5);
        }
      }

      if (isBuild || isDrop || isBreak) {
        addChordPad(L, R, t + beat * 0.5, beat * 1.4, sr, chord, isBreak ? 0.26 : 0.16, isDrop ? 0.2 : 0.1);
        addChordPad(L, R, t + beat * 2.5, beat * 1.4, sr, chord, isBreak ? 0.22 : 0.14, isDrop ? 0.18 : 0.09);
      }

      if (isDrop) {
        addBass(L, R, t + beat * 0.5, beat * 0.48, sr, root, 0.36, 'pluck');
        addBass(L, R, t + beat * 1.5, beat * 0.48, sr, root + 3, 0.32, 'pluck');
        addBass(L, R, t + beat * 2.5, beat * 0.48, sr, root, 0.36, 'pluck');
        addBass(L, R, t + beat * 3.75, beat * 0.35, sr, root + 7, 0.28, 'pluck');
        if (b % 2 === 0) addLead(L, R, t + beat * 1.0, beat * 0.8, sr, chord[3] + 12, 0.11);
      }

      if (b === 7 || b === 27) {
        addRiser(L, R, t, bar, sr, 0.24);
      }
    }

    const buf = ctx.createBuffer(2, len, sr);
    buf.copyToChannel(L, 0);
    buf.copyToChannel(R, 1);
    return { buffer: buf, peaks: computePeaks(L, R), duration };
  }

  if (demoKey === 'techhouse') {
    const bpm = 126;
    const beat = 60 / bpm;
    const bar = beat * 4;
    const bars = 40;
    const duration = bars * bar;
    const len = Math.ceil(duration * sr);
    const L = new Float32Array(len);
    const R = new Float32Array(len);

    // 8A = A minor rolling club bass
    const pattern = [33, 33, 36, 33, 40, 33, 38, 36];

    for (let b = 0; b < bars; b++) {
      const t = b * bar;
      const isIntro = b < 4;
      const isBuild = b >= 4 && b < 8;
      const isDrop = (b >= 8 && b < 24) || (b >= 28 && b < 32);
      const isBreak = b >= 24 && b < 28;
      const isOutro = b >= 32;

      if (!isBreak) {
        for (let k = 0; k < 4; k++) {
          const kt = t + k * beat;
          addKick(L, R, kt, sr, isDrop ? 0.72 : 0.5, 165, 44, 0.2);
          addHat(L, R, kt + beat * 0.5, sr, isDrop ? 0.18 : 0.12, true, k % 2 === 0 ? -0.3 : 0.3);
          if (!isIntro && (k === 1 || k === 3)) addSnare(L, R, kt, sr, 0.32, 1.8);
          if (isDrop) addHat(L, R, kt + beat * 0.25, sr, 0.08, false, 0.25);
        }
      }

      if (isDrop) {
        for (let i = 0; i < 8; i++) {
          addBass(L, R, t + i * beat * 0.5, beat * 0.42, sr, pattern[(i + b) % pattern.length], 0.38, 'pluck');
        }
        if (b % 2 === 0) {
          addLead(L, R, t + beat * 0.75, beat * 0.35, sr, 69, 0.18);
          addLead(L, R, t + beat * 2.75, beat * 0.35, sr, 72, 0.16);
        } else {
          addLead(L, R, t + beat * 1.5, beat * 0.4, sr, 76, 0.16);
        }
      } else if (isBuild || isBreak) {
        addChordPad(L, R, t, bar * 0.9, sr, [57, 60, 64], 0.18, 0.22);
        if (b === 7 || b === 27) {
          addRiser(L, R, t, bar, sr, 0.32);
          for (let s = 0; s < 12; s++) addSnare(L, R, t + (s / 12) * bar, sr, 0.16 + s * 0.03, 2.1);
        }
      } else if (isOutro) {
        addBass(L, R, t + beat * 0.5, beat * 0.4, sr, 33, 0.2, 'pluck');
      }
    }

    const buf = ctx.createBuffer(2, len, sr);
    buf.copyToChannel(L, 0);
    buf.copyToChannel(R, 1);
    return { buffer: buf, peaks: computePeaks(L, R), duration };
  }

  if (demoKey === 'festival') {
    const bpm = 128;
    const beat = 60 / bpm;
    const bar = beat * 4;
    const bars = 40;
    const duration = bars * bar;
    const len = Math.ceil(duration * sr);
    const L = new Float32Array(len);
    const R = new Float32Array(len);

    // 10A (+2 boost from 8A) = Bm - G - D - A
    const chords = [
      [59, 62, 66, 71],
      [55, 59, 62, 67],
      [50, 54, 57, 62],
      [57, 61, 64, 69],
    ];
    const roots = [35, 31, 38, 33];

    for (let b = 0; b < bars; b++) {
      const t = b * bar;
      const isIntro = b < 4;
      const isBuild = b >= 4 && b < 12;
      const isDrop = (b >= 12 && b < 24) || (b >= 28 && b < 32);
      const isBreak = b >= 24 && b < 28;
      const isOutro = b >= 32;
      const chord = chords[b % 4];
      const root = roots[b % 4];

      if (isIntro || isOutro) {
        for (let k = 0; k < 4; k++) {
          addKick(L, R, t + k * beat, sr, 0.56, 150, 44, 0.22);
          addHat(L, R, t + k * beat + beat * 0.5, sr, 0.14, true);
        }
      }

      if (isBuild) {
        const p = (b - 4) / 8;
        addChordPad(L, R, t, bar * 0.95, sr, chord, 0.18 + p * 0.08, 0.14 + p * 0.22);
        const snareCount = b < 8 ? 4 : b < 10 ? 8 : 16;
        for (let s = 0; s < snareCount; s++) {
          addSnare(L, R, t + (s / snareCount) * bar, sr, 0.14 + p * 0.28, 2.0);
        }
        if (b >= 8) addRiser(L, R, t, bar, sr, 0.18 + (b - 8) * 0.06);
      }

      if (isDrop) {
        for (let k = 0; k < 4; k++) {
          const kt = t + k * beat;
          addKick(L, R, kt, sr, 0.78, 175, 40, 0.24);
          addHat(L, R, kt + beat * 0.5, sr, 0.2, true, k % 2 === 0 ? -0.35 : 0.35);
          if (k === 1 || k === 3) addSnare(L, R, kt, sr, 0.34, 1.6);
        }
        addBass(L, R, t, beat * 0.9, sr, root, 0.42, 'growl');
        addBass(L, R, t + beat * 1.5, beat * 0.85, sr, root + 12, 0.36, 'growl');
        addBass(L, R, t + beat * 2.5, beat * 0.85, sr, root, 0.42, 'growl');
        addChordPad(L, R, t, beat * 0.9, sr, chord, 0.24, 0.38);
        addLead(L, R, t + beat * 0.5, beat * 0.5, sr, chord[3] + 12, 0.22);
        addLead(L, R, t + beat * 1.0, beat * 0.5, sr, chord[2] + 12, 0.2);
        addLead(L, R, t + beat * 2.0, beat * 0.7, sr, chord[1] + 12, 0.22);
        addLead(L, R, t + beat * 3.0, beat * 0.5, sr, chord[0] + 24, 0.18);
      }

      if (isBreak) {
        addChordPad(L, R, t, bar * 0.98, sr, chord, 0.22, 0.14);
        if (b === 27) {
          addRiser(L, R, t, bar, sr, 0.32);
          for (let s = 0; s < 16; s++) addSnare(L, R, t + (s / 16) * bar, sr, 0.14 + s * 0.02, 2.2);
        }
      }
    }

    const buf = ctx.createBuffer(2, len, sr);
    buf.copyToChannel(L, 0);
    buf.copyToChannel(R, 1);
    return { buffer: buf, peaks: computePeaks(L, R), duration };
  }

  // dnb / halftime bass @ 140 BPM (3A = Bb minor)
  const bpm = 140;
  const beat = 60 / bpm;
  const bar = beat * 4;
  const bars = 40;
  const duration = bars * bar;
  const len = Math.ceil(duration * sr);
  const L = new Float32Array(len);
  const R = new Float32Array(len);
  const roots = [34, 34, 37, 32]; // Bb1, Db2, Ab1

  for (let b = 0; b < bars; b++) {
    const t = b * bar;
    const isIntro = b < 4;
    const isBuild = b >= 4 && b < 8;
    const isDrop = (b >= 8 && b < 24) || (b >= 28 && b < 32);
    const isBreak = b >= 24 && b < 28;
    const isOutro = b >= 32;
    const root = roots[b % 4];

    if (isIntro || isOutro) {
      addKick(L, R, t, sr, 0.56, 155, 42, 0.2);
      addSnare(L, R, t + beat * 2, sr, 0.42);
      for (let h = 0; h < 8; h++) addHat(L, R, t + h * beat * 0.5, sr, 0.12, false, h % 2 === 0 ? -0.3 : 0.3);
    }

    if (isBuild) {
      addChordPad(L, R, t, bar * 0.95, sr, [58, 61, 65], 0.18, 0.24);
      if (b >= 6) {
        addRiser(L, R, t, bar, sr, 0.28);
        for (let s = 0; s < 16; s++) addSnare(L, R, t + (s / 16) * bar, sr, 0.12 + s * 0.024, 2.4);
      }
    }

    if (isDrop) {
      // Halftime heavyweight bass groove
      addKick(L, R, t, sr, 0.78, 170, 38, 0.24);
      addKick(L, R, t + beat * 2.75, sr, 0.62, 160, 42, 0.18);
      addSnare(L, R, t + beat * 2, sr, 0.6, 1.15);
      addBass(L, R, t, beat * 1.9, sr, root, 0.44, 'wobble');
      addBass(L, R, t + beat * 2.25, beat * 1.4, sr, root + 3, 0.4, 'growl');
      for (let h = 0; h < 8; h++) {
        addHat(L, R, t + h * beat * 0.5, sr, 0.15, h % 4 === 2, h % 2 === 0 ? -0.35 : 0.35);
      }
      addLead(L, R, t + beat * 1.0, beat * 0.5, sr, 70, 0.15);
      addLead(L, R, t + beat * 3.0, beat * 0.5, sr, 73, 0.17);
    }

    if (isBreak) {
      addChordPad(L, R, t, bar * 0.96, sr, [58, 61, 65, 68], 0.2, 0.15);
      if (b === 27) addRiser(L, R, t, bar, sr, 0.3);
    }
  }

  const buf = ctx.createBuffer(2, len, sr);
  buf.copyToChannel(L, 0);
  buf.copyToChannel(R, 1);
  return { buffer: buf, peaks: computePeaks(L, R), duration };
}
