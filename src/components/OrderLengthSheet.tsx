import { ORDER_MODES, LENGTH_MODES } from '../data/djCatalog';
import type { Playlist } from '../types/dj';
import { Sheet } from './common';

interface Props {
  playlist: Playlist;
  onUpdate: (patch: Partial<Playlist>) => void;
  onClose: () => void;
}

const choice = (active: boolean) =>
  `rounded-2xl border-2 ${active ? 'border-[#38bdf8] bg-[#38bdf8]/15' : 'border-white/[0.08] bg-[#202532]'}`;

export function OrderLengthSheet({ playlist, onUpdate, onClose }: Props) {
  return (
    <Sheet title="Play order" onClose={onClose}>
      <div className="grid grid-cols-2 gap-2">
        {ORDER_MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            aria-pressed={playlist.orderMode === m.id}
            onClick={() => onUpdate({ orderMode: m.id })}
            className={`min-h-[76px] px-3 py-2 text-left ${choice(playlist.orderMode === m.id)}`}
          >
            <span className="block text-[15px] font-bold text-slate-100">{m.label}</span>
            <span className="block text-xs text-slate-400">{m.desc}</span>
          </button>
        ))}
      </div>
      <h3 className="pt-1 font-display text-xl font-bold text-slate-100">Song length</h3>
      <p className="text-[13px] text-slate-400">How long each song plays before the next mix. Times are rough.</p>
      <div className="grid grid-cols-5 gap-1.5">
        {LENGTH_MODES.map((lm) => (
          <button
            key={lm.id}
            type="button"
            aria-pressed={playlist.lengthMode === lm.id}
            onClick={() => onUpdate({ lengthMode: lm.id })}
            className={`min-h-[60px] px-0.5 ${choice(playlist.lengthMode === lm.id)}`}
          >
            <span className="block text-sm font-bold text-slate-100">{lm.label}</span>
            <span className="block text-[11px] text-slate-400">{lm.hint}</span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}
