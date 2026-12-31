import type { MixCheck, MixCheckItem, Track } from '../types/dj';

function avgBars(track: Track, key: 'barEnergy' | 'barBass' | 'barVocal', from: number, to: number): number {
  const values = track[key];
  if (!values?.length || !track.bpm) return key === 'barEnergy' ? 0.45 : 0.4;
  const bar = 240 / track.bpm;
  const offset = track.gridOffsetSec ?? 0;
  const a = Math.max(0, Math.round((from - offset) / bar));
  const b = Math.min(values.length, Math.max(a + 1, Math.round((to - offset) / bar)));
  let sum = 0;
  for (let i = a; i < b; i++) sum += values[i] ?? 0;
  return b > a ? sum / (b - a) : 0;
}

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
  /** The incoming vocal is muted until the handoff, so source vocals do not stack */
  vocalHeld?: boolean;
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
    if (f.tempoPct <= 5) add('Tempo', 'good', `${tempos}: beats can be matched`);
    else if (f.tempoPct <= 8) add('Tempo', 'care', `${tempos}: song 2 is sped up or slowed ${f.tempoPct.toFixed(0)}%, which you may hear`);
    else add('Tempo', 'bad', `${tempos}: too far apart to play together`);
  } else if (f.tempoPct <= 8) add('Tempo', 'good', `${tempos}: close enough for a clean change`);
  else if (f.resetsBeat) add('Tempo', 'good', `${tempos}: the old beat stops first, so the change can pass`);
  else add('Tempo', 'care', `${tempos}: a sudden speed change`);

  if (!f.isBlend) add('Key', 'good', 'The two songs do not play together');
  else if (f.keyOk) add('Key', 'good', `${f.keyLabel}: melodies agree`);
  else if (f.keyLabel === 'Key not certain' && f.bars <= 8) add('Key', 'care', 'Key not certain: the two key checks disagree, so the next song’s mids start low and open gradually');
  else if (f.bars <= 8) add('Key', 'care', `${f.keyLabel}: keys are not perfect, so the next song’s mids start low and open gradually`);
  else add('Key', 'bad', `${f.keyLabel}: keys clash over a long overlap`);

  if (f.outOnPhrase && f.inOnPhrase) add('Phrasing', 'good', 'Changes land where a musical section starts');
  else add('Phrasing', 'care', `${f.outOnPhrase ? 'Cue-in' : 'Cue-out'} is not at the start of a section`);

  if (f.isBlend) {
    add('Bass', 'good', 'Only one bass line plays at a time');
    const bassLeft = avgBars(f.from, 'barBass', f.mixOutSec - (240 / f.from.bpm) * 4, f.mixOutSec);
    if (f.mixOutSec > f.from.duration * 0.8 || bassLeft < 0.28) {
      add('Groove', 'bad', 'The kick has already left. A blend needs a groove to swap from, not the fade-out');
    } else if (bassLeft < 0.38) add('Groove', 'care', 'The low end is thinning, so the bass swap has to be quick');
    else add('Groove', 'good', 'The outgoing kick is still playing');
    // One audible singer. The incoming vocal is removed until the handover, so a
    // tucked overlap is legal. Two full vocals, with nothing holding one back, is not.
    if (f.vocalClashBars >= 2 && !f.vocalHeld) add('Vocals', 'bad', 'Both songs are singing and neither is held back');
    else if (f.vocalClashBars >= 1) add('Vocals', 'care', 'Some singing overlaps: the next song’s middle range, where voices sit, is held low until the old song hands over');
    else add('Vocals', 'good', 'One singer. The other record is drums or hats');
  } else if (!f.resetsBeat) {
    const bassLeft = avgBars(f.from, 'barBass', f.mixOutSec - (240 / f.from.bpm) * 2, f.mixOutSec);
    const arrive = avgBars(f.to, 'barEnergy', f.mixInSec, f.mixInSec + 240 / f.to.bpm);
    if (f.mixOutSec > f.from.duration * 0.88 || bassLeft < 0.18) {
      add('Exit', 'bad', 'This cut is in the fade-out. The hit to leave on is already gone');
    } else if (arrive < 0.32) add('Entry', 'bad', 'The next song is still quiet on its first beat');
    else add('Exit', 'good', 'Leaving on a hit, into a section that is already moving');
  }

  if (f.pauses) add('Flow', 'care', 'This move pauses or slows the music on purpose');
  else if (f.quietStart) add('Flow', 'bad', 'The next song starts very quietly, which sounds like a stop');
  else add('Flow', 'good', 'The music keeps going');

  if (f.isDropMove) {
    const bar = 240 / f.to.bpm;
    const before = avgBars(f.to, 'barEnergy', f.to.dropSec - 8 * bar, f.to.dropSec);
    const after = avgBars(f.to, 'barEnergy', f.to.dropSec, f.to.dropSec + 8 * bar);
    const bassIn = avgBars(f.to, 'barBass', f.to.dropSec, f.to.dropSec + 4 * bar);
    const room = f.to.duration - f.to.dropSec;
    if (!f.hasDrop || f.to.dropSec > f.to.duration * 0.62 || room < 8 * bar * 3 || after < 0.48 || bassIn < 0.35 || after < before + 0.08) {
      add('Drop', 'bad', 'That moment is not a drop. The low end does not arrive, or the song is already ending');
    } else if (f.arriving >= f.leaving * 0.95) add('Energy', 'good', 'The next drop is strong enough to reward the build');
    else add('Energy', 'bad', 'The build promises more than the next song delivers');
  } else if (f.arriving < f.leaving * 0.6) add('Energy', 'bad', 'Energy collapses when the next song takes over');
  else if (f.arriving < f.leaving * 0.85) add('Energy', 'care', 'Energy falls noticeably');
  else add('Energy', 'good', 'Energy holds or lifts');

  const bad = items.filter((i) => i.level === 'bad').length;
  const care = items.filter((i) => i.level === 'care').length;
  return { verdict: bad ? 'risky' : care ? 'care' : 'works', items, penalty: bad * 10 + care * 2 };
}
