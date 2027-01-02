export interface PcmCaptureResult {
  samples: Float32Array;
  sampleRate: number;
  frames: number;
  droppedFrames: number;
  overlapCallbacks: number;
  overlappedFrames: number;
  gapRanges: Array<{ startFrame: number; endFrame: number }>;
  gapRangesTruncated: boolean;
  firstFrame: number | null;
  lastFrameExclusive: number | null;
  contiguous: boolean;
  limitExceeded: boolean;
  callbackTelemetry: Int32Array;
  callbackCount: number;
  totalCallbackCount: number;
  telemetryOverflow: boolean;
  armCallbackIndex: number;
  armFrame: number;
  ready: boolean;
  readyCallbackIndex: number;
  readyFrame: number;
  readyElapsedFrames: number;
  readyConsecutiveCallbacks: number;
}

const moduleLoads = new WeakMap<AudioContext, Promise<void>>();

/**
 * Verification-only parallel PCM tap. The original source-to-destination
 * connection is deliberately left intact; this node's output is silence.
 *
 * The worklet writes into one preallocated, bounded buffer and transfers it
 * once at stop. This avoids repeated real-time-thread MessagePort transfers.
 */
export class PcmCaptureTap {
  private readonly node: AudioWorkletNode;
  private complete: Promise<PcmCaptureResult>;
  private resolveComplete!: (result: PcmCaptureResult) => void;
  private rejectComplete!: (error: Error) => void;
  private timeoutId: number | null = null;
  private stopped = false;
  private readyResolved = false;
  private resolveReady!: (value: { callbackIndex: number; frame: number; elapsedFrames: number; consecutiveCallbacks: number }) => void;
  private readyComplete: Promise<{ callbackIndex: number; frame: number; elapsedFrames: number; consecutiveCallbacks: number }>;

  private constructor(
    private readonly context: AudioContext,
    private readonly source: AudioNode,
    node: AudioWorkletNode,
  ) {
    this.node = node;
    this.readyComplete = new Promise((resolve) => { this.resolveReady = resolve; });
    this.complete = new Promise<PcmCaptureResult>((resolve, reject) => {
      this.resolveComplete = resolve;
      this.rejectComplete = reject;
    });
    this.node.port.onmessage = (event: MessageEvent) => this.onMessage(event.data);
    this.node.onprocessorerror = () => {
      this.rejectComplete(new Error('PCM capture worklet processor failed'));
      this.dispose();
    };
  }

