import { Music, Pause, Play, SkipBack } from 'lucide-react';
import { STAGE_LABELS, type SetStage, keyText } from '../audio/transitionEngine';
import { TECHNIQUES } from '../data/djCatalog';
import type { EngineSnapshot, Track, TransitionPlan } from '../types/dj';
import { formatTime, VERDICTS } from './common';
import { WaveformCanvas, WAVE_COLOURS } from './WaveformCanvas';

interface Props {
  snapshot: EngineSnapshot;
  track: Track | null;
  next: Track | null;
  plan: TransitionPlan | null;
  cues: { outSec: number; inSec: number } | null;
  stage: SetStage | undefined;
  positionSec: number;
  durationSec: number;
  incomingPositionSec: number;
  orderLabel: string;
  lengthLabel: string;
  styleLabel: string;
  onOrder: () => void;
  onStyle: () => void;
  onDecks: () => void;
  onAddSongs: () => void;
  onSeek: (sec: number) => void;
  onForward: () => void;
  onToggle: () => void;
  onPrevious: () => void;
  onMixNow: () => void;
}

const setting = 'min-h-[40px] rounded-2xl border border-white/[0.12] bg-[#171b24] px-1 py-1 disabled:opacity-40';

/** The main screen: a music player that shows where the next mix happens */
export function PlayerView(p: Props) {
  const { snapshot, track, next, plan, cues } = p;
  const verdict = plan ? VERDICTS[plan.check.verdict] : null;
  const transitionBusy = snapshot.isTransitioning || snapshot.isTransitionScheduled;

  if (!track) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
        <Music className="h-10 w-10 text-slate-500" />
        <p className="text-sm text-slate-300">No songs in this playlist yet.</p>
        <button type="button" onClick={p.onAddSongs} className="min-h-[52px] rounded-full bg-[#ff5a36] px-6 text-[15px] font-bold text-[#111318]">
          + Add songs
        </button>
      </div>
    );
  }

  const status = snapshot.isTransitioning
    ? `Mixing: ${snapshot.activeTransitionLabel ?? ''} · ${Math.round(snapshot.transitionProgress * 100)}%`
    : snapshot.isTransitionScheduled
    ? `Mix scheduled: ${snapshot.activeTransitionLabel ?? ''}`
    : plan
    ? `${snapshot.countdownSec !== null ? `Mix in ${formatTime(Math.ceil(snapshot.countdownSec))}` : `Mix at ${formatTime(plan.mixOutSec)}`} · ${TECHNIQUES[plan.technique].label}`
    : 'Add another song to mix into';

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
      <div className="flex items-center gap-3">
        <div className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl bg-[#1a202c]">
          {track.coverUrl ? (
            <img src={track.coverUrl} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#2a1b1b] to-[#0f172a]">
              <Music className="h-7 w-7 text-[#ff7a5c]" />
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase text-[#ff7a5c]">
            {snapshot.isPlaying ? 'Now playing' : 'Ready'}
            {p.stage ? ` · ${STAGE_LABELS[p.stage]}` : ''}
          </p>
          <h1 className="line-clamp-2 font-display text-lg font-bold leading-tight text-slate-100">{track.title}</h1>
          <p className="truncate text-[13px] text-slate-400">{track.artist}</p>
          <p className="font-mono text-xs tabular-nums text-slate-400">
            {Math.round(track.bpm)} BPM · key {keyText(track)}
          </p>
        </div>
      </div>

      <div className="space-y-1 rounded-2xl bg-[#171b24] p-2.5">
        <div className="flex items-baseline justify-between gap-2 text-xs">
          <span className="min-w-0 truncate font-bold text-slate-100">{status}</span>
          {verdict && !transitionBusy && <span className={`shrink-0 font-bold ${verdict.color}`}>{verdict.label}</span>}
        </div>
        <WaveformCanvas
          track={track}
          positionSec={p.positionSec}
          durationSec={p.durationSec}
          accentColor="#ff5a36"
          label="This song. Tap to jump to a point"
          onSeek={p.onSeek}
          height={32}
          cue={cues ? { sec: cues.outSec, label: `OUT ${formatTime(cues.outSec)}` } : undefined}
        />
        <div className="flex items-center justify-between font-mono text-[11px] tabular-nums text-slate-400">
          <span>{formatTime(p.positionSec)}</span>
          <button
            type="button"
            onClick={p.onForward}
            disabled={transitionBusy}
            className="h-8 rounded-full px-3 text-[13px] font-bold text-[#ff7a5c] disabled:opacity-40"
          >
            +10s
          </button>
          <span>{formatTime(p.durationSec)}</span>
        </div>
        {Boolean(track.barBass?.length) && (
          <p className="flex flex-wrap gap-x-3 text-[11px] text-slate-400">
            <span><b style={{ color: WAVE_COLOURS.bass }}>■</b> Bass</span>
            {track.voiceMapped && <span><b style={{ color: WAVE_COLOURS.singing }}>■</b> Singing</span>}
            <span><b style={{ color: WAVE_COLOURS.noBass }}>■</b> No bass</span>
          </p>
        )}
        {next && (
          <>
            <WaveformCanvas
              track={next}
              positionSec={p.incomingPositionSec}
              durationSec={next.duration}
              accentColor="#38bdf8"
              label="Next song"
              height={32}
              cue={cues ? { sec: cues.inSec, label: `IN ${formatTime(cues.inSec)}` } : undefined}
            />
            <div className="flex items-center justify-between gap-2">
              <p className="min-w-0 truncate text-[13px] text-slate-100">
                <b className="text-[#38bdf8]">NEXT</b> {next.title}
              </p>
              <button type="button" onClick={p.onDecks} disabled={!plan} className="shrink-0 pl-2 text-[13px] font-bold text-[#38bdf8]">
                Open decks ›
              </button>
            </div>
          </>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2">
        {[
          { name: 'Order', value: p.orderLabel, go: p.onOrder, off: false },
          { name: 'Song length', value: p.lengthLabel, go: p.onOrder, off: false },
          { name: 'Next mix', value: p.styleLabel, go: p.onStyle, off: !plan || transitionBusy },
        ].map((b) => (
          <button key={b.name} type="button" onClick={b.go} disabled={b.off} className={setting}>
            <span className="block text-[11px] text-slate-400">{b.name}</span>
            <span className="block truncate text-sm font-bold text-slate-100">{b.value}</span>
          </button>
        ))}
      </div>
      </div>

      <div className="flex shrink-0 items-center justify-between px-3">
        <button type="button" aria-label="Previous song" onClick={p.onPrevious} className="flex h-14 w-[92px] items-center justify-center rounded-full text-slate-100">
          <SkipBack className="h-6 w-6 fill-current" />
        </button>
        <button
          type="button"
          aria-label={snapshot.isPlaying ? 'Pause' : 'Play'}
          onClick={p.onToggle}
          disabled={snapshot.initializing}
          className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-[#ff5a36] text-[#111318] active:scale-[0.96] disabled:opacity-40"
        >
          {snapshot.isPlaying ? <Pause className="h-8 w-8 fill-current" /> : <Play className="h-8 w-8 translate-x-0.5 fill-current" />}
        </button>
        <button
          type="button"
          onClick={p.onMixNow}
          disabled={!plan || transitionBusy}
          className="h-14 w-[92px] rounded-full border border-[#38bdf8] text-sm font-bold text-[#38bdf8] disabled:opacity-40"
        >
          Mix now
        </button>
      </div>
    </div>
  );
}
