import { TECHNIQUES, TECHNIQUE_LIST } from '../data/djCatalog';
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

/**
 * Matching tempo by speeding a song up or down also moves its pitch.
 * Returns the key it actually sounds in, or null if it lands between two keys.
 */
export function keyAtSpeed(key: string, rate: number): string | null {
  const semis = 12 * Math.log2(rate);
  const whole = Math.round(semis);
  if (Math.abs(semis - whole) > 0.35) return null;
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
];

const barSecOf = (t: Track) => 240 / t.bpm;

/** Nearest bar line in a song */
export function snapToBar(track: Track, sec: number): number {
  const bar = barSecOf(track);
  const offset = track.gridOffsetSec ?? 0;
  return Math.max(offset, offset + Math.round((sec - offset) / bar) * bar);
}

function phraseBoundaries(track: Track): number[] {
  const bar = barSecOf(track);
  const offset = track.gridOffsetSec ?? 0;
  const out: number[] = [];
  for (let b = track.phraseBar ?? 0; offset + b * bar < track.duration; b += 8) out.push(offset + b * bar);
  return out;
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

/** Bars in which both songs would have busy vocals or lead melody at once */
function clashingBars(from: Track, outSec: number, to: Track, inSec: number, bars: number): number {
  let count = 0;
  for (let i = 0; i < bars; i++) {
    const a = outSec + i * barSecOf(from);
    const b = inSec + i * barSecOf(to);
    if (
      barAverage(from, from.barVocal, a, a + barSecOf(from)) > 0.6 &&
      barAverage(to, to.barVocal, b, b + barSecOf(to)) > 0.6
    )
      count++;
  }
  return count;
}

/** Cue out: the phrase boundary that best suits the chosen play length */
function chooseMixOut(
  track: Track,
  mixSec: number,
  lengthMode: LengthMode,
  next?: { track: Track; inSec: number; bars: number }
): number {
  const bar = barSecOf(track);
  const latest = Math.max(bar, track.duration - mixSec - 0.3);
  const earliest = Math.min(latest, Math.max(track.dropSec + 8 * bar, track.cueInSec + 16 * bar));
  const target =
    lengthMode === 'quick'
      ? earliest
      : lengthMode === 'radio'
      ? Math.max(earliest, track.duration * 0.66)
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
    const score =
      -Math.abs(t - target) / (16 * bar) +
      (before - after) * 0.8 - // leaving as the song winds down sounds natural
      Math.abs(barAverage(track, track.barEnergy, t - 4 * bar, t) - barAverage(track, track.barEnergy, t, t + 4 * bar)) * 0.3 + // a clear change
      // one overlapping vocal bar is tolerated, two or more count as a clash
      (next && clashingBars(track, t, next.track, next.inSec, next.bars) >= 2 ? -1 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}

/** Moves whose whole point is that the next song arrives at its drop */
const DROP_TECHNIQUES: TransitionTechnique[] = ['drop_swap', 'loop_build', 'fakeout_drop', 'spiral_riser'];

/** Moves that stop the old beat first, so the next tempo can be different */
const RESET_TECHNIQUES: TransitionTechnique[] = ['echo_out', 'space_drop', 'dub_brake', 'vinyl_brake', 'backspin'];

/** Moves the cue-out earlier or later by whole 8-bar phrases, as far as the song allows */
function shiftCueOut(track: Track, sec: number, shift: number, mixSec: number) {
  const bar = barSecOf(track);
  const allowed = phraseBoundaries(track).filter(
    (t) => t >= track.cueInSec + 8 * bar - 0.05 && t <= track.duration - mixSec - 0.25
  );
  if (!allowed.length) return { sec, applied: 0, canEarlier: false, canLater: false };
  let nearest = 0;
  allowed.forEach((t, i) => {
    if (Math.abs(t - sec) < Math.abs(allowed[nearest] - sec)) nearest = i;
  });
  const to = Math.max(0, Math.min(allowed.length - 1, nearest + shift));
  return { sec: shift ? allowed[to] : sec, applied: shift ? to - nearest : 0, canEarlier: to > 0, canLater: to < allowed.length - 1 };
}

const onPhrase = (track: Track, sec: number) => phraseBoundaries(track).some((t) => Math.abs(t - sec) < 0.1);

/** Cue in: for blends, the next song's drop lands on the bass swap, half way through the mix */
function chooseMixIn(track: Track, mixBarsCount: number, entry: EntryPoint, isBlend: boolean, lengthMode: LengthMode): number {
  if (entry === 'intro' || entry === 'beat1') return track.cueInSec;
  if (entry === 'drop') return track.dropSec;
  if (!isBlend) return lengthMode === 'full' ? track.cueInSec : track.dropSec;
  if (lengthMode === 'full') return track.cueInSec;
  const lead = track.dropSec - (mixBarsCount / 2) * barSecOf(track);
  if (lead >= track.cueInSec - 0.05) return snapToBar(track, lead);
  // not enough intro before the drop: start on the first phrase instead
  return phraseBoundaries(track).find((t) => t >= track.cueInSec - barSecOf(track) * 0.5) ?? track.cueInSec;
}

function autoBlendBars(
  from: Track,
  to: Track,
  wild: WildnessLevel,
  tempoPct: number,
  keyOk: boolean,
  lengthMode: LengthMode
): MixBars {
  let bars: MixBars = wild === 'smooth' ? 32 : wild === 'showcase' ? 8 : 16;
  if (!keyOk) bars = 4;
  // Speed changes also change pitch, so keep those overlaps shorter
  if (tempoPct > 4 && bars > 8) bars = 8;
  const inSec = chooseMixIn(to, bars, 'auto', true, lengthMode);
  const exit = chooseMixOut(from, bars * barSecOf(from), lengthMode, { track: to, inSec, bars });
  if (clashingBars(from, exit, to, inSec, bars) >= 2 && bars > 4) bars = (bars / 2) as MixBars;
  return bars;
}

export function planTransition(
  fromTrack: Track,
  toTrack: Track,
  playlist: Playlist,
  recentMoves: TransitionTechnique[] = [],
  preset?: NextMixPreset | null
): TransitionPlan {
  const override = playlist.transitionOverrides[makePairKey(fromTrack.id, toTrack.id)];
  const bpmInfo = computeBpmRelationship(fromTrack.bpm, toTrack.bpm);
  const heardKey = bpmInfo.deltaPct <= 8 ? keyAtSpeed(toTrack.musicalKey, bpmInfo.ratio) : toTrack.musicalKey;
  const cam = heardKey
    ? getCamelotDistance(fromTrack.musicalKey, heardKey)
    : { ...getCamelotDistance(fromTrack.musicalKey, toTrack.musicalKey), isSmooth: false, signedShift: 0, label: 'Pitch falls between keys' };
  const keyOk = cam.isSmooth || cam.signedShift === 2;
  // bpmInfo.deltaPct is how far apart the tempos are (half/double time counts as a match)
  const tempoOk = bpmInfo.deltaPct <= 8;
  const wild = playlist.wildness;
  const persona: MixPersona = playlist.mixPersona;
  const energyJump = toTrack.energyScore - fromTrack.energyScore;

  type Pick = { tech: TransitionTechnique; reason: string };
  const pick = (tech: TransitionTechnique, reason: string): Pick => ({ tech, reason });
  let candidates: Pick[];

  if (!tempoOk) {
    // Tempos too far apart to overlap: exit cleanly, then start on the one
    const gap = `Tempo ${Math.round(fromTrack.bpm)}→${Math.round(toTrack.bpm)}: no overlap`;
    candidates = [pick('echo_out', gap)];
    if (persona === 'chill_harmonic' || wild === 'smooth') candidates.push(pick('space_drop', gap), pick('phrase_cut', gap));
    else candidates.push(pick('dub_brake', gap), pick('backspin', gap), pick('phrase_cut', gap));
    if (persona === 'turntablist' || wild === 'showcase') candidates.unshift(pick('scratch_cut', gap));
  } else if (persona === 'turntablist' && wild !== 'smooth') {
    candidates = [
      pick('scratch_cut', 'Tempos match: scratch in on the one'),
      pick('loop_build', 'Loop the groove tighter, then drop'),
      pick('slip_roll', 'Build with a beat repeat'),
      pick('backspin', 'Rewind into the next drop'),
      pick('dub_brake', 'Brake out, drop in'),
    ];
  } else if (!keyOk) {
    candidates = [
      pick('filter_blend', `${cam.label}: filtered blend hides the clash`),
      pick('drop_swap', `${cam.label}: swap at the drop, little overlap`),
      pick('echo_out', `${cam.label}: echo out instead of blending`),
    ];
  } else if (persona === 'open_format' && wild !== 'smooth') {
    candidates = [
      pick('phrase_cut', 'Open format: clean cut on the phrase'),
      pick('scratch_cut', 'Open format: scratch in'),
      pick('echo_out', 'Open format: echo out'),
      pick('backspin', 'Open format: rewind'),
    ];
  } else if (persona === 'club_drop' && wild !== 'smooth') {
    candidates = [
      pick('loop_build', `${cam.label}: loop build into the drop`),
      pick('bass_swap', `${cam.label}: bass swap`),
      pick('drop_swap', `${cam.label}: drop swap`),
      pick('spiral_riser', 'Rising tension into the drop'),
      pick('fakeout_drop', 'Silence, then slam'),
    ];
  } else if (persona === 'chill_harmonic' || wild === 'smooth' || energyJump < -0.12) {
    candidates = [
      pick('bass_swap', `${cam.label}: long blend, one bass line at a time`),
      pick('harmonic_fade', `${cam.label}: gentle melodic blend`),
      pick('filter_blend', `${cam.label}: filter handover`),
    ];
  } else if (energyJump > 0.12) {
    candidates = [
      pick('loop_build', 'Energy lift: loop tighter and tighter into the drop'),
      pick('drop_swap', 'Energy lift: swap straight into the drop'),
      pick('spiral_riser', 'Energy lift: rising tension'),
      pick('fakeout_drop', 'Energy lift: silence, then slam'),
      pick('bass_swap', `${cam.label}: bass swap`),
    ];
  } else {
    candidates = [
      pick('bass_swap', `${cam.label}: bass swap on the phrase`),
      pick('loop_build', `${cam.label}: loop build into the next drop`),
      pick('drop_swap', `${cam.label}: drop swap`),
      pick('filter_blend', `${cam.label}: filter handover`),
    ];
    if (wild === 'showcase') {
      if (cam.isSmooth && bpmInfo.deltaPct <= 3) candidates.splice(1, 0, pick('double_drop', 'Key and tempo match: two drops at once'));
      candidates.push(pick('fakeout_drop', 'Silence, then slam'), pick('scratch_cut', 'Scratch in on the one'));
    }
  }

  const wanted = preset?.techniques ?? [];
  const presetBars = preset && preset.bars !== 'auto' ? preset.bars : undefined;
  const listBars = playlist.mixBars && playlist.mixBars !== 'auto' ? playlist.mixBars : undefined;
  const entry: EntryPoint = override?.entryPoint ?? 'auto';

  /** Works out cue points and checks for one move */
  const build = (technique: TransitionTechnique) => {
    const isBlend = BLEND_TECHNIQUES.includes(technique);
    let bars: MixBars =
      presetBars ??
      override?.bars ??
      (isBlend ? listBars ?? autoBlendBars(fromTrack, toTrack, wild, bpmInfo.deltaPct, keyOk, playlist.lengthMode) : TECHNIQUES[technique].defaultBars);

    // Never plan a mix longer than the songs can hold
    while (bars > 1 && (bars * barSecOf(fromTrack) > fromTrack.duration * 0.35 || bars * barSecOf(toTrack) > toTrack.duration * 0.4)) {
      bars = (bars / 2) as MixBars;
    }

    // Songs that cannot be beatmatched must not be layered for long, even by choice
    if (isBlend && !tempoOk && bars > 2) bars = 2;

    // a drop move must arrive on the drop, even when whole songs are being played
    const isDropMove = DROP_TECHNIQUES.includes(technique) && entry === 'auto';
    const mixInSec = isDropMove ? toTrack.dropSec : chooseMixIn(toTrack, bars, entry, isBlend, playlist.lengthMode);
    const mixSec = bars * barSecOf(fromTrack);
    const cue = shiftCueOut(
      fromTrack,
      chooseMixOut(fromTrack, mixSec, playlist.lengthMode, { track: toTrack, inSec: mixInSec, bars: isBlend ? bars : 0 }),
      preset?.cueShift ?? 0,
      mixSec
    );
    const mixOutSec = cue.sec;

    // where the next song is once it has taken over
    const takeover = isBlend ? mixInSec + (bars / 2) * barSecOf(toTrack) : mixInSec;
    const check = assessMix({
      from: fromTrack,
      to: toTrack,
      mixOutSec,
      mixInSec,
      isBlend,
      isDropMove,
      resetsBeat: RESET_TECHNIQUES.includes(technique),
      bars,
      tempoPct: bpmInfo.deltaPct,
      keyOk,
      keyLabel: cam.label,
      vocalClashBars: isBlend ? clashingBars(fromTrack, mixOutSec, toTrack, mixInSec, bars) : 0,
      outOnPhrase: onPhrase(fromTrack, mixOutSec),
      // a drop landing on the handover counts, as does the song's own first beat
      inOnPhrase:
        onPhrase(toTrack, mixInSec) ||
        Math.abs(takeover - toTrack.dropSec) < barSecOf(toTrack) / 4 ||
        Math.abs(mixInSec - toTrack.cueInSec) < barSecOf(toTrack) / 4,
      leaving: barAverage(fromTrack, fromTrack.barEnergy, mixOutSec - 8 * barSecOf(fromTrack), mixOutSec),
      arriving: barAverage(toTrack, toTrack.barEnergy, takeover, takeover + 8 * barSecOf(toTrack)),
    });
    return { technique, isBlend, bars, mixInSec, mixOutSec, cue, check };
  };

  const autoOrder = candidates.map((c) => c.tech);
  const rank = (t: TransitionTechnique) => {
    const i = autoOrder.indexOf(t);
    return i >= 0 ? i : autoOrder.length + TECHNIQUE_LIST.findIndex((x) => x.id === t);
  };
  // lower is better: problems first, then not repeating a move, then the usual preference
  const best = (list: TransitionTechnique[]) =>
    list
      .map(build)
      .map((b) => ({ ...b, score: b.check.penalty + (recentMoves.includes(b.technique) ? 3 : 0) + rank(b.technique) * 0.05 }))
      .sort((a, b) => a.score - b.score);

  let ranked: ReturnType<typeof best>;
  const userChose = wanted.length > 0;
  if (userChose) {
    ranked = best(wanted);
  } else if (override) {
    ranked = best([override.technique]);
  } else {
    let pool = autoOrder;
    // Blends are the backbone; a dramatic move is only for after two blends in a row
    if (tempoOk && keyOk && persona !== 'open_format' && persona !== 'turntablist') {
      const blends = autoOrder.filter((t) => BLEND_TECHNIQUES.includes(t));
      const impacts = autoOrder.filter((t) => !BLEND_TECHNIQUES.includes(t));
      const due = wild !== 'smooth' && recentMoves.length >= 2 && recentMoves.slice(0, 2).every((m) => BLEND_TECHNIQUES.includes(m));
      const delivers = impacts.length > 0 && build(impacts[0]).check.verdict !== 'risky';
      pool = due && delivers ? impacts : blends.length ? blends : autoOrder;
    }
    ranked = best(pool);
    // if every usual choice has a real problem, look at the rest of the list
    if (ranked[0].check.verdict === 'risky') ranked = best(autoOrder);
  }

  const picked = ranked[0];
  const { technique, isBlend, bars, mixInSec, mixOutSec } = picked;
  // Speed matching only matters while both songs play; beyond ±8% it sounds wrong
  const syncRate = isBlend && tempoOk ? bpmInfo.ratio : 1;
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
    midCutDb: bothBusy ? -10 : -5,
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
      : candidates.find((c) => c.tech === technique)?.reason ?? TECHNIQUES[technique].label,
    isManualOverride: Boolean(userChose || override || presetBars),
    bpmRatio: bpmInfo.ratio,
    harmonicLabel: cam.label,
    check: picked.check,
    cueShift: { applied: picked.cue.applied, canEarlier: picked.cue.canEarlier, canLater: picked.cue.canLater },
    alternatives: ranked.slice(1, 4).map((r) => ({ technique: r.technique, verdict: r.check.verdict })),
  };
}

/** How well song b follows song a: key, tempo, then energy */
export function scorePair(a: Track, b: Track): number {
  const cam = getCamelotDistance(a.musicalKey, b.musicalKey);
  const bpm = computeBpmRelationship(a.bpm, b.bpm);
  const key = cam.isSmooth ? 30 : cam.signedShift === 2 ? 18 : -cam.steps * 6;
  // past about 12% the songs cannot overlap at all, so a wider gap is no worse
  const gap = Math.min(bpm.deltaPct, 12);
  return key - gap * 2.5 - Math.max(0, gap - 5) * 4 - Math.abs(b.energyScore - a.energyScore) * 20;
}

export function buildOrderedQueue(
  trackIds: string[],
  tracksMap: Record<string, Track>,
  mode: OrderMode,
  pinFirstTrackId?: string
): string[] {
  const valid = trackIds.filter((id) => Boolean(tracksMap[id]));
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
    return pinned ? [pinned, ...pool] : pool;
  }

  return smartOrder(tracksMap, pool, mode, pinned);
}

