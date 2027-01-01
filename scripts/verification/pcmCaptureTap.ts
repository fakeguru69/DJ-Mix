export interface PcmCaptureResult {
  samples: Float32Array;
  sampleRate: number;
  frames: number;
  droppedFrames: number;
  firstFrame: number | null;
  lastFrameExclusive: number | null;
  chunkCount: number;
  contiguous: boolean;
  frameGaps: Array<{ expectedFrame: number; actualFrame: number }>;
  limitExceeded: boolean;
}

interface CaptureChunk {
  samples: Float32Array;
  startFrame: number;
}

const moduleLoads = new WeakMap<AudioContext, Promise<void>>();

/**
 * Verification-only parallel PCM tap. The original source-to-destination
 * connection is deliberately left intact; this node's output is silence.
 */
export class PcmCaptureTap {
  private readonly node: AudioWorkletNode;
  private readonly chunks: CaptureChunk[] = [];
  private readonly chunkFrames: number;
  private readonly maxFrames: number;
  private complete: Promise<PcmCaptureResult> | null = null;
  private resolveComplete: ((result: PcmCaptureResult) => void) | null = null;
  private rejectComplete: ((error: Error) => void) | null = null;
  private timeoutId: number | null = null;
  private droppedFrames = 0;
  private firstFrame: number | null = null;
  private lastFrameExclusive: number | null = null;
  private chunkCount = 0;
  private storedFrames = 0;
  private limitExceeded = false;
  private stopped = false;

  private constructor(
    private readonly context: AudioContext,
    private readonly source: AudioNode,
    node: AudioWorkletNode,
    chunkFrames: number,
    maxFrames: number,
  ) {
    this.node = node;
    this.chunkFrames = chunkFrames;
    this.maxFrames = maxFrames;
    this.node.port.onmessage = (event: MessageEvent) => this.onMessage(event.data);
    this.node.onprocessorerror = () => {
      this.rejectComplete?.(new Error('PCM capture worklet processor failed'));
      this.dispose();
    };
  }

  static async attach(
    context: AudioContext,
    source: AudioNode,
    options: { chunkFrames?: number; poolSize?: number; maxFrames?: number; timeoutMs?: number } = {},
  ): Promise<PcmCaptureTap> {
    if (!context.audioWorklet) throw new Error('AudioWorklet is unavailable in this AudioContext');
    const chunkFrames = options.chunkFrames ?? 4096;
    const poolSize = options.poolSize ?? 8;
    const maxFrames = options.maxFrames ?? context.sampleRate * 10;
    const timeoutMs = options.timeoutMs ?? 10000;
    if (!Number.isInteger(chunkFrames) || chunkFrames < 128 || chunkFrames % 128 !== 0) {
      throw new Error('PCM chunkFrames must be an integer multiple of the 128-frame render quantum');
    }
    if (!Number.isInteger(poolSize) || poolSize < 2 || poolSize > 32) {
      throw new Error('PCM poolSize must be an integer from 2 through 32');
    }
    if (!Number.isInteger(maxFrames) || maxFrames < 1) {
      throw new Error('PCM maxFrames must be a positive integer');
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
      processorOptions: { chunkFrames },
    });
    const tap = new PcmCaptureTap(context, source, node, chunkFrames, maxFrames);
    source.connect(node);
    node.connect(context.destination);
    for (let index = 0; index < poolSize; index += 1) {
      const buffer = new ArrayBuffer(chunkFrames * 2 * Float32Array.BYTES_PER_ELEMENT);
      node.port.postMessage({ type: 'buffer', buffer }, [buffer]);
    }
    tap.complete = new Promise<PcmCaptureResult>((resolve, reject) => {
      tap.resolveComplete = resolve;
      tap.rejectComplete = reject;
    });
    tap.timeoutId = window.setTimeout(() => {
      tap.rejectComplete?.(new Error('PCM capture timed out before worklet completion'));
      tap.dispose();
    }, timeoutMs);
    return tap;
  }

  start(): void {
    if (this.stopped) throw new Error('PCM capture tap has already stopped');
    this.node.port.postMessage({ type: 'start' });
  }

  stop(): Promise<PcmCaptureResult> {
    if (this.stopped) return this.complete!;
    this.stopped = true;
    this.node.port.postMessage({ type: 'stop' });
    return this.complete!;
  }

  private onMessage(message: {
    type?: string;
    buffer?: ArrayBuffer;
    frames?: number;
    startFrame?: number;
    sampleRate?: number;
    capturedFrames?: number;
    droppedFrames?: number;
    firstFrame?: number | null;
    lastFrameExclusive?: number | null;
    chunkCount?: number;
  }): void {
    if (message.type === 'chunk' && message.buffer && Number.isInteger(message.frames) &&
        message.frames! > 0 && Number.isInteger(message.startFrame)) {
      const frames = message.frames!;
      const buffer = message.buffer;
      if (buffer.byteLength < frames * 2 * Float32Array.BYTES_PER_ELEMENT || frames > this.chunkFrames) {
        this.rejectComplete?.(new Error('PCM worklet returned a malformed or oversized chunk'));
        this.dispose();
        return;
      }
      const room = Math.max(0, this.maxFrames - this.storedFrames);
      const keepFrames = Math.min(room, frames);
      if (keepFrames > 0) {
        const samples = new Float32Array(buffer, 0, keepFrames * 2).slice();
        this.chunks.push({ samples, startFrame: message.startFrame! });
        this.storedFrames += keepFrames;
      }
      if (keepFrames !== frames) this.limitExceeded = true;
      this.node.port.postMessage({ type: 'buffer', buffer }, [buffer]);
      return;
    }

    if (message.type === 'complete') {
      if (this.timeoutId !== null) window.clearTimeout(this.timeoutId);
      this.timeoutId = null;
      this.droppedFrames = message.droppedFrames ?? 0;
      this.firstFrame = message.firstFrame ?? null;
      this.lastFrameExclusive = message.lastFrameExclusive ?? null;
      this.chunkCount = message.chunkCount ?? 0;
      const samples = new Float32Array(this.storedFrames * 2);
      let offset = 0;
      let expectedFrame: number | null = null;
      const frameGaps: Array<{ expectedFrame: number; actualFrame: number }> = [];
      let contiguous = this.droppedFrames === 0;
      for (const chunk of this.chunks) {
        if (expectedFrame !== null && chunk.startFrame !== expectedFrame) {
          contiguous = false;
          frameGaps.push({ expectedFrame, actualFrame: chunk.startFrame });
        }
        samples.set(chunk.samples, offset);
        offset += chunk.samples.length;
        expectedFrame = chunk.startFrame + chunk.samples.length / 2;
      }
      this.resolveComplete?.({
        samples,
        sampleRate: message.sampleRate ?? this.context.sampleRate,
        frames: this.storedFrames,
        droppedFrames: this.droppedFrames,
        firstFrame: this.firstFrame,
        lastFrameExclusive: this.lastFrameExclusive,
        chunkCount: this.chunkCount,
        contiguous,
        frameGaps,
        limitExceeded: this.limitExceeded,
      });
      this.dispose();
    }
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
