import { useEffect, type ReactNode } from 'react';
import type { MixVerdict } from '../types/dj';

export const VERDICTS: Record<MixVerdict, { label: string; color: string }> = {
  works: { label: 'Works', color: 'text-emerald-300' },
  care: { label: 'Works, with care', color: 'text-amber-300' },
  risky: { label: 'Risky', color: 'text-red-300' },
};

export function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** A panel that slides up over the screen; tapping outside or Done closes it */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[60] flex flex-col justify-end bg-black/70" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="mx-auto flex max-h-[92dvh] w-full max-w-md flex-col rounded-t-3xl bg-[#171b24] pb-safe"
      >
        <div className="space-y-3 overflow-y-auto px-4 pb-3 pt-4">
          <h2 className="font-display text-xl font-bold text-slate-100">{title}</h2>
          {children}
        </div>
        <div className="px-4 pb-4">
          <button type="button" onClick={onClose} className="min-h-[52px] w-full rounded-full bg-[#ff5a36] text-[15px] font-bold text-[#111318]">
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
