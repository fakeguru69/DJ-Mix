/**
 * Audio-clock scheduling for the deck's parallel transition-filter branches.
 * Kept independent of the DJ engine so the exact production automation can be
 * rendered and regression-tested with OfflineAudioContext.
 */
export interface TransitionFilterSweepNodes {
  filterDry: BiquadFilterNode;
  filterHighpass: BiquadFilterNode;
  filterLowpass: BiquadFilterNode;
  filterDryGain: GainNode;
  filterHighpassGain: GainNode;
  filterLowpassGain: GainNode;
}

export type TransitionFilterType = 'highpass' | 'lowpass';

export function scheduleTransitionFilterSweep(
  nodes: TransitionFilterSweepNodes,
  type: TransitionFilterType,
  from: number,
  to: number,
  now: number,
  t0: number,
  t1: number
): void {
  const target = type === 'highpass' ? nodes.filterHighpass : nodes.filterLowpass;
  const targetGain = type === 'highpass' ? nodes.filterHighpassGain : nodes.filterLowpassGain;
  const dryGain = nodes.filterDryGain;
  const otherGain = type === 'highpass' ? nodes.filterLowpassGain : nodes.filterHighpassGain;
  const start = Math.max(now, t0);
  const end = Math.max(start + 0.01, t1);

  target.frequency.cancelScheduledValues(now);
  target.frequency.setValueAtTime(from, start);
  target.frequency.exponentialRampToValueAtTime(to, end);

  dryGain.gain.cancelScheduledValues(now);
  targetGain.gain.cancelScheduledValues(now);
  otherGain.gain.cancelScheduledValues(now);
  dryGain.gain.setValueAtTime(1, now);
  targetGain.gain.setValueAtTime(0, now);
  otherGain.gain.setValueAtTime(0, now);
  dryGain.gain.setValueAtTime(1, start);
  targetGain.gain.setValueAtTime(0, start);
  dryGain.gain.linearRampToValueAtTime(0, end);
  targetGain.gain.linearRampToValueAtTime(1, end);
}

export function resetTransitionFilter(nodes: TransitionFilterSweepNodes, now: number): void {
  for (const gain of [nodes.filterDryGain, nodes.filterHighpassGain, nodes.filterLowpassGain]) {
    gain.gain.cancelScheduledValues(now);
  }
  nodes.filterDryGain.gain.setValueAtTime(1, now);
  nodes.filterHighpassGain.gain.setValueAtTime(0, now);
  nodes.filterLowpassGain.gain.setValueAtTime(0, now);

  for (const filter of [nodes.filterDry, nodes.filterHighpass, nodes.filterLowpass]) {
    filter.frequency.cancelScheduledValues(now);
  }
  nodes.filterHighpass.frequency.setValueAtTime(80, now);
  nodes.filterLowpass.frequency.setValueAtTime(20000, now);
}
