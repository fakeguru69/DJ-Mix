/* Test-only PCM capture processor. Never used by the production player graph. */
class DjPcmCaptureProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const maxFrames = options.processorOptions?.maxFrames ?? 480000;
    this.maxFrames = maxFrames;
    // Keep the same preallocated storage/topology in both modes; the control
    // mode skips only input sample reads/writes to isolate copy-loop cost.
    this.copySamples = options.processorOptions?.copySamples !== false;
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
    // Bounded callback history starts on the first render quantum, including pre-arm.
    // Six Int32 fields: index, currentFrame, actual quantum, previous end, delta, flags.
    this.maxTelemetryCallbacks = options.processorOptions?.maxTelemetryCallbacks ?? 8192;
    this.callbackTelemetry = new Int32Array(this.maxTelemetryCallbacks * 6);
    this.callbackCount = 0; this.telemetryOverflow = false;
    this.lastObservedFrameExclusive = null;
    this.armPending = false; this.armCallbackIndex = -1; this.armFrame = -1;
    this.firstObservedFrame = null; this.readyConsecutiveCallbacks = 0;
    this.ready = false; this.readyCallbackIndex = -1; this.readyFrame = -1; this.readyElapsedFrames = 0; this.readyConsecutiveCallbacksAtReady = 0;
    this.readyWarmupFrames = Math.round(sampleRate * (options.processorOptions?.readyWarmupMs ?? 250) / 1000);
    this.readyRequiredCallbacks = options.processorOptions?.readyConsecutiveCallbacks ?? 32;
    this.port.onmessage = (event) => {
      const message = event.data;
      if (message?.type === 'start') { this.armPending = true; this.stopRequested = false; }
      else if (message?.type === 'stop') this.stopRequested = true;
    };
  }

  process(inputs, outputs) {
    const output = outputs[0];
    for (let channel = 0; channel < output.length; channel += 1) output[channel].fill(0);
    const input = inputs[0], left = input?.[0], right = input?.[1] ?? left;
    const frames = output?.[0]?.length ?? left?.length ?? 0;
    const index = this.callbackCount++;
    if (this.armPending) { this.capturing = true; this.armPending = false; this.armCallbackIndex = index; this.armFrame = currentFrame; }
    const previousEnd = this.lastObservedFrameExclusive;
    const delta = previousEnd === null ? 0 : currentFrame - previousEnd;
    if (this.firstObservedFrame === null) this.firstObservedFrame = currentFrame;
    this.readyConsecutiveCallbacks = previousEnd !== null && delta === 0 ? this.readyConsecutiveCallbacks + 1 : 1;
    const elapsedFrames = currentFrame + frames - this.firstObservedFrame;
    if (!this.ready && elapsedFrames >= this.readyWarmupFrames && this.readyConsecutiveCallbacks >= this.readyRequiredCallbacks) {
      this.ready = true; this.readyCallbackIndex = index; this.readyFrame = currentFrame;
      this.readyElapsedFrames = elapsedFrames; this.readyConsecutiveCallbacksAtReady = this.readyConsecutiveCallbacks;
      this.port.postMessage({ type: 'ready', callbackIndex: index, frame: currentFrame, elapsedFrames, consecutiveCallbacks: this.readyConsecutiveCallbacks });
    }
    const flags = (this.capturing ? 1 : 0) | (index === this.armCallbackIndex ? 2 : 0) | (delta > 0 ? 4 : 0) | (delta < 0 ? 8 : 0);
    if (index < this.maxTelemetryCallbacks) {
      const o = index * 6;
      this.callbackTelemetry[o] = index; this.callbackTelemetry[o+1] = currentFrame;
      this.callbackTelemetry[o+2] = frames; this.callbackTelemetry[o+3] = previousEnd === null ? -1 : previousEnd;
      this.callbackTelemetry[o+4] = delta; this.callbackTelemetry[o+5] = flags;
    } else this.telemetryOverflow = true;
    this.lastObservedFrameExclusive = currentFrame + frames;
    if (this.stopRequested) {
      this.capturing = false; this.stopRequested = false;
      const buffer = this.samples.buffer, telemetryBuffer = this.callbackTelemetry.buffer;
      this.samples = null;
      this.port.postMessage({
        type:'complete', buffer, telemetryBuffer, sampleRate, frames:this.writeFrame,
        droppedFrames:this.droppedFrames, gapRanges:this.gapRanges, gapRangesTruncated:this.gapRangesTruncated,
        limitExceeded:this.limitExceeded, firstFrame:this.firstFrame, lastFrameExclusive:this.lastFrameExclusive,
        callbackCount:Math.min(this.callbackCount,this.maxTelemetryCallbacks), totalCallbackCount:this.callbackCount,
        telemetryOverflow:this.telemetryOverflow, armCallbackIndex:this.armCallbackIndex, armFrame:this.armFrame,
        ready:this.ready, readyCallbackIndex:this.readyCallbackIndex, readyFrame:this.readyFrame,
        readyElapsedFrames:this.readyElapsedFrames, readyConsecutiveCallbacks:this.readyConsecutiveCallbacksAtReady,
      },[buffer,telemetryBuffer]);
      return true;
    }
    if (!this.capturing) return true;
    // Armed-window gate remains independent from startup callback history.
    if (this.lastProcessedFrameExclusive !== null && currentFrame > this.lastProcessedFrameExclusive) {
      const gapStartFrame=this.lastProcessedFrameExclusive, gapEndFrame=currentFrame;
      this.droppedFrames += gapEndFrame-gapStartFrame;
      if(this.gapRanges.length<64)this.gapRanges.push({startFrame:gapStartFrame,endFrame:gapEndFrame});else this.gapRangesTruncated=true;
    }
    const room=Math.max(0,this.maxFrames-this.writeFrame), keepFrames=Math.min(room,frames);
    if(keepFrames>0){
      if(this.copySamples){const offset=this.writeFrame*2;for(let frame=0;frame<keepFrames;frame+=1){const l=left?left[frame]:0;this.samples[offset+frame*2]=l;this.samples[offset+frame*2+1]=right?right[frame]:l;}}
      if(this.firstFrame===null)this.firstFrame=currentFrame;
      this.lastFrameExclusive=currentFrame+keepFrames;this.writeFrame+=keepFrames;
    }
    if(keepFrames!==frames){this.limitExceeded=true;this.droppedFrames+=frames-keepFrames;}
    this.lastProcessedFrameExclusive=currentFrame+frames;
    return true;
  }}

