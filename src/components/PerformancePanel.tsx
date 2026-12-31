import React from 'react';
import {
  Disc3,
  Flame,
  Repeat,
  RotateCcw,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  VolumeX,
  Waves,
  Zap,
} from 'lucide-react';
import { QUICK_MIX_TRIGGERS, SCRATCH_PATTERNS } from '../data/djCatalog';
import type {
  EngineSnapshot,
  ScratchPattern,
  Track,
  TransitionTechnique,
} from '../types/dj';
import { ScratchPlatter } from './ScratchPlatter';

interface PerformancePanelProps {
  snapshot: EngineSnapshot;
  activeTrack: Track | null;
  scratchPattern: ScratchPattern;
  onScratchPatternChange: (p: ScratchPattern) => void;
  onMixNow: (tech: TransitionTechnique) => void;
  onLivePad: (pad: 'echo_freeze' | 'fakeout_cut' | 'slip_roll' | 'stab' | 'chopper' | 'vinyl_brake_hold') => void;
  onToggleLoop: (bars: number) => void;
  onSkipToDrop: () => void;
  onFilterChange: (val: number) => void;
  onCrossfaderChange: (val: number) => void;
  onDeckEqChange: (deck: 'A' | 'B', band: 'low' | 'mid' | 'high', db: number) => void;
  onChannelVolumeChange: (deck: 'A' | 'B', volume: number) => void;
  onStartScrub: () => void;
  onScrubMove: (v: number) => void;
  onEndScrub: () => void;
  compact?: boolean;
}

