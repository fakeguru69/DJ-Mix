import type { MixCheck, MixCheckItem, Track } from '../types/dj';

/**
 * What makes a mix work, as checks a DJ would run: tempo, key, phrasing,
 * one vocal at a time, and whether the next song delivers the energy the move promises.
 */
export interface MixFacts {
  from: Track;
  to: Track;
  mixOutSec: number;
  mixInSec: number;
  isBlend: boolean;
  /** The move arrives on the next song's drop with a build or a gap before it */
  isDropMove: boolean;
  /** The move stops the old beat before the new one, so a tempo change can pass */
  resetsBeat: boolean;
  bars: number;
  hasDrop: boolean;
  /** The move pauses or slows the music on purpose */
  pauses: boolean;
  /** The next song starts on a very quiet bar with nothing covering it */
  quietStart: boolean;
  tempoPct: number;
  keyOk: boolean;
  keyLabel: string;
  vocalClashBars: number;
  outOnPhrase: boolean;
  inOnPhrase: boolean;
  /** Energy (0..1) just before the cue-out, and of the next song once it takes over */
  leaving: number;
  arriving: number;
}

export function assessMix(f: MixFacts): MixCheck {
  const items: MixCheckItem[] = [];
  const add = (label: string, level: MixCheckItem['level'], text: string) => items.push({ label, level, text });
  const tempos = `${Math.round(f.from.bpm)} to ${Math.round(f.to.bpm)} BPM`;

  if (f.isBlend) {
    if (f.tempoPct <= 4) add('Tempo', 'good', `${tempos}: beats can be matched`);
    else if (f.tempoPct <= 8) add('Tempo', 'care', `${tempos}: song 2 is sped up or slowed ${f.tempoPct.toFixed(0)}%, which you may hear`);
    else add('Tempo', 'bad', `${tempos}: too far apart to play together`);
  } else if (f.tempoPct <= 8) add('Tempo', 'good', `${tempos}: close enough for a clean change`);
  else if (f.resetsBeat) add('Tempo', 'good', `${tempos}: the old beat stops first, so the change can pass`);
  else add('Tempo', 'care', `${tempos}: a sudden speed change`);

  if (!f.isBlend) add('Key', 'good', 'The two songs do not play together');
  else if (f.keyOk) add('Key', 'good', `${f.keyLabel}: melodies agree`);
  else if (f.bars <= 4) add('Key', 'care', `${f.keyLabel}: keys clash, so the overlap is kept short`);
  else add('Key', 'bad', `${f.keyLabel}: keys clash over a long overlap`);

  if (f.outOnPhrase && f.inOnPhrase) add('Phrasing', 'good', 'Changes land where a musical section starts');
  else add('Phrasing', 'care', `${f.outOnPhrase ? 'Cue-in' : 'Cue-out'} is not at the start of a section`);

  if (f.isBlend) {
    add('Bass', 'good', 'Only one bass line plays at a time');
    if (f.vocalClashBars >= 2) add('Vocals', 'bad', `Both songs sing or lead together for ${f.vocalClashBars} bars`);
    else if (f.vocalClashBars === 1) add('Vocals', 'care', 'Vocals or lead melodies cross for 1 bar');
    else add('Vocals', 'good', 'No two vocals or lead melodies at once');
  }

  if (f.pauses) add('Flow', 'care', 'This move pauses or slows the music on purpose');
  else if (f.quietStart) add('Flow', 'bad', 'The next song starts very quietly, which sounds like a stop');
  else add('Flow', 'good', 'The music keeps going');

  if (f.isDropMove) {
    if (!f.hasDrop) add('Energy', 'care', 'The next song has no clear drop, so it arrives at its strongest part');
    else if (f.arriving >= f.leaving * 0.95) add('Energy', 'good', 'The next drop is strong enough to reward the build');
    else add('Energy', 'bad', 'The build promises more than the next song delivers');
  } else if (f.arriving < f.leaving * 0.6) add('Energy', 'bad', 'Energy collapses when the next song takes over');
  else if (f.arriving < f.leaving * 0.85) add('Energy', 'care', 'Energy falls noticeably');
  else add('Energy', 'good', 'Energy holds or lifts');

  const bad = items.filter((i) => i.level === 'bad').length;
  const care = items.filter((i) => i.level === 'care').length;
  return { verdict: bad ? 'risky' : care ? 'care' : 'works', items, penalty: bad * 10 + care * 2 };
}
