/** Musical delay divisions shared by the live FX controls and transition engine. */
export const ECHO_DIVISIONS = Object.freeze([
  Object.freeze({ value: '1/2', label: '½', beats: 2 }),
  Object.freeze({ value: '1/4', label: '¼', beats: 1 }),
  Object.freeze({ value: '1/8', label: '⅛', beats: 0.5 }),
  Object.freeze({ value: '1/8D', label: '⅛D', beats: 0.75 }),
  Object.freeze({ value: '1/8T', label: '⅛T', beats: 1 / 3 }),
  Object.freeze({ value: '1/16', label: '1/16', beats: 0.25 }),
]);

export function isEchoDivision(value) {
  return ECHO_DIVISIONS.some((option) => option.value === value);
}

/** Resolve the requested note value without silently clamping an out-of-range delay. */
export function resolveEchoDelaySeconds(beatSec, division, maxDelaySec = 4) {
  if (!Number.isFinite(beatSec) || beatSec <= 0 ||
      !Number.isFinite(maxDelaySec) || maxDelaySec <= 0) return null;
  const option = ECHO_DIVISIONS.find((item) => item.value === division);
  if (!option) return null;
  const seconds = beatSec * option.beats;
  if (!Number.isFinite(seconds) || seconds <= 0 || seconds > maxDelaySec) return null;
  return seconds;
}


/** Keep the feedback loop below unity with margin; this is the Echo Out control range. */
export function resolveEchoFeedback(value) {
  if (!Number.isFinite(value) || value < 0.2 || value > 0.78) return null;
  return Math.round(value * 100) / 100;
}
