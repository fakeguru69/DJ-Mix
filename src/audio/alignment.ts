/**
 * Fine beat alignment at the mix point: the software version of a DJ nudging
 * the platter. The whole-song tempo is only a first guess; here the drum hits
 * around the actual mix are measured and the grid is fitted to them.
 */

export interface LocalBeat {
  /** Add to a grid time to reach the real beat */
  offsetSec: number;
  /** Beat length measured in this part of the song */
  periodSec: number;
  /** False when there is no clear beat here (breakdown, ambient), so the song grid is kept */
  reliable: boolean;
}

const FRAME = 128;

export function fitLocalBeat(
  buffer: AudioBuffer,
  gridSec: number,
  nominalPeriodSec: number,
  beatsBefore = 8,
  beatsAfter = 32
): LocalBeat {
  const none = { offsetSec: 0, periodSec: nominalPeriodSec, reliable: false };
  const rate = buffer.sampleRate;
  const fps = rate / FRAME;
  const from = Math.max(0, gridSec - beatsBefore * nominalPeriodSec - nominalPeriodSec);
  const to = Math.min(buffer.duration, gridSec + beatsAfter * nominalPeriodSec + nominalPeriodSec);
  const first = Math.floor(from * rate);
  const frames = Math.floor((to * rate - first) / FRAME);
  if (frames < fps * nominalPeriodSec * 4) return none;

  // Kick envelope: sudden rises in the low end
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : ch0;
  const a = 1 - Math.exp((-2 * Math.PI * 150) / rate);
  let lp1 = 0;
  let lp2 = 0;
  const level = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    for (let i = first + f * FRAME, end = i + FRAME; i < end; i++) {
      lp1 += a * ((ch0[i] + ch1[i]) * 0.5 - lp1);
      lp2 += a * (lp1 - lp2);
      sum += lp2 * lp2;
    }
    level[f] = Math.sqrt(sum / FRAME);
  }
  const hits = new Float32Array(frames);
  let total = 0;
  for (let f = 4; f < frames; f++) {
    hits[f] = Math.max(0, level[f] - level[f - 4]);
    total += hits[f];
  }
  if (total <= 0) return none;

  const at = (t: number) => {
    const x = (t - first / rate) * fps;
    const i = Math.floor(x);
    if (i < 0 || i >= frames - 1) return 0;
    return hits[i] + (hits[i + 1] - hits[i]) * (x - i);
  };
  const score = (period: number, offset: number) => {
    let sum = 0;
    let n = 0;
    for (let k = -beatsBefore; k <= beatsAfter; k++) {
      const t = gridSec + offset + k * period;
      if (t < from || t > to) continue;
      sum += at(t);
      n++;
    }
    return n ? sum / n : 0;
  };

  let best = { s: -1, period: nominalPeriodSec, offset: 0 };
  const half = nominalPeriodSec * 0.5;
  for (let p = -0.012; p <= 0.0121; p += 0.0004) {
    const period = nominalPeriodSec * (1 + p);
    for (let offset = -half; offset < half; offset += 0.003) {
      // among equal fits, stay close to what the song analysis said
      const s = score(period, offset) * (1 - (0.08 * Math.abs(offset)) / half - Math.abs(p) * 2);
      if (s > best.s) best = { s, period, offset };
    }
  }
  const average = total / frames;
  const reliable = score(best.period, best.offset) > average * 3;
  return reliable ? { offsetSec: best.offset, periodSec: best.period, reliable } : none;
}
