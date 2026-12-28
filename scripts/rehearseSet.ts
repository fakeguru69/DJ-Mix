/**
 * Builds a vocal radio-edit library, plans the set, and rehearses every handoff.
 * Run: npx tsx scripts/rehearseSet.ts
 */
import { analyzeAudioBuffer } from '../src/audio/audioAnalyzer';
import { rehearseTransition } from '../src/audio/rehearse';
import { buildOrderedQueue, planTransition } from '../src/audio/transitionEngine';
import type { Playlist, Track } from '../src/types/dj';

const SR = 11025;
const BARS = 40;

const MINOR = ['5A', '12A', '7A', '2A', '9A', '4A', '11A', '6A', '1A', '8A', '3A', '10A'];
const MAJOR = ['8B', '3B', '10B', '5B', '12B', '7B', '2B', '9B', '4B', '11B', '6B', '1B'];

function rootHz(key: string): { hz: number; minor: boolean } {
  const minor = key.endsWith('A');
  const i = (minor ? MINOR : MAJOR).indexOf(key);
  const midi = 60 + (i < 0 ? 0 : i);
  return { hz: 440 * 2 ** ((midi - 69) / 12), minor };
}

/** A short vocal edit: kick on every beat, a bassline, and a hook from the first bar. */
function synth(bpm: number, key: string): Float32Array {
  const { hz, minor } = rootHz(key);
  const beat = 60 / bpm;
  const n = Math.floor(BARS * 4 * beat * SR);
  const data = new Float32Array(n);
  const scale = minor ? [0, 3, 7, 10] : [0, 4, 7, 11];
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const beatIdx = Math.floor(t / beat);
    const into = t - beatIdx * beat;
    const barBeat = beatIdx % 4;
    let s = 0;
    if (into < 0.12) {
      const env = Math.exp(-into * 28);
      s += Math.sin(2 * Math.PI * (barBeat === 0 ? 52 : 58) * into) * env * 0.9;
      if (into < 0.004) s += (Math.random() * 2 - 1) * (1 - into / 0.004) * 0.7;
    }
    if (barBeat === 0 || barBeat === 2) {
      const bassEnv = Math.exp(-into * 6);
      const bassHz = (hz / 4) * (barBeat === 0 ? 1 : 1.5);
      s += Math.sin(2 * Math.PI * bassHz * t) * bassEnv * 0.55;
      s += Math.sin(2 * Math.PI * bassHz * 2 * t) * bassEnv * 0.18;
    }
    const step = Math.floor(t / (beat / 2));
    const note = scale[step % scale.length];
    const f = hz * 2 ** (note / 12);
    const into8 = (t % (beat / 2)) / (beat / 2);
    const gate = into8 < 0.08 ? into8 / 0.08 : Math.max(0, 1 - (into8 - 0.08) / 0.7);
    s += Math.sin(2 * Math.PI * f * t) * gate * 0.32;
    s += Math.sin(2 * Math.PI * f * 2 * t) * gate * 0.16;
    s += Math.sin(2 * Math.PI * (f / 2) * t) * gate * 0.28;
    if (barBeat === 1 || barBeat === 3) {
      const hat = into < 0.03 ? 1 - into / 0.03 : 0;
      s += (Math.random() * 2 - 1) * hat * 0.08;
    }
    data[i] = Math.max(-1, Math.min(1, s));
  }
  return data;
}

function asBuffer(data: Float32Array) {
  return {
    duration: data.length / SR,
    sampleRate: SR,
    numberOfChannels: 1,
    length: data.length,
    getChannelData: () => data,
  } as unknown as AudioBuffer;
}

interface Song {
  title: string;
  bpm: number;
  key: string;
  audio: Float32Array;
  track: Track;
}

const LIBRARY: { title: string; bpm: number; key: string }[] = [
  { title: 'Vogue', bpm: 116, key: '3A' },
  { title: 'Gonna Make You Sweat', bpm: 115, key: '6B' },
  { title: 'Move This', bpm: 121, key: '7B' },
  { title: 'What Is Love', bpm: 124, key: '7B' },
  { title: 'Whoomp! There It Is', bpm: 129, key: '9A' },
  { title: 'Another Night', bpm: 126, key: '9B' },
  { title: 'U Can\'t Touch This', bpm: 133, key: '8A' },
  { title: 'Mortal Kombat', bpm: 134, key: '8A' },
  { title: 'Scatman', bpm: 136, key: '6B' },
  { title: 'Rhythm Of The Night', bpm: 128, key: '5B' },
  { title: 'Get Ready For This', bpm: 125, key: '12B' },
  { title: 'Show Me Love', bpm: 120, key: '8A' },
];

function playlist(ids: string[]): Playlist {
  return {
    id: 'sim',
    name: 'Sim',
    description: '',
    trackIds: ids,
    orderMode: 'arc',
    mixPersona: 'open_format',
    wildness: 'club',
    lengthMode: 'auto',
    mixBars: 'auto',
    fxLayers: { riserRoll: false, subBoom: false, reverseSwell: false },
    transitionOverrides: {},
    createdAt: 1,
  };
}