registerProcessor('dj-pcm-capture', DjPcmCaptureProcessor);


/* Minimal diagnostic probe: observes AudioWorklet callback timeline only.
 * It deliberately does not copy input samples or allocate in process().
 */
class DjPcmTimelineProbe extends AudioWorkletProcessor {
  constructor() {
    super();
    this.running = false; this.armPending = false; this.stopRequested = false;
    this.callbackCount = 0; this.renderedFrames = 0; this.droppedFrames = 0;
    this.firstFrame = null; this.lastFrameExclusive = null; this.firstGap = null; this.lastGap = null;
    this.gapCount = 0; this.largestGapFrames = 0; this.minQuantumFrames = null; this.maxQuantumFrames = 0;
    // Independent observer history begins on the first process() callback, before start is armed.
    this.observedCallbackCount = 0; this.observedDroppedFrames = 0; this.observedGapCount = 0;
    this.observedOverlapCount = 0; this.observedFirstFrame = null; this.observedLastFrameExclusive = null;
    this.observedFirstGap = null; this.observedLastGap = null; this.observedLargestGapFrames = 0;
    this.observedMinQuantumFrames = null; this.observedMaxQuantumFrames = 0;
    this.armFrame = null; this.armCallbackIndex = -1;
    this.port.onmessage = (event) => {
      if (event.data?.type === 'start') { this.armPending = true; this.stopRequested = false; }
      else if (event.data?.type === 'stop') this.stopRequested = true;
    };
  }

