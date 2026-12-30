import { PAUSE_MOVES, TECHNIQUES, TECHNIQUE_LIST } from '../data/djCatalog';
import { assessMix } from './mixCheck';
import type {
  EntryPoint,
  LengthMode,
  MixBars,
  MixPersona,
  NextMixPreset,
  OrderMode,
  Playlist,
  Track,
  TransitionPlan,
  TransitionTechnique,
  WildnessLevel,
} from '../types/dj';

function parseCamelot(key: string): { num: number; mode: 'A' | 'B' } {
  const m = /^(\d{1,2})([AB])$/i.exec(key.trim());
  if (!m) return { num: 8, mode: 'A' };
  const num = Math.min(12, Math.max(1, parseInt(m[1], 10)));
  const mode = m[2].toUpperCase() as 'A' | 'B';
  return { num, mode };
}

export function getCamelotDistance(k1: string, k2: string): {
  steps: number;
  signedShift: number;
  sameMode: boolean;
  label: string;
  isSmooth: boolean;
} {
  const a = parseCamelot(k1);
  const b = parseCamelot(k2);
  const cw = (b.num - a.num + 12) % 12;
  const ccw = (a.num - b.num + 12) % 12;
  const steps = Math.min(cw, ccw);
  const sameMode = a.mode === b.mode;

  if (cw === 0 && sameMode) return { steps: 0, signedShift: 0, sameMode, label: 'Same key', isSmooth: true };
  if (cw === 0 && !sameMode) return { steps: 0, signedShift: 0, sameMode, label: 'Relative lift', isSmooth: true };
  if (steps === 1 && sameMode) return { steps: 1, signedShift: cw === 1 ? 1 : -1, sameMode, label: 'Smooth ±1', isSmooth: true };
  if (cw === 2 && sameMode) return { steps: 2, signedShift: 2, sameMode, label: '+2 energy boost', isSmooth: false };
  if (cw === 7) return { steps: 5, signedShift: 7, sameMode, label: '+7 gear shift', isSmooth: false };
  if (cw === 5) return { steps: 5, signedShift: -5, sameMode, label: '-5 reset shift', isSmooth: false };
  return { steps, signedShift: cw, sameMode, label: `Key jump (${k1}→${k2})`, isSmooth: false };
}

/** False when the two key detectors disagree about a song, so its key cannot be relied on */
export const keySure = (t: Track): boolean => !t.key2 || t.key2 === t.musicalKey;

/** The key as shown: with a question mark when it is not certain */
export const keyText = (t: Track): string => (keySure(t) ? t.musicalKey : `${t.musicalKey}?`);

/** A pair with an unsure key counts as neither matching nor clashing: no long melodic overlap */
function keyDistance(a: Track, b: Track, heardB = b.musicalKey): ReturnType<typeof getCamelotDistance> & { unsure?: boolean } {
  const cam = getCamelotDistance(a.musicalKey, heardB);
  if (keySure(a) && keySure(b)) return cam;
  return { ...cam, steps: Math.max(1, cam.steps), signedShift: 0, isSmooth: false, label: 'Key not certain', unsure: true };
}

/**
 * Matching tempo by speeding a song up or down also moves its pitch.
 * Returns the key it actually sounds in, or null if it lands between two keys.
 */
export function keyAtSpeed(key: string, rate: number): string | null {
  const semis = 12 * Math.log2(rate);
  const whole = Math.round(semis);
  // A tempo nudge is not a key change. Only a shift that lands on a semitone counts,
  // and a 4% nudge (about two thirds of a semitone) stays in the original key.
  if (Math.abs(semis - whole) > 0.12 || Math.abs(semis) < 0.5) return null;
  const { num, mode } = parseCamelot(key);
  // one semitone up is 7 steps round the Camelot wheel
  return `${((((num - 1 + whole * 7) % 12) + 12) % 12) + 1}${mode}`;
}

export function computeBpmRelationship(bpmA: number, bpmB: number): {
  deltaPct: number;
  isHalfDouble: boolean;
  ratio: number;
} {
  const directRatio = bpmB / bpmA;
  const directPct = Math.abs(1 - directRatio) * 100;
  const halfRatio = (bpmB * 2) / bpmA;
  const halfPct = Math.abs(1 - halfRatio) * 100;
  const dblRatio = bpmB / (bpmA * 2);
  const dblPct = Math.abs(1 - dblRatio) * 100;

  if (halfPct <= 8 && directPct > 20) {
    return { deltaPct: halfPct, isHalfDouble: true, ratio: Math.min(1.08, Math.max(0.92, halfRatio)) };
  }
  if (dblPct <= 8 && directPct > 20) {
    return { deltaPct: dblPct, isHalfDouble: true, ratio: Math.min(1.08, Math.max(0.92, dblRatio)) };
  }
  return { deltaPct: directPct, isHalfDouble: false, ratio: directRatio };
}

/**
 * How song b's key sits against song a once b is played at a's tempo: the one answer
 * the planner, the scores and the screen all use.
 */
export function pairKey(a: Track, b: Track): ReturnType<typeof keyDistance> {
  const rel = computeBpmRelationship(a.bpm, b.bpm);
  const rate = rel.isHalfDouble ? rel.ratio : Math.min(1.08, Math.max(0.92, a.bpm / b.bpm));
  const heard = (rel.deltaPct <= 8 ? keyAtSpeed(b.musicalKey, rate) : null) ?? b.musicalKey;
  const cam = keyDistance(a, b, heard);
  if (cam.unsure) return cam;
  // say so when the speed change is why the key differs from the one listed for the song
  return heard === b.musicalKey ? cam : { ...cam, label: `${cam.label} after speed change` };
}

/** The score as shown: 0 to 100, or null for a pair whose beats cannot be matched */
export function shownScore(a: Track, b: Track): number | null {
  const score = scorePair(a, b);
  return score < 0 ? null : Math.min(100, Math.round(score));
}

export function makePairKey(fromId: string, toId: string): string {
  return `${fromId}->${toId}`;
}

/** Moves where both songs are heard together for several bars */
export const BLEND_TECHNIQUES: TransitionTechnique[] = [
  'bass_swap',
  'harmonic_fade',
  'filter_blend',
  'loop_bridge',
  'double_drop',
  'intro_loop',
];

const barSecOf = (t: Track) => 240 / t.bpm;

/** Nearest bar line in a song */
export function snapToBar(track: Track, sec: number): number {
  const bar = barSecOf(track);
  const offset = track.gridOffsetSec ?? 0;
  return Math.max(offset, offset + Math.round((sec - offset) / bar) * bar);
}

/** Bar numbers at which the song's sections start, from the section model; empty if not listened to yet */
function sectionBars(track: Track): number[] {
  const bar = barSecOf(track);
  const offset = track.gridOffsetSec ?? 0;
  const bars = (track.sections ?? []).map((s) => Math.max(0, Math.round((s - offset) / bar)));
  return [...new Set(bars)].sort((a, b) => a - b);
}

/**
 * Where a phrase starts: at each section change, and every 8 bars after it until the next one, so an
 * extra or missing bar in a pop song does not throw off the rest. Without sections, every 8 bars.
 */
export function phraseBoundaries(track: Track): number[] {
  const bar = barSecOf(track);
  const offset = track.gridOffsetSec ?? 0;
  const total = Math.ceil((track.duration - offset) / bar);
  const changes = sectionBars(track);
  const out: number[] = [];
  if (!changes.length) {
    for (let b = track.phraseBar ?? 0; b < total; b += 8) out.push(b);
  } else {
    const starts = changes[0] === 0 ? changes : [0, ...changes];
    starts.forEach((a, i) => {
      const next = starts[i + 1] ?? total;
      // a phrase of under 4 bars before the next change is not worth counting
      for (let b = a; b < next && (b === a || next - b >= 4); b += 8) out.push(b);
    });
  }
  return out.map((b) => offset + b * bar).filter((t) => t < track.duration);
}

/** True where the song itself changes section, which is where a listener expects something to happen */
function isSectionChange(track: Track, sec: number): boolean {
  const bar = barSecOf(track);
  const offset = track.gridOffsetSec ?? 0;
  return sectionBars(track).some((b) => Math.abs(offset + b * bar - sec) < bar / 2);
}

/** Average of a per-bar measurement between two times */
function barAverage(track: Track, values: number[] | undefined, from: number, to: number): number {
  if (!values?.length) return 0.5;
  const bar = barSecOf(track);
  const offset = track.gridOffsetSec ?? 0;
  const a = Math.max(0, Math.round((from - offset) / bar));
  const b = Math.min(values.length, Math.max(a + 1, Math.round((to - offset) / bar)));
  let sum = 0;
  for (let i = a; i < b; i++) sum += values[i] ?? 0;
  return b > a ? sum / (b - a) : 0;
}

