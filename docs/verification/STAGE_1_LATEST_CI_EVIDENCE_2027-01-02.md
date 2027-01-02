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


## Follow-up trace inspection — observer timeline discontinuity

A deeper read of PR #20 readiness A/B per-trial records narrows the remaining gated miss. Gated trial 9 is the only failing gated trial: its capture starts at frame 88,704 and records a single 128-frame gap from frame 130,688 to 130,816. The other nine gated trials are contiguous. The summary reports one armed overlap callback as well; this must be reconciled against the gap range in callback-level telemetry before drawing a causal conclusion.

At 44.1 kHz, 128 frames is one 128-frame render quantum. This proves a discontinuity in the capture AudioWorklet's observed frame timeline. It does not alone prove that the physical output device emitted an audible dropout: output playback statistics are unsupported in these runs, and the capture processor is an observer connected to the master graph, not the hardware output callback.

The immediate and delayed controls show repeated gaps (512 frames per immediate trial and 384 frames per delayed trial in the reported summary), while all 15 transition windows themselves remain contiguous. Thus the gap is outside the measured transition window in those controls. The gated arm window is the critical case: nine clean trials, one single-quantum gap.

PR #18's first/default lifecycle invocation also failed its manual-reverb dry capture with exactly 128 dropped frames. Later lifecycle invocations in the same job include successful dry and wet reverb captures, so this is intermittent rather than a deterministic send=0/reverb defect. A common observer scheduling/accounting issue is plausible but not proven; PR #18 did not emit equivalent callback-level timeline detail at the failing assertion.

### Next diagnostic, covering PRs #18 and #20

1. Emit the exact callback telemetry rows around each gap: callback index, currentFrame, quantum size, previous frame end, delta and arm flag.
2. Attach an independent timeline probe to the same AudioContext before capture arming; compare both timelines at the same frame interval.
3. Record AudioContext state, page visibility and performance.now() at observer attach, arm, gap and stop.
4. Repeat PR #20's gated 10-trial A/B and PR #18's manual-reverb lifecycle capture without changing the zero-gap rule.
5. Classify a render-timeline discontinuity only if both independent observers show the same missing frame interval. If only the PCM capture observer reports it, investigate its process/arm accounting.

This is a diagnostic plan, not a claim of audible hardware dropout. No production DSP changes are justified by current evidence.

## PR #19 disposition

PR #19's corrected position-aware Echo Out fixture passed its full CI matrix (run 53278289027), including lifecycle and the default, 44.1 kHz, 48 kHz and 4× CPU profiles. Keep this as positive Echo Out fixture evidence. It does not close PR #18's intermittent lifecycle capture gap or replace the still-missing combined-operation tests.

## Work sequence across PRs #18–#20

- PR #18: resolve and reproduce the intermittent manual-reverb capture gap; retain the negative-control requirement (wet RMS effectively zero when sends and feedback are zero).
- PR #19: preserve the passing position-aware Echo Out fixture and its bounded scheduling assertion; add no production changes unless new evidence requires them.
- PR #20: resolve the one-of-ten gated readiness gap; preserve the actual first-wrap diagnostic and add callback-level/per-channel transient reporting. No click-free threshold until listening correlation exists.
- After these individual tests are stable: add combined production PCM tests for EQ + fade, echo + fade, and reverb + loop; repeat default, 44.1 kHz, 48 kHz and 4× CPU matrix.
- Stage 1 remains blocked. Do not begin detection or DJ technique implementation and do not merge these draft PRs.


## Independent observer instrumentation added — 2 January 2027

The next diagnostic step is now implemented on the two branches with intermittent capture gaps; it has not yet been validated by completed browser CI.

- PR #18 branch head: `7de0968444b2e070e69f0341361cc68f39f18911`. Commit `2a66860926253cfdebb62683bb6708e0e6ac3ca1` adds a reusable verification-only `PcmTimelineProbe` wrapper for the already-registered `dj-pcm-timeline-probe` AudioWorklet. Commit `7de0968444b2e070e69f0341361cc68f39f18911` attaches it in each manual-reverb capture, alongside the PCM tap.
- PR #20 branch head: `3b2396ec83ecdcdebc70472ab2b01899e9260399`. Commit `3b500e94f4a67977028b8df985e5670a4c511972` adds the same wrapper. Commit `3b2396ec83ecdcdebc70472ab2b01899e9260399` attaches it to the loop-boundary diagnostic.
- Both test paths now log the capture observer's gap ranges, dropped-frame count and arm frame/index alongside the independent probe's observed and armed gap counts/ranges, overlap count, arm frame/index, AudioContext state, page visibility and performance timestamp.
- The probe is a separate silent-output AudioWorklet branch connected to the same source node and AudioContext. The production signal path is not rerouted. The existing contiguous/zero-drop assertions remain unchanged.

### Validation status of the instrumentation

PR #20 run `53285862405` is in progress. The TypeScript, unit-test and production-build steps have passed; browser installation and runtime PCM steps have not yet completed. Do not treat this as a full pass.

No workflow run was returned for the new PR #18 head commit at the time of this update, so its new instrumentation is pending CI validation. PR #19 remains the known-good position-aware Echo Out fixture at its previous head, but its PR metadata now reports `mergeable=false` after PR #18 advanced. It is still draft and unmerged; preserve its passing evidence and resolve the stacked-branch synchronization separately rather than retargeting or merging it without authorization.

### Interpretation guard

The probe currently reports first/last observed gap intervals and counts; when there is only one observed gap, this can directly test whether the PCM tap's 128-frame interval is shared by an independent observer. If multiple gaps occur, aggregate first/last intervals alone may not establish one-to-one correspondence. A matching observer gap is evidence of a shared AudioWorklet frame-timeline discontinuity, not proof of an audible hardware-output dropout. A probe-only clean timeline points toward the PCM tap's observer/accounting path. Either result must be repeated before changing the Stage 1 diagnosis.

The next step is to inspect completed CI logs for both instrumented branches, correlate frame intervals, and repeat the original readiness/reverb cases. Do not relax capture integrity, add a transient pass threshold without listening correlation, or begin detection/technique work.


### Subsequent CI and PR metadata check

At 18:40 Singapore time, PR #20's instrumentation run `53285862405` had passed TypeScript, unit tests, production build, browser-runner installation, Chromium installation, production crossover rendering and bounded raw PCM calibration. The same-context production-observer comparison was still running; later PCM topology, readiness A/B, lifecycle and sample-rate/CPU profiles had not yet completed. Attempting to fetch its live job log returned GitHub's temporary BlobNotFound response, so no runtime probe output is available yet.

PR #19's description was corrected to replace its stale “validation pending” statement with the exact passing run `53278289027` and its tested head SHA. Its metadata subsequently reports mergeable again. This is a documentation correction only; PR #19 remains draft and unmerged.


At the latest metadata recheck, PRs #18, #19 and #20 were all still open, draft, unmerged and reported mergeable. PR #19's previous non-mergeable state was no longer present. PR #20 run `53285862405` remained in progress at the same-context production-observer comparison step; all earlier setup/typecheck/unit/build/calibration steps remained successful. No runtime outcome from the new probe has been established.


## Instrumented-run progress check — 18:42 Singapore time

The independent observer wiring is present on the current PR #18 and PR #20 heads, and both branches have active CI runs. This is an execution-status update only; the runtime comparison has not yet produced a retrievable result.

- PR #18 head `7de0968444b2e070e69f0341361cc68f39f18911`, run `53285889250`: TypeScript, unit tests, production build, Chromium setup, production crossover, raw PCM calibration, same-context observer comparison, and no-copy topology all passed. The stable-readiness phrase-fade capture was in progress at the latest job snapshot; readiness A/B, lifecycle, sample-rate and 4× CPU steps had not yet run.
- PR #20 head `3b2396ec83ecdcdebc70472ab2b01899e9260399`, run `53285862405`: the same setup and observer/topology steps passed, as did stable-readiness phrase-fade capture. The readiness A/B comparison was in progress; lifecycle, sample-rate and 4× CPU steps had not yet run.
- A fresh attempt to retrieve the live job logs returned GitHub's temporary artifact `BlobNotFound` response. Therefore no new runtime gap-correlation numbers are available and neither run is a completed validation.

### Source-level wiring check

The current PR #18 browser entry contains the independent probe inside each manual-reverb capture. It starts the probe and PCM tap together, stops both, and logs each observer's gap ranges/counts, arm frame/index, context state, page visibility and performance timestamp. Cleanup stops the probe in `finally`. This is the direct comparison needed for the intermittent manual-reverb failure.

The current PR #20 browser entry attaches the probe to the same production chopper-gate source as the loop-boundary PCM tap, starts both after the tap readiness gate, and stops the probe alongside the capture. Its probe is scoped to the loop-boundary measurement; it does not alter the manual-reverb fixture on this branch. The PR #20 readiness A/B test is a separate capture scenario and should be interpreted from its own output, not assumed to inherit the loop-boundary probe.

### Current decision

The helper and call-site code have passed typecheck, unit tests and production build on both branches. Browser runtime checks are still in progress. Do not call the independent-probe diagnosis confirmed until completed logs show whether the PCM tap and probe report the same frame interval. Keep all capture-integrity gates unchanged. PR #19 remains the known-good position-aware Echo Out fixture; its prior full-matrix pass is not invalidated by the diagnostic work, but it does not close the #18/#20 failures.

Next: retrieve completed run logs, correlate exact frame intervals, and only then decide whether the issue belongs to the shared render timeline or the PCM observer. After individual integrity failures are resolved, add the combined EQ + fade, Echo + fade and reverb + loop production PCM scenarios, then repeat the full matrix. Stage 1 remains blocked; no detection or technique work and no merges.


### Live status correction — 18:43 Singapore time

A subsequent job poll shows both instrumented runs have advanced beyond the phrase-fade capture and are now executing the 20-context immediate/gated/delayed readiness A/B comparison:

- PR #18 run `53285889250`: readiness A/B in progress; no failed step reported.
- PR #20 run `53285862405`: readiness A/B in progress; no failed step reported.

The earlier step-status snapshot above is superseded by this correction. Neither run has completed, so the probe's frame-correlation output and the later lifecycle/sample-rate/CPU results remain pending.


## Combined-operation coverage audit — 18:45 Singapore time

A source-level scan of the current production browser verification entry points on PR #18 and PR #20 confirms that the independent timeline probes are wired into their intended individual diagnostic fixtures. It does not find explicit combined-operation PCM acceptance scenarios for EQ + fade, Echo Out + fade, or manual reverb + loop. These remain planned coverage, not completed tests. The presence of individual EQ, fade, echo, reverb and loop tests must not be treated as proof that their simultaneous operation is correct.

The readiness A/B step remains the active CI bottleneck on both PR #18 run `53285889250` and PR #20 run `53285862405`; successive job-step polls still show it in progress, with no failed step recorded. Live job-log retrieval continues to return a temporary `BlobNotFound` response, so the independent probe's actual runtime output remains unavailable. Do not infer a probe result from successful typecheck/build or from the fact that the test step is still running.

### Coverage gate after individual capture integrity

