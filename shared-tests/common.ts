import { analyzeAudioBuffer } from '../src/audio/audioAnalyzer';
import { planTransition } from '../src/audio/transitionEngine';
import type { Playlist, Track, TransitionTechnique } from '../src/types/dj';
import { LIBRARY, SR, synth } from './songs';

export interface Row { name: string; result: 'pass' | 'fail' | 'cannot run'; detail: string; limit?: string }

export interface Song { track: Track; pcm: Float32Array }
const made = new Map<string, Song>();
export function song(title: string): Song {
  let s = made.get(title);
  if (!s) {
    const spec = LIBRARY.find((x) => x.title === title)!;
    const pcm = synth(spec).mix;
    const b = new AudioBuffer({ length: pcm.length, sampleRate: SR });
    b.copyToChannel(pcm as Float32Array<ArrayBuffer>, 0);
    const track = { id: title, title, artist: 'test', genre: 'Dance', source: 'local', createdAt: 1, ...analyzeAudioBuffer(b), musicalKey: spec.key } as Track;
    made.set(title, (s = { track, pcm }));
  }
  return s;
}

export const playlist = { id: 't', name: 't', description: '', trackIds: [], orderMode: 'arc', mixPersona: 'adaptive', wildness: 'club', lengthMode: 'auto', mixBars: 'auto',
  fxLayers: { riserRoll: false, subBoom: false, reverseSwell: false }, transitionOverrides: {}, createdAt: 1 } as Playlist;

export const plan = (a: Track, b: Track, move: TransitionTechnique, bars: 'auto' | 2 = 'auto') =>
  planTransition(a, b, playlist, [], { techniques: [move], bars, cueShift: 0, inShift: 0 });

/** Builds the engine on an offline context, which renders sound to numbers faster than real time */
export function offline<T>(ctx: OfflineAudioContext, build: () => T): T {
  ctx.resume = async () => {};
  const w = window as unknown as { AudioContext: unknown };
  const real = w.AudioContext;
  w.AudioContext = function () { return ctx; };
  try { return build(); } finally { w.AudioContext = real; }
}
