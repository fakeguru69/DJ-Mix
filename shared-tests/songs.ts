/** Test songs built from parts, so the truth is known. Copied into shared-tests so the folder stands alone. */
export const SR = 22050;
export type Stem = 'drums' | 'bass' | 'music' | 'vocal';
export const STEMS: Stem[] = ['drums', 'bass', 'music', 'vocal'];
export interface Section { bars: number; drums: number; bass: number; music: number; vocal: number; name: string }
export interface Spec { title: string; bpm: number; key: string; form: string; gain: number; lead: number }

const S = (name: string, bars: number, drums: number, bass: number, music: number, vocal: number): Section =>
  ({ name, bars, drums, bass, music, vocal });
const verse = S('verse', 16, 1, 1, 0.7, 1), chorus = S('chorus', 16, 1.1, 1, 1, 1.1),
  brk = S('break', 8, 0, 0, 1, 0.6), bed = S('groove', 8, 1, 1, 0.8, 0);
/** Shapes of 1990s radio edits: short intros, early singers, instrumental stretches, fades */
export const FORMS: Record<string, Section[]> = {
  drumIntro: [S('intro', 8, 1, 0, 0.3, 0), bed, verse, chorus, bed, verse, chorus, S('outro', 16, 1, 1, 0.6, 0)],
  earlyVocal: [S('intro', 4, 0, 0, 1, 1), verse, chorus, verse, chorus, brk, chorus, S('outro', 8, 1, 1, 0.8, 1)],
  quietIntro: [S('intro', 8, 0, 0, 0.5, 0), verse, chorus, bed, verse, chorus, brk, chorus, S('outro', 8, 1, 0.8, 0.6, 0)],
  noIntro: [verse, chorus, bed, verse, chorus, brk, chorus, chorus],
  longIntro: [S('intro', 16, 1, 0, 0.2, 0), bed, verse, chorus, bed, verse, chorus, S('outro', 16, 1, 0, 0.3, 0)],
};

/** The songs on the report, with the tempos and keys the app measured for them */
export const LIBRARY: Spec[] = ([
  ['The Power', 109, '10A'], ["I've Been Thinking About You", 114, '10A'], ['Finally', 120, '10A'], ['Another Night', 126, '9B'],
  ['Whoomp', 129, '9A'], ['Cant Touch This', 133, '8A'], ['Mortal Kombat', 134, '8A'], ['Be My Lover', 135, '12A'],
  ['Scatman', 136, '6B'], ['Rhythm Of The Night', 128, '5B'], ['Get Ready', 125, '12B'], ['What Is Love', 124, '7B'],
  ['Move This', 121, '7B'], ['Sweat', 115, '6B'], ['Show Me Love', 120, '8A'], ['Vogue', 116, '3A'],
  ['Electric Boogie', 108, '3A'], ['Oh What A Night', 105, '2B'], ['Back To Life', 101, '7B'], ['Swing The Mood', 93, '1A'],
] as [string, number, string][]).map(([title, bpm, key], i) => ({
  title, bpm, key,
  form: ['drumIntro', 'earlyVocal', 'quietIntro', 'drumIntro', 'noIntro', 'longIntro', 'drumIntro'][i % 7],
  gain: [1, 0.55, 0.8, 0.45, 0.9, 0.65][i % 6],
  lead: 0.05 + ((i * 37) % 40) / 100,
}));

const MINOR = [8, 3, 10, 5, 0, 7, 2, 9, 4, 11, 6, 1]; // pitch class of 1A..12A
export function rootHz(key: string) {
  const n = parseInt(key, 10) - 1, minor = key.endsWith('A');
  const pc = (MINOR[n] + (minor ? 0 : 3)) % 12;
  return { hz: 220 * 2 ** (((pc - 9 + 12) % 12) / 12), minor };
}
export function barsOf(spec: Spec) { return FORMS[spec.form].reduce((a, s) => a + s.bars, 0); }
export function sectionAt(spec: Spec, bar: number): Section | null {
  let at = 0;
  for (const s of FORMS[spec.form]) { if (bar >= at && bar < at + s.bars) return s; at += s.bars; }
  return null;
}
export function boundaries(spec: Spec): number[] {
  const out: number[] = []; let at = 0;
  for (const s of FORMS[spec.form]) { for (let b = 0; b < s.bars; b += 8) out.push(at + b); at += s.bars; }
  out.push(at);
  return out;
}

export function synth(spec: Spec): Record<Stem | 'mix', Float32Array> {
  const beat = 60 / spec.bpm, bars = barsOf(spec);
  const n = Math.floor((spec.lead + bars * 4 * beat + 1) * SR);
  const out = { drums: new Float32Array(n), bass: new Float32Array(n), music: new Float32Array(n), vocal: new Float32Array(n), mix: new Float32Array(n) };
  const { hz, minor } = rootHz(spec.key);
  let seed = Math.round(spec.bpm * 1000);
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 1073741823.5 - 1);
  const third = minor ? 3 : 4;
  const semis = (x: number) => 2 ** (x / 12);
  for (let i = 0; i < n; i++) {
    const t = i / SR - spec.lead;
    if (t < 0) continue;
    const b = t / beat, bi = Math.floor(b), into = (b - bi) * beat, bar = Math.floor(bi / 4), inBar = bi % 4;
    const s = sectionAt(spec, bar);
    if (!s) continue;
    const nz = noise();
    if (s.drums) {
      let d = Math.sin(2 * Math.PI * (52 * into + 2.2 * (1 - Math.exp(-into * 40)))) * Math.exp(-into * 14) * 0.62;
      if (inBar % 2 === 1) d += nz * Math.exp(-into * 22) * 0.2;
      const off = (b + 0.5) % 1;
      d += nz * Math.exp(-off * 30) * 0.09;
      if (bar % 8 === 0 && inBar === 0) d += nz * Math.exp(-into * 5) * 0.12; // crash on the phrase
      out.drums[i] = d * s.drums;
    }
    const chord = [0, -4, -2, -5][Math.floor(bar / 2) % 4];
    if (s.bass) {
      const e = (b * 2) % 1, f = (hz / 4) * semis(chord);
      out.bass[i] = (Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(4 * Math.PI * f * t)) * 0.2 * s.bass * Math.min(1, e * 8) * (1 - 0.4 * e);
    }
    if (s.music) {
      let m = 0;
      for (const x of [0, third, 7]) { const f = hz * semis(chord + x); m += Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(4 * Math.PI * f * t); }
      out.music[i] = m * 0.038 * s.music * (0.7 + 0.3 * Math.sin(Math.PI * ((b * 2) % 1)));
    }
    // the singer: two-bar lines with a short breath, not there on every beat
    if (s.vocal && b % 8 < 6.6) {
      const note = [7, 10, 12, 7, 3, 5, 7, 0][Math.floor(b) % 8];
      const f = hz * 2 * semis(chord + (note === 3 ? third : note)) * (1 + 0.006 * Math.sin(2 * Math.PI * 5.5 * t));
      let v = 0;
      for (let h = 1; h <= 7; h++) v += Math.sin(2 * Math.PI * f * h * t) * [0.5, 0.8, 1, 0.7, 0.45, 0.3, 0.2][h - 1];
      out.vocal[i] = v * 0.052 * s.vocal * (0.55 + 0.45 * Math.sin(Math.PI * ((b * 2) % 1)));
    }
  }
  for (const k of STEMS) for (let i = 0; i < n; i++) { out[k][i] *= spec.gain; out.mix[i] += out[k][i]; }
  return out;
}