Once both runs finish and their capture timelines are understood, add separate, isolated combined-operation scenarios with controlled input and independently measurable outputs:
- **EQ + fade:** measure each deck's band response before and during the fade, plus master output envelope and channel isolation.
- **Echo Out + fade:** measure outgoing dry attenuation, wet-repeat decay and incoming-deck continuity while the fader automation is active.
- **Manual reverb + loop:** measure loop periodicity and boundary transient windows while the reverb tail is active; distinguish effect-tail energy from loop-boundary discontinuity.

Each scenario must use valid contiguous PCM and zero dropped frames before any DSP assertion is considered. Keep individual controls and the existing acceptance gates intact. Run each combination at default, 44.1 kHz, 48 kHz and 4× CPU after the base capture issue is resolved. Do not combine all three operations into one opaque stress test; retain per-feature attribution.

Stage 1 remains blocked. No detection-engine or DJ-technique work should begin, and no PR should be merged without explicit user approval.


## CI recheck — 18:46 Singapore time

Re-polled the two instrumented verification jobs:

| PR | Run | Completed | Active | Failed |
|---|---:|---:|---|---:|
| #18 | `53285889250` | 14/22 | Immediate / stronger-readiness A/B (step 15) | 0 |
| #20 | `53285862405` | 14/22 | Immediate / stronger-readiness A/B (step 15) | 0 |

Both jobs remain in progress. A fresh request for PR #18's job log still returns GitHub's temporary artifact-storage `BlobNotFound` response; no test output, exact runtime gap correlation, or completion summary can be inspected. The absence of a recorded failed step is not a pass. The two jobs have not advanced past the same A/B step since the preceding status snapshot, so the next useful action is to wait for a completed result or an explicit job failure/timeout, then retrieve its log. Do not start duplicate runs or modify the readiness gate solely because the step is taking time.

PRs #18, #19 and #20 remain open, draft and unmerged. PR #19 retains its earlier full CI pass; no new run or merge action is being claimed here.

The combined-operation coverage audit remains unchanged: EQ + fade, Echo Out + fade, and manual reverb + loop still need explicit separate production PCM scenarios after capture integrity is resolved. Stage 1 remains blocked; no detection/technique work.


## Readiness A/B artifact analysis — 18:52 Singapore time

The two readiness A/B steps have now completed successfully and uploaded their PCM/trace artifacts. I downloaded and inspected the trace JSON from both artifacts, rather than treating step completion alone as proof.

| Capture condition | PR #18 Echo Out / manual reverb | PR #20 loop-boundary |
|---|---:|---:|
| Immediate capture | 1/5 contiguous; 4/5 failed | 1/5 contiguous; 4/5 failed |
| Stable-readiness gated capture | 10/10 contiguous | 10/10 contiguous |
| Delayed capture | 0/5 contiguous | 1/5 contiguous |

All A/B captures report 44.1 kHz, no capture-capacity limit exceeded, and transition windows contiguous. Failed captures report a 384- or 512-frame initial timeline gap (three or four 128-frame render quanta). No overlap/regression was reported in these trace records. The successful gated traces have zero dropped frames and no gap ranges. The normal stable-readiness phrase-fade capture also passed on each branch.

Artifact provenance:
- PR #18 run `53285889250`, artifact `18461181727`, `production-phrase-fade-pcm-and-trace`.
- PR #20 run `53285862405`, artifact `18461297672`, `production-phrase-fade-pcm-and-trace`.

Interpretation: the readiness gate is strongly supported as a **capture-integrity precondition** for this Chromium harness. The gated condition was 10/10 contiguous on both independent branches, while immediate capture was 1/5 on each. This explains why the prior intermittent gap was reproducible and why waiting for stable AudioWorklet readiness avoids the observer's initial timeline discontinuity. It does not prove that audible hardware playback never underruns, nor does it validate the DSP transition by itself. Keep the strict zero-drop/contiguous-PCM precondition for subsequent DSP acceptance.

At the latest poll after A/B completion, PR #18 had advanced to real engine lifecycle verification; PR #20 had advanced to 44.1 kHz verification. Neither had a failed step at that poll. Full run completion, 48 kHz, and 4× CPU results remain pending. Job log download still returns temporary GitHub artifact-storage `BlobNotFound`; the uploaded PCM/trace artifacts above were independently available and inspected.

PRs remain draft and unmerged. Stage 1 is not yet accepted. Next gate is completion of lifecycle, 44.1/48 kHz and 4× CPU verification, followed by review of PCM/event traces. Combined-operation coverage (EQ + fade, Echo Out + fade, manual reverb + loop) remains a separate required gap after individual capture-integrity and tool tests.


## Post-A/B matrix update — 18:53 Singapore time

A subsequent job poll shows a material new result on PR #20:
- Lifecycle verification: passed.
- 44.1 kHz verification: passed.
- 48 kHz verification: **failed** (step 19).
- 4× mobile CPU emulation: still in progress at the latest poll.
- Job has 18 successful steps and one failed step; the overall job is still in progress because later steps continue.

The exact 48 kHz failure message is not available: GitHub's job-log endpoint continues to return temporary `BlobNotFound`, and the uploaded artifact currently contains the phrase-fade/readiness traces, not the failing 48 kHz step log. Do not infer whether this is a DSP threshold, capture gap, lifecycle issue, or harness failure. The PR #20 run is not a pass; preserve the failure for diagnosis and do not loosen thresholds.

PR #18 has passed through the readiness A/B and artifact upload (16 steps), and lifecycle verification has passed (17 steps); 44.1 kHz verification is now in progress. 48 kHz and 4× CPU remain pending on #18.

Immediate next action: retrieve the #20 job log when GitHub exposes it, identify the exact failing assertion and associated PCM trace, and compare the #18 44.1/48 kHz results before proposing a narrow fix. Keep Stage 1 blocked and do not merge either PR.


## Follow-up poll and log-retrieval retry — 18:54 Singapore time

The latest poll confirms no further matrix movement since the prior snapshot:
- PR #18: 18 successful steps; 48 kHz verification is in progress; no failed step.
- PR #20: 18 successful steps; 48 kHz verification remains failed; 4× CPU emulation is in progress; no additional failed step.

I retried both job-log downloads. Both still return GitHub temporary artifact-storage `BlobNotFound`. The only available artifacts remain the two phrase-fade/readiness bundles already analysed; no 48 kHz failure trace has appeared. Therefore the #20 failure's root cause remains unknown. No source change is justified until the failing assertion and its evidence can be retrieved.

No duplicate CI run was launched. No acceptance threshold was changed. PR #18/#20 remain draft and unmerged; PR #19 remains a draft with its previously recorded full pass. Stage 1 remains blocked pending #20's 48 kHz diagnosis and successful completion of the remaining matrix, plus the outstanding combined-operation PCM scenarios.


## CI recheck — 18:56 Singapore time

Latest status recheck:
- PR #18: 44.1 kHz has now passed; 48 kHz is actively running; no failed step.
- PR #20: 48 kHz remains failed; 4× CPU emulation remains active; no new failure has appeared.
- Both jobs remain in progress, so neither run has a final conclusion.

I retried the PR #20 job-log endpoint again; GitHub still returns temporary `BlobNotFound`. The available PR #20 artifact list still contains only `production-phrase-fade-pcm-and-trace`; no lifecycle failure JSON or 48 kHz diagnostic artifact is available yet. The failure root cause therefore remains unverified.

I also reviewed the PR #20 source diff and workflow structure. The 48 kHz verification is a separate real-engine browser profile, not a test of the loop boundary transient alone. Its failure cannot responsibly be attributed to the new loop-boundary diagnostic without the exact assertion/stack and captured failure metadata. Do not patch the loop DSP, sample-rate handling, or thresholds speculatively.

Next: wait for PR #18's 48 kHz result and both 4× profiles; retry PR #20 logs/artifacts after job completion. If the workflow's failure artifact is absent after completion, use the run's step summary/log or rerun only the failed 48 kHz profile with diagnostic persistence added. No duplicate run or source change has been made in this poll. All PRs remain drafts and unmerged; Stage 1 remains blocked.


## CI recheck and instrumentation source audit — 18:59 Singapore time

The two runs have not advanced since the previous check:
- PR #18 run `53285889250` remains `in_progress`; its 48 kHz step remains active and 4× CPU remains pending.
- PR #20 run `53285862405` remains `in_progress`; its 48 kHz step remains failed and 4× CPU remains active.
- GitHub run metadata reports both runs were started at approximately 18:39 Singapore time and have not received a terminal conclusion. The job-log endpoints for both continue to return temporary `BlobNotFound`; no new diagnostic artifact has appeared.

A targeted source audit of the new `PcmTimelineProbe` found that its worklet explicitly fills its output channels with zero and does not forward/copy input samples. It is therefore designed as a silent parallel observer, not an audible duplicate path. The original source connection remains intact. This removes one possible concern about the probe's audio routing, but it does not explain the 48 kHz failure.

Operational conclusion: the 48 kHz failure on PR #20 remains a real blocking CI failure, while the still-active 4× profile and both unfinished jobs may be stalled; no evidence is available to classify the cause. Do not mark these as passed or merge. If these same jobs remain active with unchanged step timestamps at the next check, inspect cancellation/timeout and runner status before choosing a targeted rerun. No source changes were made in this check.



## 48 kHz failure diagnosis — 19:05 Singapore time

The completed PR #20 job log is now retrievable. This replaces the earlier “root cause unknown because logs unavailable” status.

### Exact failing assertion

PR #20 run `53285862405`, job `165019069826`, step 19 (“Verify real audio engine at 48 kHz”) ran the real browser engine with:
- Requested AudioContext sample rate: 48,000 Hz.
- Desktop profile, CPU throttle 1×.
- Browser test timeout: 300,000 ms.

Typecheck, unit tests, production build, Chromium setup, production crossover render, capture calibration, observer comparison, no-copy topology, stable-readiness phrase-fade capture, readiness A/B, artifact upload, lifecycle, and 44.1 kHz all passed before this step.

The 48 kHz browser run then failed inside the first production low-EQ measurement:
```
Error: production low EQ PCM capture is contiguous (gain=0 dB, dropped=128)
    at assert (.../audio-engine-browser-entry.ts:24:24)
    at measureProductionEqTone (.../audio-engine-browser-entry.ts:1922:5)
```
The outer Node runner correctly converted the browser result from expected `passed` to actual `failed` and exited with code 1. The deliberately logged “verification-only setup failure” console message belongs to a separate expected exception-recovery fixture; it is not the failure that stopped this run.

### What the 128 frames mean

At 48 kHz, 128 frames equal 2.667 ms, exactly one standard AudioWorklet render quantum. The capture worklet increments `droppedFrames` when, after capture is armed, the next observed `currentFrame` is later than the prior captured quantum's exclusive end. The two-second preallocated buffer was not close to capacity for this approximately one-second EQ measurement, so this is not plausibly the buffer-capacity limit. The failing assertion is the zero-drop/contiguous-PCM gate.

The capture processor also retains callback telemetry and gap ranges, but the failing EQ path throws before printing them. Consequently the log establishes one 128-frame capture-timeline discontinuity, but does not expose its exact frame interval, callback index, or whether another independent observer saw the same interval.

### Likely fault domain — and what is not proven

