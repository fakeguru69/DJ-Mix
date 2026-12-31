/** Production Linkwitz-Riley 4th-order crossover used by each deck. */
export interface BassCrossoverGraph {
  body: BiquadFilterNode;
  body2: BiquadFilterNode;
  lowCut: ConstantSourceNode;
  crossover: BiquadFilterNode;
  bassLp: BiquadFilterNode;
}

/**
 * Connects the input to complementary LR4 low/high branches.
 *
 * Each branch is two cascaded 2nd-order Butterworth sections. Web Audio expresses lowpass/highpass Q in dB, so Butterworth Q is -3.0103 dB (linear Q=1/sqrt(2)).
 * Both branches preserve stereo channels independently. Folding the low branch
 * to mono can cancel anti-phase bass, so mono compatibility is handled downstream
 * as an explicit product policy rather than silently inside the crossover. The
 * caller owns downstream gain nodes and must stop the ConstantSourceNode when disposing the graph.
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


  input.connect(body);
  input.connect(crossover);
  body.connect(body2);
  crossover.connect(bassLp);
  return { body, body2, lowCut, crossover, bassLp };
}
