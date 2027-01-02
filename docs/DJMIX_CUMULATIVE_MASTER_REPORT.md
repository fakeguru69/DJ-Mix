# DJ-Mix cumulative engineering report

**Project:** FakeGuru69/DJ-mix  
**Last updated:** 2027-01-02  
**Required order:** (1) robust audio engine, (2) robust detection engine, (3) robust DJ-technique intelligence.

This file is cumulative. New batches append dated findings and preserve prior entries; do not replace history with a latest-only summary.

## Current gate

**Stage 1 audio engine: NOT PASSED.** Detection and DJ-technique implementation remain blocked. Keep PRs #5–#8 draft/unmerged and do not merge to `main` without the user's explicit approval.

## Batch index

- [Batch 003 — Mixxx audio-engine architecture study](batches/DJMIX_BATCH_003_MIXXX_AUDIO_ENGINE_ARCHITECTURE_RESEARCH.md), 2027-01-02.

- [Batch 001 — adversarial review of manual reverb PCM acceptance](batches/DJMIX_BATCH_001_MANUAL_REVERB_PCM_REVIEW.md), 2027-01-02.
- [Batch 002 — expanded manual-reverb PCM envelope and deck-isolation test](batches/DJMIX_BATCH_002_MANUAL_REVERB_PCM_ENVELOPE.md), 2027-01-02.

## Cumulative findings

### Batch 001 — 2027-01-02

- PR #8 adds per-deck low/mid/high channel EQ and independent manual reverb sends.
- The added real-engine EQ tone capture is useful direct production-graph evidence for selected frequencies and levels; broader combined-tool acceptance remains open.
- The manual-reverb test was a useful positive-output smoke check, but one post-pause RMS window did not characterize decay envelope, residual noise, stereo behaviour, A/B isolation, ramp behaviour, delay contamination, abort/reuse, or both sample rates.
- No production code change or new CI run was claimed in this batch.

### Batch 002 — 2027-01-02