export const PerformancePanel: React.FC<PerformancePanelProps> = ({
  snapshot,
  activeTrack,
  scratchPattern,
  onScratchPatternChange,
  onMixNow,
  onLivePad,
  onToggleLoop,
  onSkipToDrop,
  onFilterChange,
  onCrossfaderChange,
  onDeckEqChange,
  onChannelVolumeChange,
  onStartScrub,
  onScrubMove,
  onEndScrub,
  compact = false,
}) => {
  const filterLabel =
    Math.abs(snapshot.filterValue) < 0.06
      ? 'Clean'
      : snapshot.filterValue < 0
      ? `Low-Pass ${Math.round(Math.abs(snapshot.filterValue) * 100)}%`
      : `High-Pass ${Math.round(snapshot.filterValue * 100)}%`;

  return (
    <div className={`space-y-5 rounded-2xl border border-white/[0.08] bg-[#131720] ${compact ? 'p-4' : 'p-5'}`}>
      {/* Layer 2: One-Touch Mix now with... */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-100">Mix now with</h3>
          <span className="text-xs text-slate-500">One tap transitions immediately</span>
        </div>
        <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1 sm:flex-wrap">
          {QUICK_MIX_TRIGGERS.map((item) => {
            const isCurrent = snapshot.isTransitioning && snapshot.activeTransition === item.technique;
            return (
              <button
                key={item.technique}
                type="button"
                disabled={snapshot.isTransitioning}
                onClick={() => onMixNow(item.technique)}
                className={`min-h-[44px] rounded-xl border px-3.5 text-xs font-semibold transition-all whitespace-nowrap shrink-0 active:scale-[0.97] disabled:opacity-50 ${
                  isCurrent
                    ? 'border-[#ff5a36] bg-[#ff5a36] text-white'
                    : 'border-white/[0.1] bg-[#1a202c] text-slate-100 hover:border-[#ff5a36]/70 hover:bg-[#ff5a36]/15'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Live 8 Performance FX & Scratch Pads */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-100">Live FX & Scratch Pads</h3>
          <span className="text-xs text-slate-500">Plays over the active beat</span>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <button
            type="button"
            onClick={() => onMixNow('scratch_cut')}
            disabled={snapshot.isTransitioning}
            className="flex min-h-[56px] flex-col items-start justify-center gap-1 rounded-xl border border-white/[0.1] bg-[#1a202c] px-3 py-2 text-left transition-transform active:scale-[0.97] hover:border-[#ff5a36]/60 disabled:opacity-50"
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
              <Scissors className="h-3.5 w-3.5 text-[#ff5a36]" />
              <span className="whitespace-nowrap">Scratch Drop</span>
            </div>
            <span className="text-[11px] text-slate-400 capitalize">{scratchPattern} cut</span>
          </button>

          <button
            type="button"
            onClick={() => onLivePad('fakeout_cut')}
            className={`flex min-h-[56px] flex-col items-start justify-center gap-1 rounded-xl border px-3 py-2 text-left transition-all active:scale-[0.97] ${
              snapshot.activePad === 'fakeout_cut'
                ? 'border-[#ff5a36] bg-[#ff5a36]/20'
                : 'border-white/[0.1] bg-[#1a202c] hover:border-[#ff5a36]/60'
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
              <VolumeX className="h-3.5 w-3.5 text-[#ff5a36]" />
              <span className="whitespace-nowrap">Fake-Out</span>
            </div>
            <span className="text-[11px] text-slate-400">Mute → sub slam</span>
          </button>

          <button
            type="button"
            onClick={() => onLivePad('slip_roll')}
            className={`flex min-h-[56px] flex-col items-start justify-center gap-1 rounded-xl border px-3 py-2 text-left transition-all active:scale-[0.97] ${
              snapshot.activePad === 'slip_roll'
                ? 'border-[#38bdf8] bg-[#38bdf8]/20'
                : 'border-white/[0.1] bg-[#1a202c] hover:border-[#38bdf8]/60'
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
              <Zap className="h-3.5 w-3.5 text-[#38bdf8]" />
              <span className="whitespace-nowrap">Slip Roll</span>
            </div>
            <span className="text-[11px] text-slate-400">1/4 → 1/16 stutter</span>
          </button>

          <button
            type="button"
            onClick={() => onLivePad('echo_freeze')}
            className={`flex min-h-[56px] flex-col items-start justify-center gap-1 rounded-xl border px-3 py-2 text-left transition-all active:scale-[0.97] ${
              snapshot.activePad === 'echo_freeze'
                ? 'border-[#38bdf8] bg-[#38bdf8]/20'
                : 'border-white/[0.1] bg-[#1a202c] hover:border-[#38bdf8]/60'
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
              <Waves className="h-3.5 w-3.5 text-[#38bdf8]" />
              <span className="whitespace-nowrap">Echo Freeze</span>
            </div>
            <span className="text-[11px] text-slate-400">3/4-beat wash</span>
          </button>

          <button
            type="button"
            onClick={() => onLivePad('stab')}
            className={`flex min-h-[56px] flex-col items-start justify-center gap-1 rounded-xl border px-3 py-2 text-left transition-all active:scale-[0.97] ${
              snapshot.activePad === 'stab'
                ? 'border-[#ff5a36] bg-[#ff5a36]/20'
                : 'border-white/[0.1] bg-[#1a202c] hover:border-[#ff5a36]/60'
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
              <Sparkles className="h-3.5 w-3.5 text-[#ff5a36]" />
              <span className="whitespace-nowrap">Stab Hit</span>
            </div>
            <span className="text-[11px] text-slate-400">Next drop tease</span>
          </button>

          <button
            type="button"
            onClick={() => onLivePad('chopper')}
            className={`flex min-h-[56px] flex-col items-start justify-center gap-1 rounded-xl border px-3 py-2 text-left transition-all active:scale-[0.97] ${
              snapshot.activePad === 'chopper'
                ? 'border-[#38bdf8] bg-[#38bdf8]/20'
                : 'border-white/[0.1] bg-[#1a202c] hover:border-[#38bdf8]/60'
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#38bdf8]" />
              <span className="whitespace-nowrap">Chopper Gate</span>
            </div>
            <span className="text-[11px] text-slate-400">
              {snapshot.activePad === 'chopper' ? 'Tap to release' : '1/16 trans gate'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onLivePad('vinyl_brake_hold')}
            className={`flex min-h-[56px] flex-col items-start justify-center gap-1 rounded-xl border px-3 py-2 text-left transition-all active:scale-[0.97] ${
              snapshot.activePad === 'vinyl_brake_hold'
                ? 'border-[#ff5a36] bg-[#ff5a36]/20'
                : 'border-white/[0.1] bg-[#1a202c] hover:border-[#ff5a36]/60'
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
              <RotateCcw className="h-3.5 w-3.5 text-[#ff5a36]" />
              <span className="whitespace-nowrap">Brake Dip</span>
            </div>
            <span className="text-[11px] text-slate-400">Pitch droop & catch</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleLoop(4)}
            className={`flex min-h-[56px] flex-col items-start justify-center gap-1 rounded-xl border px-3 py-2 text-left transition-all active:scale-[0.97] ${
              snapshot.activePad === 'loop-4'
                ? 'border-[#38bdf8] bg-[#38bdf8]/20'
                : 'border-white/[0.1] bg-[#1a202c] hover:border-[#38bdf8]/60'
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
              <Repeat className="h-3.5 w-3.5 text-[#38bdf8]" />
              <span className="whitespace-nowrap">Loop 4 Bars</span>
            </div>
            <span className="text-[11px] text-slate-400">
              {snapshot.activePad === 'loop-4' ? 'Active — tap off' : 'Hold current beat'}
            </span>
          </button>
        </div>

        <button
          type="button"
          onClick={onSkipToDrop}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-white/[0.1] bg-[#0e1118] px-4 text-xs font-semibold text-slate-200 transition-colors hover:border-[#ff5a36]/50 hover:text-white active:scale-[0.99]"
        >
          <Flame className="h-3.5 w-3.5 text-[#ff5a36]" />
          Jump Straight to Current Drop
        </button>
      </div>

      {/* Scratch Pattern Selector */}
      <div className="space-y-2">
        <span className="text-xs font-medium text-slate-400">Scratch Pattern Style</span>
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1">
          {SCRATCH_PATTERNS.map((sp) => {
            const active = scratchPattern === sp.id;
            return (
              <button
                key={sp.id}
                type="button"
                onClick={() => onScratchPatternChange(sp.id)}
                className={`min-h-[44px] rounded-xl border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-[#ff5a36] bg-[#ff5a36]/15 text-[#fed7cc]'
                    : 'border-white/[0.08] bg-[#0e1118] text-slate-400 hover:text-slate-100'
                }`}
              >
                {sp.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Tension Filter & Crossfader */}
      <div className="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-2">
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="tension-filter" className="font-medium text-slate-300">
              Tension Filter
            </label>
            <button
              type="button"
              onClick={() => onFilterChange(0)}
              className="font-mono text-[11px] tabular-nums text-slate-400 hover:text-white"
            >
              {filterLabel} · Reset
            </button>
          </div>
          <input
            id="tension-filter"
            type="range"
            min={-1}
            max={1}
            step={0.02}
            value={snapshot.filterValue}
            onChange={(e) => onFilterChange(parseFloat(e.target.value))}
            className="console-slider w-full h-9 touch-manipulation"
          />
          <div className="flex justify-between text-[11px] text-slate-500">
            <span>Muffle (LPF)</span>
            <span>Build (HPF)</span>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="deck-crossfader" className="font-medium text-slate-300">
              Deck Crossfader
            </label>
            <span className="font-mono text-[11px] tabular-nums text-slate-400">
              {snapshot.crossfader < -0.2
                ? 'Deck A'
                : snapshot.crossfader > 0.2
                ? 'Deck B'
                : 'Center'}
            </span>
          </div>
          <input
            id="deck-crossfader"
            type="range"
            min={-1}
            max={1}
            step={0.02}
            value={snapshot.crossfader}
            onChange={(e) => onCrossfaderChange(parseFloat(e.target.value))}
            className="console-slider w-full h-9 touch-manipulation"
          />
          <div className="flex justify-between text-[11px] text-slate-500">
            <span>A</span>
            <span>B</span>
          </div>
        </div>
      </div>

      {/* Independent per-deck mixer controls. Separate from transition EQ automation. */}
      <div className="space-y-2 border-t border-white/[0.08] pt-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-100">Channel Mixer</h3>
          <span className="text-[11px] text-slate-500">3-band EQ · volume</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {(['A', 'B'] as const).map((deckId) => {
            const deck = deckId === 'A' ? snapshot.deckA : snapshot.deckB;
            const bands = [
              { band: 'low' as const, label: 'LOW', value: deck.eqLowDb },
              { band: 'mid' as const, label: 'MID', value: deck.eqMidDb },
              { band: 'high' as const, label: 'HIGH', value: deck.eqHighDb },
            ];
            return (
              <div key={deckId} className="space-y-2 rounded-xl border border-white/[0.08] bg-[#0e1118] p-2.5">
                <div className="flex items-center justify-between text-xs">
                  <b className={deckId === 'A' ? 'text-[#ff7a5c]' : 'text-[#38bdf8]'}>DECK {deckId}</b>
                  <span className="text-slate-500">{deck.trackId ? 'Loaded' : 'Standby'}</span>
                </div>
                {bands.map(({ band, label, value }) => (
                  <div key={band} className="space-y-0.5">
                    <div className="flex justify-between text-[10px] text-slate-400">
                      <label htmlFor={`deck-${deckId}-eq-${band}`}>{label}</label>
                      <span className="font-mono tabular-nums">{value > 0 ? '+' : ''}{value.toFixed(1)} dB</span>
                    </div>
                    <input
                      id={`deck-${deckId}-eq-${band}`}
                      aria-label={`Deck ${deckId} ${label.toLowerCase()} EQ`}
                      type="range" min={-12} max={12} step={0.5} value={value}
                      onChange={(e) => onDeckEqChange(deckId, band, Number(e.target.value))}
                      className="console-slider h-7 w-full touch-manipulation"
                    />
                  </div>
                ))}
                <div className="space-y-0.5 border-t border-white/[0.08] pt-1.5">
                  <div className="flex justify-between text-[10px] text-slate-400">
                    <label htmlFor={`deck-${deckId}-volume`}>CHANNEL LEVEL</label>
                    <span className="font-mono tabular-nums">{Math.round(deck.channelVolume * 100)}%</span>
                  </div>
                  <input
                    id={`deck-${deckId}-volume`}
                    aria-label={`Deck ${deckId} channel volume`}
                    type="range" min={0} max={1} step={0.01} value={deck.channelVolume}
                    onChange={(e) => onChannelVolumeChange(deckId, Number(e.target.value))}
                    className="console-slider h-7 w-full touch-manipulation"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Virtual Scratch Platter */}
      <div className="border-t border-white/[0.08] pt-4">
        <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-slate-400">
          <Disc3 className="h-3.5 w-3.5" />
          <span>Manual Touch Scratch</span>
        </div>
        <ScratchPlatter
          track={activeTrack}
          isPlaying={snapshot.isPlaying}
          onStartScrub={onStartScrub}
          onScrubMove={onScrubMove}
          onEndScrub={onEndScrub}
        />
      </div>
    </div>
  );
};
