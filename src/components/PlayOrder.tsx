import { useState } from 'react';
import { planTransition } from '../audio/transitionEngine';
import { ORDER_MODES, TECHNIQUES } from '../data/djCatalog';
import type { Playlist, Track, TransitionPlan } from '../types/dj';
import { VERDICTS } from './NextMixPanel';

interface Props {
  queue: string[];
  tracks: Record<string, Track>;
  playlist: Playlist;
  currentId: string | null;
  /** The mix already planned from the current song, including this-mix-only choices */
  currentPlan: TransitionPlan | null;
}

const time = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** The order the songs will play in, with the planned mix between each pair */
export function PlayOrder({ queue, tracks, playlist, currentId, currentPlan }: Props) {
  const [open, setOpen] = useState(false);
  const list = queue.map((id) => tracks[id]).filter(Boolean);
  if (list.length < 2) return null;
  const mode = ORDER_MODES.find((m) => m.id === playlist.orderMode)?.label;

  return (
    <div className="rounded-xl border border-white/[0.08] bg-[#0e1118] p-3">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-[44px] w-full items-center justify-between gap-2 text-left text-xs font-semibold text-slate-100">
        <span>
          Play order: {mode}, {list.length} songs
        </span>
        <span className="text-[#38bdf8]">{open ? 'Hide' : 'Show'}</span>
      </button>
      {open && (
        <ol className="space-y-1 pt-1">
          <li className="text-[11px] text-slate-400">Later moves can change so that the same move is not used back to back.</li>
          {list.map((t, i) => {
            const next = list[i + 1];
            const plan = !next ? null : t.id === currentId && currentPlan ? currentPlan : planTransition(t, next, playlist);
            return (
              <li key={t.id}>
                <p className={`truncate text-sm ${t.id === currentId ? 'font-semibold text-[#ff8f75]' : 'text-slate-100'}`}>
                  {i + 1}. {t.title}
                </p>
                <p className="font-mono text-[11px] text-slate-400">
                  {Math.round(t.bpm)} BPM · {t.musicalKey}
                </p>
                {plan && (
                  <p className="pl-3 text-[11px] text-slate-400">
                    ↓ {TECHNIQUES[plan.technique].label} at {time(plan.mixOutSec)}:{' '}
                    <span className={VERDICTS[plan.check.verdict].color}>{VERDICTS[plan.check.verdict].label}</span>
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