function load(spec: { title: string; bpm: number; key: string }, id: string): Song {
  const audio = synth(spec.bpm, spec.key);
  const a = analyzeAudioBuffer(asBuffer(audio));
  const track: Track = {
    id,
    title: spec.title,
    artist: 'sim',
    genre: 'Dance',
    source: 'local',
    duration: a.duration,
    bpm: a.bpm,
    musicalKey: spec.key,
    energyScore: a.energyScore,
    cueInSec: a.cueInSec,
    dropSec: a.dropSec,
    breakdownSec: a.breakdownSec,
    outroStartSec: a.outroStartSec,
    waveformPeaks: a.waveformPeaks,
    createdAt: 1,
    analysisVersion: a.analysisVersion,
    gridOffsetSec: a.gridOffsetSec,
    phraseBar: a.phraseBar,
    barEnergy: a.barEnergy,
    barBass: a.barBass,
    barVocal: a.barVocal,
    gainTrim: a.gainTrim,
    hasDrop: a.hasDrop,
  };
  const bpmErr = Math.abs(a.bpm - spec.bpm);
  if (bpmErr > 2) console.log(`  grid warning: ${spec.title} analysed at ${a.bpm.toFixed(1)} not ${spec.bpm}`);
  return { ...spec, audio, track };
}

function play(songs: Song[], order: string[], label: string): boolean {
  const map: Record<string, Track> = {};
  const audio: Record<string, Float32Array> = {};
  songs.forEach((s) => {
    map[s.track.id] = s.track;
    audio[s.track.id] = s.audio;
  });
  const pl = playlist(order);
  console.log(`\n${label}`);
  let ok = true;
  const seen = new Set<string>();
  for (let i = 0; i < order.length; i++) {
    const title = map[order[i]].title;
    if (seen.has(title)) {
      console.log(`  FAIL duplicate ${title}`);
      ok = false;
    }
    seen.add(title);
  }
  for (let i = 0; i < order.length - 1; i++) {
    const from = map[order[i]];
    const to = map[order[i + 1]];
    const plan = planTransition(from, to, pl, [], null, 'peak', false);
    const heard = rehearseTransition({
      out: audio[from.id],
      inn: audio[to.id],
      sampleRate: SR,
      outStart: plan.mixOutSec,
      inStart: plan.mixInSec,
      bars: plan.technique === 'phrase_cut' ? 1 : plan.bars,
      outBpm: from.bpm,
      syncRate: plan.syncRate || 1,
      technique: plan.technique === 'bass_swap' || plan.technique === 'filter_blend' || plan.technique === 'phrase_cut' ? plan.technique : 'phrase_cut',
      outLevel: from.gainTrim ?? 1,
      inLevel: to.gainTrim ?? 1,
    });
    const mark = heard.pass ? 'ok' : 'FAIL';
    if (!heard.pass) ok = false;
    console.log(
      `  ${mark}  ${from.title} ${Math.round(from.bpm)} ${from.musicalKey} -> ${to.title} ${Math.round(to.bpm)} ${to.musicalKey}  ${plan.technique} ${plan.bars}b @ ${plan.mixOutSec.toFixed(1)}s  leak ${heard.vocalLeak.toFixed(2)} chest ${heard.chestLeak.toFixed(2)} kicks ${heard.kickDouble.toFixed(2)} kickIn ${heard.kickLevel.toFixed(2)} hand ${heard.handoffGap.toFixed(2)} overlap ${Math.round(heard.vocalOverlapMs)}ms${heard.reasons.length ? '  ' + heard.reasons.join('; ') : ''}`
    );
  }
  return ok;
}

const songs = LIBRARY.map((spec, i) => load(spec, `s${i}`));
const dup: Song = { ...load(LIBRARY[4], 's-dup'), title: LIBRARY[4].title };
dup.track = { ...dup.track, id: 's-dup', title: LIBRARY[4].title };
const all = [...songs, dup];
const ids = all.map((s) => s.track.id);
const map = Object.fromEntries(all.map((s) => [s.track.id, s.track]));
const ordered = buildOrderedQueue(ids, map, 'arc');
const titles = ordered.map((id) => map[id].title);
console.log('Queue:', titles.join(' → '));
const dupes = titles.filter((t, i) => titles.indexOf(t) !== i);
if (dupes.length) console.log('DUPLICATES', dupes.join(', '));
else console.log('No duplicate titles');

const arcOk = play(all, ordered, 'DJ set order');
const heardOrder = songs.map((s) => s.track.id);
const fixedOk = play(songs, heardOrder, 'The order from the recording');
if (!arcOk || !fixedOk || dupes.length) {
  console.log('\nSET FAILS');
  process.exit(1);
}
console.log('\nSET PASSES');
