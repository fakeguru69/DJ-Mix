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