The immediate failure is in the **verification PCM capture timeline**, not an EQ response threshold. The EQ neutral/boost/cut response checks were not reached for this first low-band neutral capture in the 48 kHz run. This is not evidence that the low EQ DSP is wrong.

The capture node is a test-only parallel AudioWorklet observer. Its output is explicitly filled with zeros; it does not replace or forward the production deck audio path. A missing quantum in this observer therefore does **not by itself prove an audible 2.67 ms hole at the master output**. Conversely, because the observer is driven by the same AudioContext render timeline, the gap must not simply be dismissed as harmless test noise. The existing run did not attach the independent no-copy timeline probe to this EQ capture, so we cannot tell whether the same frame interval was missed by a second observer.

A readiness gate is already in use (250 ms warmup and 32 consecutive callbacks), and the earlier stable-readiness A/B evidence was 10/10 contiguous on both PRs at 44.1 kHz. This failure occurs after readiness, during the armed measurement. It is therefore not explained by the previously diagnosed *initial startup* capture gap. It is a separate, later intermittent timeline discontinuity.

The earlier 44.1 kHz no-copy diagnostic on this same run also recorded a 384-frame gap during a 12.20-second transition capture, while the subsequent copy-enabled acceptance capture passed. That is evidence that observer timeline discontinuities can occur in this harness even when the test-only sample-copy loop is disabled. It does not establish the cause of this later 48 kHz event.

### Cross-run comparison

PR #18 run `53285889250` has now passed its 48 kHz step. Its 4× mobile CPU emulation remains in progress. This is useful evidence that 48 kHz is not universally broken in the shared browser harness or engine, but does not exonerate the PR #20 run: the failing event is intermittent or fixture/path-specific until reproduced and correlated.

PR #20’s 4× mobile CPU emulation subsequently completed successfully. The overall PR #20 job remains failed because its 48 kHz step failed. Do not report the overall job as passed.

### Required diagnostic follow-up before a fix

Do not loosen the zero-drop gate, ignore one quantum, or change EQ/DSP thresholds. Do not attribute this to loop DSP: the failing test is the general lifecycle/EQ browser run, not the loop-boundary-specific assertion.

The next targeted diagnostic should:
1. Attach the independent no-copy `PcmTimelineProbe` to the same deck source and same AudioContext as the low-EQ PCM tap; arm and stop both over the exact same interval.
2. On capture completion, log the tap's `gapRanges`, `droppedFrames`, `limitExceeded`, first/last frame, arm frame/callback index, and the callback telemetry records surrounding each positive delta **before** asserting.
3. Log the independent probe's first/last gap and overlap counts, plus AudioContext state, visibility, sample rate, and timing metadata.
4. Repeat the 48 kHz low-EQ neutral measurement enough times to establish whether the gap is repeatable, and compare a no-copy tap with the copying tap under the same conditions.
5. Preserve the strict acceptance assertion. A diagnostic-only run may collect evidence, but it must not turn the failed acceptance run green.

Interpretation after correlation:
- If both independent observers report the same frame gap, investigate the shared AudioContext/browser render scheduling and whether output loopback/playback-stats evidence can confirm an audible underrun.
- If only the PCM tap reports it, investigate the tap processor's armed-window accounting, callback scheduling, and observer-specific workload.
- If the event disappears when sample copying is disabled, measure copy-loop cost and repeat under 4× CPU; do not assume that result without paired evidence.

### Decision

The failure is now narrowed to a single 128-frame discontinuity in the 48 kHz production low-EQ PCM capture. It is **not yet diagnosed to a production DSP defect or a harmless observer defect**. A second synchronized observer and persisted callback telemetry are required to distinguish those cases. No source fix has been made and no threshold has been weakened.

PR #18: 48 kHz passed; 4× CPU still running at this poll.
PR #20: 48 kHz failed on the exact assertion above; 4× CPU passed; overall job failed.

Stage 1 remains blocked. No detection-engine or DJ-technique work, and no PR merge.



## Follow-up synchronized EQ capture diagnostics — 19:08 Singapore time

### Previous matrix completion

The PR #20 run `53285862405` is now terminal: overall **failure**. The 48 kHz production low-EQ capture step failed with one 128-frame dropped quantum; 4× mobile CPU emulation subsequently passed. PR #18 run `53285889250` has passed its 48 kHz step; its 4× CPU emulation remains in progress and the overall run has no terminal conclusion. Do not describe either overall run as passed.

### Diagnostic implementation committed

PR #20 branch `test/loop-boundary-transient-diagnostics` now includes commit `987ffe7cd3cbb1879ebaa944aafb54fd42f71659`:

- The production low-EQ sample-rate fixture attaches the existing independent no-copy `PcmTimelineProbe` to the same deck source and AudioContext as the sample-copying PCM capture.
- Both observers are started around the same EQ measurement and stopped after the capture.
- Before the unchanged zero-drop acceptance assertion, the test logs capture gap ranges, overflow/truncation flags, frame bounds, arm frame/callback index, and callback telemetry records within two callbacks of each positive timeline delta.
- It logs the independent observer's gap counts, dropped frames, first/last gap, overlap count, arm frame/index, AudioContext state, page visibility and performance timestamp.
- Cleanup disposes the probe if the measurement exits before its normal stop.

This is a diagnostic-only change. No production DSP, sample-rate conversion, capture threshold, or acceptance condition was changed. The capture still fails if it reports any dropped frames.

### CI state

Push-triggered run `53287591178` was created for commit `987ffe7cd3cbb1879ebaa944aafb54fd42f71659`. At the first check, its typecheck/unit/build job was still in progress; browser results are not yet available. The code is therefore committed but not yet validated. Inspect the new run for typecheck/build, then the 48 kHz browser result and its `PRODUCTION_EQ_PCM_TIMELINE_DIAGNOSTIC` log line.

### Interpretation rule

- Matching gap frame intervals in the tap and independent probe support a shared AudioContext render-timeline discontinuity.
- A gap only in the copying tap supports an observer-specific capture/copy path problem.
- No gap on rerun means the original event remains intermittent; it does not retrospectively invalidate the failed run.
- A shared AudioContext gap is not, by itself, proof of audible output loss. Confirm with output-side evidence before claiming an audible underrun.

Keep the 48 kHz zero-drop gate strict. Do not patch EQ DSP or loop DSP without correlated evidence. Stage 1 remains blocked; no detection/technique work and no merges.


## Follow-up CI poll — 19:08+ Singapore time

- PR #18 run `53285889250` is now terminal **failure**, not a pass. The 44.1 kHz and 48 kHz verification steps completed successfully, but the lifecycle/browser job failed during manual-reverb tail capture at send=0.7: `manual reverb PCM capture is contiguous (send=0.7, dropped=128)`. This is a single 128-frame (one 48 kHz render quantum, 2.667 ms) reported discontinuity. Earlier manual-reverb send=0 capture passed; the later send=0.7 capture failed. The failure is in the PCM observer's timeline-contiguity assertion; it does not by itself establish an audible output dropout or a reverb DSP defect. PR #18 therefore remains unaccepted.
- PR #20 diagnostic follow-up run `53287591178` remains in progress at this poll. Typecheck, unit tests and production build passed. Chromium installation passed; the same-context observer comparison is currently running. GitHub's job-log artifact is not yet available (BlobNotFound while active), so no diagnostic record has been inspected and no conclusion about the 48 kHz gap can be drawn yet.
- Next gate: wait for PR #20's browser job to finish, inspect the diagnostic output, and correlate the copying PCM tap's exact gap range with the independent no-copy probe. Keep all zero-drop assertions unchanged. If the job log is still unavailable while active, retry after terminal completion.
- No detection-engine or DJ-technique implementation started. Stage 1 audio-engine acceptance remains blocked. No PR merged.


## Diagnostic CI retry — 19:08+ Singapore time

- PR #20 run `53287591178`, attempt 1, was cancelled during the same-context observer comparison after typecheck, unit tests, production build, Chromium installation, crossover render and PCM calibration had passed. The remaining browser checks were skipped. No diagnostic comparison result was produced; this is not a pass or a measured failure of the audio engine.
- The cancelled browser job was explicitly re-run as attempt 2 (same run URL). It is pending at the latest poll. The next step is to inspect attempt 2 and retrieve its logs after completion.


## Cross-fixture 128-frame gap follow-up — 19:00 Singapore time

### PR #18 exact failure is now confirmed

Run `53285889250`, job `165019169851`, ended **failure**. Typecheck, unit tests, build, Chromium setup, readiness A/B, lifecycle prerequisites, 44.1 kHz and 48 kHz checks completed. The terminal lifecycle/browser result failed at the positive manual-reverb capture:

```
Error: manual reverb PCM capture is contiguous (send=0.7, dropped=128)
    at captureManualReverbTail (.../audio-engine-browser-entry.ts:1946:5)
```

The dry/send=0 capture passed immediately before it; the send=0.7 capture reached the stable-readiness gate and then reported one 128-frame gap. The failure is not a buffer-capacity overflow: the reported capture was within its configured four-second capacity. It is a post-arm PCM timeline-contiguity failure. The wet-tail energy and decay checks were not reached after this assertion.

The job log contains no `MANUAL_REVERB_PCM_TIMELINE_DIAGNOSTIC` record for this failure, so it does not expose the exact gap interval or independent-probe correlation. Do not infer a reverb DSP defect or audible output dropout from this assertion alone.

### PR #20 now instruments both failing fixture families

PR #20 head is now `967d24e520746c5d2f5c2ee795d536d5f5410792` (commit message: `test: correlate manual reverb PCM gaps with timeline probe`). In addition to the low-EQ capture diagnostic from `987ffe7cd3cbb1879ebaa944aafb54fd42f71659`, this follow-up attaches the independent no-copy timeline probe to the manual-reverb master-gain capture. It starts/stops alongside the PCM tap and logs both observers' gap ranges/counts, frame bounds, callback telemetry near positive deltas, arm frame/index, AudioContext state, page visibility and performance time before the unchanged strict zero-drop assertion.

This is still diagnostic-only. It changes no production DSP, reverb send routing, sample-rate handling, acceptance threshold or zero-drop rule.

### CI status and next actions

- Run `53287591178`, attempt 2, is still in progress on the earlier EQ-only diagnostic commit `987ffe7cd3cbb1879ebaa944aafb54fd42f71659`. Typecheck, unit tests, production build, browser runner, Chromium, crossover render and PCM calibration passed; same-context observer comparison is currently running. No EQ diagnostic output has yet been retrieved.
- Run `53287691394` for the newer manual-reverb diagnostic commit `967d24e520746c5d2f5c2ee795d536d5f5410792` was cancelled before browser verification (unit tests were cancelled; later steps skipped). It provides no validation result.
- Next: let the active attempt finish or reach a terminal state, then run the full CI matrix on the latest PR #20 head so both EQ and manual-reverb diagnostics are exercised. Retrieve logs and correlate exact gap intervals before deciding whether the failure is observer-specific or shared by the AudioContext timeline.
- If the independent probe also reports the same frame gap, investigate browser/AudioContext render scheduling and obtain output-side evidence before claiming audible loss. If only the copying tap reports it, investigate capture callback accounting and copy-path workload. If the gap does not recur, retain the original failure as intermittent and repeat rather than calling it fixed.

### Stage 1 decision

