/**
 * Estimate programme level from all channels without allowing a silent or
 * anti-phase channel to disappear from the measurement.
 *
 * Returns the 75th percentile of complete half-second, channel-averaged RMS
 * windows. This is a level-matching heuristic, not BS.1770 integrated LUFS.
 */
export function measureChannelLoudness(buffer, fromSec, toSec) {
  if (!buffer || !Number.isFinite(buffer.sampleRate) || buffer.sampleRate <= 0 ||
      !Number.isInteger(buffer.numberOfChannels) || buffer.numberOfChannels <= 0 ||
      !Number.isFinite(fromSec) || !Number.isFinite(toSec) || toSec <= fromSec) {
    return 0;
  }

  const sampleRate = buffer.sampleRate;
  const windowSamples = Math.max(1, Math.floor(sampleRate * 0.5));
  const start = Math.max(0, Math.floor(fromSec * sampleRate));
  const end = Math.min(buffer.length, Math.floor(toSec * sampleRate));
  if (end - start < windowSamples) return 0;

  const channels = [];
  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    const samples = buffer.getChannelData(channel);
    if (!samples || samples.length < end) return 0;
    channels.push(samples);
  }

  const levels = [];
  for (let offset = start; offset + windowSamples <= end; offset += windowSamples) {
    let sumSquares = 0;
    for (const samples of channels) {
      for (let i = offset; i < offset + windowSamples; i += 1) {
        const sample = samples[i];
        sumSquares += sample * sample;
      }
    }
    levels.push(Math.sqrt(sumSquares / (windowSamples * channels.length)));
  }

  levels.sort((a, b) => a - b);
  return levels[Math.floor(levels.length * 0.75)] ?? 0;
}
