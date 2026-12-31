/**
 * Decide whether an automatic transition should be prepared and scheduled.
 * Keep this pure so the lookahead boundary can be regression-tested without
 * depending on a wall-clock timer or an AudioContext.
 */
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
