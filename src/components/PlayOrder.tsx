import { memo, useEffect, useState } from 'react';
import { ANALYSIS_VERSION } from '../audio/audioAnalyzer';
import { onMixLogged, readMixLog } from '../audio/mixRecorder';
import { pairKey, planTransition, setStage, shownScore, STAGE_LABELS, keyText } from '../audio/transitionEngine';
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

/**
 * The mix plan: the order, the cues and the effect, scored from the real analysis.
 * It also sends the report, so it stays mounted (hidden) on every tab. memo keeps it
 * from re-planning the whole playlist each time the playback position moves.
 */
export const PlayOrder = memo(function PlayOrder({ queue, tracks, playlist, currentId, currentPlan, recentMoves }: Props) {
  const [open, setOpen] = useState(true);
  const [copied, setCopied] = useState(false);
  const [sent, setSent] = useState('');
  const [token, setToken] = useState(() => localStorage.getItem('gh-report-token') || '');
  const [tokenSaved, setTokenSaved] = useState(false);
  const list = queue.map((id) => tracks[id]).filter(Boolean);
  const [mixLog, setMixLog] = useState(readMixLog);
  useEffect(() => onMixLogged(() => setMixLog(readMixLog())), []);
  const mode = ORDER_MODES.find((m) => m.id === playlist.orderMode)?.label;

  // Always planned, so the score is the phone's own result on the real analysis
  const current = list.findIndex((t) => t.id === currentId);
  let history: TransitionTechnique[] = [];
  let entry: number | undefined;
  const plans = list.map((t, i) => {
    const next = list[i + 1];
    if (!next) return null;
    if (i === current) history = recentMoves;
    const plan =
      i === current && currentPlan?.toTrackId === next.id
        ? currentPlan
        : planTransition(t, next, playlist, history, null, setStage(queue, next.id, playlist.orderMode), false, entry);
    history = [plan.technique, ...history].slice(0, 3);
    // the next song has taken over by the end of the mix: its own exit is counted from there
    entry = plan.mixInSec + (plan.technique === 'echo_out' ? 0 : (plan.bars * 240) / next.bpm);
    return plan;
  });

  const scored = plans.filter((p): p is TransitionPlan => Boolean(p));
  const effects = scored.filter((p) => p.technique !== 'bass_swap' && p.technique !== 'echo_out' && p.technique !== 'phrase_cut').length;
  const echoes = scored.filter((p) => p.technique === 'echo_out').length;
  const cuts = scored.filter((p) => p.technique === 'phrase_cut').length;
  const blendScores = scored.map((_p, i) => shownScore(list[i], list[i + 1])).filter((s): s is number => s !== null);
  const avg = blendScores.length ? Math.round(blendScores.reduce((s, n) => s + n, 0) / blendScores.length) : 0;
  const stranded = scored.length - blendScores.length;

  const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const summary = `Score ${avg} · ${count(effects, 'effect')} · ${count(echoes, 'echo out')} · ${count(cuts, 'cut')}${stranded ? ` · ${stranded} cannot blend` : ''}`;
  const scoreText = (a: Track, b: Track) => shownScore(a, b) ?? 'cannot blend';

  const report = () => {
    const lines = [`Mix plan: ${mode}, ${list.length} songs`, summary, ''];
    list.forEach((t, i) => {
      const plan = plans[i];
      const next = list[i + 1];
      lines.push(`${i + 1}. ${t.title}  ${Math.round(t.bpm)} BPM  ${keyText(t)}`);
      if (plan && next) {
        const cam = pairKey(t, next);
        const delta = (Math.abs(next.bpm - t.bpm) / t.bpm) * 100;
        lines.push(
          `   ${TECHNIQUES[plan.technique].label}  out ${time(plan.mixOutSec)} in ${time(plan.mixInSec)}  ${plan.bars} bars  Δ${delta.toFixed(1)}%  ${cam.label}  ${scoreText(t, next)}  ${plan.check.verdict}`
        );
        lines.push(`   ${plan.reason}`);
        lines.push(`   ${plan.check.items.map((it) => `${it.label}: ${it.text}`).join(' | ')}`);
      }
    });
    // what the app measured in each song, so a plan can be replayed and checked away from the phone
    lines.push('', `Song measurements (analysis ${ANALYSIS_VERSION}); one digit 0-9 per bar`);
    const digits = (v?: number[]) => (v ?? []).map((x) => Math.round(Math.min(1, Math.max(0, x)) * 9)).join('');
    list.forEach((t, i) => {
      lines.push(
        `${i + 1}. v${t.analysisVersion ?? '-'} voice=${t.voiceMapped ? 'heard' : 'guess'} bpm=${t.bpm} key=${t.musicalKey} key2=${t.key2 ?? '-'} len=${t.duration.toFixed(2)} grid=${(t.gridOffsetSec ?? 0).toFixed(3)} phrase=${t.phraseBar ?? 0} cue=${t.cueInSec.toFixed(2)} drop=${t.dropSec.toFixed(2)} hasDrop=${t.hasDrop !== false ? 1 : 0} outro=${t.outroStartSec.toFixed(2)} energy=${t.energyScore.toFixed(2)}`
      );
      lines.push(`   E ${digits(t.barEnergy)}`, `   B ${digits(t.barBass)}`, `   V ${digits(t.barVocal)}`);
      if (t.sections?.length) lines.push(`   S ${t.sections.map((x) => x.toFixed(1)).join(' ')}`);
      if (t.listenProblem) lines.push(`   P ${t.listenProblem}`);
    });
    lines.push('', `Mixes actually played (${mixLog.length}); level in dB each second, mix from second start to end, - means not measured`);
    const levels = (v: (number | null)[]) => v.map((x) => x ?? '-').join(' ');
    mixLog.forEach((m) => {
      lines.push(
        `${m.at} ${m.from} -> ${m.to}: ${m.move}, out ${m.outSec} in ${m.inSec}, ${m.bars} bars, rate ${m.rate}, start ${m.start} end ${m.end}`,
        `   all  ${levels(m.all)}`,
        `   bass ${levels(m.bass)}`
      );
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

  // Sent whenever its content changes: new order or cues, a better planner, new measurements, a mix played.
  const text = report();
  // usually wait for every song to be measured; a song that cannot be read must not block the report for good
  const waiting = list.filter((t) => t.analysisVersion !== ANALYSIS_VERSION).length;

  // Send the plan once it is ready. Prefer GitHub (private) when a token is saved.
  useEffect(() => {
    if (scored.length < 1 || sessionStorage.getItem('cueflow_report_sent') === text) return;
    let stop = false;

    const sendToGitHub = async () => {
      const tok = localStorage.getItem('gh-report-token');
      if (!tok) return false;
      const owner = 'fakeguru69';
      const repo = 'DJ-Mix';
      const path = 'reports/latest-plan.txt';
      const api = `https://api.github.com/repos/${owner}/${repo}/contents/${path}`;
      const headers: Record<string, string> = {
        Authorization: `Bearer ${tok}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
      };
      try {
        let sha: string | undefined;
        const existing = await fetch(api, { headers });
        if (existing.ok) {
          const data = await existing.json();
          sha = data.sha;
        }
        const body = {
          message: 'Update mix plan report',
          content: btoa(unescape(encodeURIComponent(text))).replace(/\n/g, ''),
          ...(sha ? { sha } : {}),
        };
        const put = await fetch(api, { method: 'PUT', headers, body: JSON.stringify(body) });
        if (put.ok) {
          sessionStorage.setItem('cueflow_report_sent', text);
          setSent('Sent to GitHub');
          return true;
        }
        const errText = await put.text();
        setSent(`Failed ${put.status}`);
        console.warn('GitHub write failed', put.status, errText.slice(0, 200));
        return false;
      } catch (e) {
        setSent('Network error');
        console.warn('GitHub write error', e);
        return false;
      }
    };

    let timer: number;
    const send = async () => {
      if (stop || sessionStorage.getItem('cueflow_report_sent') === text) return;
      await sendToGitHub();
      if (!stop) timer = window.setTimeout(send, 10000); // tries again if it failed
    };
    // a few seconds for things to settle, or two minutes without progress if songs are still unmeasured
    timer = window.setTimeout(send, waiting ? 120000 : 5000);
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [text, waiting]);

  const saveToken = () => {
    const clean = token.trim();
    if (clean) {
      localStorage.setItem('gh-report-token', clean);
      setTokenSaved(true);
      setTimeout(() => setTokenSaved(false), 1500);
    }
  };

  // after every hook: returning earlier crashed the app when a playlist had fewer than two songs
  if (list.length < 2) return null;

  return (
    <div className="rounded-xl border border-white/[0.08] bg-[#0e1118] p-3">
      <div className="flex min-h-[44px] w-full items-center justify-between gap-2">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="min-w-0 flex-1 text-left text-xs font-semibold text-slate-100">
          <span className="block">Mix plan: {mode}, {list.length} songs</span>
          <span className="block font-mono font-normal text-slate-400">{summary}{sent ? ` · ${sent}` : ''}</span>
        </button>
        <button type="button" onClick={copy} className="shrink-0 text-xs font-bold text-[#38bdf8]">{copied ? 'Copied' : 'Copy'}</button>
        <button type="button" onClick={() => setOpen(!open)} className="shrink-0 text-xs font-bold text-[#38bdf8]">{open ? 'Hide' : 'Show'}</button>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <input
          type="password"
          placeholder="GitHub report token (paste once)"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          className="min-w-0 flex-1 rounded border border-white/10 bg-black/30 px-2 py-1 text-xs text-slate-200 placeholder:text-slate-500"
        />
        <button type="button" onClick={saveToken} className="shrink-0 text-xs font-bold text-[#38bdf8]">
          {tokenSaved ? 'Saved' : 'Save'}
        </button>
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
              const cam = next ? pairKey(t, next) : null;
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
                    {Math.round(t.bpm)} BPM · {keyText(t)} · plays {time(from)} to {time(to)}
                  </p>
                  {plan && next && (
                    <div className="mt-0.5 space-y-0.5 border-l border-white/10 pl-3 text-[11px] text-slate-400">
                      <p>
                        <b className="text-slate-200">{TECHNIQUES[plan.technique].label}</b>
                        {' · '}out {time(plan.mixOutSec)} → in {time(plan.mixInSec)}
                        {' · '}{plan.bars} bars
                        {' · '}Δ{delta.toFixed(1)}% {cam?.label}
                        {' · '}{scoreText(t, next)}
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
});
