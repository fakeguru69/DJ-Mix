/** Production Linkwitz-Riley 4th-order crossover used by each deck. */
export interface BassCrossoverGraph {
  body: BiquadFilterNode;
  body2: BiquadFilterNode;
  lowCut: ConstantSourceNode;
  crossover: BiquadFilterNode;
  bassLp: BiquadFilterNode;
  bassMono: GainNode;
  bassMerge: ChannelMergerNode;
}

/**
 * Connects the input to complementary LR4 low/high branches.
 *
 * Each branch is two cascaded 2nd-order Butterworth sections. Web Audio expresses lowpass/highpass Q in dB, so Butterworth Q is -3.0103 dB (linear Q=1/sqrt(2)).
 * The low branch is explicitly folded to mono before being duplicated to L/R,
 * matching the deck's existing bass routing policy. The caller owns downstream
 * gain nodes and must stop the ConstantSourceNode when disposing the graph.
 */
export function createBassCrossover(
  ctx: BaseAudioContext,
  input: AudioNode,
  splitHz: number,
): BassCrossoverGraph {
  if (!Number.isFinite(splitHz) || splitHz <= 0 || splitHz >= ctx.sampleRate / 2) {
    throw new RangeError('splitHz must be between 0 and the Nyquist frequency');
  }

  const qDb = 20 * Math.log10(Math.SQRT1_2);
  const body = ctx.createBiquadFilter();
  body.type = 'highpass';
  // The ConstantSourceNode below supplies the live cutoff value. Keep the
  // AudioParam intrinsic value at zero or the cutoff is doubled (base + offset).
  body.frequency.value = 0;
  body.Q.value = qDb;

  const body2 = ctx.createBiquadFilter();
  body2.type = 'highpass';
  body2.frequency.value = 0;
  body2.Q.value = qDb;

  const lowCut = ctx.createConstantSource();
  lowCut.offset.value = splitHz;
  lowCut.connect(body.frequency);
  lowCut.connect(body2.frequency);
  lowCut.start();

  const crossover = ctx.createBiquadFilter();
  crossover.type = 'lowpass';
  crossover.frequency.value = splitHz;
  crossover.Q.value = qDb;

  const bassLp = ctx.createBiquadFilter();
  bassLp.type = 'lowpass';
  bassLp.frequency.value = splitHz;
  bassLp.Q.value = qDb;

  const bassMono = ctx.createGain();
  bassMono.channelCount = 1;
  bassMono.channelCountMode = 'explicit';
  bassMono.channelInterpretation = 'speakers';

  const bassMerge = ctx.createChannelMerger(2);

  input.connect(body);
  input.connect(crossover);
  body.connect(body2);
  crossover.connect(bassLp);
  bassLp.connect(bassMono);
  bassMono.connect(bassMerge, 0, 0);
  bassMono.connect(bassMerge, 0, 1);

  return { body, body2, lowCut, crossover, bassLp, bassMono, bassMerge };
}