  static async attach(
    context: AudioContext,
    source: AudioNode,
    options: { maxFrames?: number; timeoutMs?: number; copySamples?: boolean; maxTelemetryCallbacks?: number; readyWarmupMs?: number; readyConsecutiveCallbacks?: number } = {},
  ): Promise<PcmCaptureTap> {
    if (!context.audioWorklet) throw new Error('AudioWorklet is unavailable in this AudioContext');
    const maxFrames = options.maxFrames ?? context.sampleRate * 10;
    const timeoutMs = options.timeoutMs ?? 10000;
    if (!Number.isInteger(maxFrames) || maxFrames < 128) {
      throw new Error('PCM maxFrames must be an integer of at least 128');
    }

    let loading = moduleLoads.get(context);
    if (!loading) {
      loading = context.audioWorklet.addModule(new URL('./dj-pcm-capture-worklet.js', import.meta.url).href);
      moduleLoads.set(context, loading);
    }
    await loading;

    const node = new AudioWorkletNode(context, 'dj-pcm-capture', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      channelCount: 2,
      channelCountMode: 'explicit',
      channelInterpretation: 'discrete',
      processorOptions: { maxFrames, copySamples: options.copySamples ?? true, maxTelemetryCallbacks: options.maxTelemetryCallbacks ?? 8192, readyWarmupMs: options.readyWarmupMs ?? 250, readyConsecutiveCallbacks: options.readyConsecutiveCallbacks ?? 32 },
    });
    const tap = new PcmCaptureTap(context, source, node);
    try {
      source.connect(node);
      node.connect(context.destination);
    } catch (error) {
      tap.dispose();
      throw error;
    }
    tap.timeoutId = window.setTimeout(() => {
      tap.rejectComplete(new Error('PCM capture timed out before worklet completion'));
      tap.dispose();
    }, timeoutMs);
    return tap;
  }

  start(): void {
    if (this.stopped) throw new Error('PCM capture tap has already stopped');
    this.node.port.postMessage({ type: 'start' });
  }

  stop(): Promise<PcmCaptureResult> {
    if (!this.stopped) {
      this.stopped = true;
      this.node.port.postMessage({ type: 'stop' });
    }
    return this.complete;
  }

  waitUntilReady(): Promise<{ callbackIndex: number; frame: number; elapsedFrames: number; consecutiveCallbacks: number }> {
    if (this.stopped) throw new Error('PCM capture tap has already stopped');
    return Promise.race([
      this.readyComplete,
      this.complete.then(() => { throw new Error('PCM capture completed before worklet readiness'); }),
    ]);
  }

  private onMessage(message: {
    type?: string;
    buffer?: ArrayBuffer;
    frames?: number;
    sampleRate?: number;
    droppedFrames?: number;
    gapRanges?: Array<{ startFrame: number; endFrame: number }>;
    gapRangesTruncated?: boolean;
    limitExceeded?: boolean;
    firstFrame?: number | null;
    lastFrameExclusive?: number | null;
    telemetryBuffer?: ArrayBuffer; callbackCount?: number; totalCallbackCount?: number;
    telemetryOverflow?: boolean; armCallbackIndex?: number; armFrame?: number;
    ready?: boolean; readyCallbackIndex?: number; readyFrame?: number;
    readyElapsedFrames?: number; readyConsecutiveCallbacks?: number;
    callbackIndex?: number; frame?: number; elapsedFrames?: number; consecutiveCallbacks?: number;
  }): void {
    if (message.type === 'ready') {
      if (!this.readyResolved) { this.readyResolved = true; this.resolveReady({ callbackIndex: message.callbackIndex ?? -1, frame: message.frame ?? -1, elapsedFrames: message.elapsedFrames ?? 0, consecutiveCallbacks: message.consecutiveCallbacks ?? 0 }); }
      return;
    }
    if (message.type !== 'complete') return;
    if (this.timeoutId !== null) window.clearTimeout(this.timeoutId);
    this.timeoutId = null;

    const frames = message.frames ?? 0;
    const buffer = message.buffer, telemetryBuffer = message.telemetryBuffer;
    const callbackCount = message.callbackCount ?? 0;
    if (!buffer || !telemetryBuffer || !Number.isInteger(callbackCount) || callbackCount < 0 ||
        telemetryBuffer.byteLength < callbackCount * 6 * Int32Array.BYTES_PER_ELEMENT ||
        !Number.isInteger(frames) || frames < 0 ||
        buffer.byteLength < frames * 2 * Float32Array.BYTES_PER_ELEMENT) {
      this.rejectComplete(new Error('PCM worklet returned a malformed capture buffer'));
      this.dispose();
      return;
    }
    const droppedFrames = message.droppedFrames ?? 0;
    const firstFrame = message.firstFrame ?? null;
    const lastFrameExclusive = message.lastFrameExclusive ?? null;
    const telemetry = new Int32Array(telemetryBuffer, 0, callbackCount * 6);
    let overlapCallbacks = 0;
    let overlappedFrames = 0;
    const armCallbackIndex = message.armCallbackIndex ?? -1;
    // A telemetry delta belongs to the interval ending at this callback. The arm callback's delta is therefore pre-arm; only later callbacks can create an overlap inside the captured PCM window.
    for (let index = Math.max(0, armCallbackIndex + 1); index < callbackCount; index += 1) {
      const offset = index * 6;
      const delta = telemetry[offset + 4];
      const flags = telemetry[offset + 5];
      if (delta < 0 && (flags & 1) !== 0) {
        overlapCallbacks += 1;
        overlappedFrames += -delta;
      }
    }
    // A backwards currentFrame step duplicates already-rendered timeline
    // positions. Even with zero positive gaps, that packed capture is not
    // contiguous and must never be accepted as valid PCM evidence.
    const contiguous = droppedFrames === 0 && overlapCallbacks === 0 &&
      message.telemetryOverflow !== true && firstFrame !== null &&
      lastFrameExclusive !== null && lastFrameExclusive - firstFrame === frames;
    this.resolveComplete({
      samples: new Float32Array(buffer, 0, frames * 2),
      sampleRate: message.sampleRate ?? this.context.sampleRate,
      frames,
      droppedFrames,
      overlapCallbacks,
      overlappedFrames,
      gapRanges: message.gapRanges ?? [],
      gapRangesTruncated: message.gapRangesTruncated ?? false,
      firstFrame,
      lastFrameExclusive,
      contiguous,
      limitExceeded: message.limitExceeded ?? false,
      callbackTelemetry: telemetry,
      callbackCount, totalCallbackCount: message.totalCallbackCount ?? callbackCount,
      telemetryOverflow: message.telemetryOverflow ?? false,
      armCallbackIndex, armFrame: message.armFrame ?? -1,
      ready: message.ready ?? false, readyCallbackIndex: message.readyCallbackIndex ?? -1,
      readyFrame: message.readyFrame ?? -1, readyElapsedFrames: message.readyElapsedFrames ?? 0,
      readyConsecutiveCallbacks: message.readyConsecutiveCallbacks ?? 0,
    });
    this.dispose();
  }

  dispose(): void {
    if (this.timeoutId !== null) window.clearTimeout(this.timeoutId);
    this.timeoutId = null;
    try { this.source.disconnect(this.node); } catch { /* tap may already be detached */ }
    try { this.node.disconnect(); } catch { /* context may already be closing */ }
    this.node.port.onmessage = null;
    this.node.onprocessorerror = null;
    this.node.port.close();
  }
}


