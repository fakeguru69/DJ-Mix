/* Test-only PCM capture processor. Never used by the production player graph. */
class DjPcmCaptureProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const maxFrames = options.processorOptions?.maxFrames ?? 480000;
    this.maxFrames = maxFrames;
    // Allocate one bounded capture region before rendering. Avoid per-quantum
    // allocations and repeated MessagePort transfers on the real-time thread.
    this.samples = new Float32Array(maxFrames * 2);
    this.writeFrame = 0;
    this.capturing = false;
    this.stopRequested = false;
    this.droppedFrames = 0;
    this.gapRanges = [];
    this.gapRangesTruncated = false;
    this.limitExceeded = false;
    this.firstFrame = null;
    this.lastFrameExclusive = null;
    this.lastProcessedFrameExclusive = null;
    this.port.onmessage = (event) => {
      const message = event.data;
      if (message?.type === 'start') {
        this.capturing = true;
        this.stopRequested = false;
      } else if (message?.type === 'stop') {
        this.stopRequested = true;
      }
    };
  }

  process(inputs, outputs) {
    const output = outputs[0];
    for (let channel = 0; channel < output.length; channel += 1) output[channel].fill(0);

    if (this.stopRequested) {
      this.capturing = false;
      this.stopRequested = false;
      const buffer = this.samples.buffer;
      this.samples = null;
      this.port.postMessage({
        type: 'complete',
        buffer,
        sampleRate,
        frames: this.writeFrame,
        droppedFrames: this.droppedFrames,
        gapRanges: this.gapRanges,
        gapRangesTruncated: this.gapRangesTruncated,
        limitExceeded: this.limitExceeded,
        firstFrame: this.firstFrame,
        lastFrameExclusive: this.lastFrameExclusive,
      }, [buffer]);
      return true;
    }
    if (!this.capturing || !this.samples) return true;

    const input = inputs[0];
    const left = input?.[0];
    const right = input?.[1] ?? left;
    // An absent upstream channel represents rendered silence. Preserve it as
    // zero-valued PCM rather than silently omitting that part of the timeline.
    const frames = left?.length || output[0]?.length || 128;
    if (this.lastProcessedFrameExclusive !== null && currentFrame > this.lastProcessedFrameExclusive) {
      const gapStartFrame = this.lastProcessedFrameExclusive;
      const gapEndFrame = currentFrame;
      this.droppedFrames += gapEndFrame - gapStartFrame;
      if (this.gapRanges.length < 64) this.gapRanges.push({ startFrame: gapStartFrame, endFrame: gapEndFrame });
      else this.gapRangesTruncated = true;
    }

    const room = Math.max(0, this.maxFrames - this.writeFrame);
    const keepFrames = Math.min(room, frames);
    if (keepFrames > 0) {
      const start = this.writeFrame * 2;
      for (let frame = 0; frame < keepFrames; frame += 1) {
        const leftSample = left ? left[frame] : 0;
        this.samples[start + frame * 2] = leftSample;
        this.samples[start + frame * 2 + 1] = right ? right[frame] : leftSample;
      }
      if (this.firstFrame === null) this.firstFrame = currentFrame;
      this.lastFrameExclusive = currentFrame + keepFrames;
      this.writeFrame += keepFrames;
    }
    if (keepFrames !== frames) {
      this.limitExceeded = true;
      this.droppedFrames += frames - keepFrames;
    }
    this.lastProcessedFrameExclusive = currentFrame + frames;
    return true;
  }
}

registerProcessor('dj-pcm-capture', DjPcmCaptureProcessor);