/** Where the next song has got to, i bars into a mix; Intro Loop repeats its opening for the first half */
function inSecAt(to: Track, inSec: number, bars: number, i: number, introLoop: boolean): number {
  const loop = Math.max(1, Math.min(4, bars / 2));
  const bar = !introLoop ? i : i < bars / 2 ? i % loop : loop + i - bars / 2;
  return inSec + bar * barSecOf(to);
}

/** Bars in which both songs would have busy vocals or lead melody at once.
 *  No measurement means we do not know, so it is not counted as a clash. */
function clashingBars(from: Track, outSec: number, to: Track, inSec: number, bars: number, introLoop = false): number {
  if (!from.barVocal?.length || !to.barVocal?.length) return 0;
  let count = 0;
  for (let i = 0; i < bars; i++) {
    const a = outSec + i * barSecOf(from);
    const b = inSecAt(to, inSec, bars, i, introLoop);
    if (
      barAverage(from, from.barVocal, a, a + barSecOf(from)) > 0.34 &&
      barAverage(to, to.barVocal, b, b + barSecOf(to)) > 0.34
    )
      count++;
  }
  return count;
}

/**
 * Where the next song should be entered.
 * A drop with almost nothing after it is the last chorus, not a place to start.
 * Use the first loud phrase instead, so the record is actually heard.
 */
function playableDrop(track: Track): number {
  const bar = barSecOf(track);
  const phrase = 8 * bar;
  const room = track.duration - track.dropSec;
  // A drop in the last half, or with only a chorus left after it, is the ending.
  const usable = track.hasDrop !== false && track.dropSec <= track.duration * 0.55 && room >= phrase * 4;
  if (usable) return track.dropSec;
  const early = phraseBoundaries(track).find(
    (t) =>
      t >= track.cueInSec - bar &&
      t <= Math.min(track.duration * 0.42, Math.max(track.cueInSec + bar, track.duration - phrase * 4)) &&
      barAverage(track, track.barEnergy, t, t + phrase) >= 0.42
  );
  return early ?? track.cueInSec;
}

/** A drop a DJ can land on: not the start of the file, and not the last chorus. */
function realDrop(track: Track): boolean {
  if (track.hasDrop === false) return false;
  const bar = barSecOf(track);
  const phrase = 8 * bar;
  // The first section of a radio edit is the intro, even when it is loud. Hammer at 0:02 is not a drop.
  if (track.dropSec < track.duration * 0.18) return false;
  if (track.dropSec > track.duration * 0.48) return false;
  if (track.duration - track.dropSec < phrase * 4) return false;
  const before = barAverage(track, track.barEnergy, track.dropSec - phrase, track.dropSec);
  const after = barAverage(track, track.barEnergy, track.dropSec, track.dropSec + phrase);
  const bassBefore = barAverage(track, track.barBass, track.dropSec - 4 * bar, track.dropSec);
  const bassAfter = barAverage(track, track.barBass, track.dropSec, track.dropSec + 4 * bar);
  // Stricter: clearer energy and bass jump, and the drop must stay loud
  return (
    after >= 0.55 &&
    bassAfter >= 0.48 &&
    after - before >= 0.16 &&
    bassAfter - bassBefore >= 0.15 &&
    after >= before * 1.25
  );
}

/** True when both drops land close enough on the same downbeat for a drop swap or double drop. */
export function dropsAlign(a: Track, b: Track, maxMs = 150): boolean {
  if (!realDrop(a) || !realDrop(b)) return false;
  const barA = barSecOf(a);
  const barB = barSecOf(b);
  // How far each drop sits from a downbeat of its own grid
  const offA = ((a.dropSec - (a.gridOffsetSec ?? 0)) % barA + barA) % barA;
  const offB = ((b.dropSec - (b.gridOffsetSec ?? 0)) % barB + barB) % barB;
  const diff = Math.min(Math.abs(offA - offB), barA - Math.abs(offA - offB));
  return diff * 1000 <= maxMs;
}

/** Clean entry: strong kick, low vocal — safe to start a blend or loop from. */
export function cleanEntry(track: Track, atSec: number): boolean {
  const bar = barSecOf(track);
  const bass = barAverage(track, track.barBass, atSec, atSec + 4 * bar);
  const vocal = barAverage(track, track.barVocal, atSec, atSec + 4 * bar);
  return bass >= 0.42 && vocal < 0.2;
}

