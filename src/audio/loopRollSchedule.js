/** DJ-console loop-roll start rates. Each roll halves twice after its selected start. */
export const LOOP_ROLL_RATES = Object.freeze([
  Object.freeze({ value: '1/4', label: '¼', beats: 1 }),
  Object.freeze({ value: '1/8', label: '⅛', beats: 0.5 }),
  Object.freeze({ value: '1/16', label: '1/16', beats: 0.25 }),
]);

export function isLoopRollRate(value) {
  return LOOP_ROLL_RATES.some((option) => option.value === value);
}

/** Resolve a musical subdivision into seconds without allowing invalid timing. */
export function resolveLoopRollSubdivisionSec(beatSec, rate) {
  if (!Number.isFinite(beatSec) || beatSec <= 0) return null;
  const option = LOOP_ROLL_RATES.find((item) => item.value === rate);
  if (!option) return null;
  const seconds = beatSec * option.beats;
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

/**
 * Build a shrinking DJ loop-roll schedule.
 *
 * Every stage except the final one gets one complete loop cycle. The final
 * (shortest) loop repeats for the remaining window, preventing a silent gap
 * before the transition hit. Times are AudioContext seconds.
 *
 * @param {number} availableSec
 * @param {number} beatSec AudioContext seconds per beat (already rate-adjusted).
 * @param {number} [maxLoopBeats=4] Largest loop that fits in the decoded buffer.
 * @returns {{beats:number,startOffsetSec:number,endOffsetSec:number}[]}
 */
export function buildLoopRollSchedule(availableSec, beatSec, maxLoopBeats = 4) {
  if (!Number.isFinite(availableSec) || !Number.isFinite(beatSec) ||
      !Number.isFinite(maxLoopBeats) || availableSec <= 0 || beatSec <= 0 || maxLoopBeats < 0.5) return [];

  const availableBeats = availableSec / beatSec;
  const candidates = [
    [4, 2, 1, 0.5],
    [2, 1, 0.5],
    [1, 0.5],
    [0.5],
  ];
  const beats = candidates.find((candidate) =>
    candidate[0] <= maxLoopBeats + 1e-9 &&
    candidate.reduce((sum, value) => sum + value, 0) <= availableBeats + 1e-9
  );
  if (!beats) return [];

  const stages = [];
  let cursor = 0;
  for (let i = 0; i < beats.length; i += 1) {
    const duration = i === beats.length - 1
      ? availableSec - cursor
      : beats[i] * beatSec;
    if (duration <= 0) return [];
    stages.push({
      beats: beats[i],
      startOffsetSec: cursor,
      endOffsetSec: cursor + duration,
    });
    cursor += duration;
  }
  stages[stages.length - 1].endOffsetSec = availableSec;
  return stages;
}

/**
 * Build the exact pre-roll/crossfade envelope used by production loop sources.
 * All times are AudioContext seconds; source offsets are decoded-buffer seconds.
 */
export function buildLoopRollCycleEnvelope({
  fromSec, rate, cycleStart, cycleEnd, t0, t1, allowHandoffOverlap = false,
  allowPreviousCycleOverlap = allowHandoffOverlap,
  allowFollowingCycleOverlap = allowHandoffOverlap,
}) {
  if (![fromSec, rate, cycleStart, cycleEnd, t0, t1].every(Number.isFinite) ||
      fromSec < 0 || rate <= 0 || cycleEnd <= cycleStart || t1 <= t0 ||
      cycleStart < t0 - 1e-6 || cycleEnd > t1 + 1e-6) return null;
  const cycleDuration = cycleEnd - cycleStart;
  const hasPreviousCycle = cycleStart > t0 + 1e-6 || allowPreviousCycleOverlap;
  const hasFollowingCycle = cycleEnd < t1 - 1e-6 || allowFollowingCycleOverlap;
  const fadeSec = Math.min(0.008, cycleDuration * 0.2);
  const crossfadeSec = Math.min(fadeSec, fromSec / rate);
  const postRollSec = Math.min(0.004, cycleDuration * 0.1);
  const fadeInDuration = hasPreviousCycle && crossfadeSec > 0 ? crossfadeSec + postRollSec : fadeSec;
  const fadeOutDuration = hasFollowingCycle && crossfadeSec > 0 ? crossfadeSec : fadeSec;
  const sourceStart = hasPreviousCycle && crossfadeSec > 0 ? cycleStart - crossfadeSec : cycleStart;
  const sourceOffset = hasPreviousCycle && crossfadeSec > 0 ? fromSec - crossfadeSec * rate : fromSec;
  const sourceDurationSec = (cycleEnd - sourceStart) * rate;
  if (sourceStart < 0 || sourceOffset < 0 || sourceDurationSec <= 0 ||
      fadeInDuration <= 0 || fadeOutDuration <= 0) return null;
  const fadeOutStart = cycleEnd - fadeOutDuration;
  const fadeInCurve = Array.from({ length: 17 }, (_, i) => Math.sin((i / 16) * Math.PI * 0.5));
  const fadeOutCurve = Array.from({ length: 17 }, (_, i) => Math.cos((i / 16) * Math.PI * 0.5));
  const handoffFadeInCurve = Array.from({ length: 33 }, (_, i) => {
    const elapsed = (i / 32) * fadeInDuration;
    if (crossfadeSec > 0 && elapsed <= crossfadeSec) {
      return 0.35 * Math.sin((elapsed / crossfadeSec) * Math.PI * 0.5);
    }
    const progress = postRollSec > 0 ? Math.min(1, (elapsed - crossfadeSec) / postRollSec) : 1;
    return 0.35 + 0.65 * Math.sin(progress * Math.PI * 0.5);
  });
  return {
    rate, cycleStart, cycleEnd, sourceStart, sourceOffset, sourceDurationSec, fadeOutStart, fadeInDuration,
    fadeOutDuration, crossfadeSec, postRollSec, hasPreviousCycle, hasFollowingCycle,
    fadeInCurve, fadeOutCurve, handoffFadeInCurve,
  };
}

/** Select the most recently started loop-roll source that is audible at now. */
export function findActiveLoopRollSource(sources, deck, now) {
  if (!Array.isArray(sources) || !Number.isFinite(now)) return null;
  return sources
    .filter((managed) => managed.deck === deck &&
      Number.isFinite(managed.startAt) && Number.isFinite(managed.stopAt) &&
      managed.startAt <= now && managed.stopAt > now &&
      Number.isFinite(managed.offset) && Number.isFinite(managed.rate) && managed.rate > 0)
    .sort((a, b) => b.startAt - a.startAt)[0] ?? null;
}

/** Recover the decoded-buffer position from the active managed loop source. */
export function getLoopRollResumeState(current, now, fallbackOffset, fallbackRate) {
  if (!Number.isFinite(now) || !Number.isFinite(fallbackOffset) || fallbackOffset < 0 ||
      !Number.isFinite(fallbackRate) || fallbackRate <= 0) return null;
  if (!current) return { offset: fallbackOffset, rate: fallbackRate };
  if (!Number.isFinite(current.startAt) || !Number.isFinite(current.offset) ||
      !Number.isFinite(current.rate) || current.rate <= 0 || now < current.startAt) return null;
  return {
    offset: current.offset + (now - current.startAt) * current.rate,
    rate: current.rate,
  };
}

/**
 * Decide the production loop-roll abort branch without performing Web Audio
 * side effects. Keeping the before/after-handoff decision pure makes the
 * state transition executable in deterministic tests.
 */
export function resolveLoopRollAbortDecision({
  pendingRoll, activeDeck, now, sources, fallbackOffset, fallbackRate,
}) {
  if (!pendingRoll || pendingRoll.deck !== activeDeck ||
      !Number.isFinite(now) || !Number.isFinite(pendingRoll.stopAt)) {
    return { kind: 'ignore' };
  }
  if (now < pendingRoll.stopAt - 1e-4) {
    return { kind: 'restore-original', source: pendingRoll.source };
  }
  const current = findActiveLoopRollSource(sources, pendingRoll.deck, now);
  const resume = getLoopRollResumeState(current, now, fallbackOffset, fallbackRate);
  return resume
    ? { kind: 'resume-roll', deck: pendingRoll.deck, offset: resume.offset, rate: resume.rate }
    : { kind: 'ignore' };
}
;

/**
 * Move an already-scheduled original loop-roll source stop out of the active
 * transition window. Web Audio permits stop() to be rescheduled before the
 * source has ended. Return false when the clock/source is unusable or the
 * source has already become unreschedulable.
 */
export function preserveLoopRollOriginalSource(source, now) {
  if (!source || typeof source.stop !== 'function' || !Number.isFinite(now) || now < 0) return false;
  try {
    source.stop(now + 86400);
    return true;
  } catch {
    return false;
  }
}
