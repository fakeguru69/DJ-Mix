import type { Track } from '../../types/dj';

/** A voice map has one character per this many seconds of a song: '1' where someone sings or raps */
export const VOICE_STEP = 0.5;
/** Raise to make every song be listened to again */
export const VOICE_VERSION = 1;

/** Where a song has been listened to, its measured voice replaces the analyser's guess */
export function withVoice(track: Track): Track {
  const map = track.voiceVersion === VOICE_VERSION ? track.voiceMap : undefined;
  if (!map || !track.barVocal?.length || !track.bpm) return track;
  const bar = 240 / track.bpm;
  const grid = track.gridOffsetSec ?? 0;
  const barVocal = track.barVocal.map((_, i) => {
    const part = map.slice(Math.max(0, Math.round((grid + i * bar) / VOICE_STEP)), Math.round((grid + (i + 1) * bar) / VOICE_STEP));
    return part ? Number(([...part].filter((c) => c === '1').length / part.length).toFixed(2)) : 0;
  });
  return { ...track, barVocal, voiceMapped: true };
}
