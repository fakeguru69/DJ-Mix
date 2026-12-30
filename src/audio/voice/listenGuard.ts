/**
 * Stops one heavy song from crashing the tab again and again. The song being listened to is noted
 * before the work starts; if the note is still there when the app next opens, the tab died on it.
 * First time: the song is listened to for singing only (the section model needs the most memory).
 * Second time: it is left alone. A normal close or reload removes the note.
 */
const KEY = 'cueflow_listen_guard';

interface Guard {
  now?: string;
  died: Record<string, number>;
}

const read = (): Guard => {
  try {
    const g = JSON.parse(localStorage.getItem(KEY) ?? '') as Guard;
    return { now: g.now, died: g.died ?? {} };
  } catch {
    return { died: {} };
  }
};
const write = (g: Guard) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(g));
  } catch {
    // no storage: the guard is only a safety net
  }
};

const start = read();
if (start.now) write({ died: { ...start.died, [start.now]: (start.died[start.now] ?? 0) + 1 } });
window.addEventListener('pagehide', () => write({ died: read().died }));

export const timesDied = (trackId: string): number => read().died[trackId] ?? 0;
export const startListening = (trackId: string): void => write({ ...read(), now: trackId });
export const stopListening = (): void => write({ died: read().died });
