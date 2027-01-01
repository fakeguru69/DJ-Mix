/**
 * THE ONLY FILE AN ENGINE'S AUTHOR SHOULD NEED TO EDIT.
 * The tests talk to the engine through these few functions. If your engine names things differently,
 * change the function here, not the tests. Throw `new CannotRun('why')` when your engine has no such
 * thing: the test is then reported as "cannot run", never as a fail.
 */
import { DjAudioEngine, type EngineCallbacks } from '../src/audio/djAudioEngine';

export class CannotRun extends Error {}
const need = <T>(value: T, what: string): NonNullable<T> => {
  if (value === undefined || value === null) throw new CannotRun(`the engine has no ${what}`);
  return value as NonNullable<T>;
};

/* Public methods the tests call directly: playTrack, executeTransition, mixNowWith, pause, togglePlay,
   seekActiveDeck, toggleLoop, triggerLiveFxPad, getSnapshot, dispose. */
export const adapter = {
  create: (callbacks: EngineCallbacks): any => new DjAudioEngine(callbacks),
  /** Builds the audio graph */
  open: (e: any) => need(e.ensureContext, 'ensureContext()').call(e),
  context: (e: any): AudioContext => need(e.ctx, 'ctx'),
  /** Puts an already decoded song where the engine looks for it */
  preload: (e: any, id: string, buffer: AudioBuffer) => need(e.bufferCache, 'bufferCache').set(id, buffer),
  activeDeck: (e: any): any => need(e.getActiveDeck, 'getActiveDeck()').call(e),
  decks: (e: any): [any, any] => [need(e.deckA, 'deckA'), need(e.deckB, 'deckB')],
  /** Where a playing song is connected into a deck (every node it must feed) */
  deckInputs: (deck: any): AudioNode[] => (deck.nodes.input ? [deck.nodes.input] : [need(deck.nodes.low, 'deck input'), need(deck.nodes.crossover, 'crossover input')]),
  /** One of the deck's controls. Values are what the control itself takes. */
  control: (deck: any, name: 'bass' | 'mid' | 'high' | 'filter'): any => need(deck.nodes[name], `${name} control`),
  /** Opens the echo (delay time in seconds, feedback 0..1) or the reverb for one deck */
  openEcho: (e: any, deck: any, delaySec: number, feedback: number) => {
    need(e.delayNode, 'echo delay').delayTime.value = delaySec;
    need(e.delayFeedback, 'echo feedback').gain.value = feedback;
    need(deck.nodes.delaySend, 'echo send').gain.value = 1;
  },
  openReverb: (e: any, deck: any) => { need(deck.nodes.reverbSend, 'reverb send').gain.value = 1; },
  /** Lets a test slow down or count song loading */
  wrapLoad: (e: any, wrap: (load: (t: any) => Promise<AudioBuffer | null>) => (t: any) => Promise<AudioBuffer | null>) => {
    const load = need(e.ensureBuffer, 'ensureBuffer()').bind(e);
    e.ensureBuffer = wrap(load);
    return () => { e.ensureBuffer = load; };
  },
  /** Makes the next attempt to start a song throw, once */
  failNextStart: (e: any) => {
    const start = need(e.startDeckPlayback, 'startDeckPlayback()').bind(e);
    let armed = true;
    e.startDeckPlayback = (...args: unknown[]) => { if (armed) { armed = false; throw new Error('simulated'); } return start(...args); };
  },
  /** True when the engine itself says a song is unreadable and should be passed over (optional) */
  saysUnreadable: (e: any, id: string): boolean => Boolean(e.isUnplayable?.(id)),
  isLooping: (deck: any): boolean => Boolean(deck.isLooping),
};