  process(inputs, outputs) {
    const output = outputs[0];
    for (let channel = 0; channel < output.length; channel += 1) output[channel].fill(0);
    const frames = outputs[0]?.[0]?.length ?? inputs[0]?.[0]?.length ?? 0;
    const observedIndex = this.observedCallbackCount++;
    if (this.armPending) {
      this.running = true; this.armPending = false;
      this.armFrame = currentFrame; this.armCallbackIndex = observedIndex;
    }
    const previousObservedEnd = this.observedLastFrameExclusive;
    if (previousObservedEnd !== null) {
      const delta = currentFrame - previousObservedEnd;
      if (delta > 0) {
        this.observedDroppedFrames += delta;
        const gap = { startFrame: previousObservedEnd, endFrame: currentFrame };
        if (this.observedFirstGap === null) this.observedFirstGap = gap;
        this.observedLastGap = gap; this.observedGapCount += 1;
        this.observedLargestGapFrames = Math.max(this.observedLargestGapFrames, delta);
      } else if (delta < 0) this.observedOverlapCount += 1;
    }
    if (this.observedFirstFrame === null) this.observedFirstFrame = currentFrame;
    this.observedLastFrameExclusive = currentFrame + frames;
    this.observedMinQuantumFrames = this.observedMinQuantumFrames === null ? frames : Math.min(this.observedMinQuantumFrames, frames);
    this.observedMaxQuantumFrames = Math.max(this.observedMaxQuantumFrames, frames);

    if (this.stopRequested) {
      this.running = false; this.stopRequested = false;
      this.port.postMessage({
        type: 'timeline-complete', sampleRate,
        callbackCount: this.callbackCount, renderedFrames: this.renderedFrames, droppedFrames: this.droppedFrames,
        firstFrame: this.firstFrame, lastFrameExclusive: this.lastFrameExclusive,
        firstGap: this.firstGap, lastGap: this.lastGap, gapCount: this.gapCount,
        largestGapFrames: this.largestGapFrames, minQuantumFrames: this.minQuantumFrames, maxQuantumFrames: this.maxQuantumFrames,
        observedCallbackCount: this.observedCallbackCount, observedDroppedFrames: this.observedDroppedFrames,
        observedGapCount: this.observedGapCount, observedOverlapCount: this.observedOverlapCount,
        observedFirstFrame: this.observedFirstFrame, observedLastFrameExclusive: this.observedLastFrameExclusive,
        observedFirstGap: this.observedFirstGap, observedLastGap: this.observedLastGap,
        observedLargestGapFrames: this.observedLargestGapFrames,
        observedMinQuantumFrames: this.observedMinQuantumFrames, observedMaxQuantumFrames: this.observedMaxQuantumFrames,
        armFrame: this.armFrame, armCallbackIndex: this.armCallbackIndex,
      });
      return true;
    }
    if (!this.running) return true;
    if (this.lastFrameExclusive !== null) {
      const delta = currentFrame - this.lastFrameExclusive;
      if (delta > 0) {
        this.droppedFrames += delta;
        const gap = { startFrame: this.lastFrameExclusive, endFrame: currentFrame };
        if (this.firstGap === null) this.firstGap = gap;
        this.lastGap = gap; this.gapCount += 1;
        this.largestGapFrames = Math.max(this.largestGapFrames, delta);
      }
    }
    this.minQuantumFrames = this.minQuantumFrames === null ? frames : Math.min(this.minQuantumFrames, frames);
    this.maxQuantumFrames = Math.max(this.maxQuantumFrames, frames);
    if (this.firstFrame === null) this.firstFrame = currentFrame;
    this.lastFrameExclusive = currentFrame + frames;
    this.renderedFrames += frames; this.callbackCount += 1;
    return true;
  }
}
registerProcessor('dj-pcm-timeline-probe', DjPcmTimelineProbe);
