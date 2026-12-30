import React, { useRef, useState } from 'react';
import type { Track } from '../types/dj';
import { keyText } from '../audio/transitionEngine';

interface ScratchPlatterProps {
  track: Track | null;
  isPlaying: boolean;
  onStartScrub: () => void;
  onScrubMove: (velocity: number) => void;
  onEndScrub: () => void;
}

export const ScratchPlatter: React.FC<ScratchPlatterProps> = ({
  track,
  isPlaying,
  onStartScrub,
  onScrubMove,
  onEndScrub,
}) => {
  const [angle, setAngle] = useState(0);
  const [dragging, setDragging] = useState(false);
  const lastYRef = useRef<number | null>(null);
  const lastXRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    lastXRef.current = e.clientX;
    lastYRef.current = e.clientY;
    lastTimeRef.current = performance.now();
    onStartScrub();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || lastYRef.current === null || lastXRef.current === null) return;
    const now = performance.now();
    const dt = Math.max(8, now - lastTimeRef.current);
    const dy = lastYRef.current - e.clientY;
    const dx = e.clientX - lastXRef.current;
    const delta = Math.abs(dx) > Math.abs(dy) ? dx : dy;
    const velocity = (delta / dt) * 1.65;

    setAngle((prev) => prev + delta * 1.25);
    onScrubMove(velocity);

    lastXRef.current = e.clientX;
    lastYRef.current = e.clientY;
    lastTimeRef.current = now;
  };

  const handlePointerEnd = () => {
    if (!dragging) return;
    setDragging(false);
    lastXRef.current = null;
    lastYRef.current = null;
    onEndScrub();
  };

  return (
    <div className="flex items-center gap-4">
      <div
        role="application"
        aria-label="Interactive virtual scratch platter — drag to scratch"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        className={`relative h-28 w-28 sm:h-32 sm:w-32 shrink-0 touch-none select-none rounded-full border transition-transform duration-100 ${
          dragging
            ? 'scale-[0.98] border-[#ff5a36]/70 bg-[#181d27]'
            : 'border-white/12 bg-[#11151d]'
        } cursor-grab active:cursor-grabbing`}
        style={{
          backgroundImage:
            'repeating-radial-gradient(circle at center, rgba(255,255,255,0.03) 0px, rgba(255,255,255,0.03) 1px, transparent 1px, transparent 5px)',
        }}
      >
        <div
          className="absolute inset-0 rounded-full"
          style={{
            transform: `rotate(${angle}deg)`,
          }}
        >
          {/* Strobe rim & cue marker */}
          <div className="absolute left-1/2 top-1.5 h-3.5 w-1 -translate-x-1/2 rounded-full bg-[#ff5a36]" />
          <div className="absolute inset-6 rounded-full border border-white/10" />
          <div className="absolute inset-10 overflow-hidden rounded-full border border-white/15 bg-[#0b0d11] flex items-center justify-center">
            {track?.coverUrl ? (
              <img
                src={track.coverUrl}
                alt={track.title}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover opacity-90 pointer-events-none"
              />
            ) : (
              <span className="font-mono text-[10px] font-semibold text-slate-400">DJ</span>
            )}
          </div>
          <div className="absolute left-1/2 top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#e2e8f0] border border-[#0b0d11]" />
        </div>
      </div>

      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-sm font-semibold text-slate-100">Virtual Scratch Platter</p>
        <p className="text-xs leading-relaxed text-slate-400">
          {dragging
            ? 'Scratching active audio slice — lift thumb to snap back on beat.'
            : isPlaying
            ? 'Drag forward or back with your thumb to scratch live over the deck.'
            : 'Press Play, then drag the platter anytime for manual baby & tear scratches.'}
        </p>
        <p className="font-mono text-[11px] tabular-nums text-slate-500">
          {track ? `${Math.round(track.bpm)} BPM · ${keyText(track)}` : 'No song loaded'}
        </p>
      </div>
    </div>
  );
};
