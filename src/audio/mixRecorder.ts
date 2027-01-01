/**
 * Notes how loud each mix that was actually played came out, second by second, so it can be
 * reviewed later: a hole shows as a dip, a slam as a jump. It measures; it records no audio.
 */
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
}

import { shouldAppendMixSample } from './mixRecorderSchedule.js';

type Meta = Omit<MixLogEntry, 'at' | 'start' | 'end' | 'all' | 'bass'>;
type Sample = { t: number; all: number; bass: number };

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
  private low: BiquadFilterNode;
  private disposed = false;
  private data = new Float32Array(2048);
  private samples: Sample[] = [];
  private pending: { meta: Meta; from: number; to: number } | null = null;

  constructor(private ctx: BaseAudioContext, source: AudioNode) {
    this.all = ctx.createAnalyser();
    this.all.fftSize = 2048;
    this.bass = ctx.createAnalyser();
    this.bass.fftSize = 2048;
    this.low = ctx.createBiquadFilter();
    this.low.type = 'lowpass';
    this.low.frequency.value = 150;
    source.connect(this.all);
    source.connect(this.low);
    this.low.connect(this.bass);
  }

  /** Release the analysis graph when its owning audio engine is disposed. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.pending = null;
    this.samples = [];
    this.all.disconnect();
    this.low.disconnect();
    this.bass.disconnect();
  }

  private power(node: AnalyserNode): number {
    node.getFloatTimeDomainData(this.data);
    let sum = 0;
    for (const v of this.data) sum += v * v;
    return sum / this.data.length;
  }

  /** Call often while music plays */
  sample(): void {
    if (this.disposed) return;
    const t = this.ctx.currentTime;
    const lastSampleTime = this.samples.length ? this.samples[this.samples.length - 1].t : null;
    if (!shouldAppendMixSample(lastSampleTime, t)) return;
    this.samples.push({ t, all: this.power(this.all), bass: this.power(this.bass) });
    const keepFrom = this.pending ? this.pending.from - AROUND : t - AROUND - 4;
    while (this.samples.length && this.samples[0].t < keepFrom) this.samples.shift();
    if (this.pending && t >= this.pending.to + AROUND) this.save();
  }

  /** A mix has been scheduled: it starts at `from` and ends at `to` on the audio clock */
  start(meta: Meta, from: number, to: number): void {
    if (this.disposed) return;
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
    const entry: MixLogEntry = {
      ...mix.meta,
      at: new Date().toISOString(),
      start: AROUND,
      end: Math.round(AROUND + mix.to - mix.from),
      all: level('all'),
      bass: level('bass'),
    };
    try {
      localStorage.setItem(STORE, JSON.stringify([...readMixLog(), entry].slice(-KEEP)));
    } catch {
      return; // storage full or blocked: playing matters more than the notes
    }
    window.dispatchEvent(new Event(EVENT));
  }
}
