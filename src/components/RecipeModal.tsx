import React, { useState } from 'react';
import { X } from 'lucide-react';
import { SCRATCH_PATTERNS, TECHNIQUE_LIST, TECHNIQUES } from '../data/djCatalog';
import type {
  EntryPoint,
  FxLayers,
  MixBars,
  ScratchPattern,
  Track,
  TransitionRecipe,
  TransitionTechnique,
} from '../types/dj';
import { keyText } from '../audio/transitionEngine';

interface RecipeModalProps {
  fromTrack: Track;
  toTrack: Track;
  existingRecipe: TransitionRecipe | null;
  defaultFx: FxLayers;
  onSave: (recipe: TransitionRecipe | null) => void;
  onClose: () => void;
}

const BAR_OPTIONS: MixBars[] = [1, 2, 4, 8, 16, 32];
const ENTRY_OPTIONS: { id: EntryPoint; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'intro', label: 'Intro' },
  { id: 'drop', label: 'Drop' },
];

export const RecipeModal: React.FC<RecipeModalProps> = ({
  fromTrack,
  toTrack,
  existingRecipe,
  defaultFx,
  onSave,
  onClose,
}) => {
  const [technique, setTechnique] = useState<TransitionTechnique>(
    existingRecipe?.technique ?? 'scratch_cut'
  );
  const [bars, setBars] = useState<MixBars>(
    existingRecipe?.bars ?? TECHNIQUES[existingRecipe?.technique ?? 'scratch_cut'].defaultBars
  );
  const [scratchPattern, setScratchPattern] = useState<ScratchPattern>(
    existingRecipe?.scratchPattern ?? 'chirp'
  );
  const [entryPoint, setEntryPoint] = useState<EntryPoint>(
    existingRecipe?.entryPoint === 'beat1' ? 'intro' : existingRecipe?.entryPoint ?? 'auto'
  );
  const [fx, setFx] = useState<FxLayers>(existingRecipe?.fx ?? { ...defaultFx });

  const meta = TECHNIQUES[technique];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[88vh] overflow-y-auto rounded-t-3xl border border-white/[0.12] bg-[#131720] pb-safe sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile grab handle */}
        <div className="mx-auto my-2.5 h-1.5 w-10 rounded-full bg-white/20 sm:hidden" />

        <div className="flex items-start justify-between gap-4 border-b border-white/[0.08] px-5 pb-3.5 pt-2 sm:pt-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-100">Custom Transition Recipe</h2>
            <p className="mt-0.5 truncate text-xs text-slate-400">
              {fromTrack.title} → {toTrack.title}
            </p>
            <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500">
              {Math.round(fromTrack.bpm)} BPM ({keyText(fromTrack)}) · {Math.round(toTrack.bpm)} BPM ({keyText(toTrack)})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close recipe editor"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-white/[0.06] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 p-5">
          {/* Technique Grid */}
          <div className="space-y-2">
            <span className="text-xs font-medium text-slate-400">Technique</span>
            <div className="grid grid-cols-2 gap-2">
              {TECHNIQUE_LIST.map((t) => {
                const active = technique === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setTechnique(t.id);
                      setBars(t.defaultBars);
                    }}
                    className={`min-h-[52px] rounded-xl border px-3 py-2 text-left transition-colors ${
                      active
                        ? 'border-[#ff5a36] bg-[#ff5a36]/15 text-slate-100'
                        : 'border-white/[0.08] bg-[#0e1118] text-slate-300 hover:border-white/20'
                    }`}
                  >
                    <p className="text-xs font-semibold">{t.label}</p>
                    <p className="text-[11px] text-slate-500">{t.category}</p>
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-slate-400">{meta.summary}</p>
          </div>

          {/* Scratch pattern when supported */}
          {meta.supportsScratch && (
            <div className="space-y-2">
              <span className="text-xs font-medium text-slate-400">Scratch Pattern</span>
              <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
                {SCRATCH_PATTERNS.map((sp) => (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() => setScratchPattern(sp.id)}
                    className={`min-h-[44px] rounded-xl border px-3.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                      scratchPattern === sp.id
                        ? 'border-[#ff5a36] bg-[#ff5a36]/15 text-[#fed7cc]'
                        : 'border-white/[0.08] bg-[#0e1118] text-slate-400'
                    }`}
                  >
                    {sp.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Bar Length & Entry Point */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <span className="text-xs font-medium text-slate-400">Duration (Bars)</span>
              <div className="grid grid-cols-6 gap-1 rounded-xl bg-[#0b0d11] p-1">
                {BAR_OPTIONS.map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setBars(b)}
                    className={`min-h-[40px] rounded-lg font-mono text-xs font-medium tabular-nums ${
                      bars === b
                        ? 'bg-[#1a202c] text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {b}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-medium text-slate-400">Incoming Entry</span>
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#0b0d11] p-1">
                {ENTRY_OPTIONS.map((eo) => (
                  <button
                    key={eo.id}
                    type="button"
                    onClick={() => setEntryPoint(eo.id)}
                    className={`min-h-[40px] rounded-lg px-1.5 text-xs font-medium whitespace-nowrap ${
                      entryPoint === eo.id
                        ? 'bg-[#1a202c] text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {eo.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* FX Layers */}
          <div className="space-y-2">
            <span className="text-xs font-medium text-slate-400">Drop FX Layers</span>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { key: 'riserRoll', label: 'Riser & Roll' },
                  { key: 'subBoom', label: 'Sub-Drop Boom' },
                  { key: 'reverseSwell', label: 'Reverse Swell' },
                ] as const
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setFx({ ...fx, [item.key]: !fx[item.key] })}
                  className={`min-h-[44px] rounded-xl border px-3 text-xs font-medium ${
                    fx[item.key]
                      ? 'border-[#38bdf8]/70 bg-[#38bdf8]/15 text-[#e0f2fe]'
                      : 'border-white/[0.08] bg-[#0e1118] text-slate-400'
                  }`}
                >
                  {fx[item.key] ? 'On · ' : 'Off · '}
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Sticky action bar */}
        <div className="sticky bottom-0 flex gap-2 border-t border-white/[0.08] bg-[#131720] px-5 py-3.5">
          {existingRecipe && (
            <button
              type="button"
              onClick={() => onSave(null)}
              className="min-h-[46px] rounded-xl border border-white/[0.12] px-4 text-xs font-semibold text-slate-300 hover:bg-white/[0.05] whitespace-nowrap"
            >
              Reset Auto
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              onSave({
                technique,
                bars,
                scratchPattern: meta.supportsScratch ? scratchPattern : undefined,
                entryPoint,
                fx,
              })
            }
            className="min-h-[46px] flex-1 rounded-xl bg-[#ff5a36] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#ff6d4c] active:scale-[0.99]"
          >
            Save Transition Recipe
          </button>
        </div>
      </div>
    </div>
  );
};