/** Target energy (0..1) through the set, as [position, energy] points */
const ENERGY_SHAPES: Partial<Record<OrderMode, [number, number][]>> = {
  // warm up, peak, breather, climax
  energy_wave: [[0, 0.15], [0.3, 0.75], [0.55, 0.4], [1, 1]],
  // warm up, build, peak about two thirds in, release, strong finish
  arc: [[0, 0.1], [0.35, 0.55], [0.65, 1], [0.82, 0.45], [1, 0.75]],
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
 * Best Blend, Energy Wave and Party Arc: judge the whole running order, not only the next song.
 * Starts with the best song-by-song route, then keeps moving songs while the total improves.
 */
function smartOrder(tracks: Record<string, Track>, pool: string[], mode: OrderMode, pinned: string | null): string[] {
  const all = pinned ? [pinned, ...pool] : pool;
  const byEnergy = [...all].sort((a, b) => tracks[a].energyScore - tracks[b].energyScore);
  const level = new Map(byEnergy.map((id, i) => [id, i / Math.max(1, byEnergy.length - 1)]));
  const shape = ENERGY_SHAPES[mode];
  const n = all.length;
  const place = (id: string, i: number) =>
    shape ? 70 * Math.abs(level.get(id)! - shapeAt(shape, i / (n - 1))) : i === 0 ? 25 * level.get(id)! : 0;
  const step = (a: string, b: string) => -scorePair(tracks[a], tracks[b]);
  const cost = (path: string[]) =>
    path.reduce((sum, id, i) => sum + place(id, i) + (i ? step(path[i - 1], id) : 0), 0);

  const greedy = (start: string) => {
    const path = [start];
    const left = all.filter((id) => id !== start);
    while (left.length) {
      const last = path[path.length - 1];
      let pick = 0;
      for (let i = 1; i < left.length; i++) {
        if (step(last, left[i]) + place(left[i], path.length) < step(last, left[pick]) + place(left[pick], path.length)) pick = i;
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
  return best;
}
