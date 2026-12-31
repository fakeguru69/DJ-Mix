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
