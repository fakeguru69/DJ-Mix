export interface ScheduledLoopHandoff {
  source: AudioBufferSourceNode;
  gain: GainNode;
  startAt: number;
  loopStart: number;
  loopEnd: number;
  playbackRate: number;
}

/**
 * Replaces a deck's current source with a looping source on the audio clock.
 * The 20 ms source-gain crossfade prevents a hard discontinuity at handoff.
 */
export function scheduleLoopHandoff(
  ctx: BaseAudioContext,
  previousSource: AudioBufferSourceNode,
  previousGain: GainNode,
  buffer: AudioBuffer,
  output: AudioNode,
  loopFrom: number,
  loopTo: number,
  playbackRate: number,
  atCtx: number,
): ScheduledLoopHandoff {
  if (!Number.isFinite(playbackRate) || playbackRate <= 0) {
    throw new RangeError('playbackRate must be positive and finite');
  }
  if (!Number.isFinite(atCtx) || !Number.isFinite(loopFrom) || !Number.isFinite(loopTo)) {
    throw new RangeError('loop handoff timing must be finite');
  }

  const startAt = Math.max(ctx.currentTime, atCtx);
  const loopStart = Math.max(0, Math.min(buffer.duration - 0.01, loopFrom));
  const loopEnd = Math.min(buffer.duration, Math.max(loopStart + 0.01, loopTo));
  if (loopEnd <= loopStart) throw new RangeError('loop end must be after loop start');

  const source = ctx.createBufferSource();
  const gain = ctx.createGain();
  source.buffer = buffer;
  source.playbackRate.setValueAtTime(playbackRate, startAt);
  source.loop = true;
  source.loopStart = loopStart;
  source.loopEnd = loopEnd;
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.linearRampToValueAtTime(1, startAt + 0.02);
  source.connect(gain);
  gain.connect(output);
  source.start(startAt, loopStart);

  previousGain.gain.cancelScheduledValues(startAt);
  // The installed source is at unity after its 20 ms fade-in. Do not read
  // AudioParam.value here; it is not the value scheduled for a future handoff.
  previousGain.gain.setValueAtTime(1, startAt);
  previousGain.gain.linearRampToValueAtTime(0.0001, startAt + 0.02);
  try {
    previousSource.stop(startAt + 0.021);
  } catch {
    // The previous source may already have a scheduled stop.
  }
  previousSource.onended = () => {
    previousSource.disconnect();
    previousGain.disconnect();
  };

  return { source, gain, startAt, loopStart, loopEnd, playbackRate };
}

/**
 * Copy a phrase into a compact loop buffer with a short tail-to-head overlap.
 * This removes the hard sample discontinuity at the BufferSource loop seam.
 * Run during transition preparation, never from an AudioWorklet render callback.
 */
export function createCrossfadedLoopBuffer(
  ctx: BaseAudioContext,
  source: AudioBuffer,
  loopFrom: number,
  loopTo: number,
  crossfadeMs = 12,
): AudioBuffer {
  if (!Number.isFinite(loopFrom) || !Number.isFinite(loopTo) || !Number.isFinite(crossfadeMs) || crossfadeMs <= 0) {
    throw new RangeError('loop bounds and crossfade must be finite; crossfade must be positive');
  }
  const startFrame = Math.max(0, Math.floor(loopFrom * source.sampleRate));
  const endFrame = Math.min(source.length, Math.floor(loopTo * source.sampleRate));
  const segmentFrames = endFrame - startFrame;
  const fadeFrames = Math.max(1, Math.round((crossfadeMs / 1000) * source.sampleRate));
  if (segmentFrames <= fadeFrames * 2) {
    throw new RangeError('loop segment must be longer than twice the crossfade');
  }

  const output = ctx.createBuffer(source.numberOfChannels, segmentFrames - fadeFrames, source.sampleRate);
  for (let channel = 0; channel < source.numberOfChannels; channel++) {
    const input = source.getChannelData(channel);
    const target = output.getChannelData(channel);

    // The first fadeFrames blend the phrase tail into its head. The remainder
    // follows the head after the overlap, making the final-to-first seam smooth.
    for (let i = 0; i < fadeFrames; i++) {
      const phase = (i + 1) / fadeFrames;
      const weight = 0.5 - 0.5 * Math.cos(Math.PI * phase);
      const tail = input[endFrame - fadeFrames + i];
      const head = input[startFrame + i];
      target[i] = tail * (1 - weight) + head * weight;
    }
    const remainder = segmentFrames - fadeFrames * 2;
    target.set(input.subarray(startFrame + fadeFrames, endFrame - fadeFrames), fadeFrames);
    if (target.length !== fadeFrames + remainder) {
      throw new Error('crossfaded loop buffer length mismatch');
    }
  }
  return output;
}
