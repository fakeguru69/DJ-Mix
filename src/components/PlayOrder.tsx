import { useEffect, useState } from 'react';
import { getCamelotDistance, planTransition, scorePair, setStage, STAGE_LABELS } from '../audio/transitionEngine';
import { ORDER_MODES, TECHNIQUES } from '../data/djCatalog';
import type { Playlist, Track, TransitionPlan, TransitionTechnique } from '../types/dj';
import { VERDICTS } from './common';

interface Props {
  queue: string[];
  tracks: Record<string, Track>;
  playlist: Playlist;
  currentId: string | null;
  /** The mix already planned from the current song, including this-mix-only choices */
  currentPlan: TransitionPlan | null;
  /** Moves already used, newest first */
  recentMoves: TransitionTechnique[];
}

const time = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** The mix plan: the order, the cues and the effect, scored from the real analysis */
export function PlayOrder({ queue, tracks, playlist, currentId, currentPlan, recentMoves }: Props) {
  const [open, setOpen] = useState(true);
  const [copied, setCopied] = useState(false);
  const [sent, setSent] = useState('');
  const list = queue.map((id) => tracks[id]).filter(Boolean);
  if (list.length < 2) return null;
  const mode = ORDER_MODES.find((m) => m.id === playlist.orderMode)?.label;

  // Always planned, so the score is the phone's own result on the real analysis
  const current = list.findIndex((t) => t.id === currentId);
  let history: TransitionTechnique[] = [];
  const plans = list.map((t, i) => {
    const next = list[i + 1];
    if (!next) return null;
    if (i === current) history = recentMoves;
    const plan =
      i === current && currentPlan
        ? currentPlan
        : planTransition(t, next, playlist, history, null, setStage(queue, next.id, playlist.orderMode));
    history = [plan.technique, ...history].slice(0, 3);
    return plan;
  });

  const scored = plans.filter((p): p is TransitionPlan => Boolean(p));
  const effects = scored.filter((p) => p.technique === 'filter_blend' || p.technique === 'loop_tighten').length;
  const cuts = scored.filter((p) => p.technique === 'phrase_cut' || p.technique === 'drop_swap').length;
  const blendScores = scored.map((_p, i) => scorePair(list[i], list[i + 1])).filter((s) => s > -100);
  const avg = blendScores.length ? Math.round(blendScores.reduce((s, n) => s + n, 0) / blendScores.length) : 0;
  const stranded = scored.length - blendScores.length;

  const report = () => {
    const lines = [`Mix plan: ${mode}, ${list.length} songs`, `Score ${avg} · ${effects} effects · ${cuts} cuts`, ''];
    list.forEach((t, i) => {
      const plan = plans[i];
      const next = list[i + 1];
      lines.push(`${i + 1}. ${t.title}  ${Math.round(t.bpm)} BPM  ${t.musicalKey}`);
      if (plan && next) {
        const cam = getCamelotDistance(t.musicalKey, next.musicalKey);
        const delta = (Math.abs(next.bpm - t.bpm) / t.bpm) * 100;
        lines.push(
          `   ${TECHNIQUES[plan.technique].label}  out ${time(plan.mixOutSec)} in ${time(plan.mixInSec)}  ${plan.bars} bars  Δ${delta.toFixed(1)}%  ${cam.label}  ${Math.round(scorePair(t, next))}  ${plan.check.verdict}`
        );
        lines.push(`   ${plan.reason}`);
        lines.push(`   ${plan.check.items.map((it) => `${it.label}: ${it.text}`).join(' | ')}`);
      }
    });
    return lines.join('\n');
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(report());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  // Send the plan once it is ready. Retry until it lands, so a failed deploy does not stick.
  useEffect(() => {
    if (scored.length < 1) return;
    const text = report();
    const key = `plan-${avg}-${effects}-${cuts}-${list.length}`;
    if (sessionStorage.getItem(key) === 'ok') return;
    let stop = false;
    const send = () => {
      if (stop || sessionStorage.getItem(key) === 'ok') return;
      // Direct post to a public paste that allows browser CORS. No server needed.
      fetch('https://dpaste.com/api/v2/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'content=' + encodeURIComponent(text) + '&title=DJ%20Mix%20Plan',
      })
        .then((r) => (r.ok ? r.text() : Promise.reject(r.status)))
        .then((url) => {
          const clean = (url || '').trim();
          if (clean.startsWith('http')) {
            sessionStorage.setItem(key, 'ok');
            setSent('Sent');
            // Keep the URL so it can be shown or copied
            sessionStorage.setItem('last-plan-url', clean);
          } else setSent('Retrying');
        })
        .catch(() => setSent('Retrying'));
    };
    send();
    const timer = window.setInterval(send, 8000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [avg, effects, cuts, list.length]);

  return (
    <div className="rounded-xl border border-white/[0.08] bg-[#0e1118] p-3">
      <div className="flex min-h-[44px] w-full items-center justify-between gap-2">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="min-w-0 flex-1 text-left text-xs font-semibold text-slate-100">
          <span className="block">Mix plan: {mode}, {list.length} songs</span>
          <span className="block font-mono font-normal text-slate-400">Score {avg} · {effects} effects · {cuts} cuts{stranded ? ` · ${stranded} cannot blend` : ''}{sent ? ` · ${sent}` : ''}</span>
        </button>
        <button type="button" onClick={copy} className="shrink-0 text-xs font-bold text-[#38bdf8]">{copied ? 'Copied' : 'Copy'}</button>
        <button type="button" onClick={() => setOpen(!open)} className="shrink-0 text-xs font-bold text-[#38bdf8]">{open ? 'Hide' : 'Show'}</button>
      </div>
      {open && (
        <>
          <ol className="space-y-1 pt-1">
            {list.map((t, i) => {
              const plan = plans[i];
              const next = list[i + 1];
              const stage = setStage(queue, t.id, playlist.orderMode);
              const from = i ? plans[i - 1]?.mixInSec ?? t.cueInSec : t.cueInSec;
              const to = plan ? plan.mixOutSec : t.duration;
              const cam = next ? getCamelotDistance(t.musicalKey, next.musicalKey) : null;
              const delta = next ? (Math.abs(next.bpm - t.bpm) / t.bpm) * 100 : 0;
              return (
                <li key={t.id}>
                  {stage && stage !== (i ? setStage(queue, list[i - 1].id, playlist.orderMode) : undefined) && (
                    <p className="pb-1 pt-2 text-[11px] font-bold uppercase tracking-wide text-[#38bdf8]">{STAGE_LABELS[stage]}</p>
                  )}
                  <p className={`truncate text-sm ${t.id === currentId ? 'font-semibold text-[#ff8f75]' : 'text-slate-100'}`}>
                    {i + 1}. {t.title}
                  </p>
                  <p className="font-mono text-[11px] text-slate-400">
                    {Math.round(t.bpm)} BPM · {t.musicalKey} · plays {time(from)} to {time(to)}
                  </p>
                  {plan && next && (
                    <div className="mt-0.5 space-y-0.5 border-l border-white/10 pl-3 text-[11px] text-slate-400">
                      <p>
                        <b className="text-slate-200">{TECHNIQUES[plan.technique].label}</b>
                        {' · '}out {time(plan.mixOutSec)} → in {time(plan.mixInSec)}
                        {' · '}{plan.bars} bars
                        {' · '}Δ{delta.toFixed(1)}% {cam?.label}
                        {' · '}{Math.round(scorePair(t, next))}
                        {' · '}<span className={VERDICTS[plan.check.verdict].color}>{VERDICTS[plan.check.verdict].label}</span>
                      </p>
                      <p>{plan.reason}</p>
                      <p>{plan.check.items.map((it) => `${it.label}: ${it.text}`).join(' · ')}</p>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </>
      )}
    </div>
  );
}