export interface PcmTimelineProbeResult {
  sampleRate: number;
  callbackCount: number;
  renderedFrames: number;
  droppedFrames: number;
  gapCount: number;
  largestGapFrames: number;
  firstGap: { startFrame: number; endFrame: number } | null;
  lastGap: { startFrame: number; endFrame: number } | null;
  observedCallbackCount: number;
  observedDroppedFrames: number;
  observedGapCount: number;
  observedOverlapCount: number;
  observedFirstFrame: number | null;
  observedLastFrameExclusive: number | null;
  observedFirstGap: { startFrame: number; endFrame: number } | null;
  observedLastGap: { startFrame: number; endFrame: number } | null;
  observedLargestGapFrames: number;
  armFrame: number | null;
  armCallbackIndex: number;
}

export class PcmTimelineProbe {
  private stopped = false;
  private timeoutId: number | null = null;
  private readonly complete: Promise<PcmTimelineProbeResult>;
  private resolveComplete!: (result: PcmTimelineProbeResult) => void;
  private rejectComplete!: (error: Error) => void;

  private constructor(private readonly context: AudioContext, private readonly source: AudioNode, private readonly node: AudioWorkletNode) {
    this.complete = new Promise<PcmTimelineProbeResult>((resolve, reject) => {
      this.resolveComplete = resolve;
      this.rejectComplete = reject;
    });
    this.node.port.onmessage = (event: MessageEvent) => {
      const message = event.data as Partial<PcmTimelineProbeResult> & { type?: string };
      if (message.type !== 'timeline-complete') return;
      if (this.timeoutId !== null) window.clearTimeout(this.timeoutId);
      this.timeoutId = null;
      this.resolveComplete({
        sampleRate: message.sampleRate ?? this.context.sampleRate,
        callbackCount: message.callbackCount ?? 0, renderedFrames: message.renderedFrames ?? 0,
        droppedFrames: message.droppedFrames ?? 0, gapCount: message.gapCount ?? 0,
        largestGapFrames: message.largestGapFrames ?? 0, firstGap: message.firstGap ?? null, lastGap: message.lastGap ?? null,
        observedCallbackCount: message.observedCallbackCount ?? 0,
        observedDroppedFrames: message.observedDroppedFrames ?? 0,
        observedGapCount: message.observedGapCount ?? 0, observedOverlapCount: message.observedOverlapCount ?? 0,
        observedFirstFrame: message.observedFirstFrame ?? null, observedLastFrameExclusive: message.observedLastFrameExclusive ?? null,
        observedFirstGap: message.observedFirstGap ?? null, observedLastGap: message.observedLastGap ?? null,
        observedLargestGapFrames: message.observedLargestGapFrames ?? 0,
        armFrame: message.armFrame ?? null, armCallbackIndex: message.armCallbackIndex ?? -1,
      });
      this.dispose();
    };
    this.node.onprocessorerror = () => {
      this.rejectComplete(new Error('PCM timeline probe worklet processor failed'));
      this.dispose();
    };
  }

  static async attach(context: AudioContext, source: AudioNode, timeoutMs = 15000): Promise<PcmTimelineProbe> {
    if (!context.audioWorklet) throw new Error('AudioWorklet is unavailable in this AudioContext');
    let loading = moduleLoads.get(context);
    if (!loading) {
      loading = context.audioWorklet.addModule(new URL('./dj-pcm-capture-worklet.js', import.meta.url).href);
      moduleLoads.set(context, loading);
    }
    await loading;
    const node = new AudioWorkletNode(context, 'dj-pcm-timeline-probe', {
      numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2],
      channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'discrete',
    });
    const probe = new PcmTimelineProbe(context, source, node);
    try { source.connect(node); node.connect(context.destination); }
    catch (error) { probe.dispose(); throw error; }
    probe.timeoutId = window.setTimeout(() => {
      probe.rejectComplete(new Error('PCM timeline probe timed out before completion'));
      probe.dispose();
    }, timeoutMs);
    return probe;
  }

  start(): void {
    if (this.stopped) throw new Error('PCM timeline probe has already stopped');
    this.node.port.postMessage({ type: 'start' });
  }

  stop(): Promise<PcmTimelineProbeResult> {
    if (!this.stopped) { this.stopped = true; this.node.port.postMessage({ type: 'stop' }); }
    return this.complete;
  }

  dispose(): void {
    if (this.timeoutId !== null) window.clearTimeout(this.timeoutId);
    this.timeoutId = null;
    try { this.source.disconnect(this.node); } catch { /* probe may already be detached */ }
    try { this.node.disconnect(); } catch { /* context may already be closing */ }
    this.node.port.onmessage = null;
    this.node.onprocessorerror = null;
    this.node.port.close();
  }
}
