import React, { useEffect, useRef } from 'react';
import type { Track } from '../types/dj';

export const WAVE_COLOURS = { bass: '#ff4d4d', singing: '#34d399', noBass: '#60a5fa' };

/** What the app heard in the bar at this moment, as a colour. Null when the song has no per-bar measurements. */
function barColour(track: Track | null, sec: number): string | null {
  if (!track?.barBass?.length || !track.bpm) return null;
  const bar = Math.floor((sec - (track.gridOffsetSec ?? 0)) / (240 / track.bpm));
  const i = Math.max(0, Math.min(track.barBass.length - 1, bar));
  // green only once the voice model has listened: the first quick guess is too weak to show
  if (track.voiceMapped && (track.barVocal?.[i] ?? 0) > 0.34) return WAVE_COLOURS.singing;
  return track.barBass[i] >= 0.25 ? WAVE_COLOURS.bass : WAVE_COLOURS.noBass;
}

interface WaveformCanvasProps {
  track: Track | null;
  positionSec: number;
  durationSec: number;
  accentColor: string;
  label: string;
  onSeek?: (sec: number) => void;
  height?: number;
  compact?: boolean;
  /** A labelled cue point drawn on the waveform */
  cue?: { sec: number; label: string };
}

export const WaveformCanvas: React.FC<WaveformCanvasProps> = ({
  track,
  positionSec,
  durationSec,
  accentColor,
  label,
  onSeek,
  height = 68,
  compact = false,
  cue,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const render = () => {
      // the space inside the padding, so nothing at the right edge is cut off
      const box = getComputedStyle(container);
      const width = Math.max(120, Math.floor(container.clientWidth - parseFloat(box.paddingLeft) - parseFloat(box.paddingRight)));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const midY = height / 2;
      const totalDur = durationSec || track?.duration || 1;
      const progress = Math.min(1, Math.max(0, positionSec / totalDur));

      // Subtle outro / mix zone shading
      if (track && totalDur > 0) {
        const outroX = Math.max(0, Math.min(width, (track.outroStartSec / totalDur) * width));
        ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
        ctx.fillRect(outroX, 0, width - outroX, height);
      }

      // Build deterministic fallback waveform bars if track hasn't synthesized yet
      const peaks =
        track && track.waveformPeaks && track.waveformPeaks.length > 0
          ? track.waveformPeaks
          : Array.from({ length: 120 }, (_, i) => {
              const p = i / 120;
              const env = p < 0.12 ? 0.35 : p > 0.8 ? 0.38 : 0.72;
              return env * (0.45 + 0.55 * Math.abs(Math.sin(i * 0.42 + (track?.bpm ?? 120) * 0.1)));
            });

      const barGap = 1.5;
      const barCount = Math.min(peaks.length, Math.max(48, Math.floor(width / 3.5)));
      const barW = Math.max(1.5, (width - barGap * barCount) / barCount);

      for (let i = 0; i < barCount; i++) {
        const srcIdx = Math.floor((i / barCount) * peaks.length);
        const amp = Math.max(0.08, peaks[srcIdx] ?? 0.15);
        const barH = Math.max(3, amp * (height - 14));
        const x = i * (barW + barGap);
        const played = x / width <= progress;

        const colour = barColour(track, ((i + 0.5) / barCount) * totalDur);
        ctx.fillStyle = colour ?? (played ? accentColor : 'rgba(148, 163, 184, 0.28)');
        ctx.globalAlpha = colour && !played ? 0.6 : 1;
        ctx.beginPath();
        ctx.roundRect(x, midY - barH / 2, barW, barH, 1.5);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      // Drop marker tick. A hit in the first few seconds is the start of a radio edit, not a drop.
      if (track && totalDur > 0 && track.dropSec > totalDur * 0.15 && track.hasDrop !== false) {
        const dropX = Math.max(4, Math.min(width - 4, (track.dropSec / totalDur) * width));
        ctx.fillStyle = '#f8fafc';
        ctx.globalAlpha = 0.85;
        ctx.fillRect(dropX - 0.75, 4, 1.5, height - 8);
        ctx.beginPath();
        ctx.moveTo(dropX, 2);
        ctx.lineTo(dropX + 4.5, 7);
        ctx.lineTo(dropX, 12);
        ctx.lineTo(dropX - 4.5, 7);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      // Center hairline & playhead
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(0, midY - 0.5, width, 1);

      const headX = Math.max(1, Math.min(width - 2, progress * width));
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(headX - 1, 0, 2, height);

      if (cue && totalDur > 0) {
        const cueX = Math.max(1, Math.min(width - 2, (cue.sec / totalDur) * width));
        ctx.fillStyle = '#facc15';
        ctx.fillRect(cueX - 1, 0, 2, height);
        ctx.font = 'bold 11px sans-serif';
        const tag = ctx.measureText(cue.label).width + 8;
        const tagX = cueX + tag > width ? cueX - tag : cueX;
        ctx.fillRect(tagX, height - 15, tag, 15);
        ctx.fillStyle = '#0b0d11';
        ctx.fillText(cue.label, tagX + 4, height - 4);
      }
    };

    render();
    const ro = new ResizeObserver(render);
    ro.observe(container);
    return () => ro.disconnect();
  }, [track, positionSec, durationSec, accentColor, height, cue?.sec, cue?.label]);

  const handlePointer = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!onSeek || !containerRef.current || !track) return;
    const rect = containerRef.current.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const dur = durationSec || track.duration;
    onSeek(ratio * dur);
  };

  return (
    <div
      ref={containerRef}
      role={onSeek ? 'slider' : undefined}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.round(durationSec || track?.duration || 0)}
      aria-valuenow={Math.round(positionSec)}
      tabIndex={onSeek ? 0 : undefined}
      onClick={handlePointer}
      className={`relative w-full select-none overflow-hidden rounded-xl bg-[#0e1118] ${
        onSeek ? 'cursor-pointer touch-manipulation' : ''
      } ${compact ? 'px-1 py-1' : 'px-1.5 py-1.5'}`}
    >
      <canvas ref={canvasRef} className="block w-full" />
    </div>
  );
};
