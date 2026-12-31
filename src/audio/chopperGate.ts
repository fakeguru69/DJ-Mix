export interface ChopperGate {
  oscillator: OscillatorNode;
  depth: GainNode;
}

/**
 * Create a sample-accurate 1/16-note gate using an oscillator as an AudioParam
 * control signal. The caller owns the returned nodes and must stop the gate.
 */
export function startChopperGate(
  ctx: BaseAudioContext,
  targetGain: AudioParam,
  bpm: number,
  startAt: number,
): ChopperGate {
  if (!Number.isFinite(bpm) || bpm <= 0 || !Number.isFinite(startAt)) {
    throw new RangeError('BPM must be positive and start time finite');
  }
  const oscillator = ctx.createOscillator();
  oscillator.type = 'square';
  oscillator.frequency.setValueAtTime((2 * bpm) / 60, startAt);

  const depth = ctx.createGain();
  depth.gain.setValueAtTime(0.48, startAt);
  targetGain.cancelScheduledValues(startAt);
  targetGain.setValueAtTime(0.52, startAt);

  oscillator.connect(depth);
  depth.connect(targetGain);
  oscillator.start(startAt);
  return { oscillator, depth };
}

/** Restore unity and stop the control oscillator with a short click-safe release. */
export function stopChopperGate(gate: ChopperGate, targetGain: AudioParam, stopAt: number): void {
  if (!Number.isFinite(stopAt)) throw new RangeError('stop time must be finite');
  gate.depth.gain.cancelScheduledValues(stopAt);
  gate.depth.gain.setValueAtTime(gate.depth.gain.value, stopAt);
  gate.depth.gain.linearRampToValueAtTime(0, stopAt + 0.006);

  targetGain.cancelScheduledValues(stopAt);
  targetGain.setValueAtTime(0.52, stopAt);
  targetGain.linearRampToValueAtTime(1, stopAt + 0.006);

  gate.oscillator.onended = () => {
    gate.oscillator.disconnect();
    gate.depth.disconnect();
  };
  gate.oscillator.stop(stopAt + 0.007);
}
