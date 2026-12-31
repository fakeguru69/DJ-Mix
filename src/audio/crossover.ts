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
 * Each branch is two cascaded second-order Butterworth sections. Web Audio
 * BiquadFilterNode.Q is a linear (dimensionless) quality factor, not dB.
 * Each section therefore uses Q=1/sqrt(2). Both branches preserve stereo channels.
 */
export function createBassCrossover(
  ctx: BaseAudioContext,
  input: AudioNode,
  splitHz: number,
): BassCrossoverGraph {
  if (!Number.isFinite(splitHz) || splitHz <= 0 || splitHz >= ctx.sampleRate / 2) {
    throw new RangeError('splitHz must be between 0 and the Nyquist frequency');
  }

  const butterworthQ = Math.SQRT1_2;
  const body = ctx.createBiquadFilter();
  body.type = 'highpass';
  body.frequency.value = 0;
  body.Q.value = butterworthQ;

  const body2 = ctx.createBiquadFilter();
  body2.type = 'highpass';
  body2.frequency.value = 0;
  body2.Q.value = butterworthQ;

  const lowCut = ctx.createConstantSource();
  lowCut.offset.value = splitHz;
  lowCut.connect(body.frequency);
  lowCut.connect(body2.frequency);
  lowCut.start();

  const crossover = ctx.createBiquadFilter();
  crossover.type = 'lowpass';
  crossover.frequency.value = splitHz;
  crossover.Q.value = butterworthQ;

  const bassLp = ctx.createBiquadFilter();
  bassLp.type = 'lowpass';
  bassLp.frequency.value = splitHz;
  bassLp.Q.value = butterworthQ;

  input.connect(body);
  input.connect(crossover);
  body.connect(body2);
  crossover.connect(bassLp);
  return { body, body2, lowCut, crossover, bassLp };
}
