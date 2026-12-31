export interface ManualMixerValues {
  low: number;
  mid: number;
  high: number;
  volume: number;
}

export interface ManualMixerStage {
  low: BiquadFilterNode;
  mid: BiquadFilterNode;
  high: BiquadFilterNode;
  channelGain: GainNode;
}

/** Production manual channel EQ/fader graph. Kept separate from transition automation. */
export function createManualMixerStage(ctx: BaseAudioContext, initial: ManualMixerValues): ManualMixerStage {
  const low = ctx.createBiquadFilter();
  low.type = 'lowshelf';
  low.frequency.value = 200;
  low.gain.value = initial.low;

  const mid = ctx.createBiquadFilter();
  mid.type = 'peaking';
  mid.frequency.value = 1000;
  mid.Q.value = 1;
  mid.gain.value = initial.mid;

  const high = ctx.createBiquadFilter();
  high.type = 'highshelf';
  high.frequency.value = 4600;
  high.gain.value = initial.high;

  const channelGain = ctx.createGain();
  channelGain.gain.value = initial.volume;

  low.connect(mid);
  mid.connect(high);
  high.connect(channelGain);
  return { low, mid, high, channelGain };
}
