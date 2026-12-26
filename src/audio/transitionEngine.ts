import { TECHNIQUES } from '../data/djCatalog';
import type {
  MixPersona,
  OrderMode,
  Playlist,
  ScratchPattern,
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

export function planTransition(
  fromTrack: Track,
  toTrack: Track,
  playlist: Playlist,
  recentMoves: TransitionTechnique[] = []
): TransitionPlan {
  const key = makePairKey(fromTrack.id, toTrack.id);
  const override = playlist.transitionOverrides[key];
  const cam = getCamelotDistance(fromTrack.musicalKey, toTrack.musicalKey);
  const bpmInfo = computeBpmRelationship(fromTrack.bpm, toTrack.bpm);

  if (override) {
    return {
      fromTrackId: fromTrack.id,
      toTrackId: toTrack.id,
      technique: override.technique,
      bars: override.bars,
      scratchPattern: override.scratchPattern ?? 'chirp',
      entryPoint: override.entryPoint,
      fx: override.fx,
      reason: `Custom recipe · ${cam.label}`,
      isManualOverride: true,
      bpmRatio: bpmInfo.isHalfDouble ? bpmInfo.ratio : Math.min(1.08, Math.max(0.92, bpmInfo.ratio)),
      harmonicLabel: cam.label,
    };
  }

  const persona: MixPersona = playlist.mixPersona;
  const wild: WildnessLevel = playlist.wildness;
  const energyJump = toTrack.energyScore - fromTrack.energyScore;

  let candidates: { tech: TransitionTechnique; reason: string }[] = [];

  if (bpmInfo.deltaPct > 14 && !bpmInfo.isHalfDouble) {
    // Large tempo jump
    candidates =
      persona === 'turntablist'
        ? [
            { tech: 'scratch_cut', reason: `BPM jump ${fromTrack.bpm}→${toTrack.bpm} · scratch reset` },
            { tech: 'backspin', reason: `BPM jump ${fromTrack.bpm}→${toTrack.bpm} · backspin` },
            { tech: 'dub_brake', reason: `BPM jump ${fromTrack.bpm}→${toTrack.bpm} · dub brake` },
          ]
        : persona === 'chill_harmonic'
        ? [
            { tech: 'space_drop', reason: `Big tempo shift · reverb wash bridge` },
            { tech: 'echo_out', reason: `Big tempo shift · echo-out reset` },
          ]
        : wild === 'smooth'
        ? [
            { tech: 'echo_out', reason: `BPM jump ${fromTrack.bpm}→${toTrack.bpm} · clean echo reset` },
            { tech: 'space_drop', reason: `BPM jump · reverb space bridge` },
          ]
        : wild === 'club'
        ? [
            { tech: 'backspin', reason: `BPM jump ${fromTrack.bpm}→${toTrack.bpm} · rewind reset` },
            { tech: 'echo_out', reason: `BPM jump ${fromTrack.bpm}→${toTrack.bpm} · echo-out` },
            { tech: 'dub_brake', reason: `BPM jump ${fromTrack.bpm}→${toTrack.bpm} · dub brake` },
          ]
        : [
            { tech: 'scratch_cut', reason: `Showcase BPM flip · scratch intro` },
            { tech: 'backspin', reason: `Showcase BPM flip · backspin slam` },
            { tech: 'fakeout_drop', reason: `Showcase BPM flip · silence drop` },
            { tech: 'dub_brake', reason: `Showcase BPM flip · dub echo brake` },
          ];
  } else if (bpmInfo.isHalfDouble) {
    candidates =
      wild === 'showcase'
        ? [
            { tech: 'fakeout_drop', reason: `2:1 tempo lock · fake-out switch` },
            { tech: 'drop_swap', reason: `2:1 half/double-time drop swap` },
          ]
        : [
            { tech: 'drop_swap', reason: `2:1 half/double-time lock` },
            { tech: 'slip_roll', reason: `2:1 tempo switch · stutter roll` },
          ];
  } else if (persona === 'turntablist') {
    candidates =
      wild === 'smooth'
        ? [
            { tech: 'loop_bridge', reason: `Smooth groove loop handoff` },
            { tech: 'echo_out', reason: `Tight echo-out cut` },
          ]
        : [
            { tech: 'scratch_cut', reason: `Turntablist cut · ${cam.label}` },
            { tech: 'dub_brake', reason: `Dub echo brake exit` },
            { tech: 'slip_roll', reason: `Beat-repeat stutter chop` },
            { tech: 'backspin', reason: `Backspin rewind whip` },
          ];
  } else if (persona === 'club_drop') {
    candidates =
      wild === 'smooth'
        ? [
            { tech: 'bass_swap', reason: `Tight tempo · ${cam.label} bass swap` },
            { tech: 'drop_swap', reason: `Phrase-locked drop swap` },
          ]
        : wild === 'club'
        ? [
            { tech: 'drop_swap', reason: `Club build → drop swap` },
            { tech: 'spiral_riser', reason: `Spiral pitch-echo riser` },
            { tech: 'fakeout_drop', reason: `Peak tension fake-out silence` },
            { tech: 'bass_swap', reason: `${cam.label} bass swap blend` },
          ]
        : [
            { tech: 'double_drop', reason: `Showcase double-drop mashup` },
            { tech: 'fakeout_drop', reason: `Showcase silence drop slam` },
            { tech: 'spiral_riser', reason: `Sci-fi spiral riser cut` },
            { tech: 'slip_roll', reason: `1/32 slip-roll drop swap` },
          ];
  } else if (persona === 'open_format') {
    candidates =
      wild === 'smooth'
        ? [
            { tech: 'echo_out', reason: `Clean open-format echo` },
            { tech: 'loop_bridge', reason: `Loop bridge transition` },
          ]
        : [
            { tech: 'scratch_cut', reason: `Party scratch cut-in` },
            { tech: 'backspin', reason: `Party rewind reset` },
            { tech: 'slip_roll', reason: `Quick-hit stutter chop` },
            { tech: 'echo_out', reason: `Open-format echo reset` },
          ];
  } else if (persona === 'chill_harmonic') {
    candidates = [
      { tech: 'harmonic_fade', reason: `${cam.label} melodic blend` },
      { tech: 'space_drop', reason: `Reverb wash atmospheric handoff` },
      { tech: 'bass_swap', reason: `Gentle low-end swap` },
    ];
  } else {
    // Smart Adaptive
    if (cam.isSmooth && wild === 'showcase' && bpmInfo.deltaPct <= 6) {
      candidates = [
        { tech: 'double_drop', reason: `Matched key & tempo · double drop` },
        { tech: 'fakeout_drop', reason: `${cam.label} · surprise fake-out` },
        { tech: 'spiral_riser', reason: `${cam.label} · spiral riser` },
      ];
    } else if (energyJump > 0.14) {
      candidates =
        wild === 'smooth'
          ? [
              { tech: 'drop_swap', reason: `Energy lift · clean drop swap` },
              { tech: 'bass_swap', reason: `Energy lift · bass swap` },
            ]
          : [
              { tech: 'fakeout_drop', reason: `Energy lift · fake-out silence` },
              { tech: 'spiral_riser', reason: `Energy lift · spiral riser` },
              { tech: 'scratch_cut', reason: `Energy lift · scratch intro` },
            ];
    } else if (energyJump < -0.1) {
      candidates = [
        { tech: 'space_drop', reason: `Energy cool-down · space wash` },
        { tech: 'dub_brake', reason: `Energy cool-down · dub brake` },
        { tech: 'harmonic_fade', reason: `Energy cool-down · melodic fade` },
      ];
    } else {
      candidates =
        wild === 'smooth'
          ? [
              { tech: 'bass_swap', reason: `${cam.label} · seamless bass swap` },
              { tech: 'harmonic_fade', reason: `${cam.label} · smooth blend` },
            ]
          : wild === 'club'
          ? [
              { tech: 'drop_swap', reason: `${cam.label} · club drop swap` },
              { tech: 'slip_roll', reason: `${cam.label} · slip roll chop` },
              { tech: 'bass_swap', reason: `${cam.label} · bass swap` },
            ]
          : [
              { tech: 'scratch_cut', reason: `Showcase · scratch cut-in` },
              { tech: 'backspin', reason: `Showcase · backspin whip` },
              { tech: 'fakeout_drop', reason: `Showcase · fake-out drop` },
              { tech: 'double_drop', reason: `Showcase · double drop` },
            ];
    }
  }

  // Anti-fatigue cooldown: pick first candidate not in last 3 moves
  const chosen =
    candidates.find((c) => !recentMoves.includes(c.tech)) ?? candidates[0];

  const meta = TECHNIQUES[chosen.tech];
  const scratchPattern: ScratchPattern =
    wild === 'showcase'
      ? Math.random() > 0.5
        ? 'flare'
        : 'crab'
      : persona === 'turntablist'
      ? 'chirp'
      : 'baby';

  const entryPoint =
    playlist.lengthMode === 'quick' || chosen.tech === 'drop_swap' || chosen.tech === 'fakeout_drop' || chosen.tech === 'double_drop'
      ? 'drop'
      : chosen.tech === 'scratch_cut' || chosen.tech === 'backspin'
      ? 'beat1'
      : 'intro';

  return {
    fromTrackId: fromTrack.id,
    toTrackId: toTrack.id,
    technique: chosen.tech,
    bars: chosen.tech === 'bass_swap' || chosen.tech === 'harmonic_fade' ? playlist.overlapBars : meta.defaultBars,
    scratchPattern,
    entryPoint,
    fx: playlist.fxLayers,
    reason: chosen.reason,
    isManualOverride: false,
    bpmRatio: Math.min(1.08, Math.max(0.92, bpmInfo.isHalfDouble ? bpmInfo.ratio : bpmInfo.ratio)),
    harmonicLabel: cam.label,
  };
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

  if (mode === 'energy_wave') {
    const sorted = [...pool].sort((a, b) => tracksMap[a].energyScore - tracksMap[b].energyScore);
    const wave: string[] = [];
    let lo = 0;
    let hi = sorted.length - 1;
    let flip = false;
    while (lo <= hi) {
      if (flip) {
        wave.push(sorted[hi--]);
      } else {
        wave.push(sorted[lo++]);
      }
      flip = !flip;
    }
    return pinned ? [pinned, ...wave] : wave;
  }

  // Harmonic flow greedy nearest-Camelot walk
  const remaining = [...pool];
  const result: string[] = [];
  let current = pinned ?? remaining.shift()!;
  if (pinned) result.push(pinned);
  else result.push(current);

  while (remaining.length > 0) {
    const curTrack = tracksMap[current];
    let bestIdx = 0;
    let bestScore = -999;
    remaining.forEach((candId, idx) => {
      const cand = tracksMap[candId];
      const cam = getCamelotDistance(curTrack.musicalKey, cand.musicalKey);
      const bpm = computeBpmRelationship(curTrack.bpm, cand.bpm);
      const score =
        (cam.isSmooth ? 20 : cam.signedShift === 2 ? 12 : -cam.steps * 2) -
        bpm.deltaPct * 0.4;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = idx;
      }
    });
    current = remaining.splice(bestIdx, 1)[0];
    result.push(current);
  }
  return result;
}
