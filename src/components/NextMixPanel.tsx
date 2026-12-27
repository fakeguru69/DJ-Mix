import { useState } from 'react';
import { MIX_STYLES, PAUSE_MOVES, TECHNIQUES, TECHNIQUE_LIST } from '../data/djCatalog';
import type { MixBars, MixVerdict, NextMixPreset, Track, TransitionPlan, TransitionTechnique } from '../types/dj';

export const VERDICTS: Record<MixVerdict, { label: string; color: string }> = {
  works: { label: 'Works', color: 'text-emerald-300' },
  care: { label: 'Works, with care', color: 'text-amber-300' },
  risky: { label: 'Risky', color: 'text-red-300' },
};

interface Props {
  from: Track;
  plan: TransitionPlan;
  preset: NextMixPreset;
  onChange: (preset: NextMixPreset) => void;
  positionSec: number;
  disabled: boolean;
}

const chip = (active: boolean) =>
  `min-h-[44px] rounded-xl border px-3 text-xs font-medium disabled:opacity-40 ${
    active ? 'border-[#38bdf8]/60 bg-[#38bdf8]/20 text-[#e0f2fe]' : 'border-white/[0.1] text-slate-300'
  }`;

/** Choices that apply to the next mix only, and whether the planned mix will work */
export function NextMixPanel({ from, plan, preset, onChange, positionSec, disabled }: Props) {
  const [showMoves, setShowMoves] = useState(false);
  const picked = preset.techniques;
  const has = (moves: TransitionTechnique[]) => moves.every((m) => picked.includes(m));
  const toggle = (moves: TransitionTechnique[]) =>
    onChange({
      ...preset,
      techniques: has(moves) ? picked.filter((m) => !moves.includes(m)) : [...new Set([...picked, ...moves])],
    });
  // an earlier cue-out that has already gone by would start the mix at once
  const tooLate = plan.mixOutSec - 8 * (240 / from.bpm) < positionSec + 5;
  const moved = plan.cueShift.applied;
  const verdict = VERDICTS[plan.check.verdict];

  return (
    <div className="space-y-3 rounded-xl border border-white/[0.08] bg-[#0e1118] p-3">
      <p className="text-xs font-semibold text-slate-100">Next mix only</p>

      <div className="space-y-1.5">
        <p className="text-[11px] text-slate-400">Mix style (pick one or more; the app chooses the best)</p>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" disabled={disabled} onClick={() => onChange({ ...preset, techniques: [] })} className={chip(!picked.length)}>
            Auto
          </button>
          {MIX_STYLES.map((s) => (
            <button key={s.id} type="button" disabled={disabled} aria-pressed={has(s.moves)} onClick={() => toggle(s.moves)} className={chip(has(s.moves))}>
              {s.label}
            </button>
          ))}
          <button type="button" onClick={() => setShowMoves(!showMoves)} className="min-h-[44px] px-2 text-xs font-medium text-[#38bdf8]">
            {showMoves ? 'Hide single moves' : 'Pick single moves'}
          </button>
        </div>
        {showMoves && (
          <div className="flex flex-wrap gap-1.5">
            {TECHNIQUE_LIST.map((t) => (
              <button key={t.id} type="button" disabled={disabled} aria-pressed={picked.includes(t.id)} onClick={() => toggle([t.id])} className={chip(picked.includes(t.id))}>
                {t.label}
                {PAUSE_MOVES.includes(t.id) ? ' (pauses)' : ''}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <button type="button" disabled={disabled || tooLate || !plan.cueShift.canEarlier} onClick={() => onChange({ ...preset, cueShift: moved - 1 })} className={chip(false)}>
          Cue-out earlier
        </button>
        <button type="button" disabled={disabled || !plan.cueShift.canLater} onClick={() => onChange({ ...preset, cueShift: moved + 1 })} className={chip(false)}>
          Cue-out later
        </button>
        <select
          aria-label="Next mix length"
          value={preset.bars}
          disabled={disabled}
          onChange={(e) => onChange({ ...preset, bars: e.target.value === 'auto' ? 'auto' : (Number(e.target.value) as MixBars) })}
          className="col-span-2 min-h-[44px] w-full rounded-xl border border-white/[0.1] bg-[#0e1118] px-2 text-xs text-slate-100"
        >
          <option value="auto">Length: Auto</option>
          {[1, 2, 4, 8, 16, 32].map((b) => (
            <option key={b} value={b}>
              {b} {b === 1 ? 'bar' : 'bars'}
            </option>
          ))}
        </select>
      </div>
      {moved !== 0 && (
        <button type="button" disabled={disabled} onClick={() => onChange({ ...preset, cueShift: 0 })} className="min-h-[36px] text-xs font-medium text-[#38bdf8]">
          Cue-out moved {Math.abs(moved) * 8} bars {moved < 0 ? 'earlier' : 'later'}. Tap to reset.
        </button>
      )}

      <div className="space-y-1.5 border-t border-white/[0.08] pt-2.5">
        <p className="text-sm font-semibold text-slate-100">
          {TECHNIQUES[plan.technique].label}, {plan.bars} {plan.bars === 1 ? 'bar' : 'bars'}:{' '}
          <span className={verdict.color}>{verdict.label}</span>
        </p>
        <p className="text-[11px] text-slate-400">{plan.reason}.</p>
        <ul className="space-y-1">
          {plan.check.items.map((item) => (
            <li key={item.label} className="flex gap-2 text-[11px] text-slate-300">
              <span aria-hidden className={VERDICTS[item.level === 'good' ? 'works' : item.level === 'care' ? 'care' : 'risky'].color}>
                {item.level === 'good' ? '✓' : item.level === 'care' ? '!' : '✕'}
              </span>
              <span>
                <span className="font-semibold text-slate-200">{item.label}:</span> {item.text}
              </span>
            </li>
          ))}
        </ul>
        {plan.alternatives.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[11px] text-slate-400">Or use:</span>
            {plan.alternatives.map((a) => (
              <button key={a.technique} type="button" disabled={disabled} onClick={() => onChange({ ...preset, techniques: [a.technique] })} className={chip(false)}>
                {TECHNIQUES[a.technique].label} <span className={VERDICTS[a.verdict].color}>({VERDICTS[a.verdict].label})</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
