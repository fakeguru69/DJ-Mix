/** Deterministic stereo noise impulse for the shared convolution reverb. */
export function createReverbImpulse(
  ctx: BaseAudioContext,
  seconds = 2.6,
  decay = 2.8,
  seed = 0x6d2b79f5
): AudioBuffer {
  if (!Number.isFinite(seconds) || seconds <= 0) throw new RangeError('Reverb impulse duration must be positive');
  if (!Number.isFinite(decay) || decay <= 0) throw new RangeError('Reverb decay must be positive');
  if (!Number.isInteger(seed)) throw new RangeError('Reverb seed must be an integer');

  const rate = ctx.sampleRate;
  const len = Math.max(1, Math.floor(rate * seconds));
  const impulse = ctx.createBuffer(2, len, rate);
  let state = seed >>> 0;
  if (state === 0) state = 0x6d2b79f5;

  // xorshift32: deterministic across sessions and independent of Math.random().
  const nextNoise = (): number => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) / 0xffffffff) * 2 - 1;
  };

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, decay);
      data[i] = nextNoise() * env;
    }
  }
  return impulse;
}