/** Cue out: the phrase boundary that best suits the chosen play length */
function chooseMixOut(
  track: Track,
  mixSec: number,
  lengthMode: LengthMode,
  next?: { track: Track; inSec: number; bars: number },
  stage?: SetStage
): number {
  void stage;
  const bar = barSecOf(track);
  const phrase = 8 * bar;
  const entry = firstPhrase(track);
  // Leave while the record still has a kick. The last fifth is the outro.
  const musicalEnd =
    track.outroStartSec > track.duration * 0.55
      ? Math.min(track.outroStartSec, track.duration * 0.78)
      : track.duration * 0.78;
  const latest = Math.max(entry + phrase, Math.min(track.duration - mixSec - 0.3, musicalEnd));
  // Heard for two phrases at least. A song that starts and leaves inside one phrase is a cameo.
  const stayPhrases = 2;
  let earliest = Math.min(latest, Math.max(entry + phrase, entry + stayPhrases * phrase));
  if (earliest > latest - bar) earliest = Math.max(entry + phrase, latest - phrase);
  // a set number of seconds after the entry, never past the given share of the song
  const after = (seconds: number, share: number) => Math.max(earliest, Math.min(track.duration * share, entry + seconds));
  // About four phrases, near a minute. Long enough to know the song, short enough that the mix is the point.
  const autoPhrases = 4;
  const target =
    lengthMode === 'quick'
      ? earliest
      : lengthMode === 'radio'
      ? after(165, 0.75) // about two and three quarter minutes
      : lengthMode === 'long'
      ? after(240, 0.9) // about four minutes
      : lengthMode === 'auto'
      ? Math.max(earliest, Math.min(track.duration * 0.55, entry + autoPhrases * phrase))
      : Math.min(latest, Math.max(track.outroStartSec, track.duration - mixSec - 8 * bar));

  const candidates = phraseBoundaries(track).filter((t) => t >= earliest - 0.05 && t <= latest + 0.05);
  if (!candidates.length) {
    const offset = track.gridOffsetSec ?? 0;
    return Math.max(offset, offset + Math.floor((latest - offset) / bar) * bar);
  }

  let best = candidates[0];
  let bestScore = -Infinity;
  for (const t of candidates) {
    const before = barAverage(track, track.barEnergy, t - 8 * bar, t);
    const after = barAverage(track, track.barEnergy, t, t + 8 * bar);
    const bassBefore = barAverage(track, track.barBass, t - 4 * bar, t);
    const vocalBefore = barAverage(track, track.barVocal, t - 4 * bar, t);
    const vocalAfter = barAverage(track, track.barVocal, t, t + 2 * bar);
    const score =
      -Math.abs(t - target) / (8 * bar) + // the chosen play length comes first
      (before - after) * 0.7 + // leave on a comma, even a phrase early
      before * 0.35 + // leave while the song still has energy
      (bassBefore >= 0.4 ? 1.8 : bassBefore < 0.25 ? -3 : 0) + // a blend needs a kick to leave from
      (vocalBefore - vocalAfter) * 1.4 + // leave as the vocal finishes, not as it starts
      (vocalBefore > 0.45 && vocalAfter > 0.4 ? -2.4 : 0) + // do not leave in the middle of a sung line
      (t > track.duration * 0.72 ? -1.8 : 0) +
      // leaving from a near-silent stretch sounds like the music has stopped
      (barAverage(track, track.barEnergy, t, t + 4 * bar) < 0.35 ? -1.5 : 0) +
      // two singers at once is not a mix. One overlapping bar is the most that is tolerated.
      (next && clashingBars(track, t, next.track, next.inSec, next.bars) >= 1 ? -3.2 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}

/** Moves whose whole point is that the next song arrives at its drop */
const DROP_TECHNIQUES: TransitionTechnique[] = ['loop_tighten', 'drop_swap', 'drop_tease', 'loop_build', 'fakeout_drop', 'spiral_riser'];

/** Moves that stop the old beat first, so the next tempo can be different */
const RESET_TECHNIQUES: TransitionTechnique[] = ['slip_roll', 'space_drop', 'dub_brake', 'vinyl_brake', 'backspin'];

/** Moves a cue point earlier or later by whole 8-bar phrases, staying between min and max */
function shiftCue(track: Track, sec: number, shift: number, min: number, max: number) {
  const allowed = phraseBoundaries(track).filter((t) => t >= min - 0.05 && t <= max);
  if (!allowed.length) return { sec, applied: 0, canEarlier: false, canLater: false };
  let nearest = 0;
  allowed.forEach((t, i) => {
    if (Math.abs(t - sec) < Math.abs(allowed[nearest] - sec)) nearest = i;
  });
  const to = Math.max(0, Math.min(allowed.length - 1, nearest + shift));
  return { sec: shift ? allowed[to] : sec, applied: shift ? to - nearest : 0, canEarlier: to > 0, canLater: to < allowed.length - 1 };
}

const onPhrase = (track: Track, sec: number) => phraseBoundaries(track).some((t) => Math.abs(t - sec) < 0.1);

/** First phrase of the record. Auto starts here. It does not skip to the chorus. */
function firstPhrase(track: Track): number {
  const bar = barSecOf(track);
  return phraseBoundaries(track).find((t) => t >= track.cueInSec - bar * 0.5) ?? track.cueInSec;
}

/** Cue in: the first phrase that is already a groove.
 *  Best practice: on the 1, kick present, vocal not started yet, not a silent intro.
 *  If every early phrase is already singing, take the first phrase and the engine tucks that vocal. */
function chooseMixIn(track: Track, mixBarsCount: number, entry: EntryPoint, isBlend: boolean, lengthMode: LengthMode): number {
  if (entry === 'intro' || entry === 'beat1') return track.cueInSec;
  if (entry === 'drop') return playableDrop(track);
  void mixBarsCount;
  void lengthMode;
  const bar = barSecOf(track);
  const phrase = 8 * bar;
  const start = firstPhrase(track);
  // Only the opening third. Cueing in at the chorus is a landing, not an entry.
  const latest = Math.min(track.duration * 0.34, start + phrase * 3);
  const candidates = phraseBoundaries(track).filter((t) => t >= start - 0.05 && t <= latest + 0.05);
  if (!candidates.length || !isBlend) return start;

  let best = start;
  let bestScore = -Infinity;
  let foundClear = false;
  for (const t of candidates) {
    const bass = barAverage(track, track.barBass, t, t + 4 * bar);
    const vocal = barAverage(track, track.barVocal, t, t + 4 * bar);
    const energy = barAverage(track, track.barEnergy, t, t + 4 * bar);
    // Prefer a clear groove: kick present, vocal clearly absent or very low.
    // Any vocal activity on the entry is heavily penalised so we do not start on a singer.
    // Stronger penalty and a preference for the earliest clear groove.
    const vocalClear = vocal < 0.18;
    const score =
      (bass >= 0.45 ? 5 : bass < 0.28 ? -4 : 0) +
      (vocalClear ? 7 : vocal > 0.25 ? -10 : -4) +
      (energy >= 0.40 ? 1.5 : energy < 0.28 ? -2 : 0) +
      -((t - start) / phrase) * 0.6;
    if (score > bestScore) {
      bestScore = score;
      best = t;
      if (vocalClear && bass >= 0.38) foundClear = true;
    }
  }
  // If no clear low-vocal groove exists in the opening third, still take the best,
  // but the engine will hold the incoming vocal fully until the handoff.
  return best;
}

/** Above this a bar is treated as sung. barVocal is an estimate, so it is used to steer, not to promise. */
const SUNG = 0.34;

export interface Handover {
  outSec: number;
  inSec: number;
  bars: MixBars;
  /** Bars in which both songs would be singing */
  overlap: number;
  score: number;
}

/**
 * Plans a blend backwards from the moment the new song takes over, the way a DJ counts.
 * Both songs reach the first beat of one of their 8-bar phrases together: the old one
 * leaves there, and the new one can start singing there. Up to that point only one of them sings.
 */
export function chooseHandover(from: Track, to: Track, wantBars: MixBars, lengthMode: LengthMode, entrySec?: number): Handover | null {
  const barF = barSecOf(from);
  const barT = barSecOf(to);
  const at = (track: Track, values: number[] | undefined, t: number) => barAverage(track, values, t, t + barSecOf(track));
  // where this song came in: the set length is counted from there, not from the top of the file
  const startF = Math.max(firstPhrase(from), entrySec ?? 0);
  const startT = firstPhrase(to);
  const after = (bars: number, end: number) => phraseBoundaries(from).filter((e) => e >= startF + (bars - 1) * barF && e <= end);
  let exits = after(16, Math.min(from.duration - barF, from.duration * 0.82));
  // entered late in the song: leave on whatever phrase is still left
  if (!exits.length) exits = after(8, from.duration - barF);
  if (!exits.length) return null;
  const target =
    lengthMode === 'quick' ? startF + 16 * barF
    : lengthMode === 'long' ? startF + 240
    : lengthMode === 'full' ? from.duration
    : Math.min(from.duration * 0.6, startF + 40 * barF);

  let best: Handover | null = null;
  const sizes = [...new Set([wantBars, 8, 4].filter((b) => b <= Math.max(wantBars, 4)))] as MixBars[];
  for (const bars of sizes) {
    const entries = phraseBoundaries(to)
      .map((b) => b - bars * barT)
      .filter((t) => t >= Math.max(0, (to.gridOffsetSec ?? 0) - 0.3) && t >= startT - barT / 2 && t <= to.duration * 0.4)
      .map((t) => Math.max(0, t));
    for (const exit of exits) {
      const outSec = exit - bars * barF;
      if (outSec < startF) continue;
      for (const inSec of entries) {
        let overlap = 0;
        let drums = 0;
        let beatOut = 0;
        for (let i = 0; i < bars; i++) {
          const a = outSec + i * barF;
          const b = inSec + i * barT;
          if (at(from, from.barVocal, a) > SUNG && at(to, to.barVocal, b) > SUNG) overlap++;
          if (at(to, to.barBass, b) >= 0.25) drums++;
          if (at(from, from.barBass, a) >= 0.25) beatOut++;
        }
        const last = at(from, from.barVocal, exit - barF);
        const next = at(from, from.barVocal, exit);
        const score =
          (from.voiceMapped && to.voiceMapped ? -8 : -0.6) * overlap +
          5 * (drums / bars) + // the new song has to be heard coming
          3 * (beatOut / bars) +
          (beatOut === 0 ? -6 : 0) + // no drums left to mix over: that ends in an echo out instead of a blend
          // leaving from something far thinner than what arrives sounds like a slam
          -16 * Math.max(0, barAverage(to, to.barEnergy, inSec + bars * barT, inSec + (bars + 4) * barT) - barAverage(from, from.barEnergy, outSec - 2 * barF, outSec + 4 * barF) - 0.2) +
          // coming out of a quiet stretch would make the arrival slam
          (barAverage(from, from.barEnergy, outSec - 4 * barF, outSec + 2 * barF) < 0.45 ? -5 : 0) +
          (at(to, to.barVocal, inSec) > SUNG ? -2 : 0) +
          // the old voice must have finished when the song is taken away, or it is heard cut off
          (from.voiceMapped ? -8 : -1) * last +
          (last > SUNG && next > SUNG ? -3 : 0) + // the line runs straight on over the change
          (isSectionChange(from, exit) ? 3 : 0) +
          // it must land on a beat as big as the one being left, or the floor drops
          (at(to, to.barBass, inSec + bars * barT) < 0.25 ? -6 : 0) +
          14 * Math.min(0, barAverage(to, to.barEnergy, inSec + bars * barT, inSec + (bars + 4) * barT) - barAverage(from, from.barEnergy, exit - 4 * barF, exit) + 0.1) +
          -Math.abs(exit - target) / (8 * barF) * 0.8 +
          -((inSec - startT) / (8 * barT)) * 0.6 +
          (bars >= wantBars ? 0 : -1.5);
        if (!best || score > best.score) best = { outSec, inSec, bars, overlap, score };
      }
    }
  }
  return best;
}

/**
 * Where to echo out. Nothing overlaps, so only the old song matters: leave on a phrase
 * at which its singer has finished, and while it is still going strong.
 */
export function chooseEchoExit(from: Track, lengthMode: LengthMode, entrySec?: number): number | null {
  const bar = barSecOf(from);
  const start = Math.max(firstPhrase(from), entrySec ?? 0);
  const after = (bars: number, end: number) => phraseBoundaries(from).filter((e) => e >= start + (bars - 1) * bar && e <= end);
  let exits = after(16, Math.min(from.duration - bar, from.duration * 0.82));
  if (!exits.length) exits = after(8, from.duration - bar);
  const target =
    lengthMode === 'quick' ? start + 16 * bar
    : lengthMode === 'long' ? start + 240
    : lengthMode === 'full' ? from.duration
    : Math.min(from.duration * 0.6, start + 40 * bar);
  const score = (exit: number) => {
    const last = barAverage(from, from.barVocal, exit - bar, exit);
    const next = barAverage(from, from.barVocal, exit, exit + bar);
    return (
      -8 * last +
      (isSectionChange(from, exit) ? 3 : 0) +
      (last > SUNG && next > SUNG ? -3 : 0) +
      (barAverage(from, from.barEnergy, exit - 4 * bar, exit) < 0.45 ? -5 : 0) -
      (Math.abs(exit - target) / (8 * bar)) * 0.8
    );
  };
  return exits.length ? exits.reduce((a, b) => (score(b) > score(a) ? b : a)) : null;
}

function autoBlendBars(
  from: Track,
  to: Track,
  wild: WildnessLevel,
  tempoPct: number,
  keyOk: boolean,
  lengthMode: LengthMode,
  stage?: SetStage
): MixBars {
  // Short overlaps: this player has no key-lock, so a long blend drifts in pitch.
  let bars: MixBars = wild === 'smooth' ? 16 : 8;
  if (!keyOk) bars = 4;
  if (tempoPct > 3 && bars > 8) bars = 8;
  if (tempoPct > 5 && bars > 4) bars = 4;
  const inSec = chooseMixIn(to, bars, 'auto', true, lengthMode);
  const exit = chooseMixOut(from, bars * barSecOf(from), lengthMode, { track: to, inSec, bars }, stage);
  if (clashingBars(from, exit, to, inSec, bars) >= 2 && bars > 4) bars = (bars / 2) as MixBars;
  return bars;
}

/** Where in the set a mix falls; a DJ mixes differently as the night goes on */
export type SetStage = 'warmup' | 'build' | 'peak' | 'closing';

export const STAGE_LABELS: Record<SetStage, string> = {
  warmup: 'Up',
  build: 'Up',
  peak: 'Up',
  closing: 'Up',
};

/** The stage a song belongs to. A short listen has no warm-up and no closing stretch. */
export function setStage(queue: string[], trackId: string, mode: OrderMode): SetStage | undefined {
  const i = queue.indexOf(trackId);
  if (mode !== 'arc' || i < 0) return undefined;
  return 'peak';
}

export function planTransition(
  fromTrack: Track,
  toTrack: Track,
  playlist: Playlist,
  recentMoves: TransitionTechnique[] = [],
  preset?: NextMixPreset | null,
  stage?: SetStage,
  teaseUsed = false,
  /** Where the outgoing song was entered, in its own seconds */
  entrySec?: number
): TransitionPlan {
  // saved recipes are set, and shown, only for the In Order list; in other orders the app plans every mix
  const override =
    playlist.orderMode === 'ordered' ? playlist.transitionOverrides[makePairKey(fromTrack.id, toTrack.id)] : undefined;
  const bpmInfo = computeBpmRelationship(fromTrack.bpm, toTrack.bpm);
  const cam = pairKey(fromTrack, toTrack);
  const keyOk = cam.isSmooth || cam.signedShift === 2;
  // bpmInfo.deltaPct is how far apart the tempos are (half/double time counts as a match)
  const tempoOk = bpmInfo.deltaPct <= 8;
  const wild = playlist.wildness;
  const persona: MixPersona = playlist.mixPersona;
  const energyJump = toTrack.energyScore - fromTrack.energyScore;

  type Pick = { tech: TransitionTechnique; reason: string };
  const pick = (tech: TransitionTechnique, reason: string): Pick => ({ tech, reason });
  let candidates: Pick[];

  // many songs have no drop, and some have almost no intro before it
  const shortIntro = toTrack.dropSec - toTrack.cueInSec < 8 * barSecOf(toTrack) - 0.1;

  // Auto only lists moves that keep the music going; Turntablist is the exception, by choice
  if (!tempoOk) {
    // Tempos too far apart to overlap. A cut on the one, or an echo of a hit. Never a blend.
    const gap = `Tempo ${Math.round(fromTrack.bpm)}→${Math.round(toTrack.bpm)}: no overlap`;
    candidates = [pick('phrase_cut', gap), pick('echo_out', gap)];
  } else if (persona === 'turntablist' && wild !== 'smooth') {
    candidates = [
      pick('scratch_cut', 'Tempos match: scratch in on the one'),
      pick('loop_build', 'Loop the groove tighter, then drop'),
      pick('slip_roll', 'Build with a beat repeat'),
      pick('backspin', 'Rewind into the next drop'),
      pick('dub_brake', 'Brake out, drop in'),
    ];
  } else if (persona === 'open_format' && wild !== 'smooth') {
    candidates = [
      pick('phrase_cut', 'Open format: clean cut on the phrase'),
      pick('slip_roll', 'Open format: loop roll'),
      pick('echo_out', 'Open format: echo out'),
    ];
  } else {
    const calm = persona === 'chill_harmonic' || wild === 'smooth' || energyJump < -0.12;
    const blends: Pick[] = [
      pick('bass_swap', `${cam.label}: bass swap on the phrase`),
      pick('harmonic_fade', `${cam.label}: gentle melodic blend`),
      pick('filter_blend', `${cam.label}: filter handover`),
      pick('long_eq_blend', `${cam.label}: extended EQ blend`),
      pick('phrase_fade', `${cam.label}: soft phrase fade`),
      pick('loop_bridge', `${cam.label}: loop the groove while the next song comes in`),
    ];
    const introLoop = pick('intro_loop', `${cam.label}: loop the next song's opening, then let it run`);
    if (shortIntro) blends.unshift(introLoop);
    else blends.push(introLoop);
    // Prefer creative moves when the pair supports them
    if (cam.isSmooth && bpmInfo.deltaPct <= 5) {
      blends.unshift(pick('long_eq_blend', `${cam.label}: long EQ blend`));
    }
    if (toTrack.breakdownSec && toTrack.breakdownSec > 10) {
      blends.unshift(pick('breakdown_swap', 'Breakdown present: swap during the quiet section'));
    }
    // Big moves only pay off when the next track has a real drop and the drops line up.
    const aligned = dropsAlign(fromTrack, toTrack);
    const impacts: Pick[] = calm || !realDrop(toTrack) || !aligned
      ? []
      : [
          pick('loop_tighten', 'Loop tighter while the next song builds into its drop'),
          pick('loop_roll', 'Shorten the loop to build tension'),
          pick('drop_swap', `${cam.label}: drop swap on the one`),
          pick('loop_build', `${cam.label}: loop build into the drop`),
        ];
    if (
      !calm &&
      aligned &&
      realDrop(toTrack) &&
      wild === 'showcase' &&
      cam.steps === 0 &&
      bpmInfo.deltaPct <= 3 &&
      cleanEntry(toTrack, toTrack.dropSec)
    ) {
      impacts.splice(1, 0, pick('double_drop', 'Key and tempo match: two drops at once'));
    }
    candidates = [...blends, ...impacts];
  }

  const wanted = preset?.techniques ?? [];
  const presetBars = preset && preset.bars !== 'auto' ? preset.bars : undefined;
  const listBars = playlist.mixBars && playlist.mixBars !== 'auto' ? playlist.mixBars : undefined;
  const entry: EntryPoint = override?.entryPoint ?? 'auto';

  // A trick is allowed only when the records can pay for it.
  const vocalAt = (track: Track, sec: number) =>
    track.barVocal?.length ? barAverage(track, track.barVocal, sec, sec + 2 * barSecOf(track)) : 0;
  const bassAt = (track: Track, sec: number) =>
    track.barBass?.length ? barAverage(track, track.barBass, sec, sec + barSecOf(track)) : 0.5;
  const grooveAt = Math.min(fromTrack.duration * 0.55, fromTrack.dropSec + 16 * barSecOf(fromTrack));
  const steadyDrums = (track: Track, around: number) => {
    if (!track.barBass?.length) return vocalAt(track, around) < 0.3;
    const bar = barSecOf(track);
    const center = Math.round((around - (track.gridOffsetSec ?? 0)) / bar);
    for (let k = -6; k <= 1; k++) {
      const i = center + k;
      if (i < 1 || i >= track.barBass.length) continue;
      const bass = track.barBass[i];
      const vocal = track.barVocal?.[i] ?? 0;
      if (bass >= 0.4 && vocal < 0.28 && Math.abs(bass - track.barBass[i - 1]) < 0.22) return true;
    }
    return false;
  };
  const drums = steadyDrums(fromTrack, grooveAt);
  const peakish = stage === 'build' || stage === 'peak';
  const TRICKS: TransitionTechnique[] = [
    'drop_swap', 'drop_tease', 'loop_tighten', 'loop_build', 'fakeout_drop', 'spiral_riser', 'slip_roll',
    'double_drop', 'scratch_cut', 'backspin', 'space_drop', 'dub_brake', 'vinyl_brake',
  ];
  const justTricked = TRICKS.includes(recentMoves[0]);
  const paused = recentMoves.slice(0, 3).some((m) => PAUSE_MOVES.includes(m));
  const allow = (tech: TransitionTechnique): boolean => {
    // An octave apart is a cut. Matching it would play a vocal at half or double speed.
    if (bpmInfo.isHalfDouble && tech !== 'phrase_cut' && tech !== 'echo_out') return false;
    // A blend needs beats that lock and keys that can share a bar. A cut does not.
    if (tech === 'echo_out' || tech === 'phrase_cut') return true;
    if (tech === 'bass_swap') return tempoOk && bpmInfo.deltaPct <= 8;
    // Harmonic only when the sounding keys are the same or relative. ±1 is a bass swap, not two melodies.
    if (tech === 'harmonic_fade') return tempoOk && cam.steps === 0 && bpmInfo.deltaPct <= 4;
    if (tech === 'filter_blend' || tech === 'loop_bridge') return tempoOk && keyOk && bpmInfo.deltaPct <= 6;
    if (tech === 'intro_loop') return tempoOk && keyOk && bpmInfo.deltaPct <= 4 && vocalAt(toTrack, toTrack.cueInSec) < 0.35;
    if (justTricked && TRICKS.includes(tech)) return false;
    const drop = realDrop(toTrack);
    switch (tech) {
      case 'drop_swap':
        return drop && peakish && tempoOk && keyOk;
      case 'drop_tease':
        return drop && stage === 'peak' && !teaseUsed && tempoOk && keyOk && !justTricked && wild !== 'smooth';
      case 'loop_build':
      case 'loop_tighten':
        return drop && tempoOk && keyOk && peakish && drums;
      case 'double_drop':
        return (
          drop && realDrop(fromTrack) && cam.steps === 0 && bpmInfo.deltaPct <= 3 &&
          stage === 'peak' && bassAt(fromTrack, fromTrack.dropSec) >= 0.4 && bassAt(toTrack, toTrack.dropSec) >= 0.4 &&
          (wild === 'showcase' || wild === 'club')
        );
      case 'fakeout_drop':
        return drop && stage === 'peak' && energyJump >= 0.08 && !paused && wild !== 'smooth' && persona !== 'chill_harmonic';
      case 'spiral_riser':
        return drop && peakish && tempoOk && keyOk && wild !== 'smooth' && persona !== 'chill_harmonic';
      case 'slip_roll':
        return tempoOk && drop && drums && peakish && wild !== 'smooth';
      case 'scratch_cut':
        return persona === 'turntablist' && tempoOk && drop && drums && !paused && stage === 'peak';
      case 'backspin':
        return persona === 'turntablist' && tempoOk && drop && drums && !paused && stage === 'peak';
      case 'space_drop':
        return !tempoOk && drop && !paused && stage !== 'warmup' && stage !== 'closing';
      case 'dub_brake':
      case 'vinyl_brake':
        return !tempoOk && drop && !paused && stage !== 'warmup' && (wild !== 'smooth' || persona === 'turntablist');
      default:
        return false;
    }
  };

  // Hand-picked moves are left alone. Auto both refuses a trick that cannot work and keeps one that can.
  if (!wanted.length && !override) {
    candidates = candidates.filter((c) => allow(c.tech));
    const add = (tech: TransitionTechnique, reason: string) => {
      if (allow(tech) && !candidates.some((c) => c.tech === tech)) candidates.push(pick(tech, reason));
    };
    add('drop_swap', 'The next song has a real drop');
    add('drop_tease', 'One bar of the next drop, then the real one');
    add('loop_tighten', 'The bar is drums, so it can be looped into the drop');
    add('loop_build', 'Drum bar, shortened, released on the one');
    add('double_drop', 'Both drops are real, same key, almost the same tempo');
    add('fakeout_drop', 'The next drop is harder, so one beat of silence pays');
    add('spiral_riser', 'Riser over the groove, the drop is the payoff');
    add('slip_roll', 'Beat repeat on a drum hit');
    add('space_drop', 'Tempos cannot overlap; the wash hides the join and the drop pays it');
    add('dub_brake', 'Different tempo: brake, then the next drop');
    add('scratch_cut', 'A scratch, once, into a drop');
    add('backspin', 'A rewind, once, into a drop');
    add('phrase_cut', 'A cut, only if nothing else keeps the energy');
    if (!candidates.length) candidates = [pick('echo_out', 'Safe handoff'), pick('phrase_cut', 'Safe handoff')];
  }

  const blendsNeededLater = stage === 'build' ? 2 : 1;
  const earned =
    wild !== 'smooth' &&
    persona !== 'chill_harmonic' &&
    !justTricked &&
    (stage === 'peak' ||
      (stage === 'build' &&
        recentMoves.length >= blendsNeededLater &&
        recentMoves.slice(0, blendsNeededLater).every((m) => BLEND_TECHNIQUES.includes(m) && m !== 'double_drop')));
  const menu: TransitionTechnique[] = !tempoOk
    ? ['echo_out']
    : !keyOk
    ? ['echo_out']
    : ['drop_swap', 'loop_tighten', 'loop_build', 'drop_tease', 'spiral_riser', 'fakeout_drop', 'slip_roll', 'double_drop', 'scratch_cut', 'backspin'];
  const preferred: TransitionTechnique | null =
    !wanted.length && !override && earned
      ? menu.find((tech) => allow(tech) && candidates.some((c) => c.tech === tech) && !recentMoves.includes(tech)) ?? null
      : null;

  /** Works out cue points and checks for one move */
  const build = (technique: TransitionTechnique, shortBars?: MixBars) => {
    const isBlend = BLEND_TECHNIQUES.includes(technique);
    let bars: MixBars =
      shortBars ??
      presetBars ??
      override?.bars ??
      (isBlend ? listBars ?? autoBlendBars(fromTrack, toTrack, wild, bpmInfo.deltaPct, cam.isSmooth, playlist.lengthMode, stage) : TECHNIQUES[technique].defaultBars);

    // A blend is one phrase. Longer than that and two hooks are just shouting.
    if (!presetBars && !override?.bars && !listBars && (technique === 'bass_swap' || technique === 'filter_blend') && bars > 8) {
      bars = 8;
    }
    while (bars > 1 && (bars * barSecOf(fromTrack) > fromTrack.duration * 0.35 || bars * barSecOf(toTrack) > toTrack.duration * 0.4)) {
      bars = (bars / 2) as MixBars;
    }
    if (technique === 'echo_out' && bars < 2) bars = 2;

    // Songs that cannot be beatmatched must not be layered for long, even by choice
    if ((isBlend || technique === 'loop_tighten') && !tempoOk && bars > 2) bars = 2;

    // the next song plays underneath while the old one loops, and arrives on its drop
    const buildsUnder = technique === 'loop_tighten';
    const overlaps = isBlend || buildsUnder;
    const dropAt = playableDrop(toTrack);
    if (buildsUnder) {
      while (bars > 2 && dropAt - bars * barSecOf(toTrack) < toTrack.cueInSec - 0.1) bars = (bars / 2) as MixBars;
    }

    // a drop move must arrive on the drop, even when whole songs are being played
    const hitsDrop =
      entry === 'auto' &&
      (DROP_TECHNIQUES.includes(technique) || technique === 'double_drop' || technique === 'space_drop');
    const introLoop = technique === 'intro_loop';
    let mixInSec = buildsUnder
      ? Math.max(toTrack.cueInSec, dropAt - bars * barSecOf(toTrack))
      : hitsDrop
      ? dropAt
      : introLoop && entry === 'auto'
      ? // the loop plus half the mix leads the drop onto the bass change when the song allows
        Math.max(toTrack.cueInSec, dropAt - Math.max(1, Math.min(4, bars / 2)) * barSecOf(toTrack))
      : chooseMixIn(toTrack, bars, entry, isBlend, playlist.lengthMode);
    // A blend is planned as one handover: where the old song leaves and where the new one enters
    const handover =
      (technique === 'bass_swap' || technique === 'filter_blend') && entry === 'auto' && !hitsDrop && !override?.bars
        ? chooseHandover(fromTrack, toTrack, presetBars ?? listBars ?? 8, playlist.lengthMode, entrySec)
        : null;
    if (handover) {
      bars = handover.bars;
      mixInSec = handover.inSec;
    }
    // Do not move the entry onto the chorus. On a radio edit the loudest
    // section is the hook, and starting there is how two vocals end up together.
    // A drop move already has its own landing.
    // a cue-in moved by hand wins over the automatic one
    const cueIn = shiftCue(
      toTrack,
      mixInSec,
      preset?.inShift ?? 0,
      Math.min(mixInSec, toTrack.cueInSec - barSecOf(toTrack) / 2),
      toTrack.duration * 0.6 - bars * barSecOf(toTrack)
    );
    mixInSec = cueIn.sec;
    const onItsDrop = hitsDrop && !cueIn.applied;

    const mixSec = bars * barSecOf(fromTrack);
    const mixOut = shiftCue(
      fromTrack,
      handover?.outSec ?? chooseMixOut(fromTrack, mixSec, playlist.lengthMode, { track: toTrack, inSec: mixInSec, bars: overlaps ? bars : 0 }, stage),
      preset?.cueShift ?? 0,
      Math.max(fromTrack.cueInSec, entrySec ?? 0) + 8 * barSecOf(fromTrack),
      fromTrack.duration - mixSec - 0.25
    );
    let mixOutSec = mixOut.sec;
    if (technique === 'loop_tighten') {
      const drumExit = loopExitSec(fromTrack);
      if (drumExit != null && drumExit < fromTrack.duration - mixSec - 0.3) mixOutSec = drumExit;
    }
    // A double drop only works if the outgoing song is on its drop at the same moment.
    if (technique === 'double_drop') {
      const drop = snapToBar(fromTrack, fromTrack.dropSec);
      const earliest = fromTrack.cueInSec + 4 * barSecOf(fromTrack);
      const latest = fromTrack.duration - mixSec - 0.25;
      if (drop >= earliest && drop <= latest) mixOutSec = drop;
    }

    // An echo out happens at the change itself: leave on a phrase, arrive on a phrase with a beat
    if (technique === 'echo_out' && entry === 'auto' && !cueIn.applied && !mixOut.applied) {
      const exit = chooseEchoExit(fromTrack, playlist.lengthMode, entrySec);
      if (exit !== null) mixOutSec = exit;
      const groove = phraseBoundaries(toTrack).find(
        (t) => t >= toTrack.cueInSec - barSecOf(toTrack) / 2 && barAverage(toTrack, toTrack.barBass, t, t + 2 * barSecOf(toTrack)) >= 0.35
      );
      if (groove !== undefined) mixInSec = groove;
    }

    // where the next song is once it has taken over; a planned handover does that at the end of the mix
    const planned = Boolean(handover) && !mixOut.applied && !cueIn.applied;
    const takeover = buildsUnder || planned
      ? mixInSec + bars * barSecOf(toTrack)
      : isBlend
      ? inSecAt(toTrack, mixInSec, bars, bars / 2, introLoop)
      : mixInSec;
    const check = assessMix({
      from: fromTrack,
      to: toTrack,
      mixOutSec,
      mixInSec,
      isBlend: overlaps,
      isDropMove: onItsDrop,
      hasDrop: toTrack.hasDrop !== false,
      pauses: PAUSE_MOVES.includes(technique),
      // the first bar heard after the change, when the old song is not covering it
      quietStart:
        !overlaps && barAverage(toTrack, toTrack.barEnergy, mixInSec, mixInSec + barSecOf(toTrack)) < 0.4,
      resetsBeat: RESET_TECHNIQUES.includes(technique),
      bars,
      tempoPct: bpmInfo.deltaPct,
      keyOk,
      keyLabel: cam.label,
      vocalClashBars: overlaps ? clashingBars(fromTrack, mixOutSec, toTrack, mixInSec, bars, introLoop) : 0,
      vocalHeld: technique === 'bass_swap' || technique === 'filter_blend',
      outOnPhrase: onPhrase(fromTrack, planned ? mixOutSec + mixSec : mixOutSec),
      // a drop landing on the handover counts, as does the song's own first beat
      inOnPhrase:
        onPhrase(toTrack, planned ? takeover : mixInSec) ||
        Math.abs(takeover - toTrack.dropSec) < barSecOf(toTrack) / 4 ||
        Math.abs(mixInSec - toTrack.cueInSec) < barSecOf(toTrack) / 4,
      leaving: barAverage(fromTrack, fromTrack.barEnergy, mixOutSec - 8 * barSecOf(fromTrack), mixOutSec),
      arriving: barAverage(toTrack, toTrack.barEnergy, takeover, takeover + 8 * barSecOf(toTrack)),
    });
    if (technique === 'double_drop' && Math.abs(mixOutSec - snapToBar(fromTrack, fromTrack.dropSec)) > barSecOf(fromTrack)) {
      check.penalty += 25;
      check.verdict = 'risky';
    }
    return { technique, isBlend, overlaps, bars, mixInSec, mixOutSec, cue: mixOut, cueIn, check };
  };

  const autoOrder = candidates.map((c) => c.tech);
  const rank = (t: TransitionTechnique) => {
    const i = autoOrder.indexOf(t);
    return i >= 0 ? i : autoOrder.length + TECHNIQUE_LIST.findIndex((x) => x.id === t);
  };
  // lower is better: problems first, then not repeating a move, then the usual preference
  const best = (list: TransitionTechnique[]) =>
    list
      .map((t) => build(t))
      .map((b) => ({
        ...b,
        score:
          b.check.penalty +
          (recentMoves.includes(b.technique) ? 3 : 0) +
          rank(b.technique) * 0.05 -
          (b.technique === preferred ? 1.5 : 0) +
          (['space_drop', 'vinyl_brake', 'dub_brake', 'backspin', 'echo_out'].includes(b.technique) ? 4 : 0) +
          (b.technique === 'bass_swap' || b.technique === 'phrase_cut' ? -1 : 0) +
          // A blend out of a fade has no kick to swap. A cut is the honest move.
          (b.isBlend &&
          (barAverage(fromTrack, fromTrack.barBass, b.mixOutSec - 4 * barSecOf(fromTrack), b.mixOutSec) < 0.28 ||
            b.mixOutSec > fromTrack.duration * 0.8)
            ? 24
            : 0) +
          // Echoing a sung line repeats the lyric. Cut it instead.
          (b.technique === 'echo_out' &&
          barAverage(fromTrack, fromTrack.barVocal, b.mixOutSec - 2 * barSecOf(fromTrack), b.mixOutSec) > 0.5
            ? 8
            : 0),
      }))
      .sort((a, b) => a.score - b.score);

  let ranked: ReturnType<typeof best>;
  let echoWhy = '';
  const userChose = wanted.length > 0;
  if (userChose) {
    // One named move is played as asked. A style is a group, so a move that cannot work is dropped, and the cut remains.
    const legal = wanted.length === 1 ? wanted : wanted.filter((t) => allow(t));
    ranked = best(legal.length ? legal : ['phrase_cut']);
  } else if (override) {
    ranked = best([override.technique]);
  } else if (persona === 'turntablist') {
    ranked = best(autoOrder);
  } else {
    // Auto, in the order a DJ would ask:
    //  1. Can the beats lock within 8% (the most the player will stretch; key lock holds the pitch)?
    //     If not, echo out.
    //  2. Is there a place where the two singers never meet? If not, try a short blend of 4 or 2
    //     bars, and echo out on the 1 only when even that has two voices.
    //  3. Blend. Same or neighbouring key may add a filter sweep; a clash is handled by the mids.
    const tempoLock = !bpmInfo.isHalfDouble && bpmInfo.deltaPct <= 8;
    const plain = best([tempoLock ? 'bass_swap' : 'echo_out'])[0];
    const window = plain.bars * barSecOf(fromTrack);
    const kickLeft = barAverage(fromTrack, fromTrack.barBass, plain.mixOutSec, plain.mixOutSec + window);
    const heard = Boolean(fromTrack.voiceMapped && toTrack.voiceMapped);
    const bothSing = heard && clashingBars(fromTrack, plain.mixOutSec, toTrack, plain.mixInSec, plain.bars) > 1;
    // a song that opens singing cannot be laid under notes it does not agree with
    const opensSinging = heard && barAverage(toTrack, toTrack.barVocal, plain.mixInSec, plain.mixInSec + (plain.bars / 2) * barSecOf(toTrack)) > SUNG;
    const clash = !cam.isSmooth || Math.abs(12 * Math.log2(bpmInfo.ratio || 1)) > 0.5;
    echoWhy = kickLeft < 0.15
      ? 'The song leaving has no drums left to mix over'
      : bothSing
      ? 'Both songs would be singing at once'
      : opensSinging && clash
      ? 'The next song opens with singing and the keys clash'
      : '';
    // A short blend keeps the music going where a long one would put two voices together
    let short: ReturnType<typeof build> | undefined;
    if (tempoLock && (bothSing || (opensSinging && clash)) && kickLeft >= 0.15 && !presetBars) {
      for (const n of [4, 2] as MixBars[]) {
        const b = build('bass_swap', n);
        const half = (b.bars / 2) * barSecOf(toTrack);
        if (
          clashingBars(fromTrack, b.mixOutSec, toTrack, b.mixInSec, b.bars) === 0 &&
          !(clash && barAverage(toTrack, toTrack.barVocal, b.mixInSec, b.mixInSec + half) > SUNG) &&
          barAverage(fromTrack, fromTrack.barBass, b.mixOutSec, b.mixOutSec + b.bars * barSecOf(fromTrack)) >= 0.15
        ) {
          short = b;
          break;
        }
      }
    }
    if (short) {
      echoWhy = '';
      ranked = [{ ...short, score: 0 }];
    } else if (!tempoLock || echoWhy) ranked = best(['echo_out']);
    else ranked = best([cam.isSmooth && recentMoves[0] !== 'filter_blend' ? 'filter_blend' : 'bass_swap']);
  }

  const picked = ranked[0];
  const { technique, overlaps, bars, mixInSec, mixOutSec } = picked;
  // Speed matching only matters while both songs play; beyond ±8% it sounds wrong
  // the next song's playback speed: a faster song is slowed to the speed of the one playing
  const syncRate = overlaps && tempoOk && !bpmInfo.isHalfDouble ? 1 / bpmInfo.ratio : 1;
  const half = (bars * barSecOf(fromTrack)) / 2;
  const bothBusy =
    barAverage(fromTrack, fromTrack.barVocal, mixOutSec, mixOutSec + 2 * half) > 0.6 &&
    barAverage(toTrack, toTrack.barVocal, mixInSec, mixInSec + 2 * half) > 0.6;

  return {
    fromTrackId: fromTrack.id,
    toTrackId: toTrack.id,
    technique,
    bars,
    mixOutSec,
    mixInSec,
    vocalClashBars: overlaps ? clashingBars(fromTrack, mixOutSec, toTrack, mixInSec, bars) : 0,
    // keys that clash: the new song's notes are all but removed until the 1
    // Without key lock a speed change detunes the song: beyond half a semitone its notes no longer agree
    midCutDb: !cam.isSmooth || Math.abs(12 * Math.log2(syncRate || 1)) > 0.5 ? -24 : bothBusy ? -10 : -5,
    showcase: wild === 'showcase',
    syncRate,
    punch: wild !== 'smooth',
    scratchPattern: override?.scratchPattern ?? (wild === 'showcase' ? 'flare' : persona === 'turntablist' ? 'chirp' : 'baby'),
    entryPoint: entry,
    fx: override?.fx ?? playlist.fxLayers,
    reason: userChose
      ? wanted.length > 1
        ? 'Best of the moves you picked'
        : 'Your choice for this mix'
      : override
      ? 'Your saved recipe for this pair'
      : technique === 'bass_swap'
      ? `${cam.label}. Tempos ${bpmInfo.deltaPct.toFixed(1)}% apart. ${bars} bars of the next song coming in, then bass and lead change on the 1.`
      : technique === 'phrase_cut'
      ? `Tempos are ${bpmInfo.deltaPct.toFixed(0)}% apart, so this is a short fade on the 1, not a blend.`
      : technique === 'filter_blend'
      ? `${cam.label}. The next song comes in, then the old one is filtered away from the 1.`
      : technique === 'loop_tighten'
      ? 'The bar leaving is drums, and the next song has a real drop. Loop in, land on the 1.'
      : technique === 'echo_out'
      ? bpmInfo.deltaPct > 8 || bpmInfo.isHalfDouble
        ? `Tempos are ${bpmInfo.deltaPct.toFixed(0)}% apart, too far to beatmatch: echo out on the 1.`
        : `${echoWhy || 'No clean blend here'}: echo out on the 1.`
      : candidates.find((c) => c.tech === technique)?.reason ?? TECHNIQUES[technique].label,
    isManualOverride: Boolean(userChose || override || presetBars),
    bpmRatio: bpmInfo.ratio,
    harmonicLabel: cam.label,
    check: picked.check,
    cueShift: { applied: picked.cue.applied, canEarlier: picked.cue.canEarlier, canLater: picked.cue.canLater },
    inShift: { applied: picked.cueIn.applied, canEarlier: picked.cueIn.canEarlier, canLater: picked.cueIn.canLater },
    alternatives: ranked.slice(1, 4).map((r) => ({ technique: r.technique, verdict: r.check.verdict })),
  };
}

/** A drum phrase inside the short play, so a loop is performed there and not on a vocal. */
function loopExitSec(track: Track): number | null {
  const bass = track.barBass;
  const vocal = track.barVocal;
  if (!bass?.length || !vocal?.length || !track.bpm) return null;
  const bar = 240 / track.bpm;
  const phrase = 8 * bar;
  const earliest = (track.cueInSec || 0) + 2 * phrase;
  const latest = (track.cueInSec || 0) + 6 * phrase;
  const offset = track.gridOffsetSec ?? 0;
  const target = (track.cueInSec || 0) + 4 * phrase;
  let best: number | null = null;
  let bestDist = Infinity;
  const last = Math.min(bass.length, vocal.length);
  for (let i = 4; i < last; i++) {
    const t = offset + i * bar;
    if (t < earliest || t > latest) continue;
    let ok = true;
    for (let k = -4; k < 0; k++) {
      const j = i + k;
      if (j < 1 || bass[j] < 0.45 || (vocal[j] ?? 1) > 0.22 || Math.abs(bass[j] - bass[j - 1]) > 0.18) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    const dist = Math.abs(t - target);
    if (dist < bestDist) {
      bestDist = dist;
      best = t;
    }
  }
  return best;
}

/**
 * How well song b follows song a.
 * The first question is whether the two songs can share a beat. A pair that
 * would be a cut loses to any pair that blends. Key comes next, because that
 * is what makes a filter or a loop worth doing. Energy is only a tie-break.
 */
export function scorePair(a: Track, b: Track, cam = pairKey(a, b)): number {
  const rel = computeBpmRelationship(a.bpm, b.bpm);
  const direct = (Math.abs(b.bpm - a.bpm) / Math.max(1, a.bpm)) * 100;
  // A pair that cannot share a beat is not a mix.
  if (rel.isHalfDouble || direct > 6) return -500 - Math.min(direct, 80);
  // A legal blend starts high. Closer tempos score higher. An effect pair scores highest,
  // so the order locks those first, but a clean bass swap is still a good mix.
  let score = 88 - direct * 1.2;
  // Prefer keys that can actually share a melody. Same key and smooth ±1
  // are worth locking in. A +7 or a raw jump is only a fallback.
  if (cam.steps === 0 && direct <= 6) score += 18;
  else if (cam.isSmooth && direct <= 6) score += 12;
  else if (cam.steps === 0 || cam.isSmooth) score += 6;
  else if (cam.signedShift === 7 || cam.signedShift === -5) score -= 8;
  else if (cam.signedShift !== 2 && !cam.unsure) score -= 6;
  if (cam.isSmooth && loopExitSec(a) != null && realDrop(b) && direct <= 4) score += 4;
  return Math.round(score - Math.abs(b.energyScore - a.energyScore));
}

export function buildOrderedQueue(
  trackIds: string[],
  tracksMap: Record<string, Track>,
  mode: OrderMode,
  pinFirstTrackId?: string
): string[] {
  const valid: string[] = [];
  const seen = new Set<string>();
  for (const id of trackIds) {
    const track = tracksMap[id];
    if (!track) continue;
    const title = track.title.trim().toLowerCase();
    if (seen.has(id) || seen.has(title)) continue;
    seen.add(id);
    seen.add(title);
    valid.push(id);
  }
  if (valid.length <= 1) return valid;

  const pinned = pinFirstTrackId && valid.includes(pinFirstTrackId) ? pinFirstTrackId : null;
  const pool = pinned ? valid.filter((id) => id !== pinned) : [...valid];

  if (mode === 'ordered') {
    return pinned ? [pinned, ...pool] : valid;
  }

  if (mode === 'random') {
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pinned ? [pinned, ...pool] : pool;
  }

  if (mode === 'bpm_climb') {
    pool.sort((a, b) => tracksMap[a].bpm - tracksMap[b].bpm);
    const ids = pinned ? [pinned, ...pool] : pool;
    const clash = (a: string, b: string) => {
      const cam = keyDistance(tracksMap[a], tracksMap[b]);
      return !cam.unsure && !cam.isSmooth && cam.signedShift !== 2;
    };
    const near = (a: string, b: string) => Math.abs(tracksMap[a].bpm - tracksMap[b].bpm) / tracksMap[a].bpm <= 0.04;
    for (let pass = 0; pass < 4; pass++) {
      for (let i = pinned ? 1 : 0; i < ids.length - 2; i++) {
        if (!clash(ids[i], ids[i + 1]) || !near(ids[i + 1], ids[i + 2])) continue;
        const swappedClash = clash(ids[i], ids[i + 2]);
        if (swappedClash) continue;
        [ids[i + 1], ids[i + 2]] = [ids[i + 2], ids[i + 1]];
      }
    }
    return ids;
  }

  return smartOrder(tracksMap, pool, mode, pinned);
}

const ENERGY_SHAPES: Partial<Record<OrderMode, [number, number][]>> = {
  // warm up, peak, breather, climax
  energy_wave: [[0, 0.15], [0.3, 0.75], [0.55, 0.4], [1, 1]],
  // warm up, build, peak about two thirds in, release, strong finish
  arc: [[0, 0.75], [0.55, 0.88], [1, 0.95]],
};

function shapeAt(points: [number, number][], x: number): number {
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i];
    const [x0, y0] = points[i - 1];
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return points[points.length - 1][1];
}

/**
 * The order is built on the songs' listed keys. Using the keys as they sound after a speed
 * change was tried and gave a worse set in the mix lab (12 changes passing instead of 14).
 */
const orderScore = (a: Track, b: Track) => scorePair(a, b, keyDistance(a, b));

/**
 * Best Blend, Energy Wave and DJ Set: judge the whole running order, not only the next song.
 * Starts with the best song-by-song route, then keeps moving songs while the total improves.
 */
function smartOrder(tracks: Record<string, Track>, pool: string[], mode: OrderMode, pinned: string | null): string[] {
  const all = pinned ? [pinned, ...pool] : pool;
  const byEnergy = [...all].sort((a, b) => tracks[a].energyScore - tracks[b].energyScore);
  const level = new Map(byEnergy.map((id, i) => [id, i / Math.max(1, byEnergy.length - 1)]));
  const shape = ENERGY_SHAPES[mode];
  const n = all.length;
  const dropPower = (id: string) => {
    const t = tracks[id];
    if (t.hasDrop === false || !t.barEnergy?.length) return 0;
    const bar = barSecOf(t);
    const i = Math.round(((t.dropSec ?? 0) - (t.gridOffsetSec ?? 0)) / bar);
    const avg = (from: number, len: number) => {
      let s = 0;
      let c = 0;
      for (let k = Math.max(0, from); k < Math.min(t.barEnergy!.length, from + len); k++) {
        s += t.barEnergy![k];
        c++;
      }
      return c ? s / c : 0;
    };
    return Math.max(0, avg(i, 8) - avg(i - 8, 8));
  };
  let peakSong = all[0];
  for (const id of all) if (dropPower(id) > dropPower(peakSong)) peakSong = id;
  if (dropPower(peakSong) < 0.08) {
    peakSong = all.slice().sort((a, b) => tracks[b].energyScore - tracks[a].energyScore)[0];
  }
  const peakAt =
    mode === 'energy_wave' ? n - 1 : mode === 'harmonic' ? Math.round((n - 1) * 0.72) : Math.max(1, Math.round((n - 1) * 0.65));
  const place = (id: string, i: number) =>
    shape && mode !== 'arc' ? 70 * Math.abs(level.get(id)! - shapeAt(shape, i / (n - 1))) : i === 0 ? 8 * level.get(id)! : 0;
  const step = (a: string, b: string) => {
    const artistA = tracks[a].artist.trim().toLowerCase();
    const artistB = tracks[b].artist.trim().toLowerCase();
    const sameArtist = artistA.length > 0 && artistA === artistB && artistA !== 'local library' ? 25 : 0;
    return -orderScore(tracks[a], tracks[b]) + sameArtist;
  };
  const link = (a: string, b: string, _i: number) => step(a, b);
  const peakCost = (id: string, i: number) => (mode === 'arc' ? 0 : id === peakSong ? (12 * Math.abs(i - peakAt)) / Math.max(1, n - 1) : 0);
  const liftCost = (path: string[]) => {
    let count = 0;
    let near = 0;
    const window = Math.max(1, Math.round(n * 0.15));
    for (let i = 1; i < path.length; i++) {
      if (keyDistance(tracks[path[i - 1]], tracks[path[i]]).signedShift !== 2) continue;
      count++;
      if (Math.abs(i - peakAt) <= window) near++;
    }
    return (mode === 'arc' ? 0 : count === 0 ? 10 : 0) + Math.max(0, count - 1) * 28 + (count - near) * 16 - (near > 0 ? 22 : 0);
  };
  const fatigue = (path: string[]) => {
    let run = 0;
    let pen = 0;
    for (const id of path) {
      run = (level.get(id) ?? 0) >= 0.8 ? run + 1 : 0;
      if (run > 8) pen += 8;
    }
    return pen;
  };
  const cost = (path: string[]) =>
    path.reduce((sum, id, i) => sum + place(id, i) + peakCost(id, i) + (i ? link(path[i - 1], id, i) : 0), 0) +
    liftCost(path) +
    fatigue(path);

  const greedy = (start: string) => {
    const path = [start];
    const left = all.filter((id) => id !== start);
    while (left.length) {
      const last = path[path.length - 1];
      let pick = 0;
      for (let i = 1; i < left.length; i++) {
        const at = path.length;
        if (link(last, left[i], at) + place(left[i], at) < link(last, left[pick], at) + place(left[pick], at)) pick = i;
      }
      path.push(left.splice(pick, 1)[0]);
    }
    return path;
  };

  const starts = pinned ? [pinned] : all.slice(0, 40);
  let best = greedy(starts[0]);
  let bestCost = cost(best);
  for (const s of starts.slice(1)) {
    const path = greedy(s);
    const c = cost(path);
    if (c < bestCost) [best, bestCost] = [path, c];
  }

  // Look a few songs ahead. A greedy next-song pick can paint the set into a corner.
  if (!pinned && n >= 4 && n <= 36) {
    const width = 8;
    const openers = [...all].sort((a, b) => tracks[a].energyScore - tracks[b].energyScore).slice(0, width);
    let beam = openers.map((id) => ({
      path: [id],
      used: new Set([id]),
      score: place(id, 0) + peakCost(id, 0),
    }));
    while (beam[0].path.length < n) {
      const expanded: typeof beam = [];
      for (const node of beam) {
        const i = node.path.length;
        const prev = node.path[i - 1];
        for (const id of all) {
          if (node.used.has(id)) continue;
          expanded.push({
            path: [...node.path, id],
            used: new Set(node.used).add(id),
            score: node.score + link(prev, id, i) + place(id, i) + peakCost(id, i),
          });
        }
      }
      expanded.sort((a, b) => a.score - b.score);
      beam = expanded.slice(0, width);
    }
    for (const node of beam) {
      const c = cost(node.path);
      if (c < bestCost) [best, bestCost] = [node.path, c];
    }
  }

  const first = pinned ? 1 : 0;
  // very long playlists keep the first route so the phone stays responsive
  for (let pass = 0; pass < 4 && n <= 80; pass++) {
    let improved = false;
    for (let i = first; i < n; i++) {
      for (let j = first; j < n; j++) {
        if (i === j) continue;
        const path = [...best];
        path.splice(j, 0, path.splice(i, 1)[0]);
        const c = cost(path);
        if (c < bestCost - 1e-6) {
          [best, bestCost] = [path, c];
          improved = true;
        }
      }
    }
    if (!improved) break;
  }
  // A song nothing else can blend with goes last, so the set does not open on a cut.
  const orphan = (id: string) =>
    all.every((other) => other === id || orderScore(tracks[id], tracks[other]) < 0);
  const playable = best.filter((id) => !orphan(id));
  const loners = best.filter((id) => orphan(id));
  return [...(playable.length ? playable : best), ...loners];
}
