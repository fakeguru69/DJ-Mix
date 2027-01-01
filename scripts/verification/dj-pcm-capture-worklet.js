/* Test-only PCM capture processor. Never used by the production player graph. */
class DjPcmCaptureProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const chunkFrames = options.processorOptions?.chunkFrames ?? 4096;
    this.chunkFrames = chunkFrames;
    this.freeBuffers = [];
    this.current = null;
    this.currentView = null;
    this.writeFrame = 0;
    this.currentStartFrame = 0;
    this.capturing = false;
    this.stopRequested = false;
    this.capturedFrames = 0;
    this.droppedFrames = 0;
    this.firstFrame = null;
    this.lastFrameExclusive = null;
    this.lastProcessedFrameExclusive = null;
    this.chunkCount = 0;
    this.port.onmessage = (event) => {
      const message = event.data;
      if (message?.type === 'buffer' && message.buffer instanceof ArrayBuffer) {
        this.freeBuffers.push(message.buffer);
      } else if (message?.type === 'start') {
        this.capturing = true;
        this.stopRequested = false;
      } else if (message?.type === 'stop') {
        this.stopRequested = true;
      }
    };
  }

  flush() {
    if (!this.current || this.writeFrame === 0) return;
    const buffer = this.current;
    const frames = this.writeFrame;
    const startFrame = this.currentStartFrame;
    this.current = null;
    this.currentView = null;
    this.writeFrame = 0;
    this.chunkCount += 1;
    this.port.postMessage({
      type: 'chunk',
      buffer,
      frames,
      startFrame,
    }, [buffer]);
  }

  process(inputs, outputs) {
    const output = outputs[0];
    for (let channel = 0; channel < output.length; channel += 1) output[channel].fill(0);

    if (this.stopRequested) {
      this.flush();
      this.capturing = false;
      this.stopRequested = false;
      this.port.postMessage({
        type: 'complete',
        sampleRate,
        capturedFrames: this.capturedFrames,
        droppedFrames: this.droppedFrames,
        firstFrame: this.firstFrame,
        lastFrameExclusive: this.lastFrameExclusive,
        chunkCount: this.chunkCount,
      });
      return true;
    }
    if (!this.capturing) return true;

    const input = inputs[0];
    const left = input?.[0];
    const right = input?.[1] ?? left;
    // A disconnected/idle upstream input is still rendered silence, not a
    // missing capture interval. Preserve those zero-valued frames so the PCM
    // timeline remains contiguous before a source starts and during gaps.
    const frames = left?.length || output[0]?.length || 128;
    if (this.lastProcessedFrameExclusive !== null && currentFrame > this.lastProcessedFrameExclusive) {
      this.droppedFrames += currentFrame - this.lastProcessedFrameExclusive;
    }

    if (!this.current) {
      const buffer = this.freeBuffers.pop();
      if (!buffer) {
        this.droppedFrames += frames;
        this.lastProcessedFrameExclusive = currentFrame + frames;
        return true;
      }
      this.current = buffer;
      this.currentView = new Float32Array(buffer);
      this.writeFrame = 0;
      this.currentStartFrame = currentFrame;
    }

    const target = this.currentView;
    for (let frame = 0; frame < frames; frame += 1) {
      const offset = (this.writeFrame + frame) * 2;
      const leftSample = left ? left[frame] : 0;
      target[offset] = leftSample;
      target[offset + 1] = right ? right[frame] : leftSample;
    }
    if (this.firstFrame === null) this.firstFrame = currentFrame;
    this.lastFrameExclusive = currentFrame + frames;
    this.lastProcessedFrameExclusive = currentFrame + frames;
    this.writeFrame += frames;
    this.capturedFrames += frames;

    if (this.writeFrame >= this.chunkFrames) this.flush();
    return true;
  }
}

registerProcessor('dj-pcm-capture', DjPcmCaptureProcessor);
