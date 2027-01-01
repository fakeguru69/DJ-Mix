import type { Track } from '../types/dj';
import { scorePair } from './transitionEngine';

function sameRecording(a: Track, b: Track): boolean {
  return a.id === b.id || a.title.trim().toLowerCase() === b.title.trim().toLowerCase();
}

/** Select the next distinct, playable song without cycling through failed files. */
export function nextDifferent(
  queue: string[],
  map: Record<string, Track>,
  current: Track,
  played: ReadonlySet<string> = new Set(),
  unavailable: ReadonlySet<string> = new Set(),
): Track | null {
  if (queue.length <= 1) return null;
  const idx = queue.indexOf(current.id);
  const start = idx < 0 ? 0 : idx + 1;
  const positional = map[queue[start % queue.length]];
  const rest = queue
    .map((id) => map[id])
    .filter((track): track is Track =>
      Boolean(track) && !sameRecording(track, current) && !unavailable.has(track.id)
    );
  if (!rest.length) return null;

  // A song already heard waits until every other available song has had its turn.
  const fresh = rest.filter((track) => !played.has(track.id));
  const others = fresh.length ? fresh : rest;
  // Follow set order when that join can blend; otherwise take the closest tempo left.
  const positionalOk = positional && others.includes(positional) && scorePair(current, positional) >= 0;
  if (positionalOk) return positional;
  return others.slice().sort((a, b) => scorePair(current, b) - scorePair(current, a))[0];
}
