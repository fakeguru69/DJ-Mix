# Stage 1 verification update — 2 January 2027

Scope: evidence review of the latest completed CI runs for PRs #18, #19 and #20. This report records test status only; it does not change production DSP or relax acceptance criteria.

## Latest run outcomes

| PR | Run | Result | Interpretation |
|---|---:|---|---|
| #20 loop entry/wrap/release diagnostics | 53279061848 | Failed | Typecheck, unit tests, build, Chromium setup, production crossover, PCM calibration, observer comparisons, no-copy topology, phrase-fade capture, lifecycle, 44.1 kHz, 48 kHz and 4× CPU steps passed. The readiness A/B step failed. |
| #18 Echo Out negative control | 53278283966 | Failed | Typecheck, unit tests, build, Chromium setup, readiness A/B and Echo Out PCM checks passed. Lifecycle failed in manual-reverb capture; 44.1 kHz failed as a consequence. 48 kHz and 4× CPU steps passed. |
| #19 Echo Out position-aware capture | 53278289027 | Passed | All workflow steps passed, including browser lifecycle, 44.1 kHz, 48 kHz and 4× CPU. |

## PR #20 — loop boundary evidence

Run 53279061848, commit 0e5fdc089d7bdab36820a45fe2adaf2c418cb0df.

The expanded diagnostic now captures the actual production loop activation, first internal wrap and release. The capture was complete and contiguous: 119,552 frames, zero dropped frames. At 124 BPM, the measured one-bar period and first-pass duration were both 1.93548387 seconds at playback rate 1. Baseline, entry, first-wrap and release measurement windows were all fully inside the capture. The separate steady-state loop comparison remained within the existing 5% normalized RMS criterion (2.47% in this run).

This does not yet establish click-free boundaries: the current run's log confirms that the windows were captured but does not provide a validated listening-correlated transient threshold. Keep this as diagnostic evidence, not a sound-quality pass.

The same workflow's readiness A/B summary did not pass. Of 10 gated trials, 9 had fully contiguous armed captures; one had a 128-frame armed gap. Immediate and delayed controls each had 0/5 fully contiguous armed captures, while all 15 transition windows were individually contiguous. Do not weaken the capture-integrity gate or call the readiness experiment passed. Investigate the single gated-trial gap and repeat.

## PR #18 — Echo Out negative-control run

Run 53278283966.

The Echo Out negative control itself behaved correctly: dry programme RMS was 0.0403253 and wet return RMS was exactly 0 with sends and feedback disabled. The positive Echo Out PCM capture was contiguous with zero dropped frames; outgoing dry RMS fell from 0.189241 to 0.00000379, and the first two wet repeat windows measured 0.019684 and 0.020287 RMS. The third window was effectively silent at 0.00000401.

However, the workflow's production lifecycle test failed during the manual-reverb tail fixture: the dry capture (send=0) reported 128 dropped frames. The assertion was at capture integrity, not the reverb-tail energy check. The 44.1 kHz lifecycle profile failed for the same reason. This is a capture-integrity failure and must not be misreported as a production DSP defect or ignored because other steps passed. Investigate whether the 128-frame discontinuity is an observer startup/arm boundary issue or an actual render timeline gap; retain raw callback timeline evidence.

## PR #19 — Echo Out position-aware capture

Run 53278289027 completed successfully. All steps passed, including TypeScript, unit tests, production build, stable-readiness phrase fade capture, readiness A/B, lifecycle, 44.1 kHz, 48 kHz and 4× CPU. This is the strongest current Echo Out evidence, but it is not a substitute for the separate negative-control and cross-feature interaction coverage.

## Stage 1 decision

Stage 1 remains **not accepted**. No detection-engine or DJ-technique work should begin yet.

Remaining gates:
1. Resolve/reproduce the intermittent 128-frame capture gap in PR #20's 10-trial gated readiness group and PR #18's manual-reverb capture. Determine whether it is pre-arm, armed observer accounting, or physical render continuity; do not infer from a single dropped-frame counter.
2. Record per-channel loop entry, first-wrap and release transient measurements and compare against listening-reviewed fixtures (sustained tone, percussive transient, vocal/sustained tail). Do not invent a universal max-jump pass threshold.
3. Complete combined-operation production PCM tests: EQ + fade, echo + fade, reverb + loop.
4. Preserve zero-drop/contiguous capture validity and repeat the full default, 44.1 kHz, 48 kHz and 4× CPU matrix after fixes.

No production DSP was changed in this verification update. PRs remain draft/unmerged; do not merge into main without explicit authorization.
