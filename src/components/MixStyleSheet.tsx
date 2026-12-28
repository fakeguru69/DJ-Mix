import { useState } from 'react';
import { MIX_STYLES, PAUSE_MOVES, TECHNIQUES, TECHNIQUE_LIST } from '../data/djCatalog';
import type { NextMixPreset, TransitionPlan, TransitionTechnique } from '../types/dj';
import { Sheet, VERDICTS } from './common';

interface Props {
  toTitle: string;
  preset: NextMixPreset;
  onChange: (preset: NextMixPreset) => void;
  /** The mix the app would plan with these moves allowed; an empty list means Auto */
  planFor: (moves: TransitionTechnique[]) => TransitionPlan;
  disabled: boolean;
  onClose: () => void;
}

const HINTS: Record<string, string> = {
  blend: 'Bass swap if key and tempo agree',
  build: 'Only when the next song has a real drop',
  cut: 'Cut on the 1. Echo is second',
  tricks: 'Scratch, wash or a brake. These pause',
};

const card = (active: boolean) =>
  `rounded-2xl border-2 px-3 py-2.5 text-left disabled:opacity-40 ${
    active ? 'border-[#38bdf8] bg-[#38bdf8]/15' : 'border-white/[0.08] bg-[#202532]'
  }`;

function Outcome({ plan }: { plan: TransitionPlan }) {
  const verdict = VERDICTS[plan.check.verdict];
  return (
    <span className="mt-1 block text-xs text-slate-300">
      {TECHNIQUES[plan.technique].label} · <b className={verdict.color}>{verdict.label}</b>
      {PAUSE_MOVES.includes(plan.technique) && <span className="block text-amber-300">Has a pause</span>}
    </span>
  );
}

/** Mix style buttons for the next mix only; more than one can be on */
export function MixStyleSheet({ toTitle, preset, onChange, planFor, disabled, onClose }: Props) {
  const picked = preset.techniques;
  const [showMoves, setShowMoves] = useState(false);
  const has = (moves: TransitionTechnique[]) => moves.every((m) => picked.includes(m));
  const toggle = (moves: TransitionTechnique[]) =>
    onChange({
      ...preset,
      techniques: has(moves) ? picked.filter((m) => !moves.includes(m)) : [...new Set([...picked, ...moves])],
    });

  return (
    <Sheet title="Next mix" onClose={onClose}>
      <p className="text-[13px] text-slate-400">Into {toTitle}. This mix only, then back to Auto. Pick one or more styles.</p>
      <button type="button" disabled={disabled} aria-pressed={!picked.length} onClick={() => onChange({ ...preset, techniques: [] })} className={`w-full ${card(!picked.length)}`}>
        <span className="block text-base font-bold text-slate-100">Auto</span>
        <Outcome plan={planFor([])} />
      </button>
      <div className="grid grid-cols-2 gap-2">
        {MIX_STYLES.map((s) => (
          <button key={s.id} type="button" disabled={disabled} aria-pressed={has(s.moves)} onClick={() => toggle(s.moves)} className={card(has(s.moves))}>
            <span className="block text-[15px] font-bold text-slate-100">{s.label}</span>
            <span className="block text-xs text-slate-400">{HINTS[s.id]}</span>
            <Outcome plan={planFor(s.moves)} />
          </button>
        ))}
      </div>
      <button type="button" aria-expanded={showMoves} onClick={() => setShowMoves(!showMoves)} className="min-h-[44px] w-full text-sm font-bold text-[#38bdf8]">
        {showMoves ? 'Hide exact moves' : 'Choose an exact move'}
      </button>
      {showMoves && (
        <div className="flex flex-wrap gap-1.5">
          {TECHNIQUE_LIST.map((t) => (
            <button
              key={t.id}
              type="button"
              disabled={disabled}
              aria-pressed={picked.includes(t.id)}
              onClick={() => toggle([t.id])}
              className={`min-h-[44px] rounded-xl border px-3 text-xs font-medium disabled:opacity-40 ${
                picked.includes(t.id) ? 'border-[#38bdf8] bg-[#38bdf8]/20 text-[#e0f2fe]' : 'border-white/[0.12] text-slate-300'
              }`}
            >
              {t.label}
              {PAUSE_MOVES.includes(t.id) ? ' (pauses)' : ''}
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
}
