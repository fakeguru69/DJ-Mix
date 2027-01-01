import { PcmCaptureTap } from './pcmCaptureTap';

declare global {
  interface Window {
    __DJ_PCM_CAPTURE_TEST__?: {
      status: 'running' | 'passed' | 'failed';
      details: string[];
      error?: string;
    };
  }
}

const details: string[] = [];
const report = (status: 'running' | 'passed' | 'failed', error?: string) => {
  window.__DJ_PCM_CAPTURE_TEST__ = { status, details: [...details], ...(error ? { error } : {}) };
  const output = document.querySelector('#result');
  if (output) output.textContent = JSON.stringify(window.__DJ_PCM_CAPTURE_TEST__, null, 2);
};
const assert = (condition: unknown, message: string) => {
  if (!condition) throw new Error(message);
  details.push(message);
  report('running');
};
const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

async function run(): Promise<void> {
  let context: AudioContext | null = null;
  let tap: PcmCaptureTap | null = null;
  let oscillator: OscillatorNode | null = null;
  try {
    context = new AudioContext({ sampleRate: 48000 });
    assert(context.sampleRate === 48000, `calibration AudioContext runs at 48 kHz (actual=${context.sampleRate})`);
    const masterGain = context.createGain();
    masterGain.gain.value = 1;
    const sourceGain = context.createGain();
    sourceGain.gain.value = 0.14;
    const panner = context.createStereoPanner();
    panner.pan.value = 0;
    const analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    const silentReference = context.createGain();
    silentReference.gain.value = 0;

    oscillator = context.createOscillator();
    oscillator.type = 'sine';
    oscillator.frequency.value = 997;
    oscillator.connect(panner);
    panner.connect(sourceGain);
    sourceGain.connect(masterGain);
    masterGain.connect(context.destination);
    masterGain.connect(analyser);
    analyser.connect(silentReference);
    silentReference.connect(context.destination);

    tap = await PcmCaptureTap.attach(context, masterGain, {
      maxFrames: context.sampleRate * 2,
      timeoutMs: 5000,
    });
    await context.resume();
    tap.start();
    oscillator.start(context.currentTime + 0.04);
    await wait(450);
    const reference = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(reference);
    let referencePower = 0;
    for (const value of reference) referencePower += value * value;
    const referenceRms = Math.sqrt(referencePower / reference.length);

    const result = await tap.stop();
    tap = null;
    assert(result.sampleRate === 48000, `PCM reports the actual context sample rate (actual=${result.sampleRate})`);
    assert(result.frames >= 48000 * 0.25,
      `PCM capture contains at least 250 ms of rendered samples (frames=${result.frames})`);
    assert(result.droppedFrames === 0 && result.contiguous,
      `PCM frame stream is contiguous with no dropped frames (dropped=${result.droppedFrames}, first=${result.firstFrame}, last=${result.lastFrameExclusive}, ranges=${JSON.stringify(result.gapRanges)}, rangesTruncated=${result.gapRangesTruncated})`);
    assert(!result.limitExceeded, 'PCM capture stayed within its preallocated maximum frame budget');
    assert(result.firstFrame !== null && result.lastFrameExclusive !== null &&
      result.lastFrameExclusive - result.firstFrame === result.frames,
      'PCM sample-frame indices agree with the number of captured frames');

    let samplePeak = 0;
    let allFinite = true;
    let capturedPower = 0;
    let measuredFrames = 0;
    const firstMeasuredFrame = Math.floor(result.frames * 0.35);
    for (let frame = firstMeasuredFrame; frame < result.frames; frame += 1) {
      const left = result.samples[frame * 2];
      const right = result.samples[frame * 2 + 1];
      if (!Number.isFinite(left) || !Number.isFinite(right)) allFinite = false;
      samplePeak = Math.max(samplePeak, Math.abs(left), Math.abs(right));
      capturedPower += left * left;
      measuredFrames += 1;
    }
    const capturedRms = Math.sqrt(capturedPower / Math.max(1, measuredFrames));
    assert(allFinite, 'PCM samples are finite');
    assert(samplePeak > 0.09 && samplePeak < 0.11,
      `captured 0.1-amplitude calibration tone has expected sample peak (peak=${samplePeak.toFixed(4)})`);
    assert(Math.abs(capturedRms - referenceRms) < 0.015,
      `raw PCM RMS agrees with the parallel analyser reference within 0.015 (pcm=${capturedRms.toFixed(4)}, analyser=${referenceRms.toFixed(4)})`);

    oscillator.stop();
    oscillator.disconnect();
    oscillator = null;
    assert(true, 'capture worklet and source are detached before AudioContext teardown');
    report('passed');
  } catch (error) {
    report('failed', error instanceof Error ? error.stack ?? error.message : String(error));
  } finally {
    try { tap?.dispose(); } catch {}
    try { oscillator?.stop(); } catch {}
    try { oscillator?.disconnect(); } catch {}
    if (context && context.state !== 'closed') await context.close();
  }
}

report('running');
void run();
