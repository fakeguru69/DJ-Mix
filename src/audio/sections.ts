/**
 * A map of each song's sections, in the DJ's words: intro, build, drop, breakdown, groove, outro.
 * Method: Vande Veire and De Bie (2018) mark sections as high or low energy and put their edges
 * on 8-bar lines. Built from the per-bar measurements the app already has.
 */
import type { Track } from '../types/dj';

export type SectionKind = 'intro' | 'build' | 'drop' | 'breakdown' | 'groove' | 'outro';

export interface Section {
  kind: SectionKind;
  startSec: number;
  endSec: number;
}

const BLOCK = 8;

export function sectionMap(track: Track): Section[] {
  const energy = track.barEnergy;
  const bass = track.barBass;
  if (!energy?.length || !bass?.length || !track.bpm) return [];
  const barSec = 240 / track.bpm;
  const offset = track.gridOffsetSec ?? 0;
  const phase = (track.phraseBar ?? 0) % BLOCK;
  const edges: number[] = [0];
  for (let b = phase || BLOCK; b < energy.length; b += BLOCK) edges.push(b);
  edges.push(energy.length);

  const mean = (v: number[], a: number, b: number) => v.slice(a, b).reduce((s, x) => s + x, 0) / Math.max(1, b - a);
  const usual = mean(energy, 0, energy.length);
  const blocks = edges.slice(0, -1).map((a, i) => {
    const b = edges[i + 1];
    const low = mean(bass, a, b) < 0.25;
    return { a, b, low, high: !low && mean(energy, a, b) >= usual };
  });

  const firstHigh = blocks.findIndex((x) => x.high);
  let lastHigh = -1;
  blocks.forEach((x, i) => x.high && (lastHigh = i));
  const kinds: SectionKind[] = blocks.map((x, i) => {
    if (x.high) return 'drop';
    if (firstHigh < 0) return x.low ? 'breakdown' : 'groove';
    if (i < firstHigh) return i === firstHigh - 1 && i > 0 ? 'build' : 'intro';
    if (i > lastHigh) return 'outro';
    if (blocks[i + 1]?.high) return 'build';
    return x.low ? 'breakdown' : 'groove';
  });

  const out: Section[] = [];
  blocks.forEach((x, i) => {
    const startSec = i === 0 ? 0 : offset + x.a * barSec;
    const endSec = Math.min(track.duration, offset + x.b * barSec);
    const last = out[out.length - 1];
    if (last && last.kind === kinds[i]) last.endSec = endSec;
    else out.push({ kind: kinds[i], startSec, endSec });
  });
  return out;
}

/** True when one section ends and another starts at this moment (within a bar) */
export function isSectionEdge(map: Section[], sec: number, barSec: number): boolean {
  return map.some((s, i) => i > 0 && Math.abs(s.startSec - sec) <= barSec * 0.6);
}

/** How many section edges fall strictly inside a stretch of a song */
export function edgesInside(map: Section[], fromSec: number, toSec: number, barSec: number): number {
  return map.filter((s, i) => i > 0 && s.startSec > fromSec + barSec * 0.6 && s.startSec < toSec - barSec * 0.6).length;
}

export function sectionAt(map: Section[], sec: number): SectionKind | null {
  return map.find((s) => sec >= s.startSec && sec < s.endSec)?.kind ?? null;
}