No production fix is justified yet: the available evidence localizes the failure to test PCM timeline continuity, but does not distinguish the observer from a shared render-timeline issue. Keep zero-drop assertions unchanged. Stage 1 remains blocked; do not begin detection or DJ-technique work. PRs remain draft and unmerged.


## Diagnostic run progress — same-context observer and no-copy topology stages passed

The existing diagnostic run `53287591178` (attempt 2; head `987ffe7cd3cbb1879ebaa944aafb54fd42f71659`, EQ-only diagnostic commit) has advanced beyond the two additional observer/topology stages:

- `Compare same-context production observers under transition load`: **passed**.
- `Measure production PCM topology with sample copying disabled`: **passed**.
- Typecheck, unit tests, production build, Chromium setup, production crossover render and bounded raw PCM calibration also passed.
- The active step at the latest poll is `Capture production phrase fade after stable AudioWorklet readiness (1s and 128 contiguous callbacks)`. Later A/B, lifecycle, sample-rate and 4× CPU stages are not yet complete.

These are positive harness/control results, not yet a reproduction or root-cause result for the 48 kHz EQ or 4× manual-reverb gap. The run is still in progress, and its full log endpoint is temporarily returning BlobNotFound; do not infer the diagnostic payloads from step status alone.

### Current technical interpretation

The original failures remain: a 128-frame post-arm gap in the manual-reverb positive capture at 4× CPU, and a 128-frame gap in the 48 kHz low-EQ capture. The latest instrumentation adds an independent observer to both fixture families, but the current active run contains only the EQ diagnostic additions and has not yet reached the 48 kHz stage. The newer combined EQ + reverb diagnostic head was previously cancelled before browser verification.

No production fix is warranted until the complete run provides the actual diagnostic records. Keep the strict continuity assertions. Next required action is a full CI run on latest PR #20 head `967d24e520746c5d2f5c2ee795d536d5f5410792`, then inspect exact gap-frame correlation from both observer paths. Stage 1 remains blocked.


## Latest combined diagnostic CI attempt — 19:01 Singapore time

Run `53287591178` attempt 2 is now **cancelled**, not failed on an audio assertion. It had passed the same-context observer comparison and sample-copy-disabled topology stage, but was cancelled while running the stable-readiness phrase-fade capture. Therefore it provides no result for the 48 kHz EQ fixture and no result for the 4× manual-reverb fixture. Its cancellation must not be reported as a product or DSP failure.

The full run for the latest combined diagnostic head `967d24e520746c5d2f5c2ee795d536d5f5410792`, run `53287691394`, attempt 2, has now started. Its current observed progress: TypeScript lint/typecheck and unit tests passed; production build was in progress at the latest poll. Chromium and audio-engine steps have not yet run. This is the required run because this head instruments both low-EQ and manual-reverb captures.

### CI orchestration note

The workflow defines a concurrency group per event and branch with `cancel-in-progress: true`. A newer run on the same group can cancel an older one. This is a CI scheduling policy, not an audio-engine diagnosis. Avoid interpreting cancelled jobs as failed tests; retain the distinction between `cancelled`, `failure`, and `success` in all reports.

### Root-cause discipline

The capture tap counts a positive difference between consecutive AudioWorklet `currentFrame` values after arm as dropped frames. The independent probe records the same context's callback timeline without copying input samples. Only the actual diagnostic output can tell whether a gap is shared or tap-specific. No production code change is made in this update; no acceptance threshold is relaxed.


## Latest combined diagnostic run recheck — 19:03 Singapore time

Run `53287691394`, attempt 2, is still **in progress** on PR #20 head `967d24e520746c5d2f5c2ee795d536d5f5410792`.

The latest GitHub job-step snapshot confirms:
- Steps 1–13 passed: checkout/setup, locked dependency install, typecheck, unit tests, production build, browser runner/Chromium setup, production crossover render, bounded raw PCM calibration, same-context production-observer comparison, and sample-copy-disabled PCM topology measurement.
- Step 14, stable-readiness production phrase-fade capture (1-second warmup and 128 contiguous callbacks), is currently in progress.
- Step 15 readiness A/B, artifact upload, real lifecycle, 44.1 kHz, 48 kHz and 4× CPU checks are pending.
- No failed step is currently reported.

The same-context observer comparison and no-copy topology steps passing are useful harness-level results, but their step status alone does not reveal the actual EQ or manual-reverb gap correlation. The run has not yet reached either instrumented fixture's full acceptance outcome. The job-log endpoint still returns a temporary Azure BlobNotFound response while the job is active, and the run currently lists no artifacts. Therefore there is no new diagnostic payload to interpret.

### Current action and decision

Wait for step 14 and the subsequent readiness A/B to finish, then retrieve the completed job log and artifacts. Inspect the exact `PRODUCTION_EQ_PCM_TIMELINE_DIAGNOSTIC` and `MANUAL_REVERB_PCM_TIMELINE_DIAGNOSTIC` records, comparing tap and independent-probe frame intervals. If both observers report the same interval, classify it as a shared AudioContext worklet-timeline discontinuity, not yet an audible output dropout. If only the tap reports it, investigate tap accounting/copy workload. If neither reproduces it, retain the original failure as intermittent and repeat.

No production DSP change or acceptance-threshold relaxation is justified at this stage. PR #20 remains draft/unmerged. Stage 1 audio-engine acceptance remains blocked; detection and DJ-technique work remain deferred. The earlier cancelled run is not a product failure, and the current in-progress run is neither a pass nor a failure.


## Follow-up CI poll — 19:04 Singapore time

The latest job-step snapshot for PR #20 run `53287691394`, attempt 2, shows further progress:

- Step 14, stable-readiness production phrase-fade capture (1-second warmup and 128 contiguous callbacks): **passed**.
- Step 15, immediate vs stronger-readiness A/B (5 immediate, 10 gated, 5 delayed contexts): **in progress**.
- Steps 1–14 are now all completed successfully, including typecheck, unit tests, production build, Chromium setup, observer comparison and no-copy topology.
- Artifact upload, real engine lifecycle, 44.1 kHz, 48 kHz and 4× CPU checks remain pending.
- The run is still in progress with no failed step reported. The live job-log endpoint continues to return temporary BlobNotFound and the run has no artifacts yet.

Interpretation: the stable-readiness phrase-fade capture has completed successfully on this attempt. This is not yet evidence that the original 128-frame post-arm gaps in the low-EQ or manual-reverb fixtures are resolved; the targeted readiness A/B and instrumented lifecycle/sample-rate checks have not completed. Continue to preserve the zero-drop rule and wait for actual diagnostic records.

No production changes are justified by step status alone. Stage 1 remains blocked; no detection or DJ-technique work and no merge.


## Follow-up CI poll — 19:05 Singapore time

PR #20 run `53287691394`, attempt 2, remains in progress on head `967d24e520746c5d2f5c2ee795d536d5f5410792` (job `165025908881`). The latest independent job-step poll confirms steps 1–14 completed successfully. Step 15, the 20-context immediate/stronger-readiness A/B comparison, remains active. Artifact upload and the real lifecycle, 44.1 kHz, 48 kHz and 4× CPU stages remain pending. No failed step is reported, but the run is not complete.

A fresh job-log retrieval again returned GitHub's temporary Azure `BlobNotFound` response, and the run currently lists no artifacts. Therefore there are still no runtime records available to correlate the low-EQ and manual-reverb capture taps with their independent timeline probes. The successful stable-readiness phrase-fade step is not evidence that the original post-arm 128-frame gaps have been fixed.

No production fix is justified without the instrumented runtime evidence. Keep zero-drop acceptance unchanged; do not merge, start detection/technique work, or report a pass. Next action is to retrieve the completed log/artifact set and compare the exact capture/probe gap intervals before selecting a production, browser scheduling, or test-observer fix.


## Readiness A/B runtime investigation — 19:07 Singapore time

The long-running step 15 is the deliberately serial 20-trial experiment in `scripts/verification/run-production-transition-pcm-readiness-ab.mjs`, not yet evidence of a hung runner. Trials run sequentially; each child has a 30-second timeout, then up to 3 seconds for SIGKILL and 6 seconds of bounded forced completion. Thus the configured worst-case trial budget alone is approximately 13 minutes 20 seconds, plus startup/cleanup overhead. At this poll the step had been active for roughly 6½ minutes, within that designed upper bound. Each completed trial is appended to `artifacts/dj-pcm-readiness-ab/readiness-ab-progress.jsonl`; the final summary is written only after all 20 trials. No mid-run artifact is currently published by Actions.

This explains the apparent wait without treating it as an audio failure. Continue to wait for terminal job status rather than cancelling or weakening the A/B. On completion inspect the per-trial progress and final summary, including timeouts, missing metrics/traces, transition-window integrity, and gated armed-window gap/overlap totals. The CI workflow's overall 20-minute job timeout leaves only a finite margin beyond the A/B experiment's own worst-case budget and the remaining lifecycle/sample-rate/mobile checks; if the A/B exhausts its per-trial timeouts, the later matrix may be at risk of the global job timeout. That scheduling risk should be assessed from actual trial timings before changing the workflow.


## CI budget recheck — 19:08 Singapore time

Run `53287691394` / job `165025908881` remains `in_progress`; GitHub's run `updated_at` has not advanced since 11:01:03Z, step 15 remains active, and steps 16–20 remain pending. A fresh log retrieval still returns the temporary Azure `BlobNotFound` response; no artifact is listed. This is not a test failure, but the absence of progress metadata means the live trial's actual current duration cannot be confirmed from the available API response.

The workflow sets a 20-minute job timeout. The A/B script's per-trial hard limits total approximately 13m20s across 20 trials, before earlier setup/diagnostics and later lifecycle/sample-rate/mobile checks. This makes the remaining time budget a real orchestration risk if trials approach their individual timeout limits. Do not change the zero-drop acceptance gate. Once this run resolves, if the A/B consumed too much budget, split the diagnostic experiment into a separate workflow/job with its own timeout and artifact upload, leaving the core lifecycle/44.1k/48k/4× acceptance matrix independently runnable. Do not claim this run is hung or failed without terminal evidence.



## CI diagnostic isolation — 19:10 Singapore time

The readiness A/B experiment was moved out of the core `verify` job into a dedicated `readiness-ab` job with its own 20-minute timeout and its own artifact upload. The core job no longer waits for 20 serial readiness trials before running lifecycle, 44.1 kHz, 48 kHz and 4× CPU checks. Core PCM artifacts and readiness A/B artifacts are uploaded separately. This is a workflow-orchestration change only; it does not modify production audio DSP or relax any PCM continuity requirement.

**Runtime arithmetic correction:** each trial has a 30-second timeout followed by a force-finish timer scheduled 6 seconds later (with SIGKILL scheduled at 3 seconds). The conservative parent-side maximum is therefore about 36 seconds per trial, or 12 minutes across 20 trials, not 13m20s. Earlier notes in this report that state 13m20s should be treated as superseded. Actual runtimes may be shorter; setup and browser installation add overhead outside that per-trial budget.

The previous run `53287691394` was still reported in progress with step 15 active and no retrievable logs/artifacts at the time of this change. The workflow commit may cause GitHub Actions concurrency to cancel that in-flight run and start a fresh run; any such cancellation is orchestration, not an audio test failure. New run evidence must be assessed independently.

