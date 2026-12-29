import { analyzeAudioBuffer } from './audioAnalyzer';

// Measuring a song is heavy work. Doing it here keeps the screen alive.
self.onmessage = (e: MessageEvent<{ channels: Float32Array[]; sampleRate: number; duration: number }>) => {
  const { channels, sampleRate, duration } = e.data;
  try {
    const buffer = {
      duration,
      sampleRate,
      length: channels[0].length,
      numberOfChannels: channels.length,
      getChannelData: (i: number) => channels[i],
    } as unknown as AudioBuffer;
    self.postMessage({ result: analyzeAudioBuffer(buffer) });
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
