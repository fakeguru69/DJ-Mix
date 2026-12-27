import React from 'react';
import { MIX_PERSONAS, WILDNESS_LEVELS } from '../data/djCatalog';
import type { MixPersona, Playlist, WildnessLevel } from '../types/dj';

interface MixSettingsBarProps {
  playlist: Playlist;
  onUpdate: (patch: Partial<Playlist>) => void;
}

export const MixSettingsBar: React.FC<MixSettingsBarProps> = ({ playlist, onUpdate }) => {
  return (
    <div className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#131720] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">Mix settings</h3>
          <p className="text-xs text-slate-400">
            How bold the automatic mixes get, for this playlist.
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
