import type { Track } from '../../types/dj';

/** A voice map has one character per this many seconds of a song: '1' where someone sings or raps */
export const VOICE_STEP = 0.5;
/** Raise to make every song be listened to again. 2 added section changes. */
export const VOICE_VERSION = 2;
/** Raise to make every song's beats and key be found again. Separate, so that singing is not listened to twice. */
export const BEAT_VERSION = 1;

/**
 * How far the analyser's bar lines are from the ones the beat model hears, in seconds.
 * 0 unless they disagree (by more than 0.04 s, or 0.1 s for the older, rougher bar lines of the
 * section model), with most bars agreeing on the correction.
 */
function gridError(track: Track, downbeats: number[]): number {
  const bar = 240 / track.bpm;
  const beat = bar / 4;
  const grid = track.gridOffsetSec ?? 0;
  const off = downbeats.map((d) => ((((d - grid) % bar) + bar) % bar));
  let best = 0;
  let agree = 0;
  for (const guess of off) {
    const close = off.filter((o) => Math.abs(((o - guess + bar * 1.5) % bar) - bar / 2) < beat / 4).length;
    if (close > agree) {
      agree = close;
      best = guess;
    }
  }
  if (off.length < 16 || agree < off.length * 0.7) return 0;
  const signed = best > bar / 2 ? best - bar : best;
  return Math.abs(signed) > (track.beatVersion ? 0.04 : 0.1) ? signed : 0;
}

/** Where a song has been listened to, its measured voice, sections and bar lines replace the analyser's guesses */
export function withVoice(track: Track): Track {
  // an older map is still better than the guess, until the song has been listened to again
  const map = track.voiceMap;
  if (!map || !track.barVocal?.length || !track.bpm) return track;
  const bar = 240 / track.bpm;
  const shift = gridError(track, track.downbeats ?? []);
  const grid = ((((track.gridOffsetSec ?? 0) + shift) % bar) + bar) % bar;
  const barVocal = track.barVocal.map((_, i) => {
    const part = map.slice(Math.max(0, Math.round((grid + i * bar) / VOICE_STEP)), Math.round((grid + (i + 1) * bar) / VOICE_STEP));
    return part ? Number(([...part].filter((c) => c === '1').length / part.length).toFixed(2)) : 0;
  });
  // the bar lines moved, so the bass and energy measured per bar move with them
  const moved = (grid - (track.gridOffsetSec ?? 0)) / bar;
  const realign = (values?: number[]) =>
    values?.map((_, i) => {
      const x = Math.max(0, Math.min(values.length - 1, i + moved));
      const lo = Math.floor(x);
      return Number((values[lo] + (values[Math.min(values.length - 1, lo + 1)] - values[lo]) * (x - lo)).toFixed(2));
    });
  return { ...track, gridOffsetSec: grid, barVocal, barBass: realign(track.barBass), barEnergy: realign(track.barEnergy), voiceMapped: true };
}