Workflow commit: `018d8293e1be37da006699fa51bbc4a1681e2f61` on `test/loop-boundary-transient-diagnostics`.



## Retrieved A/B artifact and 48 kHz failure diagnosis — 19:12 Singapore time

The previously completed run `53285862405` did upload its 79.97 MB artifact. Inspection of `dj-pcm-readiness-ab/readiness-ab-summary.json` gives reproducible evidence: immediate attach achieved full armed-capture integrity in 1/5 trials; 3-second delayed attach achieved 1/5; stronger readiness gating (1 second warm-up plus 128 consecutive callbacks) achieved 10/10. All 20 trials returned metrics, none timed out, and all 20 scheduled transition windows were independently contiguous with zero transition-window gap ranges. In the gated group, there were zero armed gap frames and zero armed overlap callbacks; startup gaps still occurred in 8/10 traces, before arming. This supports the gate as a capture-integrity precondition for the armed interval, while showing that the whole pre-arm timeline can still contain gaps. It does not establish physical output continuity or prove the cause of a production audible dropout.

The same run's core job passed lifecycle, 44.1 kHz and 4× CPU emulation, but failed the 48 kHz stage at the first neutral low-EQ PCM capture: `dropped=128` (one 48 kHz render quantum, 2.667 ms). The low-EQ boost/cut response assertions were not reached in that run. Earlier logs from another run show the same fixture can pass neutral, +6 dB and -12 dB captures, so current evidence is intermittent observer/capture continuity at 48 kHz rather than a measured EQ response defect. The failure occurred after the observer's readiness gate. The capture tap alone cannot distinguish a worklet timeline gap from an observer accounting/copy issue; correlate with the independent same-context probe in the current run before choosing a production fix. Do not relax zero-drop acceptance or infer audible master output loss from this test-only capture branch.

Current isolated-workflow run `53288865742` has both jobs active. The diagnostic A/B job is at its 20-trial experiment; the core job has passed setup, typecheck, unit tests, build, Chromium install and production crossover/PCM calibration, and is currently running the same-context observer comparison. No conclusion yet for this new run.



## Observer implementation audit and current isolated CI — 19:14 Singapore time

A source audit of `scripts/verification/pcmCaptureTap.ts` and `scripts/verification/dj-pcm-capture-worklet.js` clarifies the diagnostic boundary. Both the sample-copying tap and no-copy timeline probe are separate AudioWorklet processors in the same AudioContext, attached as parallel branches from the observed source. The probe independently records `currentFrame` deltas before and after arming and does not read/copy PCM input samples. The tap records its own callback deltas and capture-window frame accounting. Thus matching positive frame deltas are evidence of a shared AudioWorklet timeline discontinuity; a tap-only discontinuity points toward the capture processor/accounting path. Because both nodes share the browser's AudioContext/worklet scheduling environment, this comparison is not a fully independent hardware-output measurement and cannot by itself prove audible master-output loss.

In current run `53288865742`, the core job's same-context observer-comparison step (step 12) completed successfully. The subsequent no-copy production topology measurement (step 13) also completed and the stable-readiness production phrase-fade capture (step 14) is now running. The diagnostic A/B job remains in its 20-trial experiment. GitHub still reports the overall run `in_progress`; live job logs remain unavailable through the temporary Azure BlobNotFound response and artifacts are not yet listed. A successful diagnostic step means its own assertions passed; it does not mean the complete Stage 1 matrix passed.

No production audio code was changed in this pass. Current evidence supports continued isolation of the verification observer and CI execution path; it does not yet justify changing EQ DSP, gain staging, or production graph routing. Keep the 128-frame zero-drop assertion intact until a diagnostic proves the capture gap is an observer artifact and the audible-output path has a separate, valid acceptance measurement.


## Stable-readiness production phrase-fade artifact — run 53288865742

The core job's step 14 completed and uploaded artifact `production-phrase-fade-pcm-and-trace` (artifact ID `18462636208`). I downloaded and inspected the JSON trace and both raw Float32 WAV files.

Measured capture facts:

- 44.1 kHz stereo, 493,440 frames (11.1891 s), contiguous capture, zero dropped frames, no truncated gap ranges, no capture-limit overflow.
- The transition window is contiguous: 170,710 frames (3.8710 s), with zero transition-window gap ranges.
- Readiness gate was active: 1-second elapsed warm-up plus 128 consecutive callbacks; it armed at callback 345 / frame 90,496. The captured post-arm timeline ends at frame 583,936.
- Callback telemetry records one 384-frame forward delta at callback 1, before arming. There are no post-arm forward-gap or overlap flags in this trace. This is consistent with the readiness gate excluding a startup discontinuity from the armed capture window.
- The test reports `resultStatus: passed`; the output-path telemetry says AudioContext remained running. Playback-stats underrun counters are unsupported in this Chromium environment, so this trace is not a hardware-output underrun measurement.
- The phrase-fade fixture reports both A-to-B and B-to-A deck-pair checks verified. The outgoing deck RMS falls from 0.12185185 baseline to 0.00385007 near the end and 0 after the fade; the incoming deck RMS rises from 0.01182216 early to 0.03099001 late and 0.10064452 after. These are useful envelope-direction checks, not a complete subjective transition-quality verdict.

Interpretation: this is a successful, real production-engine phrase-fade capture with a clean armed/transition window. It also confirms a startup timeline gap can occur before the readiness gate. It does not yet explain the earlier 48 kHz low-EQ or manual-reverb 128-frame failures, because this artifact is a 44.1 kHz phrase-fade fixture and does not include the independent observer's detailed diagnostic payload. Do not generalize this pass to all sample rates or effects.

At the latest poll, run `53288865742` remains `in_progress`. Core job steps 1–15 are complete, including typecheck, unit tests, production build, browser setup, crossover render, PCM calibration, same-context observer comparison, no-copy topology measurement, phrase-fade capture and artifact upload. Lifecycle step 16 is running; 44.1 kHz, 48 kHz and 4× CPU steps remain pending. The separate readiness A/B job remains in its 20-trial experiment. No terminal conclusion is available yet.

The GitHub live-log endpoint continues to return a temporary Azure `BlobNotFound` response. The phrase-fade artifact is available and was inspected directly. Keep the strict zero-drop criteria; no production DSP fix is justified by this artifact alone. Stage 1 remains open pending the full lifecycle/sample-rate/mobile matrix and actual observer-correlated diagnostics.


## Full isolated CI run completed — run 53288865742

Run `53288865742` on `test/loop-boundary-transient-diagnostics` / commit `018d8293e1be37da006699fa51bbc4a1681e2f61` completed with overall conclusion **success**. Both jobs passed:

- Readiness A/B diagnostics: 20/20 trials returned metrics, zero timeouts, all scheduled transition windows contiguous.
- Core typecheck, unit tests and production build: passed.
- Production crossover render and bounded PCM calibration: passed.
- Same-context observer comparison and no-copy topology measurement: passed.
- Stable-readiness phrase fade: passed and artifact inspected (see preceding section).
- Real production engine lifecycle: passed.
- Production EQ and manual reverb PCM continuity: passed at browser default, 44.1 kHz, 48 kHz, and 4× CPU emulation.
- Mobile-emulated profile: 390×844 at 3× DPR, 4× CPU throttle; the complete lifecycle/EQ/reverb verification passed.

### Original intermittent capture failures — updated diagnosis

The completed 20-trial A/B artifact (ID `18462047745`) is decisive about the test observer's readiness boundary:

| Capture condition | Full armed-capture integrity | Transition-window integrity | Armed gap frames |
|---|---:|---:|---:|
| Immediate attach (5 trials) | 0/5 | 5/5 | 2,176 |
| 1 s warm-up + 128 contiguous callbacks (10 trials) | 10/10 | 10/10 | 0 |
| 3 s delayed attach (5 trials) | 0/5 | 5/5 | 2,048 |

No trial timed out. Every scheduled transition window was 170,710 frames (3.871 s) and individually contiguous. The immediate and delayed groups each had a capture-timeline gap in every trial, while the stronger readiness-gated group had no armed gap in any trial. In the gated group, eight of ten traces still had startup gaps before arming (3,840 total frames); those gaps were excluded from the armed capture. This is why a simple wall-clock delay is not a sufficient readiness condition: the gate must observe a sustained contiguous callback streak.

The current run's full lifecycle matrix then passed the formerly intermittent fixtures: low EQ neutral/+6/-12 dB and manual reverb send 0/0.7 each captured with zero dropped frames at default, 44.1 kHz, 48 kHz and 4× CPU. This strongly supports a capture-start/readiness-boundary explanation for the earlier failures, rather than a repeatable EQ or reverb DSP defect. It is not proof that all past failures were observer-only, because the logs do not expose a complete independent-probe interval correlation for each old failing frame range. Nor does a test-branch PCM capture prove physical output continuity.

### What changed and what did not

The readiness A/B was split into its own job so it could complete without consuming the core matrix's time budget. The stronger readiness gate is already used by the production PCM fixtures. The run demonstrates that this arrangement allows the strict zero-drop checks to pass in the full matrix. No DSP routing, EQ coefficients, reverb algorithm, sample-rate code or zero-drop acceptance threshold was changed in this run.

### Stage 1 status and next work

This is the strongest Stage 1 verification result so far: the full current CI matrix passed, including the previously failing capture fixtures and 4× CPU emulation. Do not retroactively erase the earlier intermittent failures; retain them in the history with the above diagnosis and successful rerun evidence.

Stage 1 is **not yet fully signed off**. Current verified coverage includes lifecycle, EQ, reverb, crossover, phrase fade and loop-periodicity diagnostics, but not yet all simultaneous DJ operations. Next add separate, PCM-backed combined-operation fixtures with the same strict continuity gate: (1) EQ + fade, (2) Echo Out + fade, and (3) manual reverb + loop. Validate each at default, 44.1 kHz, 48 kHz and 4× CPU. Keep audible/click-free claims separate from capture integrity unless a listening-correlated transient criterion is validated. PR #20 remains draft/unmerged.

## PR #18 manual-reverb readiness correction — 2 January 2027

A source-level comparison found that PR #18's manual-reverb capture fixture still used the older **250 ms + 32 contiguous callback** readiness gate. This was inconsistent with the later 20-trial readiness experiment recorded above, where the stronger **1,000 ms + 128 contiguous callback** gate achieved 10/10 fully contiguous armed captures; immediate and delayed controls each achieved 0/5. The PR #18 fixture had not been updated to that experimentally supported gate.

Commit `469d1b7dc95d2a8450b1e19c984963f5da384d08` updates only the verification fixture to 1,000 ms + 128 callbacks. It also moves the independent timeline-probe metrics and exact gap-adjacent PCM callback rows into the page's structured `details` result, because browser `console.log` records were not present in the failing Playwright job output. The strict contiguous/zero-drop assertion is unchanged. No production DSP or audio graph code was modified.

The earlier PR #18 run `53285889250` failed only in the 4× CPU-emulated lifecycle pass at the manual-reverb wet capture (`send=0.7`, 128 dropped frames); the same fixture passed in the default, 44.1 kHz and 48 kHz invocations in that job. The later independent readiness A/B evidence makes the stale 250 ms/32 gate the leading, source-supported explanation. The corrected PR #18 commit is awaiting its own full CI validation; do not call the fix verified until its lifecycle and 44.1/48 kHz/4× matrix completes.

