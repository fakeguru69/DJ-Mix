import React from 'react';
import { MIX_PERSONAS, ORDER_MODES, WILDNESS_LEVELS } from '../data/djCatalog';
import type { LengthMode, MixPersona, OrderMode, Playlist, WildnessLevel } from '../types/dj';

interface MixSettingsBarProps {
  playlist: Playlist;
  onUpdate: (patch: Partial<Playlist>) => void;
}

const LENGTH_MODES: { id: LengthMode; label: string }[] = [
  { id: 'quick', label: 'Short' },
  { id: 'radio', label: 'Medium' },
  { id: 'full', label: 'Full' },
];

export const MixSettingsBar: React.FC<MixSettingsBarProps> = ({ playlist, onUpdate }) => {
  return (
    <div className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#131720] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">Auto-DJ Direction</h3>
          <p className="text-xs text-slate-400">
            Mix style, song order, and how bold the automatic mixes get.
          </p>
        </div>
      </div>

      {/* Wildness Dial */}
      <div className="space-y-1.5">
        <span className="text-xs font-medium text-slate-400">Creativity / Wildness</span>
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#0b0d11] p-1">
          {WILDNESS_LEVELS.map((lvl) => {
            const active = playlist.wildness === lvl.id;
            return (
              <button
                key={lvl.id}
                type="button"
                onClick={() => onUpdate({ wildness: lvl.id as WildnessLevel })}
                className={`min-h-[44px] rounded-lg px-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#ff5a36] text-white'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]'
                }`}
              >
                {lvl.label}
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-slate-500">
          {WILDNESS_LEVELS.find((w) => w.id === playlist.wildness)?.desc}
        </p>
      </div>

      {/* Mix Persona horizontal scroll strip on mobile, wrap on desktop */}
      <div className="space-y-1.5">
        <span className="text-xs font-medium text-slate-400">Mix Style Persona</span>
        <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1 lg:flex-wrap">
          {MIX_PERSONAS.map((p) => {
            const active = playlist.mixPersona === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onUpdate({ mixPersona: p.id as MixPersona })}
                className={`min-h-[44px] rounded-xl border px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-[#38bdf8]/70 bg-[#38bdf8]/15 text-[#e0f2fe]'
                    : 'border-white/[0.08] bg-[#0e1118] text-slate-300 hover:border-white/20'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Song order and play length */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="order-mode" className="text-xs font-medium text-slate-400">
            Playlist Order
          </label>
          <select
            id="order-mode"
            value={playlist.orderMode}
            onChange={(e) => onUpdate({ orderMode: e.target.value as OrderMode })}
            className="min-h-[44px] w-full rounded-xl border border-white/[0.1] bg-[#0e1118] px-3 text-sm text-slate-100 focus:border-[#ff5a36] focus:outline-none"
          >
            {ORDER_MODES.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} — {m.desc}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <span className="text-xs font-medium text-slate-400">Cue-out point (how long each song plays)</span>
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#0b0d11] p-1">
            {LENGTH_MODES.map((lm) => {
              const active = playlist.lengthMode === lm.id;
              return (
                <button
                  key={lm.id}
                  type="button"
                  onClick={() => onUpdate({ lengthMode: lm.id })}
                  className={`min-h-[40px] rounded-lg px-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#1a202c] text-slate-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {lm.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        <span className="text-xs font-medium text-slate-400">Blend Length (bars of 4 beats)</span>
        <div className="grid grid-cols-5 gap-1 rounded-xl bg-[#0b0d11] p-1">
          {(['auto', 4, 8, 16, 32] as const).map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => onUpdate({ mixBars: b })}
              className={`min-h-[40px] rounded-lg text-xs font-medium ${
                (playlist.mixBars ?? 'auto') === b ? 'bg-[#1a202c] text-slate-100' : 'text-slate-400'
              }`}
            >
              {b === 'auto' ? 'Auto' : b}
            </button>
          ))}
        </div>
      </div>

      {/* Studio Drop FX Layers */}
      <div className="space-y-1.5">
        <span className="text-xs font-medium text-slate-400">Drop FX Layers</span>
        <div className="flex flex-wrap gap-2">
          {(
            [
              { key: 'riserRoll', label: 'Riser & Snare Roll' },
              { key: 'subBoom', label: 'Sub-Drop Boom' },
              { key: 'reverseSwell', label: 'Reverse Swell' },
            ] as const
          ).map((fx) => {
            const on = playlist.fxLayers[fx.key];
            return (
              <button
                key={fx.key}
                type="button"
                onClick={() =>
                  onUpdate({
                    fxLayers: { ...playlist.fxLayers, [fx.key]: !on },
                  })
                }
                className={`min-h-[44px] rounded-xl border px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  on
                    ? 'border-[#ff5a36]/60 bg-[#ff5a36]/15 text-[#fed7cc]'
                    : 'border-white/[0.08] bg-[#0e1118] text-slate-400 hover:text-slate-200'
                }`}
              >
                {on ? 'On · ' : 'Off · '}
                {fx.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
