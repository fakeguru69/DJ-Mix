/**
 * Notes how loud each mix that was actually played came out, second by second, so it can be
 * reviewed later: a hole shows as a dip, a slam as a jump. It measures; it records no audio.
 */
import { estimatePeak4x } from './peakMath.mjs';

const STORE = 'cueflow_mixlog';
const EVENT = 'cueflow-mixlog';
/** Seconds measured before the mix starts and after it ends */
const AROUND = 8;
const KEEP = 40;

export interface MixLogEntry {
  at: string;
  from: string;
  to: string;
  move: string;
  outSec: number;
  inSec: number;
  bars: number;
  rate: number;
  /** Seconds into the levels at which the mix starts and ends */
  start: number;
  end: number;
  /** Level in dB for each second; null where the phone was too busy or asleep to measure */
  all: (number | null)[];
  bass: (number | null)[];
  /** Highest sampled time-domain amplitude per second, in dBFS (not true peak). */
  peakAllDbfs?: (number | null)[];
  peakBassDbfs?: (number | null)[];
  /** 4x windowed-sinc inter-sample peak estimate in dBFS; not certified BS.1770 dBTP. */
  peakAll4xDbfsEstimate?: (number | null)[];
  peakBass4xDbfsEstimate?: (number | null)[];
}

type Meta = Omit<MixLogEntry, 'at' | 'start' | 'end' | 'all' | 'bass'>;
type Sample = { t: number; all: number; bass: number; peakAll: number; peakBass: number; peakAll4x: number; peakBass4x: number };

export function readMixLog(): MixLogEntry[] {
  try {
    const list = JSON.parse(localStorage.getItem(STORE) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function onMixLogged(listener: () => void): () => void {
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}

export class MixRecorder {
  private all: AnalyserNode;
  private bass: AnalyserNode;
  private data = new Float32Array(4096);
  private samples: Sample[] = [];
  private pending: { meta: Meta; from: number; to: number } | null = null;

  constructor(private ctx: BaseAudioContext, source: AudioNode) {
    this.all = ctx.createAnalyser();
    this.all.fftSize = 4096;
    this.bass = ctx.createAnalyser();
    this.bass.fftSize = 4096;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 150;
    source.connect(this.all);
    source.connect(low);
    low.connect(this.bass);
  }

  private power(node: AnalyserNode): number {
    node.getFloatTimeDomainData(this.data);
    let sum = 0;
    for (const v of this.data) sum += v * v;
    return sum / this.data.length;
  }

  private samplePeak(node: AnalyserNode): { sampled: number; oversampled4x: number } {
    node.getFloatTimeDomainData(this.data);
    let sampled = 0;
    for (const value of this.data) sampled = Math.max(sampled, Math.abs(value));
    return { sampled, oversampled4x: estimatePeak4x(this.data) };
  }

  /** Call often while music plays */
  sample(): void {
    const t = this.ctx.currentTime;
    const all = this.power(this.all);
    const bass = this.power(this.bass);
    const peakAll = this.samplePeak(this.all);
    const peakBass = this.samplePeak(this.bass);
    this.samples.push({
      t,
      all,
      bass,
      peakAll: peakAll.sampled,
      peakBass: peakBass.sampled,
      peakAll4x: peakAll.oversampled4x,
      peakBass4x: peakBass.oversampled4x,
    });
    const keepFrom = this.pending ? this.pending.from - AROUND : t - AROUND - 4;
    while (this.samples.length && this.samples[0].t < keepFrom) this.samples.shift();
    if (this.pending && t >= this.pending.to + AROUND) this.save();
  }

  /** A mix has been scheduled: it starts at `from` and ends at `to` on the audio clock */
  start(meta: Meta, from: number, to: number): void {
    if (this.pending) this.save();
    this.pending = { meta, from, to };
  }

  /** Playback was stopped or moved: a mix that had not finished is not worth keeping */
  cancel(): void {
    if (!this.pending) return;
    if (this.ctx.currentTime < this.pending.to) this.pending = null;
    else this.save();
  }

  private save(): void {
    const mix = this.pending;
    if (!mix) return;
    this.pending = null;
    const first = mix.from - AROUND;
    const seconds = Math.ceil(mix.to + AROUND - first);
    const level = (key: 'all' | 'bass') =>
      Array.from({ length: seconds }, (_, i) => {
        const inside = this.samples.filter((s) => s.t >= first + i && s.t < first + i + 1);
        if (!inside.length) return null;
        const mean = inside.reduce((sum, s) => sum + s[key], 0) / inside.length;
        return Math.max(-90, Math.round(10 * Math.log10(mean + 1e-12)));
      });
    const peakLevel = (key: 'peakAll' | 'peakBass' | 'peakAll4x' | 'peakBass4x') =>
      Array.from({ length: seconds }, (_, i) => {
        const inside = this.samples.filter((s) => s.t >= first + i && s.t < first + i + 1);
        if (!inside.length) return null;
        const peak = inside.reduce((max, s) => Math.max(max, s[key]), 0);
        return Math.max(-90, Math.round(20 * Math.log10(peak + 1e-12)));
      });
    const entry: MixLogEntry = {
      ...mix.meta,
      at: new Date().toISOString(),
      start: AROUND,
      end: Math.round(AROUND + mix.to - mix.from),
      all: level('all'),
      bass: level('bass'),
      peakAllDbfs: peakLevel('peakAll'),
      peakBassDbfs: peakLevel('peakBass'),
      peakAll4xDbfsEstimate: peakLevel('peakAll4x'),
      peakBass4xDbfsEstimate: peakLevel('peakBass4x'),
    };
    try {
      localStorage.setItem(STORE, JSON.stringify([...readMixLog(), entry].slice(-KEEP)));
    } catch {
      return; // storage full or blocked: playing matters more than the notes
    }
    window.dispatchEvent(new Event(EVENT));
  }
}