- Expanded PR #8's live-browser production PCM fixture to collect four post-pause windows (early, short, middle, late), with per-window RMS, sample peak, and stereo correlation.
- Added explicit zeroing/assertions for both deck delay sends and shared delay feedback before the manual-reverb capture, reducing delay contamination.
- Added checks that Deck A and Deck B use distinct manual-reverb send nodes and can hold different commanded values and snapshots (0.2 versus 0.4).
- During the wet/dry capture, the non-target deck's manual send is set to zero and checked after pause.
- Kept decay-envelope metrics diagnostic rather than imposing an unvalidated monotonicity/decay-time threshold. Real browser PCM baselines must be observed before product acceptance thresholds are selected.
- Commit: [0022bde](https://github.com/FakeGuru69/DJ-mix/commit/0022bde5d1676eb3585f3ece2b3ebed24afd97dc).
- **CI for commit 0022bde is not yet verified.** The latest visible Actions run began on an earlier head; do not treat it as evidence for this commit. Vercel also reported a deployment rate limit, which is separate from the GitHub Actions test result.
- Remaining: ramp-up/down PCM response, abrupt stop/transition abort/deck reuse, explicit sample-rate coverage on the exact head, full CI, physical-device checks, and combined-tool/loop/clipping acceptance.

## Evidence discipline

Distinguish unit/mocked tests, source guards, OfflineAudioContext renders, live-browser production-graph PCM, browser CPU emulation, physical-device testing, and representative-track listening. Never promote one evidence level into another.


### CI follow-up — 2027-01-02

- Run [#53246694240, attempt 2](https://github.com/fakeguru69/DJ-Mix/actions/runs/53246694240), targeting `0022bde`, has since ended **cancelled**, not passed. Before cancellation, steps 1–14 completed successfully; step 15 was still in progress. Steps 16–20 did not complete. No PCM/event-trace artifacts were published. This run is incomplete evidence, not a product failure verdict and not an acceptance pass.
- PR #8 advanced after that run. The current branch head is [`cc07b50`](https://github.com/FakeGuru69/DJ-mix/commit/cc07b50b18cf6ffe772bd121119de4d777c716c2), following `0d640e9` (master-headroom baseline correction) and then `cc07b50` (initializes production deck state before EQ PCM measurement).
- A fresh Actions run [#53247137161](https://github.com/fakeguru69/DJ-Mix/actions/runs/53247137161) targets the current `cc07b50` head. At the latest check it was queued; no tests had yet been verified on that head.
- The current status/next-actions document was updated in commit [`84703cc`](https://github.com/FakeGuru69/DJ-mix/commit/84703ccc6189c38ddca76c25b1f0f0b2bbbeb394).
- Gate remains unchanged: Stage 1 NOT PASSED; Stage 2 and 3 blocked; PR #8 unmerged; `main` untouched.


### Current-head CI progress — 2027-01-02

- Run [#53247137161](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53247137161) targets exact PR #8 head `cc07b50b18cf6ffe772bd121119de4d777c716c2`.
- Steps 1–11 passed (setup, dependency install, typecheck, unit tests, production build, Chromium installation, production crossover render and PCM capture calibration).
- Step 12, same-context production observer comparison under transition load, was still running at latest poll. Steps 13–20 were pending. Job logs were not yet downloadable; no PCM observer metrics or audio-quality verdict is claimed.
- Earlier run #53246694240 on `0022bde` was cancelled before completion and is not an acceptance pass.
- Stage 1 remains NOT PASSED; Stage 2 and Stage 3 remain blocked.

### Current-head CI failure — 2027-01-02

- Run [#53247137161](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53247137161), exact PR #8 head `cc07b50b18cf6ffe772bd121119de4d777c716c2`, passed steps 1–13.
- Step 14, production phrase-fade PCM capture after 1-second/128-callback AudioWorklet readiness, **failed**. Step 15 readiness A/B was still running; steps 16–20 had not run at the check.
- Job logs were not yet downloadable (BlobNotFound while active), and no artifacts were listed. Root cause and PCM metrics are unknown. This is a real CI failure, but not yet proof of a production audio defect; classify it only after reading the browser result, telemetry and logs.
- Next: allow step 15 to finish; retrieve logs/artifacts; diagnose the exact step-14 assertion and capture trace. Do not weaken the gate or change production audio code speculatively.
- Stage 1 remains NOT PASSED; Stage 2/3 blocked; PR #8 draft/unmerged; `main` untouched.


### Readiness A/B diagnostic inspection — 2027-01-02

- At 04:22 UTC, exact-head run #53247137161 remained `in_progress`; step 14 was failed and step 15 remained in progress. Steps 16–20 had not started; no artifacts were listed and logs remained unavailable.
- Inspected the readiness A/B runner. It runs 20 sequential fresh Chromium contexts (5 immediate, 10 gated at 1 s / 128 contiguous callbacks, 5 delayed attachment at 3 s). It exports per-trial metrics and callback traces, and separately checks full armed-capture continuity and transition-window continuity. Its aggregate exit condition requires metrics, callback trace, and contiguous transition window for every trial.
- This experiment can localize startup/observer timing sensitivity; it cannot by itself establish physical output continuity or DJ technique quality. Do not treat the step-14 failure as a production-engine defect until its error and trace are available.
- Next: wait for the current run, inspect logs and A/B artifacts, then fix the evidenced cause. Do not start another workflow and risk cancelling this run.


### Batch 003 — Mixxx audio-engine architecture study — 2027-01-02

- Studied Mixxx's public engine and effects architecture as a mature open-source reference: real-time callback discipline, independent deck/channel objects, central mixer/buses, explicit pre-/post-fader effects and EQ topology.
- Translated these principles into DJ-Mix verification criteria without proposing a wholesale rewrite or treating native C++ callback design as directly portable to Web Audio.
- Added graph-routing, deck-isolation, effect-tail ownership, real-time safety, headroom, sample-rate, CPU and physical-device checks to the engineering review criteria.
- Research note: [Batch 003](batches/DJMIX_BATCH_003_MIXXX_AUDIO_ENGINE_ARCHITECTURE_RESEARCH.md).
- Stage 1 remains NOT PASSED. Current exact-head phrase-fade capture failure and readiness A/B experiment remain the immediate blocker; Stage 2/3 stay blocked.


### Open-source DJ engine source review — Mixxx

A direct source review of Mixxx revision `c639375e5bfe3a642beda3ee8a7572a26c51b11f` was added at `docs/research/MIXxx_AUDIO_ENGINE_REFERENCE_NOTES.md` (commit `f0227e5`). The note records signal-chain ordering, post-fader effect-tail behaviour, buffer-level gain ramps, preallocated real-time mixer buffers, callback telemetry, and sample-position-based loop state. It derives tests for DJ-Mix but does not claim Mixxx's native architecture can be copied directly into Web Audio. This is parallel reference research; the current phrase-fade CI failure remains unresolved and Stage 1 remains blocked.


### Current-head CI re-poll — 2027-01-02 04:24 UTC

- Re-polled job 164895803276 in run [#53247137161](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53247137161), still testing exact head `cc07b50b18cf6ffe772bd121119de4d777c716c2`.
- Steps 1–13 are now confirmed complete and successful, including the observer comparison and production PCM topology measurement.
- Step 14 remains failed: phrase-fade PCM capture after the 1-second / 128-contiguous-callback readiness gate. Step 15's 20-trial immediate/gated/delayed readiness experiment remains in progress; steps 16–20 remain pending.
- The artifact list is empty and job-log retrieval still returns BlobNotFound while the job is active. Exact failure assertion, PCM metrics and event trace remain unknown. This is not sufficient to diagnose a production defect.
- Do not push a new run, weaken assertions or alter production audio speculatively. Once this job finishes, retrieve its logs and trace; then fix the evidenced cause and rerun the exact updated head.
- Stage 1 remains NOT PASSED; Stage 2/3 blocked; PR #8 remains draft/unmerged; `main` untouched.


### Readiness A/B harness review — 2027-01-02

- Inspected the exact-head CI workflow and the 20-trial readiness A/B runner. The A/B runner launches 20 fresh Chromium/Vite child processes sequentially, using ports 4200–4219; each underlying browser runner can wait up to 90 seconds for its browser result. The enclosing GitHub Actions job timeout is 20 minutes.
- The A/B script currently has no explicit per-child timeout. A stalled child could therefore consume the job's overall timeout. Record this as a test-harness robustness item for a later isolated change; it does not establish the cause of the already-failed step 14.
- Artifact upload is a later workflow step (step 16), after the A/B experiment (step 15). Thus no uploaded artifacts while step 15 is running is expected; step 14 may already have written local files that are not yet published.
- No code changed and no new workflow was launched, preserving the current run's evidence. Await complete logs/artifacts before diagnosing the phrase-fade failure. Stage 1 remains NOT PASSED; Stage 2/3 blocked.


### Completed current-head CI diagnosis — 2027-01-02

Run [#53247137161](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53247137161) completed with **failure** on SHA `cc07b50b18cf6ffe772bd121119de4d777c716c2`. Steps 1–13 passed; step 14 failed; step 15 completed; step 16 uploaded the PCM/trace artifact; steps 17–20 failed.

- The primary readiness-gated phrase-fade capture was clean: 341 contiguous worklet callbacks at readiness, 0 dropped PCM frames, 11.189 s at 44.1 kHz, RMS 0.09751, peak 0.7470. Its 170,710-frame transition window was contiguous.
- Step 14 failed later in the same browser test because a deck-pair capture contained a 128-frame absolute-frame gap. The test correctly refused to compute envelope windows from discontinuous PCM. Do not conflate this later observer gap with the clean primary capture or claim that physical programme output dropped.
- The 20-trial A/B experiment passed its defined transition-window integrity criterion 20/20. Full armed-capture continuity was 10/10 gated, 0/5 immediate, 0/5 delayed; total armed gaps were 0, 2,432 and 2,176 frames respectively. In this CI environment, the 1-second / 128-callback gate materially improved observer continuity. It is not proof of physical output continuity.
- Lifecycle verification failed at neutral low-EQ reconstruction: measured −77.964 dB versus expected −2.499 dB ±0.45 dB, effectively silent. Low-EQ capture readiness and contiguity checks passed at the tested 0, +6 and −12 dB settings before the reconstruction assertion. Do not widen the tolerance; isolate the active deck, graph routing and measurement window.
- Explicit 44.1 kHz, 48 kHz and 4× CPU steps also failed. Their individual errors remain to be inspected rather than assumed to share one cause.
- The 79.9 MB artifact was downloaded and inspected; it contains primary PCM/trace plus per-trial A/B traces and transition-window WAVs.

**Important head mismatch:** PR #8 currently reports head `d2baa4e8373605883220f2795ef4727841725dba`; this run tested `cc07b50b18cf6ffe772bd121119de4d777c716c2`. Therefore the completed failure is evidence for the latter SHA, not the current PR head. Re-run the full suite on the actual current head after investigating the failures. Stage 1 remains NOT PASSED; Stage 2/3 blocked; PR #8 draft/unmerged; `main` untouched.


### External parallel audit — Claude batch 001: transport de-click — 2027-01-02

The user supplied Claude's cumulative report and batch 001. This is a separate, unmerged implementation branch, not part of PR #8 and not yet integrated into the tested PR #8 head.

- Claude commit [9952492](https://github.com/fakeguru69/DJ-Mix/commit/9952492627ed9bfda1c843f22a46e6aff0c62fe5) on `claude/stage1-declick` adds an 8 ms master delay plus a short output gate to reduce hard edges on Pause, seek, Resume and cancel; seek/cancel during a mix also clears and reconnects the shared echo loop. The design adds 8 ms latency to all output, including recording.
- Claude reports 16/16 post-change transport-declick test cases passing and GitHub run [#53248328293](https://github.com/fakeguru69/DJ-Mix/actions/runs/53248328293) successful on `9952492`. Tests used a steady 1 kHz tone on desktop/Linux and GitHub CI; no phone test or listening assessment was performed.
- Reported edge ratios after the change were approximately 1.0–1.8 across Pause, seek, Resume, Phrase Fade pause/seek, bass-swap cancel and echo-out seek; the pre-change values were substantially larger in most cases. The report also measured echo-out seek residual at 0.125 after the fix, matching its stated normal level.
- Claude explicitly corrected two earlier audit errors: echo/reverb tails after Pause are intended and tested, not a defect; and the old-song-to-silence finding applies only to pitch-corrected-copy cases for Phrase Fade, bass swap, filter blend and harmonic fade, not echo out, drop swap or vinyl brake.
- Outstanding code-reading-only concerns in that report: echo-freeze repeat level, changing echo timing during an active echo-out, instantaneous live filter type switch, fake-out volume drop and scrub stop. Phrase Fade shape acceptance, recording-gap cause, true-peak measurement and physical-phone testing also remain open.
- Claude's report states that `9952492` text-merges with PR #6 and that PR #8's workflow file conflicts at the time of its check. A clean text merge is not runtime evidence. Do not merge or cherry-pick this branch into PR #8 until its 8 ms global latency trade-off and interaction with PR #8's latest graph, CI and PCM capture tests are evaluated on a combined head.

**Evidence boundary:** this is a separate desktop/CI result on Claude's branch. It does not establish that the change is present in PR #8, that combined branches pass, that phone output is click-free, or that Stage 1 passes. Stage 1 remains NOT PASSED; Stage 2/3 remain blocked.


### Claude transport de-click implementation — independent code review — 2027-01-02

Reviewed the actual `9952492` commit patch and relevant `djAudioEngine.ts` call paths, in addition to the supplied batch report.

**What the patch actually does:** it inserts a 384-frame master delay before the headroom/compressor/peak-guard/output chain, then automates a master transport gate. The delay is approximately 8.71 ms at 44.1 kHz and 8.00 ms at 48 kHz. It applies to the complete signal path, not only the deck source being stopped. Echo has a newly isolated return gain; `flushEcho()` temporarily mutes that return and sets feedback to zero before restoring the configured neutral feedback value. Pause does not unconditionally flush the echo return.

**What the new test establishes:** the new OfflineAudioContext test renders a steady 1 kHz stereo tone through the production engine and tests eight transport scenarios at 44.1 and 48 kHz (16 cases). It compares the largest second-difference edge to a steady-tone baseline and checks post-action programme/tail/silence level. The runner uses the real engine, but synthetic tone and offline rendering do not establish subjective click audibility, physical device output, real-time scheduling under load, or compatibility with PR #8's newer graph.

**Integration questions to verify before adopting the patch:**

1. The fixed delay adds ~8–9 ms to all master output and recording. Measure end-to-end monitoring and recorded-file timing/latency, and ensure any UI/recording timestamps remain correctly aligned.
2. `openTransport()` schedules reopening relative to the current context time, while `startDeckPlayback()` can accept a future `whenCtx`. Verify all future-scheduled starts and rapid successive pause/seek/restart/cancel sequences; the current 16-case test does not cover rapid overlapping gate automation or a source scheduled materially in the future.
3. Verify gate state after repeated operations, particularly cancellation/replacement of existing AudioParam automation. The patch uses `gain.value` after `cancelScheduledValues()`; rendered tests should confirm no discontinuity or premature reopening across repeated commands.
4. Verify echo feedback restoration and wet-return behaviour when delay time or echo-freeze state changes during a flush. The patch restores a fixed neutral feedback value of 0.56; confirm that this is the intended baseline for all relevant states.
5. Verify every non-deck source that routes through the master path (one-shot FX, scrub and any future monitor/preview path) under pause, seek and transport restart. A single master gate changes their timing too.
6. Combine this patch with PR #8 and rerun EQ/reverb isolation, capture continuity, Phrase Fade envelope, lifecycle and CPU tests. A pass on the independent `9952492` branch cannot be transferred to a combined commit.

These are integration-test requirements, not claims that the listed defects are present. No merge/cherry-pick was performed. The transport patch remains separate and unmerged.

### Latest exact-head CI re-poll — 2027-01-02

Run [#53249965990](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53249965990) still tests PR #8 head `e241c0a0a81ea2d9dca71d3154a2443f4cd656a2`. At the latest poll, steps 1–13 were successful; step 14 (production Phrase Fade capture after 1-second / 128-contiguous-callback readiness) remained in progress; steps 15–20 remained pending. GitHub still returned BlobNotFound for the active job logs and no artifact had yet been published. No final test verdict or PCM interpretation is available. Preserve this run and do not push another PR-head commit while it is active.


## Reference architecture research — Mixxx / Web Audio / commercial DJ software — 2027-01-02

### Why the project has repeatedly failed to reach Stage 1

The evidence so far points to a process/verification problem as well as individual code defects. We have been using a broad end-to-end browser job to discover several different classes of failure at once. Some earlier failures were not proof that programme audio was silent: the deck-pair PCM observer had a 128-frame discontinuity and correctly refused to calculate an envelope across a gap. Another earlier lifecycle EQ failure was a silent measurement caused by the test fixture not going through the public transport path; the current PR head now uses cached deterministic audio plus `playTrack()` and asserts active-deck routing. A further phrase-fade issue concerned readiness and capture continuity. These are different failure classes and must not be collapsed into one diagnosis.

We also lack sufficient separation between: (a) deterministic DSP/parameter correctness, (b) graph routing and lifecycle, (c) rendered PCM continuity, (d) recording/observer integrity, (e) real-time CPU/latency, and (f) audible quality on real music/devices. A green result in one category does not prove the others.

### Findings from Mixxx source inspection

Inspected upstream Mixxx `src/engine/enginemixer.cpp`, `src/engine/channels/enginedeck.cpp`, and `src/engine/enginebuffer.cpp` (upstream `main`, retrieved 2027-01-02), alongside the Mixxx Engine Developer Guide.

- Mixxx treats each deck as an EngineChannel with a deck pipeline (EngineBuffer for decoding/playback/loops/cues/sync; EnginePregain; pre-fader effects; metering). The mixer processes active channels, then separately constructs headphone/PFL, talkover and main/crossfader buses, applies bus effects, and handles main/booth/side-chain outputs. This separation makes routing and effect placement explicit.
- The engine guide warns that the audio callback is real-time and blocking I/O or mutex waits can cause audible underruns/xruns. The callback buffer size directly trades latency against processing time.
- Mixxx's stem pipeline applies per-stem gain with ramping and caches the previous gain between blocks. This is an important practical pattern: abrupt control changes need a continuous envelope across callback boundaries, not only a target state update.
- Mixxx's effects framework separates effect instances, effect slots/chains and routing destinations (deck, master, headphone, crossfader buses). This is more extensible and testable than an undifferentiated global effects chain.

References: [Mixxx Engine Developer Guide](https://github.com/mixxxdj/mixxx/wiki/Developer-Guide-Engine), [EngineMixer source](https://github.com/mixxxdj/mixxx/blob/main/src/engine/enginemixer.cpp), [EngineDeck source](https://github.com/mixxxdj/mixxx/blob/main/src/engine/channels/enginedeck.cpp), [EngineBuffer source](https://github.com/mixxxdj/mixxx/blob/main/src/engine/enginebuffer.cpp), [Mixxx Effects Framework](https://github.com/mixxxdj/mixxx/wiki/Effects-Framework).

### Web and commercial reference findings

- Web Audio AudioWorklet executes custom DSP on the audio rendering thread rather than the UI main thread; processor code must handle actual channel/frame array lengths and avoid assuming a fixed block size forever. Reference: [MDN AudioWorklet](https://developer.mozilla.org/en-US/docs/Web/API/AudioWorklet) and [Using AudioWorklet](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Using_AudioWorklet).
- The Web Audio specification lists cumulative latency sources, including internal buffering, AudioWorklet buffering, DelayNode, filters, convolution and compressor look-ahead. This is directly relevant to assessing Claude's global 8 ms transport delay: measure total end-to-end latency and recording alignment, not the delay node in isolation. Reference: [Web Audio API performance considerations](https://webaudio.github.io/web-audio-api/).
- Serato documents the same practical buffer trade-off: lower buffer size improves response but increases CPU load and risk of dropouts. Reference: [Serato Audio settings](https://support.serato.com/hc/en-us/articles/223447488-Audio).
- Algoriddim documents live Neural Mix controls and mobile device support. Its product material attributes mobile real-time source separation to years of dedicated work with AudioShake and platform acceleration; it is not evidence that a similar model can be casually added to this web engine. Keep source separation/detection behind the Stage 1 gate. References: [Neural Mix overview](https://help.algoriddim.com/user-manual/djay-ios/neural-mix/overview), [Algoriddim Neural Mix engineering overview](https://www.algoriddim.com/neural-mix).

### Recommended engineering process change

Stop using a single large browser workflow as the primary debugging loop. Build and run a layered acceptance ladder, with a small targeted test for each failure and the full browser workflow as an integration gate:

1. **Pure math/unit layer:** gain curves, crossfader laws, EQ coefficient/response targets, loop boundary calculations, ramp endpoint/continuity and transition-state decisions. No browser/audio device dependency.
2. **Offline rendered DSP layer:** render known impulses, tones, sweeps and music-like fixtures through the production graph. Assert RMS/peak/frequency response, channel isolation, DC/NaN, clipping, click/edge metrics, latency and tail decay. Include 44.1/48 kHz.
3. **Graph/lifecycle layer:** prove deck routing, effect send/return isolation, source ownership, cancel/reuse, pause/seek/restart, node cleanup and no stale automation. Use public engine commands for fixtures; avoid private source shortcuts that bypass real transport.
4. **Browser real-time layer:** production Chromium/Safari/Firefox as relevant; separately measure actual output continuity and observer/recording continuity. A tap gap must be reported as observer discontinuity unless independent evidence demonstrates output underrun.
5. **Performance layer:** repeat representative combined workloads at normal and constrained CPU, track callback/render deadlines, memory and long-session stability. CPU throttling is a proxy, not a phone certification.
6. **Listening/device layer:** representative full tracks and transitions on actual iPhone Safari and Android Chrome; include external audio routing and recording where supported. Document device/browser/OS/sample rate, subjective defects and measured latency.

Every failure report must identify the layer, exact commit, test fixture, expected/observed values, whether the programme output or only the observer failed, and a minimal reproducer. Fix the narrow cause, add a regression test at that layer, then rerun the integration gate.

### Architecture direction to assess (not yet a code migration)

Use Mixxx as the reference for explicit ownership and routing, adapted to Web Audio rather than copied literally:

- Deck A/B each own transport/source state, pre-gain, channel EQ/filter, channel fader, crossfader assignment and per-deck FX sends.
- Separate buses for deck/channel processing, crossfader/main mix, headphone/PFL (if platform permits), master processing, and recording/analysis taps. Document exact pre/post-fader placement for each effect and tap.
- Effects are explicit units with declared input/output, send/return, wet/dry and tail policy; transport actions must state whether tails are preserved, flushed or stopped.
- All control automation has a defined ramp law, start/end time, cancellation semantics and ownership. No abrupt AudioParam discontinuity unless explicitly intended and tested.
- Real-time render paths do bounded work only: no decoding, file/network I/O, allocation-heavy operations or blocking waits in the audio render callback. Predecode/prewarm off the render path; use AudioWorklet only for DSP that needs custom sample-level behaviour.
- Instrument the programme output and the capture/recording observer independently. Report audio output gaps and capture gaps as separate metrics.

### Current CI update

Exact PR #8 head remains `e241c0a0a81ea2d9dca71d3154a2443f4cd656a2`, run [#53249965990](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53249965990). Latest poll: steps 1–14 passed, including production Phrase Fade capture after stable AudioWorklet readiness; step 15 (20-run immediate/gated/delayed readiness A/B) is in progress; artifact upload and lifecycle/sample-rate/4x CPU checks are pending. The run is not complete; no final Stage 1 verdict.

### Decision

Yes, conduct deeper reference research before large architecture changes, but continue small, evidence-led fixes and tests in parallel. First complete the current CI run. Then freeze the existing Stage 1 graph long enough to produce the layered acceptance matrix above. Do not begin detection or DJ-technique work until audio engine acceptance is complete. Stage 1 remains NOT PASSED.
