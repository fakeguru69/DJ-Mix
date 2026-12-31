/** DJ-console loop lengths expressed as bars (one bar = four beats). */
export const DJ_LOOP_LENGTHS = Object.freeze([
  { bars: 0.125, label: '½ beat' },
  { bars: 0.25, label: '1 beat' },
  { bars: 0.5, label: '2 beats' },
  { bars: 1, label: '1 bar' },
  { bars: 2, label: '2 bars' },
  { bars: 4, label: '4 bars' },
  { bars: 8, label: '8 bars' },
]);

export function isSupportedLoopLength(bars) {
  return Number.isFinite(bars) && DJ_LOOP_LENGTHS.some((option) => option.bars === bars);
}

export function formatLoopLength(bars) {
  return DJ_LOOP_LENGTHS.find((option) => option.bars === bars)?.label ?? null;
}
