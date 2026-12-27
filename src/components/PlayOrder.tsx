import { useState } from 'react';
import { planTransition, setStage, STAGE_LABELS } from '../audio/transitionEngine';
import { ORDER_MODES, TECHNIQUES } from '../data/djCatalog';
import type { Playlist, Track, TransitionPlan, TransitionTechnique } from '../types/dj';
import { VERDICTS } from './NextMixPanel';

interface Props {
  queue: string[];
  tracks: Record<string, Track>;
  playlist: Playlist;
  currentId: string | null;
  /** The mix already planned from the current song, including this-mix-only choices */
  currentPlan: TransitionPlan | null;
  /** Moves already used, newest first */
  recentMoves: TransitionTechnique[];
}

const time = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** The order the songs will play in, with the planned mix between each pair */
export function PlayOrder({ queue, tracks, playlist, currentId, currentPlan, recentMoves }: Props) {
  const [open, setOpen] = useState(false);
  const list = queue.map((id) => tracks[id]).filter(Boolean);
  if (list.length < 2) return null;
  const mode = ORDER_MODES.find((m) => m.id === playlist.orderMode)?.label;

  // Walk through the set in order, so each move is planned knowing the ones before it
  const current = list.findIndex((t) => t.id === currentId);
  let history: TransitionTechnique[] = [];
  const plans = open
    ? list.map((t, i) => {
        const next = list[i + 1];
        if (!next) return null;
        if (i === current) history = recentMoves;
        const plan =
          i === current && currentPlan
            ? currentPlan
            : planTransition(t, next, playlist, history, null, setStage(queue, next.id, playlist.orderMode));
        history = [plan.technique, ...history].slice(0, 3);
        return plan;
      })
    : [];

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
          {list.map((t, i) => {
            const plan = plans[i];
            const stage = setStage(queue, t.id, playlist.orderMode);
            // the part of the song that is heard: from where it comes in to where it leaves
            const from = i ? plans[i - 1]?.mixInSec ?? t.cueInSec : t.cueInSec;
            const to = plan ? plan.mixOutSec : t.duration;
            return (
              <li key={t.id}>
                {stage && stage !== (i ? setStage(queue, list[i - 1].id, playlist.orderMode) : undefined) && (
                  <p className="pb-1 pt-2 text-[11px] font-bold uppercase tracking-wide text-[#38bdf8]">{STAGE_LABELS[stage]}</p>
                )}
                <p className={`truncate text-sm ${t.id === currentId ? 'font-semibold text-[#ff8f75]' : 'text-slate-100'}`}>
                  {i + 1}. {t.title}
                </p>
                <p className="font-mono text-[11px] text-slate-400">
                  {Math.round(t.bpm)} BPM · {t.musicalKey} · plays {time(from)} to {time(to)}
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
