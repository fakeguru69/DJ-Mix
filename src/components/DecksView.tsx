import type { DjAudioEngine } from '../audio/djAudioEngine';
import { TECHNIQUES } from '../data/djCatalog';
import type { MixBars, NextMixPreset, Track, TransitionPlan } from '../types/dj';
import { formatTime, VERDICTS } from './common';
import { MixView } from './MixView';
import { keyText } from '../audio/transitionEngine';

interface Props {
  engine: DjAudioEngine;
  from: Track;
  to: Track;
  plan: TransitionPlan;
  preset: NextMixPreset;
  onChange: (preset: NextMixPreset) => void;
  positionSec: number;
  disabled: boolean;
  onPickStyle: () => void;
  onJumpToMix: () => void;
  onMixNow: () => void;
  onClose: () => void;
}

const small = 'min-h-[44px] flex-1 rounded-xl border border-white/[0.12] text-xs font-semibold text-slate-100 disabled:opacity-35';

/** Both songs side by side at the mix, with the cue points and the checks */
export function DecksView({ engine, from, to, plan, preset, onChange, positionSec, disabled, onPickStyle, onJumpToMix, onMixNow, onClose }: Props) {
  const verdict = VERDICTS[plan.check.verdict];
  // an earlier cue-out that has already gone by would start the mix at once
  const tooLate = plan.mixOutSec - 8 * (240 / from.bpm) < positionSec + 5;
  const cue = (
    label: string,
    sec: number,
    state: TransitionPlan['cueShift'],
    key: 'cueShift' | 'inShift',
    earlierBlocked: boolean
  ) => (
    <div className="rounded-2xl bg-[#171b24] p-2.5 text-center">
      <p className="text-xs text-slate-400">
        {label} <b className="font-mono text-slate-100">{formatTime(sec)}</b>
      </p>
      <div className="mt-2 flex gap-1.5">
        <button type="button" aria-label={`${label} earlier`} disabled={disabled || earlierBlocked || !state.canEarlier} onClick={() => onChange({ ...preset, [key]: state.applied - 1 })} className={small}>
          Earlier
        </button>
        <button type="button" aria-label={`${label} later`} disabled={disabled || !state.canLater} onClick={() => onChange({ ...preset, [key]: state.applied + 1 })} className={small}>
          Later
        </button>
      </div>
    </div>
  );

  return (
    <div role="dialog" aria-modal="true" aria-label="Decks" className="fixed inset-0 z-50 bg-[#0b0d11]">
      <div className="mx-auto flex h-full max-w-md flex-col">
        <div className="flex items-center justify-between px-4 py-2">
          <h2 className="font-display text-xl font-bold text-slate-100">Decks</h2>
          <button type="button" onClick={onClose} className="min-h-[44px] rounded-full border border-white/[0.12] bg-[#171b24] px-4 text-[13px] font-semibold text-slate-100">
            Close
          </button>
        </div>
        <div className="flex-1 space-y-2.5 overflow-y-auto px-4 pb-3">
          <div className="space-y-0.5 text-sm">
            <p className="truncate text-slate-100">
              <b className="text-[#ff7a5c]">NOW</b> {from.title} <span className="text-xs text-slate-400">{Math.round(from.bpm)} BPM · {keyText(from)}</span>
            </p>
            <p className="truncate text-slate-100">
              <b className="text-[#38bdf8]">NEXT</b> {to.title} <span className="text-xs text-slate-400">{Math.round(to.bpm)} BPM · {keyText(to)}</span>
            </p>
          </div>
          <MixView engine={engine} from={from} to={to} plan={plan} />
          <button type="button" onClick={onPickStyle} disabled={disabled} className="flex min-h-[52px] w-full items-center justify-between gap-2 rounded-2xl border border-white/[0.12] bg-[#171b24] px-4 text-left text-sm text-slate-100 disabled:opacity-40">
            <span>
              <b>{TECHNIQUES[plan.technique].label}</b>, {plan.bars} {plan.bars === 1 ? 'bar' : 'bars'} · <b className={verdict.color}>{verdict.label}</b>
            </span>
            <b className="text-[#38bdf8]">Change</b>
          </button>
          <div className="grid grid-cols-2 gap-2">
            {cue('Cue-out', plan.mixOutSec, plan.cueShift, 'cueShift', tooLate)}
            {cue('Cue-in', plan.mixInSec, plan.inShift, 'inShift', false)}
          </div>
          <select
            aria-label="Next mix length"
            value={preset.bars}
            disabled={disabled}
            onChange={(e) => onChange({ ...preset, bars: e.target.value === 'auto' ? 'auto' : (Number(e.target.value) as MixBars) })}
            className="min-h-[44px] w-full rounded-xl border border-white/[0.12] bg-[#0e1118] px-3 text-sm text-slate-100"
          >
            <option value="auto">Mix length: Auto</option>
            {[1, 2, 4, 8, 16, 32].map((b) => (
              <option key={b} value={b}>
                Mix length: {b} {b === 1 ? 'bar' : 'bars'}
              </option>
            ))}
          </select>
          {(plan.cueShift.applied !== 0 || plan.inShift.applied !== 0) && (
            <button type="button" disabled={disabled} onClick={() => onChange({ ...preset, cueShift: 0, inShift: 0 })} className="min-h-[44px] w-full text-[13px] font-semibold text-[#38bdf8]">
              Cue points moved by hand. Tap to reset.
            </button>
          )}
          <div className="space-y-1.5 rounded-2xl bg-[#171b24] p-3">
            <p className="text-xs text-slate-300">{plan.reason}.</p>
            <ul className="space-y-1">
              {plan.check.items.map((item) => (
                <li key={item.label} className="flex gap-2 text-xs text-slate-300">
                  <span aria-hidden className={VERDICTS[item.level === 'good' ? 'works' : item.level === 'care' ? 'care' : 'risky'].color}>
                    {item.level === 'good' ? '✓' : item.level === 'care' ? '!' : '✕'}
                  </span>
                  <span>
                    <b className="text-slate-100">{item.label}:</b> {item.text}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 px-4 pb-4 pt-2 pb-safe">
          <button type="button" disabled={disabled} onClick={onJumpToMix} className="min-h-[52px] rounded-full border border-[#38bdf8] text-[15px] font-bold text-[#38bdf8] disabled:opacity-40">
            Jump to mix
          </button>
          <button type="button" disabled={disabled} onClick={onMixNow} className="min-h-[52px] rounded-full bg-[#ff5a36] text-[15px] font-bold text-[#111318] disabled:opacity-40">
            Mix now
          </button>
        </div>
      </div>
    </div>
  );
}