## PR #20 corrected combined-operation diagnostic and full matrix — run 53298411322

The latest PR #20 core job and readiness A/B job both completed successfully on the corrected phrase-fade timing code. Typecheck, unit tests, production build, Chromium setup, crossover render, bounded PCM calibration, same-context observer comparison, no-copy topology, stable-readiness phrase-fade capture, lifecycle, default profile, 44.1 kHz, 48 kHz and 4× CPU-emulation profile all passed. This validates the current tested branch state in Chromium; it is not physical-device acceptance.

### C1 — channel EQ during phrase fade

The uploaded 44.1 kHz production phrase-fade trace was inspected separately. Both deck directions pass with contiguous, zero-drop deck-pair PCM:

| Measurement | B → A | A → B |
|---|---:|---:|
| Low EQ +6 dB response | +5.8249 dB | +5.8317 dB |
| Low EQ −12 dB response | −11.6008 dB | −11.5579 dB |
| 1 kHz control delta at boost | +0.0210 dB | +0.0171 dB |
| 1 kHz control delta at cut | −0.0203 dB | −0.0255 dB |
| Deck-pair dropped frames | 0 | 0 |

The corrected measurement windows are inside the actual four-beat outgoing ramp and before source teardown. Existing tolerances remain unchanged (±0.75 dB target, ±0.35 dB control). This establishes C1 at 44.1 kHz only; do not infer the same combined EQ response at 48 kHz or under 4× CPU without an equivalent measured artifact at those profiles.

### Loop diagnostic

The same run captured loop entry, first wrap and release in 119,424 contiguous frames with zero dropped frames. At 124 BPM, the one-bar period and first-pass duration were both 1.93548387 s at playback rate 1. The steady-state waveform repeat error was 2.57%, within the existing 5% criterion. The entry/wrap/release windows were fully inside the capture. This is periodicity/capture evidence, not a click-free boundary verdict; listening-correlated per-channel transient thresholds remain outstanding.

### Readiness A/B

The 20-trial A/B summary recorded:

| Condition | Full armed captures passing | Transition windows passing |
|---|---:|---:|
| Immediate attach | 3/5 | 5/5 |
| 1 s + 128 contiguous callbacks | 10/10 | 10/10 |
| 3 s delayed attach | 1/5 | 5/5 |

The gated group had zero armed gap frames; its 10 trials had 4,224 startup-gap frames before arming, excluded by the gate. This confirms the 1 s/128-callback gate is the best tested readiness configuration; merely delaying attachment is not a substitute. The separate PR #18 manual-reverb fixture has now been aligned to this gate in commit `469d1b7dc95d2a8450b1e19c984963f5da384d08`, with its own validation run `53299819608` still in progress at report time.

Stage 1 remains open: C2 Echo Out + fade, C3 reverb + loop, listening-correlated loop transient criteria, and physical-device validation remain outstanding. PRs remain draft/unmerged; main is untouched.

## PR #18 follow-up: readiness assertion audit and CI stall — 2 January 2027

A further source audit found the manual-reverb fixture configured `readyConsecutiveCallbacks: 128` but asserted only `ready.consecutiveCallbacks >= 32`. The worklet itself enforces the configured 128-callback gate, so this weaker assertion did not cause the intermittent gap, but it failed to verify the actual acceptance contract and could conceal a future regression in readiness configuration. Commit `3aff2994edad8cf919c6688d2afde73e1202318f` tightens the assertion to require at least 128 and reports the actual count on failure. No production DSP code or capture thresholds changed.

The push-triggered run `53299819608` has remained at step 15, “Compare immediate and stronger-readiness PCM capture (5 immediate, 10 gated, 5 delayed contexts)”, with steps 1–14 successful and steps 16–20 not started. Repeated GitHub job inspection showed no progress beyond that same step; the log-download endpoint returned BlobNotFound while the job remained active. This is a CI execution stall, not an observed DSP or PCM assertion failure. The run is on the prior PR #18 head `469d1b7...`; it cannot validate the newer assertion correction commit. No new run was associated with `3aff299...` at report time.

Next: inspect the workflow implementation and job timeout/loop behavior for the 20-context readiness experiment; split the 20-trial diagnostic into a separately bounded job or cap per-trial wait and add explicit trial progress/overall deadline. Do not remove the 20-trial evidence requirement or loosen the contiguous-capture criterion. After that, rerun PR #18 and complete lifecycle plus 44.1/48 kHz/4× matrix.

## PR #18 CI cancellation root cause — 2 January 2027

The previously “stalled” run `53299819608` is now confirmed **cancelled**, not hung. Its readiness A/B step was marked `cancelled`; upload-artifact completed, while the real engine lifecycle, 44.1 kHz, 48 kHz and 4× CPU steps were skipped. The cancellation coincided with a further push to the same branch during the in-flight run. The workflow's concurrency group was keyed by event and branch and had `cancel-in-progress: true`, so a newer push could cancel the older verification before it reached the actual engine tests. This is a CI orchestration failure, not a PCM/DSP test failure.

Commit `052ee5428fe568cb9f83aac096d4c2f29110eb10` changes the workflow to `cancel-in-progress: false`, queueing newer branch runs instead of terminating an in-flight 20-context readiness experiment and its downstream matrix. This prevents the exact failure mode observed. Commit `3aff2994...` separately tightens the manual-reverb assertion from 32 to the configured 128 callbacks. Both are test/CI-only changes; no production DSP or audio graph code changed.

No new run is visible for these commits. GitHub's contents-API commits made through the connected app did not create a visible push run in the workflow-run query; do not imply that the concurrency correction or strengthened assertion has CI validation until a run executes on the latest head. The earlier run's first 14 steps passed, but the A/B step was cancelled and lifecycle/sample-rate/4× matrix did not execute.

Next: obtain a fresh CI run on latest PR #18 head, verify the 20-trial readiness step completes rather than being cancelled, then require lifecycle, 44.1 kHz, 48 kHz and 4× CPU steps to pass. If the connected workflow cannot be triggered, a repository maintainer must push/dispatch the workflow from GitHub Actions. Preserve all 20 trials and zero-gap gates.

## PR #18 revalidation status after CI concurrency fix — 2 January 2027

A fresh push run is now visible. Run `53300394479` tests the manual-reverb 128-callback assertion commit `3aff2994...`; as last inspected, steps 1–14 all succeeded and the 20-trial readiness A/B step (step 15) remained in progress. The lifecycle, 44.1 kHz, 48 kHz and 4× CPU steps are still pending and must not be counted as passed. A second run, `53300536863`, on the newer workflow concurrency-fix head `052ee542...`, is queued (pending) behind the first run. This is consistent with the intended queue-not-cancel behavior. No result is yet available for either full matrix; the current PR head is `052ee542...`.

The current A/B step has not advanced in the last repeated job-step inspection. It runs 20 fresh Chromium contexts sequentially, with a 30-second per-trial parent deadline and explicit process-group termination. Thus the upper bound from those per-trial deadlines is approximately ten minutes plus browser/setup overhead. The GitHub job-log download endpoint returned BlobNotFound while the step was active, and no artifacts had been uploaded yet. Treat this as an in-progress bounded diagnostic, not a failure or success. If it exceeds the job's 20-minute limit, inspect its final step conclusion and per-trial progress artifact/log; do not infer that the audio engine failed.

Next acceptance gate: run `53300394479` must finish all 20 trials and continue through lifecycle, 44.1 kHz, 48 kHz and 4× CPU. Then queued run `53300536863` must validate the latest workflow concurrency configuration on the current PR head. Stage 1 remains open; no detection/technique work begins before audio-engine acceptance.


## PR #18 readiness A/B completion and lifecycle revalidation — 2 January 2027

Follow-up inspection of run `53300394479` confirms that the 20-context readiness A/B step (step 15) has now completed successfully, and the production transition PCM/event trace upload (step 16) also completed successfully. The run has therefore cleared the earlier readiness-step bottleneck; the real audio-engine lifecycle test (step 17) is now in progress. The 44.1 kHz, 48 kHz and 4× CPU-emulation checks (steps 18–20) remain pending and are not counted as passed.

This is positive progress but not Stage 1 acceptance. The job-log download endpoint still returned BlobNotFound while the job was active, so this status is based on GitHub's step summaries and successful artifact-upload step, not a decoded log or a reviewed PCM artifact. The run's artifacts endpoint was queried; inspect the uploaded artifact and lifecycle output after job completion before interpreting any PCM measurements. Preserve zero-drop/contiguous capture validity and do not convert a capture-integrity failure into an engine pass/fail claim.

Run `53300536863` remains the queued push run for the latest PR #18 head `052ee5428fe568cb9f83aac096d4c2f29110eb10`; its purpose is to validate the queue-not-cancel workflow change on that exact head. Do not add more commits to PR #18 while the active lifecycle/sample-rate matrix is running unless a concrete failure requires a correction. Stage 1 remains open; detection and DJ-technique work remain deferred.


### Subsequent step advancement — lifecycle passed

A later poll of run `53300394479` shows the real audio-engine lifecycle test (step 17) has completed successfully. The 44.1 kHz test (step 18) is now in progress; 48 kHz and 4× CPU emulation remain pending. The production phrase-fade PCM/event-trace artifact is now listed: artifact ID `18465684945`, name `production-phrase-fade-pcm-and-trace`, approximately 79.9 MB, not expired at inspection. This confirms artifact publication, but the artifact's measurements have not yet been independently reviewed here. The run remains in progress and no full-matrix pass is claimed.


### 44.1 kHz matrix status — 2 January 2027

A subsequent poll confirms the lifecycle step remains successful and the 44.1 kHz engine test is still actively running; 48 kHz and 4× CPU emulation have not started. No failure has been reported by GitHub step summaries. The 20-minute job timeout is the workflow-level ceiling; the per-engine browser test timeout is 300 seconds. Job-log download still returns BlobNotFound while the job is active, so there is not yet enough evidence to diagnose a test failure or make a speculative code change. Run `53300536863` remains pending behind this run, as intended by `cancel-in-progress: false`. Avoid pushing another commit to PR #18 until this run finishes, to preserve a clean read of the current matrix. Stage 1 remains open.


## PR #18 48 kHz EQ-capture failure and fixture correction — 2 January 2027

Run `53300394479` completed with an overall failure. Typecheck, unit tests, production build, Chromium setup, PCM calibration, observer/topology checks, phrase-fade capture, the 20-trial readiness A/B, artifact upload, lifecycle, 44.1 kHz and 4× CPU emulation passed. The sole failing step was the 48 kHz lifecycle profile.

The terminal assertion identifies the failure precisely: `production low EQ PCM capture is contiguous (gain=0 dB, dropped=128)`. The failing measurement used `PcmCaptureTap` on the production deck's chopper-gate output with a 250 ms warm-up and 32-callback readiness gate. The test then observed one 128-frame discontinuity. The EQ amplitude checks were not reached for that capture, so this is an invalid PCM measurement, not evidence of incorrect EQ coefficients or an audible output dropout.

