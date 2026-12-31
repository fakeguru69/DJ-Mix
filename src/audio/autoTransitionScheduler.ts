/**
 * Decide whether an automatic transition should be prepared and scheduled.
 * Keep this pure so the lookahead boundary can be regression-tested without
 * depending on a wall-clock timer or an AudioContext.
 */
/** True only once the audio clock reaches a transition's scheduled start. */
export function hasTransitionStarted(
  scheduled: boolean,
  startAtSec: number,
  currentTimeSec: number,
): boolean {
  return scheduled &&
    Number.isFinite(startAtSec) &&
    Number.isFinite(currentTimeSec) &&
    currentTimeSec >= startAtSec;
}

export function isWithinTransitionLookahead(
  positionSec: number,
  fireAtSec: number,
  lookaheadSec: number,
): boolean {
  if (
    !Number.isFinite(positionSec) ||
    !Number.isFinite(fireAtSec) ||
    !Number.isFinite(lookaheadSec) ||
    lookaheadSec < 0
  ) return false;
  return positionSec >= fireAtSec - lookaheadSec;
}
