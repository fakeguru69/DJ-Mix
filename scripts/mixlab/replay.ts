/**
 * Plans the set again from the measurements in the app's own report, so faults that only
 * real songs show (songs cut short, deep cue-ins, too many echo outs) are caught here.
 *   npx tsx scripts/mixlab/replay.ts [report file]
 */
import { readFileSync } from 'node:fs';
import { buildOrderedQueue, keyDistance, planTransition } from '../../src/audio/transitionEngine';
import type { Playlist, Track, TransitionTechnique } from '../../src/types/dj';

const text = readFileSync(process.argv[2] ?? 'reports/latest-plan.txt', 'utf8');
const names = new Map([...text.matchAll(/^(\d+)\. (.+?)  \d+ BPM/gm)].map((m) => [m[1], m[2]]));
const digits = (d: string) => [...d].map((c) => Number(c) / 9);
const tracks: Track[] = [...text.matchAll(/^(\d+)\. v\d+(?: voice=\w+)? bpm=(\S+) key=(\S+)(?: key2=\S+)? len=(\S+) grid=(\S+) phrase=(\d+) cue=(\S+) drop=(\S+) hasDrop=(\d) outro=(\S+) energy=(\S+)\n {3}E (\d+)\n {3}B (\d+)\n {3}V (\d+)(?:\n {3}S (.+))?/gm)].map((m) => ({
  id: m[1], title: names.get(m[1]) ?? m[1], artist: '', genre: '', source: 'local', createdAt: 1, waveformPeaks: [], breakdownSec: 0, voiceMapped: true, sections: m[15]?.split(' ').map(Number),
  bpm: +m[2], musicalKey: m[3], key2: m[0].match(/key2=(\d+[AB])/)?.[1], duration: +m[4], gridOffsetSec: +m[5], phraseBar: +m[6], cueInSec: +m[7], dropSec: +m[8],
  hasDrop: m[9] === '1', outroStartSec: +m[10], energyScore: +m[11], barEnergy: digits(m[12]), barBass: digits(m[13]), barVocal: digits(m[14]),
}));
const playlist = {
  id: 'r', name: 'r', description: '', trackIds: tracks.map((t) => t.id), orderMode: 'arc', mixPersona: 'adaptive', wildness: 'club',
  lengthMode: 'auto', mixBars: 'auto', fxLayers: { riserRoll: false, subBoom: false, reverseSwell: false }, transitionOverrides: {}, createdAt: 1,
} as Playlist;

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
// pass --reorder to let today's ordering choose the running order, instead of the report's
if (process.argv.includes('--reorder')) {
  const map = Object.fromEntries(tracks.map((t) => [t.id, t]));
  tracks.splice(0, tracks.length, ...buildOrderedQueue(tracks.map((t) => t.id), map, 'arc').map((id) => map[id]));
}
/** What a listener would call bad, counted */
const bad = { stretchOver6: 0, keyJumps: 0, cutOffSinger: 0, twoSingers: 0, shortSong: 0, shortBlend: 0 };
const sung = (t: Track, sec: number) => (t.barVocal?.[Math.max(0, Math.round((sec - (t.gridOffsetSec ?? 0)) / (240 / t.bpm)))] ?? 0) > 0.45;
let history: TransitionTechnique[] = [];
let entry = 0;
let total = 0;
const heard: number[] = [];
let echoes = 0;
for (let i = 0; i < tracks.length - 1; i++) {
  const a = tracks[i], b = tracks[i + 1];
  const p = planTransition(a, b, playlist, history, null, 'peak', false, entry);
  history = [p.technique, ...history].slice(0, 3);
  const before = JSON.stringify(bad);
  const blend = p.technique !== 'echo_out';
  const stay = p.mixOutSec + (blend ? (p.bars * 240) / a.bpm : 0) - entry;
  heard.push(stay);
  total += p.mixOutSec - entry;
  if (!blend) echoes++;
  if (Math.abs(b.bpm / a.bpm - 1) > 0.06) bad.stretchOver6++;
  const k = keyDistance(a, b);
  if (!k.unsure && !k.isSmooth && k.signedShift !== 2) bad.keyJumps++;
  const gone = p.mixOutSec + (blend ? (p.bars * 240) / a.bpm : 0);
  if (sung(a, gone - 240 / a.bpm) && sung(a, gone)) bad.cutOffSinger++;
  if (blend && Array.from({ length: p.bars }, (_, n) => sung(a, p.mixOutSec + (n * 240) / a.bpm) && sung(b, p.mixInSec + (n * 240) / b.bpm)).filter(Boolean).length >= 2) bad.twoSingers++;
  if (stay < 60) bad.shortSong++;
  if (blend && p.bars <= 4) bad.shortBlend++;
  const flags = Object.entries(bad).filter(([k, v]) => v > JSON.parse(before)[k]).map(([k]) => k).join(' ');
  console.log(`${String(i + 1).padStart(2)} ${a.title.slice(0, 34).padEnd(34)} in ${clock(entry)} out ${clock(p.mixOutSec)} heard ${String(Math.round(stay)).padStart(3)}s  ${p.technique.padEnd(12)} next in ${clock(p.mixInSec)}  ${flags}`);
  entry = p.mixInSec + (blend ? (p.bars * 240) / b.bpm : 0);
}
console.log(`echo outs ${echoes} of ${tracks.length - 1}; heard ${Math.round(Math.min(...heard))} to ${Math.round(Math.max(...heard))} s; set about ${Math.round(total / 60)} min`);
console.log('order:', tracks.map((t) => Math.round(t.bpm)).join(' '));
console.log('faults:', JSON.stringify(bad));