Source comparison found this was the remaining stale short readiness gate in the production EQ measurement helper. Other fixtures already use the experimentally validated 1,000 ms warm-up plus 128 contiguous callbacks, which achieved 10/10 contiguous armed captures in the readiness A/B. Commit `0fdfda85a332783d326c4a0ad1db47371720c5ce` updates only the EQ verification fixture to that gate and strengthens its assertion to require at least 128 callbacks while reporting the actual count. The zero-drop/contiguous acceptance assertion is unchanged; no production DSP, EQ coefficients, routing or capture thresholds were changed.

This is a source-supported correction, not yet a verified fix. A new run on the corrected head must pass the EQ measurement at default, 44.1 kHz, 48 kHz and 4× CPU. The separate latest-head run `53300536863` is still executing the readiness A/B at the time of this report update; its downstream matrix is pending. The corrected push is queued for its own validation under the queue-not-cancel workflow policy.

The same completed run provides useful individual-effect evidence: manual reverb send 0.7 produced a measurable post-pause wet tail (early RMS 0.002928, followed by decreasing later windows), and Echo Out's negative control measured dry RMS 0.04016 with wet RMS 0 when sends/feedback were disabled. The positive Echo Out capture was contiguous and measured the expected dry attenuation and wet repeats. These do not close the combined Echo Out + fade or reverb + loop gates.

Stage 1 remains **not accepted**. Keep the order: complete robust audio-engine verification first, then detection, then DJ techniques. Do not merge draft PRs or relax capture-integrity criteria.


### Corrected-head run identity check

The active run `53300536863` is still executing the 20-trial readiness A/B step, but its immutable `head_sha` is `052ee5428fe568cb9f83aac096d4c2f29110eb10` (the concurrency workflow change), not the later EQ-fixture correction `0fdfda85a332783d326c4a0ad1db47371720c5ce`. GitHub currently associates that run with PR #18's updated head metadata, but this does not mean the run checked out or tested the newer commit. A commit-specific workflow-run query for `0fdfda85...` returned no run. Therefore the EQ readiness correction remains unvalidated until a new run whose actual `head_sha` is `0fdfda85...` or a descendant completes the matrix.

A source scan also found remaining 250 ms / 32-callback gates in the Echo Out PCM control/positive capture fixtures. Those captures passed in run `53300394479`, including the negative control and positive Echo Out measurements, so they are not the cause of the 48 kHz low-EQ failure. Keep them as a separately tracked capture-stability audit; do not conflate their presence with a proven production effect defect. The corrected EQ fixture is the only code change made in response to this run's actual failure.


## Corrected EQ-readiness fixture: exact-head CI run started — 2 January 2027

A commit-specific run now exists for the corrected source head `0fdfda85a332783d326c4a0ad1db47371720c5ce`: run `53302901171` is pending behind the in-flight queue-not-cancel run `53300536863`. This resolves the earlier concern that the correction had no push-triggered run; do not confuse the older run's SHA with this exact-head run.

The older run `53300536863` has advanced beyond readiness A/B, artifact upload and lifecycle (all passed), but its 44.1 kHz profile has now failed. Its 48 kHz profile is currently running; 4× CPU is pending. The job-log endpoint still returns BlobNotFound while the job is active, so the 44.1 kHz failure's assertion and diagnostics are not yet available. No root cause can responsibly be assigned, and no code change has been made for this new failure. After the run completes, retrieve the complete log and relevant PCM artifact, identify the exact failing capture/observer and compare it with the successful default profile before deciding whether this is another fixture-readiness mismatch or a real engine issue.

The exact-head corrected run `53302901171` must then complete the full matrix. The EQ gate change is not considered fixed merely because the commit exists. Keep the zero-drop requirement, keep PR #18 draft, and keep Stage 1 unaccepted until the corrected-head matrix passes.


### Follow-up matrix poll — 48 kHz passed; 44.1 kHz failed; 4× CPU still running

A later step poll of run `53300536863` confirms that the 48 kHz profile completed successfully, while the 44.1 kHz profile remains the sole completed failing matrix step. The 4× CPU-emulation step has started and is still in progress. The transition PCM/event trace artifact was uploaded successfully (artifact ID `18467248561`, approximately 79.9 MB); its contents have not yet been downloaded/reviewed. The 44.1 kHz failure log still cannot be downloaded while the job is active (BlobNotFound).

Crucially, run `53300536863` tested immutable head `052ee5428fe568cb9f83aac096d4c2f29110eb10`, which predates the EQ readiness fixture correction at `0fdfda85a332783d326c4a0ad1db47371720c5ce`. Thus its 44.1 kHz result does not test the corrected 1s/128-callback EQ fixture. The exact corrected-head run `53302901171` remains queued and is the authoritative validation for that change. Do not attribute the 44.1 kHz failure to production EQ or declare the correction effective until its own run completes. No further source change is justified from the currently available evidence.


## PR #18 44.1 kHz failure diagnosis and Echo Out fixture correction — 2 January 2027

The completed log for run `53300536863` is now available. The failing 44.1 kHz lifecycle invocation failed in the **positive Echo Out dry/wet PCM capture**, not in channel EQ. The exact assertion was `Echo Out dry/wet PCM capture integrity failed`. Both the dry observer (deck chopper-gate output) and wet observer (delay-filter output) reported `droppedFrames=384` at 44.1 kHz, i.e. three 128-frame render quanta. Both captures had the same frame bounds and callback count. This invalidated the measurement before Echo Out attenuation/repeat assertions; it is not evidence of incorrect Echo Out DSP.

The same run contains a later 44.1 kHz lifecycle invocation in which the positive Echo Out dry and wet captures were both contiguous with zero dropped frames and the audible checks passed (dry RMS 0.189241 before, 0.00000379 after; first two wet repeat windows 0.01968 and 0.02028 RMS). Its 48 kHz Echo Out capture was also contiguous with zero drops. Manual reverb captures were contiguous, and all low/mid/high EQ measurements passed at 44.1 kHz. The intermittent nature and matching dry/wet gap are consistent with an observer/render scheduling discontinuity, but without callback-level gap ranges they do not establish whether the underlying render timeline or the capture observers caused it.

Source inspection found the positive Echo Out dry and wet capture taps still used the weaker 250 ms / 32-callback readiness gate, despite the validated 1,000 ms / 128-contiguous-callback gate used by EQ and manual reverb. The negative-control taps used the same weaker gate. This is the actionable test-fixture inconsistency. Commit `f45539260816e6e745e8e7c24239a95ea471fe60` updates all four Echo Out taps (positive dry/wet and negative-control dry/wet) to 1,000 ms and 128 contiguous callbacks, and strengthens the readiness assertions accordingly. It also adds gap ranges, readiness frame/index and arm frame/index to the positive Echo Out integrity diagnostic so any recurrence can be located rather than inferred from a dropped-frame total. The zero-drop/contiguous capture acceptance condition is unchanged. No production audio graph, DSP, EQ, Echo Out scheduling or transition code was changed.

This is a targeted fixture correction supported by source comparison and prior readiness A/B evidence, **not yet a verified fix**. A fresh full matrix run on commit `f4553926...` is required. The exact EQ-correction run `53302901171` is independently in progress on SHA `0fdfda85...`; its outcome must be recorded separately. Stage 1 remains unaccepted until the current-head lifecycle, default, 44.1 kHz, 48 kHz and 4× CPU matrix all pass with zero-drop captures. Do not begin detection or DJ-technique work yet.


## Follow-up: Echo Out 44.1 kHz capture-gap diagnosis refined — 2 January 2027

The complete failed job log for run `53300536863` (immutable tested SHA `052ee5428fe568cb9f83aac096d4c2f29110eb10`) confirms the first 44.1 kHz lifecycle attempt failed at the positive Echo Out PCM integrity assertion. Both dry and wet taps reported the same 384 dropped frames (three 128-frame quanta), with identical capture bounds and callback counts. This is a real capture-integrity failure; the assertion prevented the signal-level Echo Out checks from being accepted for that attempt.

The same job later repeated the 44.1 kHz lifecycle and produced zero dropped frames in both taps; dry attenuation and first/second wet-repeat windows then met their signal checks. The 48 kHz invocation also produced zero dropped frames and passed its signal checks. These later passes show the failure is intermittent, not that the first failure can be ignored. The prior hypothesis that short readiness alone caused it is not established: the failed attempt already used the 1,000 ms / 128-contiguous-callback gate in the later source state shown in the fixture, and the evidence points to an intermittent common render/capture timeline gap. The exact underlying cause (AudioWorklet callback scheduling versus capture-worklet/observer behavior) remains unproven.

The current diagnostic correction is already committed on PR #18 as `f45539260816e6e745e8e7c24239a95ea471fe60`: all positive and negative Echo Out taps use the 1s/128-callback readiness gate, and the positive capture emits `ECHO_OUT_CAPTURE_INTEGRITY` including per-observer gap ranges, readiness callback/frame, arm callback/frame, callback counts and frame bounds. The zero-drop acceptance rule remains strict. This instrumentation is intended to identify whether future dry/wet gaps have matching exact frame ranges; it is not a production DSP fix and is not yet validated.

Run identities matter: run `53302901171` is testing SHA `0fdfda85a332783d326c4a0ad1db47371720c5ce` (EQ readiness correction) and was still in progress at the latest poll. Run `53304233260` is the exact-head run for `f45539260816e6e745e8e7c24239a95ea471fe60` (Echo Out readiness + gap diagnostics) and is queued. The first run does not validate the later Echo Out instrumentation commit. No new source change is justified until the diagnostic run reports the gap ranges and callback telemetry.

Stage 1 remains **not accepted**. Preserve the order: audio engine robustness first, detection second, DJ techniques third. Keep PR #18 draft and do not merge or relax PCM acceptance.


## Latest CI poll — exact-head verification still in readiness experiment — 2 January 2027

At 13:35 UTC, run `53302901171` (tested SHA `0fdfda85a332783d326c4a0ad1db47371720c5ce`) remains in progress. Typecheck, unit tests, production build, Chromium setup, crossover render, PCM calibration, same-context observer comparison, no-copy topology, and phrase-fade capture have passed. The 20-trial readiness A/B step (5 immediate, 10 gated, 5 delayed contexts) is still running; artifact upload, lifecycle, 44.1 kHz, 48 kHz and 4× CPU steps have not started. The log endpoint is still unavailable while the job is active. This run is the EQ-readiness head and does not include the later Echo Out gap-range instrumentation.

Run `53304233260`, exact head `f45539260816e6e745e8e7c24239a95ea471fe60`, remains queued and has not yet created a job. It is the authoritative run for the Echo Out readiness and gap-diagnostics correction. Do not describe either correction as validated until its own exact-head run completes the full matrix.

No further code patch is justified by the current evidence. The matching 384-frame dry/wet gap remains consistent with a shared AudioContext render-timeline interruption, but the underlying cause is not yet isolated. In particular, the 1s/128-callback readiness gate is a capture-start criterion, not proof that callbacks cannot later be skipped. The new telemetry must be used to correlate the exact gap frames and callback deltas before changing production graph or DSP code. Preserve strict zero-drop acceptance; Stage 1 remains open.



## Readiness A/B artifact inspection — 2 January 2027

