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
 * Web Audio specifies lowpass/highpass Q in decibels. The Butterworth
 * second-order section value is 20*log10(1/sqrt(2)) = -3.0103 dB.
 * Both branches preserve stereo channels.
 */
export function createBassCrossover(
  ctx: BaseAudioContext,
  input: AudioNode,
  splitHz: number,
): BassCrossoverGraph {
  if (!Number.isFinite(splitHz) || splitHz <= 0 || splitHz >= ctx.sampleRate / 2) {
    throw new RangeError('splitHz must be between 0 and the Nyquist frequency');
  }

  const butterworthQDb = 20 * Math.log10(Math.SQRT1_2);
  const body = ctx.createBiquadFilter();
  body.type = 'highpass';
  body.frequency.value = 0;
  body.Q.value = butterworthQDb;

  const body2 = ctx.createBiquadFilter();
  body2.type = 'highpass';
  body2.frequency.value = 0;
  body2.Q.value = butterworthQDb;

  const lowCut = ctx.createConstantSource();
  lowCut.offset.value = splitHz;
  lowCut.connect(body.frequency);
  lowCut.connect(body2.frequency);
  lowCut.start();

  const crossover = ctx.createBiquadFilter();
  crossover.type = 'lowpass';
  crossover.frequency.value = splitHz;
  crossover.Q.value = butterworthQDb;

  const bassLp = ctx.createBiquadFilter();
  bassLp.type = 'lowpass';
  bassLp.frequency.value = splitHz;
  bassLp.Q.value = butterworthQDb;

  input.connect(body);
  input.connect(crossover);
  body.connect(body2);
  crossover.connect(bassLp);
  return { body, body2, lowCut, crossover, bassLp };
}