Run `53302901171`, immutable tested SHA `0fdfda85a332783d326c4a0ad1db47371720c5ce`, has completed its 20-context readiness A/B and artifact-upload steps. I downloaded and inspected artifact `production-phrase-fade-pcm-and-trace` (ID `18469016479`; 20 per-trial trace JSON files).

The exact per-trial result is:

| Capture mode | Fully contiguous armed captures | Transition windows contiguous |
|---|---:|---:|
| Immediate attach/start | 0/5 | 5/5 |
| 1 s warm-up + 128 contiguous callbacks | 10/10 | 10/10 |
| Delayed context/attach control | 2/5 | 5/5 |

All 20 traces reported no telemetry overflow. Immediate trials each contained a 384- or 512-frame gap beginning at the first armed callback boundary. The gated trials armed after callback indices 341–345; their capture intervals then had zero dropped frames and no gap ranges. The delayed controls are important: despite waiting before attachment, 3/5 still contained later 128- or 384-frame gaps. Therefore, simply delaying attachment is not a reliable correction.

This materially narrows the result. The 1s/128-contiguous-callback gate is strongly supported as a reliable *capture arming strategy* in this 10-trial group, while immediate arming is not. It does **not** prove that the underlying AudioContext never experiences later timeline discontinuities: the delayed controls show gaps can occur after startup, and this artifact's readiness A/B traces do not include the new independent timeline probe used by the manual-reverb diagnostic. Do not claim a production audio dropout or its absence from these observer traces alone.

The A/B step and artifact upload are successful. The real engine lifecycle step has also passed. At the latest poll, the default 44.1 kHz profile was still running; 48 kHz and 4× CPU remained pending. Thus this is not a full-matrix pass and does not yet validate the corrected EQ fixture across all profiles.

No production DSP change is justified by this A/B. Retain the 1s/128-callback gate, preserve strict zero-drop capture acceptance, and inspect the exact Echo Out/manual-reverb gap diagnostics from the separate `f4553926...` run when it starts. Continue through 44.1 kHz, 48 kHz and 4× CPU before deciding whether a code fix is needed. Stage 1 remains unaccepted.


### Corrected EQ-readiness run: sample-rate matrix advancing — 2 January 2027

A fresh job-step poll of run `53302901171` (immutable tested SHA `0fdfda85a332783d326c4a0ad1db47371720c5ce`) confirms:

- Steps 1–17 passed, including typecheck, unit tests, production build, Chromium/PCM setup, observer/topology checks, stable-readiness phrase-fade capture, 20-trial readiness A/B, artifact upload and real engine lifecycle.
- The 44.1 kHz engine profile (step 18) completed successfully.
- The 48 kHz profile (step 19) is in progress.
- The 4× CPU-emulation profile (step 20) has not started.

This is exact-head validation of the 1s/128-callback EQ fixture through lifecycle and 44.1 kHz, but it is not a full-matrix pass. No DSP signal failure has been reported in the completed steps. Do not mark the EQ correction fully accepted until 48 kHz and 4× CPU complete.

The Echo Out diagnostic run `53304233260`, exact SHA `f45539260816e6e745e8e7c24239a95ea471fe60`, remains pending behind the active run on the same branch. Its independent gap-range instrumentation has not yet executed. Do not interpret the queue as a test result.

No source patch is warranted from this status snapshot. Keep PR #18 draft, maintain zero-drop capture validity, and await the 48 kHz/4× results followed by the exact-head Echo Out diagnostic. Stage 1 remains blocked.


### Timeline-probe finding: later AudioWorklet frame discontinuity — 2 January 2027

A fresh poll completed run `53302901171` (tested SHA `0fdfda85a332783d326c4a0ad1db47371720c5ce`). Typecheck, unit tests, build, browser setup, crossover render, PCM calibration, observer comparison, no-copy topology, phrase fade, readiness A/B, artifact upload, lifecycle and 44.1 kHz passed. The 48 kHz step and 4× CPU-emulation step both failed. The first surfaced failure is the manual-reverb PCM integrity assertion: the capture contained 256 dropped frames, so the signal measurement is invalid and the job cannot be counted as a reverb DSP failure or pass.

The new independent worklet probe captured a concrete timeline anomaly while the AudioContext reported `running` and the page was `visible`. Around the discontinuity, its callback telemetry recorded:
- callback 619: `currentFrame=4608256`, previous end `4608384`, delta `-128`;
- callback 620: the same `currentFrame=4608256`, again delta `-128`;
- callback 621: `currentFrame=4608640`, previous end `4608384`, delta `+256`.

The independent probe and capture tap both observed the same 256-frame gap (capture interval `[4608384,4608640)`); the probe also counted two overlapping/backward callbacks. This is stronger than a capture-only discrepancy: two independent AudioWorklet observers on the same AudioContext/source branch recorded the same discontinuity. It is still not proof of an audible output dropout, and it does not yet identify why Chromium delivered duplicate/backward `currentFrame` values. The 1s/128-contiguous-callback readiness gate is therefore a startup arming improvement, not a cure for later render-timeline discontinuities.

The source review confirms that both test observers independently derive frame continuity from AudioWorklet global `currentFrame`; the tap rejects any positive gap, while the independent probe also counts overlaps. No production DSP graph change is justified by this evidence. The next exact-head run `53304233260` (SHA `f45539260816e6e745e8e7c24239a95ea471fe60`) is now running and includes the strengthened Echo Out readiness/gap diagnostics. Wait for its full 44.1/48 kHz and 4× matrix and inspect its own callback traces before deciding whether the anomaly is reproducible across fixtures or is isolated to the manual-reverb workload.

Do not weaken the zero-dropped-frame acceptance criterion, do not discard negative deltas as harmless, and do not label this a production DSP defect without output-path evidence. Stage 1 remains unaccepted; no detection or technique work should begin before audio-engine acceptance. PR #18 remains draft and unmerged.


## Exact-head Echo Out diagnostics run: latest poll — 2 January 2027

Run `53304233260` is testing the exact PR #18 head `f45539260816e6e745e8e7c24239a95ea471fe60`. At the latest poll, job `165081675742` remains in progress. Steps 1–14 have passed: typecheck, unit tests, production build, Chromium setup, production crossover render, bounded PCM calibration, same-context observer comparison, no-copy PCM topology, and stable-readiness phrase-fade capture. Step 15, the 20-trial readiness A/B (5 immediate, 10 gated, 5 delayed contexts), is still running. Artifact upload and lifecycle/sample-rate/4× CPU steps have not started; no artifacts are available yet.

The job-log endpoint currently returns BlobNotFound while the job is active. This is an availability limitation, not a test result. Do not infer a pass or failure from the missing live log. The prior exact-head run `53302901171` remains the relevant completed evidence for the separate EQ-fixture correction: its 48 kHz manual-reverb capture showed the independently corroborated 256-frame AudioWorklet timeline gap, with duplicate/backward callback frame positions. The 4× CPU step was marked failed after that earlier matrix failure; there is no independent evidence yet of a distinct 4× CPU defect.

PR #18 remains open, draft and unmerged. PR #19 and PR #20 also remain open, draft and unmerged. No production-code patch is justified while the exact-head diagnostic run is still executing. Preserve strict contiguous/zero-drop PCM acceptance and do not relabel an observer-timeline failure as an audible DSP failure. Next action is to retrieve the readiness artifact and complete job log after run `53304233260` advances, then compare exact gap ranges and callback telemetry before deciding whether any production fix is warranted. Stage 1 remains unaccepted; detection and DJ-technique work remain blocked behind audio-engine acceptance.


## Web Audio real-time failure research — 2 January 2027

A separate research note has been added at `docs/research/WEB_AUDIO_REALTIME_FAILURE_ROOT_CAUSE_RESEARCH_2027-01-02.md` (commit `db833ceaad03454e8da2a1ce995fcd6be0e55a0d`). It compares our exact 48 kHz callback evidence with the Web Audio frame-clock specification, Chrome's real-time worklet profiling guidance, AudioPlaybackStats, SharedArrayBuffer/ring-buffer design patterns, and a related (not identical) Chromium timestamp issue.

The key new finding from source review is that our verification taps are not transparent observers: each adds an AudioWorkletNode connected to the destination with silent output; the PCM tap also copies samples and records telemetry in the render callback, while the timeline probe adds another worklet. This may perturb the renderer. The current evidence does not tell us whether the same frame anomaly occurs in the production graph without observers. The 256-frame gap remains a proven observer-timeline anomaly, not yet a proven audible output dropout.

The research recommends a randomized A/B matrix (no observer; timeline-only; PCM tap with copy disabled; PCM tap with copy enabled; both observers), combined with Chrome tracing and AudioPlaybackStats before/after counters, plus a separate output-path/physical-loopback waveform check. It also recommends OfflineAudioContext for deterministic DSP checks and real-time/physical-device tests only for scheduling, latency and underrun claims. No production DSP patch is recommended until those measurements isolate the cause. Keep strict PCM validity, and do not count the 4x CPU profile as an independently demonstrated failure unless its own assertion executed.

Research source references and the full hypothesis/experiment matrix are in the linked research note. Stage 1 remains unaccepted; detection and DJ-technique work remain blocked behind audio-engine acceptance.


## Follow-up: observer-readiness A/B run 53304233260

The artifact was inspected separately from the earlier run. The 20 trial results were:
- Immediate attach/start: 0/5 whole-capture contiguous; 5/5 transition-window contiguous.
- One-second warm-up plus 128 contiguous callbacks before arming: 9/10 whole-capture contiguous; 10/10 transition-window contiguous.
- Three-second delay before attaching the observer, then immediate start: 0/5 whole-capture contiguous; 5/5 transition-window contiguous.

The delayed control is important: waiting for production playback to run before attaching the observer did not fix the startup discontinuity. The observer was still armed immediately after its own attachment. Only the gated arm awaited its readiness signal. This strengthens the observer-attachment/arming-boundary hypothesis, but does not prove the underlying callback scheduling cause.

The one gated outlier contained a 128-frame forward gap and one backwards overlap. Keep the zero-gap/zero-overlap standard; the readiness gate is not yet reliable enough to be accepted as a universal fix. All 20 transition-window extracts were contiguous, which is a narrower result than whole-capture integrity and must be reported separately.

The artifact reports `playbackStatsSupported=false` in headless Chromium, so there is no AudioPlaybackStats underrun corroboration from this run.

At the time of this evidence snapshot, run 53304233260 had passed typecheck, unit tests, production build, browser setup, observer comparison, no-copy topology, stable-readiness phrase-fade capture and lifecycle. The 20-trial A/B diagnostic step failed its strict assertion. 44.1 kHz was in progress; 48 kHz and 4x CPU were still pending. Do not report the overall workflow as passed or failed until it completes.


### Run 53304233260: later matrix status snapshot

A subsequent poll showed the 44.1 kHz verification step completed with **failure**. The 48 kHz step was still in progress and 4x CPU emulation had not started. The job itself remained in progress. No completed logs or 44.1 kHz failure artifact had yet been returned, so the cause of the 44.1 kHz failure is **unknown** at this snapshot. Do not infer that it is the same startup gap, a DSP fault, or a separate CPU issue until the completed job logs/artifacts are inspected.
