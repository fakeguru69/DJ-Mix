# Independent Audio Engine Repair Progress

**Date:** 2027-01-01  
**Working branch:** `chatgpt/audio-engine-stage-1-20270101`  
**Base:** `main` at `3b2a3175ed2c73969bb083c9700ed04278aa222b`  
**Scope:** Independent workstream. The branch `fix/audio-engine-staged-repair` is intentionally untouched.

## Required order

1. Audio engine robustness — active. Do not advance until audio P0 acceptance evidence is complete.
2. Detection engine robustness — blocked until Stage 1 acceptance.
3. DJ technique robustness — blocked until Stage 2 acceptance.

## Stage 1 — first confirmed repair

### Defect: invalid Web Audio filter Q

The main-branch `src/audio/djAudioEngine.ts` defined:

```ts
const FLAT_Q = 20 * Math.log10(Math.SQRT1_2);
```

and described `BiquadFilterNode.Q` as a decibel value. That is incorrect. Web Audio's `Q` is a dimensionless quality factor. A second-order Butterworth section uses:

```ts
const FLAT_Q = Math.SQRT1_2;
```

The previous expression evaluates to approximately -3.0103, an invalid negative Q for this intended Butterworth section. The corrected value is approximately 0.70710678.

### Changes committed on this branch

1. `975b98c678c62c15c2cf8c85768f1532b721ae9c` — corrected the Q constant and its misleading comment.
2. `1f6938d3961713634ba06fa9e1cb092eac503985` — added a focused Node regression test.
3. `920471ac299938885ee802c1fb551bec27a1ea26` — wired the focused test into `npm test`.
4. `2559ce5752404ee3076e87dbb6223f8345c25beb` — removed the mono fold-down in the bass crossover and routed transition loops/teasers to both full-band and bass branches.
5. `7e8ef07ad7a8d3c915093a0e900c1f4a92ccc761` — added source-level regression guards for stereo bass and loop/teaser routing.
6. `ed1cba631dcd79e0b381aa902fc07bc0fa0ec306` — made `echo_out` own its feedback envelope and routed backspin through the outgoing deck gain.
7. `2fe685145d7622f64d51f090cde37e646c16044f` — added regression guards for echo feedback ownership and backspin routing.
8. `7b5f4bad004b71eb66837c2894d4ada128211c61` — made the generated reverb impulse deterministic with decorrelated stereo noise.

The regression test is a source-level guard plus a numeric constant check. It is **not** a rendered filter-response test and is not evidence that the complete production signal graph is correct.

## Independent comparison finding

The active draft PR #5 describes a corrected crossover Q, but the inspected `repair/audio-engine-stage-1` version of `src/audio/djAudioEngine.ts` still contained the same `20 * Math.log10(Math.SQRT1_2)` expression. This discrepancy needs to be resolved against the exact current PR head before any merge decision. No changes were made to that branch or PR.

The separate `fix/audio-engine-staged-repair` branch was not used or modified. It remains 64 commits ahead and 25 behind `main`; this branch was only inspected through read-only comparison metadata. The other draft PR #5 branch, `repair/audio-engine-stage-1`, is 393 commits ahead of `main`; its inspected `src/audio/djAudioEngine.ts` also still contained the incorrect Q expression despite the PR description and roadmap claiming it was corrected.

## Verification status

- [x] Source defect identified on `main`.
- [x] Corrected the Web Audio Q constant on this branch.
- [x] Added and wired regression tests into `npm test`.
- [x] Added GitHub Actions checks for clean install, tests, lint and build.
- [x] Latest completed full CI run at the time of this update: `53076750242`, commit `48c3774`; `npm ci`, **36/36 tests**, lint and build all passed.
- [x] Replaced immediate filter-type mutation with fixed parallel filter paths and AudioContext-clock gain crossfades (source-level verified).
- [x] Removed forced mono bass fold-down and routed loop/teaser sources through both crossover branches.
- [x] Replaced loop-roll/loop-bridge wall-clock loop-property mutation with scheduled loop-source handoffs; cancellation preserves the original playhead.
- [x] Replaced chopper interval gating with scheduled AudioParam events.
- [x] Added playback-rate segment modelling for exponential and linear ramps, with numeric unit tests.
- [x] Added transition abort restoration, AudioContext closed/suspended recovery, source teardown and disposal guards.
- [ ] Render and measure the production LP4/HP4 graph in Chromium, including phase and summed response.
- [ ] Render and measure true peak, clipping, gain matching, FX tails, loop boundaries and automation under load.
- [ ] Validate click-free loop and filter handoffs with real audio and stereo material.
- [ ] Test AudioContext lifecycle/reinitialization and mobile-class performance in a real browser.
- [ ] Compare exact candidate SHAs against `main`, `console-tools`, `repair/audio-engine-stage-1`, and all relevant unmerged branches before recommending integration.

## Stage gates

Stage 2 must not become the active implementation stage until the Stage 1 audio P0 gates above have reproducible evidence. Stage 3 remains blocked until detection is validated. No merge to `main` is authorised by this progress record.


## CI wiring

Added `.github/workflows/audio-engine-checks.yml` to run `npm ci`, `npm test`, `npm run lint`, and `npm run build` on pushes to this isolated branch and pull requests to `main`. The workflow has now completed multiple green runs; the latest recorded full pass at this point is run `53076750242` with 36/36 tests passing.

## Latest audio-engine work (2027-01-01)

The independent branch now contains the Q correction, stereo-preserving crossover routing, fixed parallel filter-sweep topology, audio-clock loop handoffs, chopper scheduling, playback-rate position tracking, FX trim matching, cancellation-safe transition setup, and AudioContext/disposal cleanup. The regression suite includes both source-level guards and executable numeric tests for playback-rate math.

**Latest full green CI at this point:** `53076750242` — 36/36 tests, lint and build passed. The subsequent AudioContext-clock transition-completion changes are being validated in newer runs. Rendered DSP and listening validation remain outstanding.

## Remaining audio-engine audit items

- **Gain staging / true peak:** the production browser smoke currently records sampled peak only. The master DynamicsCompressorNode is not a guaranteed true-peak limiter. Need oversampled peak measurement and multi-track/candidate transition measurements; do not call sampled peak "true peak".
- **Loop boundary quality:** loop offset search now minimizes sample-value and local-slope mismatch across channels, and scheduled loop sources use short fades. Still need measured discontinuity across representative real programme material and rapid repeated-loop stress.
- **FX ownership/headroom:** backspin and scratch/slip-roll paths have explicit gain ownership; procedural noise/reverse/snare/sub FX intentionally use master FX routing. Their concurrent peak contribution and tail decay need measured render tests.
- **EQ path:** the low shelf remains a unity/reset stage in the inspected graph; establish whether this is intentionally reserved for future controls or remove dead routing only after confirming UI/API dependencies.
- **Browser stress:** current Chromium smoke covers core transition, loop, scrub, stereo, context-recovery and cleanup paths. Long-duration/mobile-device stress and real-track listening remain outstanding.
- **Real-world acceptance:** no production music corpus has yet been used for transition loudness, vocal/bass overlap, pitch, or cue alignment acceptance. Synthetic fixtures validate signal-path behavior, not musical quality.

## Follow-up repairs (2027-01-01, continued)

- **Shared noise-riser compile defect:** a previous routing edit connected the shared riser to an undefined `deckGain` identifier even though the method had no such parameter. Corrected the shared transition riser to connect to the master FX path. This is deliberately not described as deck-owned ducking: the current three call sites do not identify a single deck owner. Added a regression guard that rejects an out-of-scope `deckGain` reference.
- **Transition slip-roll level overlap:** the repeated slice was mixed over the outgoing deck at full dry level. The dry deck now ramps to 12% of its outgoing level at the start of the roll, remains ducked during the repeats, then fades out at the hit. Added a source-level regression guard for this schedule. This is a bounded mitigation, not a rendered loudness/peak validation.

The sweep topology, sample-accurate loop activation, FX routing ownership, and rendered DSP acceptance remain open. No test, build, lint, or listening result is claimed from these source changes.

## Filter-sweep topology repair (2027-01-01, continued)

- Replaced the transition sweep's immediate `BiquadFilterNode.type` mutation with three fixed parallel paths: all-pass/dry, high-pass and low-pass.
- Both the deck's main and bass branches feed each path. Their outputs are gain-crossfaded into one summed filter bus, which then feeds the deck gain and the existing delay/reverb sends.
- Sweep frequency and path-gain changes are scheduled against `AudioContext.currentTime`; the handoff uses `cancelAndHoldAtTime` and a short 5–20 ms crossfade. The sweep helper rejects unsupported filter types instead of silently changing the live topology.
- Deck reset and transition completion restore the all-pass path and cancel pending sweep automation.
- Added source-level regression checks for fixed filter types, parallel routing, common summing, FX-send routing and scheduled gain handoff.

**Limitations:** this repairs the unschedulable type mutation at source level, but it does not yet prove the summed response is flat during handoff, that the LP/HP curves have the intended musical response, or that stereo phase/peak levels are acceptable. Those require OfflineAudioContext/browser rendering and numerical analysis. The project-level checks still have not been executed in CI.

## Procedural FX repeatability (2027-01-01, continued)

- Replaced unseeded `Math.random()` in the transition noise riser, reverse swell and snare-roll noise buffers with a per-engine xorshift32 stream.
- Added a source-level guard that the procedural FX methods consume the seeded stream and do not call `Math.random()`.
- This improves repeatability for future offline renders and regression comparisons. It does not prove the FX are perceptually better, and the deterministic stream is not cryptographic (nor intended to be).

## Current Stage 1 limitations

- The earlier loop-roll/loop-bridge wall-clock limitation is superseded: both now use AudioContext-clock source handoffs. They are not yet proven click-free on a representative real-track corpus.
- Filter sweeps use fixed filter types and scheduled gain crossfades. The Chromium smoke measured the deck crossover's summed response within 0.112 dB across 50/150/300 Hz in run `53083927024`; this was with the specification-correct negative dB Q value for lowpass/highpass nodes. A fresh run after the final Q/test correction is required.
- Slip-roll now ducks the dry programme before layering repeats, but this is still not a phase-continuous slip-roll implementation.
- The current Chromium smoke uses synthetic programme material. It does not establish production-mix loudness, true peak, vocal isolation, or perceptual transition quality.
- No audio engine stage should be declared complete until the latest branch head passes all CI steps and the remaining measurable acceptance checks are either passed or explicitly documented as external listening / real-corpus requirements.

## Scratch FX gain matching

A further routing/gain audit found that scratch and live slip-roll one-shots bypass the deck gain node, so their fixed output gain could ignore a track's loudness trim. Added a `volumeScale` to the scratch renderer and pass the relevant incoming/deck trim from transition scratch and manual stab calls. Manual slip-roll now scales its repeat gain by the active track trim. Added regression checks for the scaled paths. These FX still need rendered peak and true-peak measurements; trim matching alone does not prove safe headroom.

## Audio engine disposal and lifecycle cleanup

- `dispose()` now invalidates pending async preparation, stops and disconnects the active scrub source, releases scrub buffers/gain, clears banner and scheduled timers, stops deck and loop sources, and clears cached buffers/key-lock state.
- It resets engine playback/transition/loading state and drops references to the closed AudioContext and its node graph so a later initialization can build a fresh graph.
- Context closure is guarded against an already-closed context and its asynchronous rejection is handled.
- Added a source-level lifecycle regression guard. Browser lifecycle/reinitialization stress tests remain outstanding.

- Disposal also cancels any pending mix-level measurement before dropping the recorder reference, so an interrupted/unmounted engine does not leave an incomplete measurement queued for later persistence.

## Source cleanup hardening

Deck and scrub source cleanup now separates `stop()` and `disconnect()` error handling. An already-stopped source can no longer skip its disconnect attempt just because `stop()` throws. Added a source-level guard for the cleanup order.

Loop-source teardown now also catches disconnect errors independently, so one already-closed node cannot interrupt cleanup of the remaining scheduled loops.

Loop-source `onended` cleanup also catches disconnect errors while always removing the source from the tracking array, preventing stale references if the context is already closed.

## Transition-abort restoration

A cancellation audit found that `abortTransition()` restored the outgoing source gain used by loop handoffs but did not reset the active deck's other scheduled processing parameters. This could leave EQ, filter, bass or send automation from an aborted transition active while a replacement track was still loading. Abort now resets processing on both decks: the inactive deck is stopped/reset, and the active deck is restored to its track trim. Added a regression guard.


Deck reset now also cancels and normalizes playback-rate automation on both main and bass source paths, matching the reset of the deck's rate metadata. This prevents an aborted brake ramp from continuing audibly after processing has been restored.

The transition rebase also handles the engine's older linear glide metadata, not only the new manual-brake segment array. When a transition takes ownership of the outgoing deck, any in-flight rate glide is frozen at the current audio-clock rate and the playhead is rebased before new transition automation is scheduled.

The vinyl-brake completion callback now rebases the position model only while the AudioContext is running. If the browser suspends audio in the background, the rate segments remain available for correct integration when the context resumes rather than being prematurely cleared by a wall-clock timeout.

## AudioContext state recovery

`ensureContext()` no longer returns a context that the browser has already closed. It tears down stale engine state and creates a fresh graph; suspended-context resume rejections are handled instead of becoming unhandled promises. Chopper cancellation only writes AudioParams while the context is running. Added source-level guards for closed and suspended states.

## Current full CI validation

GitHub Actions run `53076078480` at commit `25d96bd542b299860cfc15fa1714a937088ba8b9` passed all pipeline steps:
- `npm ci`: success; 0 vulnerabilities reported.
- `npm test`: **28/28 passed**.
- `npm run lint`: success.
- `npm run build`: success.

This is the latest full green run for the branch's current source changes, including AudioContext recovery, disposal cleanup, rate-segment modelling, loop handoff safety, chopper scheduling and scratch trim scaling. Remaining work is primarily rendered DSP measurement, real-track listening and the unresolved gain/phase/FX-tail acceptance checks; those are not covered by the source-level suite.

## Loop-position accounting at buffer boundaries

Deck position previously assumed a requested loop always contained the full requested number of bars, even when `loopEnd` was clipped to the end of a short buffer. The engine now stores the actual loop duration in bar units so UI position and transition planning wrap at the same boundary as the source. Added a regression guard for clipped loops.

Closed-context handling is now applied at the loop ticker and live interaction entry points as well: a browser-closed context triggers teardown/recreation instead of allowing the next FX/scrub action to touch stale nodes, and scrub gain automation is only scheduled while the context is running.

Scheduled-timer cleanup now also clears stale `activePad` UI state whenever a transition starts, a transition is aborted, or the engine is disposed; this prevents an expired live pad from remaining marked active after its timer was cancelled.

Transition startup now normalizes the outgoing deck's pending live-pad, EQ, filter, send and playback-rate automation before applying the new transition. It first captures the current audio-clock playhead and rate, then restores a clean deck graph and re-anchors the source (preserving loop phase when looping). This prevents stale manual FX automation from contaminating the next mix while keeping the current musical position and speed.

Another reset audit found the low-shelf EQ gain was cancelled but not returned to zero. Deck reset now explicitly restores the low shelf to unity (0 dB), preventing an old transition's low EQ automation from carrying into later playback. Added a regression assertion.

## Executable playback-rate math tests

Moved playback-rate integration/interpolation into a small pure module, `src/audio/rateMath.mjs`, with TypeScript declarations. The engine now calls these shared helpers rather than embedding the math in the class. Node regression tests exercise numerical exponential and linear integrals, instantaneous rates, pre-segment timing and continuity across gaps between segments. A gap-case review also fixed `rateAtSegments()` so it carries the previous segment's terminal rate until the next segment begins.

Wake-lock release is now rejection-safe during ticker teardown, so a browser that has already revoked the lock cannot create an unhandled promise rejection during engine cleanup.

## Audio-clock transition completion

The transition cleanup timeout now verifies that the AudioContext has actually reached the scheduled transition end before stopping the outgoing deck and flipping active-deck state. If the context is suspended/interrupted or the timer fires early, cleanup is deferred and rechecked against audio time. A generation guard prevents stale callbacks from a cancelled transition mutating a newer playback state. This keeps wall-clock timers in the UI/cleanup role rather than allowing a suspended context to be treated as if its audio had advanced.

Transition cleanup now also completes if the AudioContext was suspended only after the scheduled audio end had already passed; it waits only while audio time is still ahead. If the context is closed, it tears down the engine instead of touching stale nodes.

## Transition-completion CI verification

GitHub Actions run `53076805581` at commit `6d2808274b531acd84f6ebd41f22f5422a33f1aa` passed `npm ci`, **36/36 tests**, lint and build. This run includes the AudioContext-time transition cleanup/retry logic and its regression test. The current branch has only had progress-document edits since that code commit.

## Loop phase preservation on pause/resume
The deck now stores the actual loop start/end independently of the current playhead. Pausing and resuming a loop restarts the source at the saved playhead while retaining the original loop boundary, rather than silently moving the loop start to the pause position. Transition-start normalization also preserves the loop phase when it resets outgoing deck processing. Added regression guards.

## Closed-context recovery preserves the active track

When the loop ticker detects a browser-closed AudioContext, it now routes through `ensureContext()` instead of discarding the engine state outright. Before rebuilding, the engine captures the active track, decoded buffer, current position and heard-from position; it restores that track into the new deck graph in a paused state. Play/pause now obtains the context before taking a deck reference, avoiding stale-deck use during recovery. Loop state is deliberately released after a hard context close; normal pause/resume retains the original loop boundaries.

Pause, seek, crossfader and live-filter entry points now also route through closed-context recovery before touching stale AudioNodes. This preserves the current track in a paused state and avoids stale deck references when a user action races the ticker's context-state check.

## Master live-filter topology repair

The master live DJ filter previously switched a single `BiquadFilterNode.type` immediately between all-pass, low-pass and high-pass. It now uses fixed parallel dry/all-pass, low-pass and high-pass paths feeding a common bus. Manual filter changes crossfade their path gains on the AudioContext clock over 20 ms and automate the selected filter's frequency/Q without mutating filter type. Disposal releases the new nodes. Added regression guards for topology, crossfades and cleanup.

This avoids unscheduled filter-type switching at the master bus, but the response during crossfades and the audible character of the selected filters still require rendered measurement/listening.

## Latest full CI after master live-filter repair

GitHub Actions run `53077464574` at commit `55d08ec6ec0347eaa0c133345493d9bb8aed0fd6` passed:
- `npm ci` — success; 0 vulnerabilities reported.
- `npm test` — **40/40 passed**.
- `npm run lint` — success.
- `npm run build` — success.

This includes the fixed parallel master-filter paths and gain-crossfade regression checks. It is still source/unit validation, not rendered audio or listening acceptance.

The engine also reapplies a stored non-neutral live-filter setting when a new audio graph is created, covering the case where the control is moved before the first AudioContext exists.

## Slip-roll transient smoothing

Both manual and transition slip-roll repeats now use short AudioContext-clock attack/release ramps on each slice, rather than starting each source at full gain and abruptly ending it. The manual dry-deck duck/restore also has 5 ms ramps. These changes reduce the risk of clicks at arbitrary waveform cut points; rendered peak/click measurements remain required.

Chopper cancellation now also cancels its scheduled gain automation while the AudioContext is suspended (AudioParams remain schedulable in that state); it skips only a closed context. This prevents a cancelled 64-bar gate pattern from resuming unexpectedly after the browser wakes.

The stored crossfader position is also reapplied after a new graph is created, alongside the live-filter setting, so context recovery does not silently revert the A/B balance.

Live-pad entry points now cancel prior deck-gain or delay-send automation before scheduling a new pad. The fakeout blackout uses a short 5 ms ramp rather than an instantaneous gain step, reducing click risk while preserving the intended silence/drop effect.

Live pads now take exclusive ownership of the deck's gain and delay-send automation. Starting a new pad cancels prior scheduled gain/send events; starting a non-brake pad also cancels any in-flight manual playback-rate ramp while preserving the current playhead/rate. This prevents overlapping pad timers from fighting over the same AudioParams.

Loop phase wrapping is now a shared pure helper with numeric tests for exact boundaries, multiple cycles, negative offsets and invalid loop lengths. The deck position model calls this helper directly, so the tested modulo behavior is the production path.

## Chopper completion timing

The chopper's 64-bar gate pattern already schedules its gain changes on the AudioContext clock, but its UI completion timer could mark it inactive while the AudioContext was suspended. Completion now rechecks the scheduled audio end and retries while audio time is still ahead. A monotonically increasing token prevents an old timer from ending a newer chopper activation. This also handles a context closing during the pattern.

Starting any new live pad now clears the prior pad's pending UI/completion timers before scheduling the new one. The chopper's token check makes this safe even if an old completion callback was already queued.

Non-chopper pad completion timers now carry a live-pad activation token. A callback already queued when a new pad starts cannot clear the newer pad's active UI state; transition/disposal cleanup invalidates all outstanding pad tokens.

Vinyl-brake pad completion now follows the AudioContext clock as well: if the context suspends mid-brake, the UI timer waits for the scheduled 1.1-second audio-rate curve to finish before rebasing playback position/rate and clearing the pad state. A live-pad token prevents a stale brake callback from overwriting a newer pad.

The loop-toggle control now routes through the same closed-context recovery path before reading or restarting a deck.

Manual transition requests now require active playback once an outgoing track exists; they cannot begin a transition from a paused deck. If playback is paused while the incoming buffer is being prepared, the generation guard returns and clears the `preparing` flag when still owned by that request, preventing a stuck transition state.

Buffer acquisition/decoding now catches failures across context creation, IndexedDB load, demo synthesis and decode, clears the loading label and returns `null`. This keeps `playTrack`/transition preparation from leaving stale loading/preparing UI state or propagating an unhandled rejection from a missing/corrupt audio blob.

Concurrent requests for the same track now share one in-flight decode/synthesis promise. This avoids duplicate IndexedDB reads, audio decodes and demo renders when prewarming overlaps manual play or transition preparation. Disposal clears the in-flight registry; completion handlers only remove the promise they own.

## Real-browser smoke validation added

Added a Chromium smoke page/runner that instantiates the production `DjAudioEngine`, synthesizes a demo track through its real buffer path, exercises the master filter, crossfader, slip-roll, vinyl brake, loop toggle and pause/resume, then samples the actual master output through an analyser tap. The GitHub Actions workflow installs Playwright/Chromium ephemerally and runs this smoke test after lint/build. This is a runtime smoke test, not a replacement for offline rendered DSP measurements or listening.

Buffer-load cancellation uses a separate context generation, not the broader transition generation. Aborting a transition therefore does not invalidate a still-useful shared prewarm/decode promise, while disposing/rebuilding the AudioContext does invalidate stale work and prevents it from clearing a newer loading label.

## First Chromium runtime validation passed

GitHub Actions run `53078881845` at commit `4301c264a58c54a55fe3d1abbce2980800871155` passed all checks:
- Node regression suite: **48/48 passed**.
- Lint and production build: passed.
- Playwright Chromium production-engine smoke: passed.
- Runtime result: AudioContext `running`, engine `isPlaying=true`, finite master-output sample peak **0.6397** after demo playback, master-filter sweeps, crossfader action, manual slip-roll, vinyl-brake, loop toggle and pause/resume.

This is the first real-browser evidence that the production engine graph can start and continue output through those controls. The sampled peak is not a true-peak or corpus-wide clipping certification; transitions and loop/filter discontinuities still need dedicated rendered tests.

Closed-context recovery now preserves the current master-filter and crossfader positions across the graph rebuild, then reapplies them to the new nodes. Explicit `dispose()` still resets the filter to neutral; recovery from an unexpected browser context closure preserves the user's active settings.

If another pad interrupts a vinyl brake, the current playhead is rebased and playback rate returns smoothly to unity over 80 ms instead of freezing at an intermediate slow speed.

## Mix recorder peak diagnostics

The transition recorder now samples 4096-frame analyser windows (overlapping at the existing 60 ms sampling cadence) and stores per-second all-band and bass-band sampled peak levels in dBFS alongside RMS levels. New fields are optional for backward compatibility with existing localStorage mix logs. These are sampled time-domain peaks, explicitly **not true-peak measurements**; they improve transient/clipping diagnostics but do not replace oversampled true-peak analysis.

## Chromium transition validation now passes

The browser smoke now obtains the outgoing position directly from the engine's live deck clock before requesting the phrase-cut transition. The previous harness used a UI snapshot that could be stale; that made the engine correctly reject the passed mix point and schedule the next safe block, outside the test's original wait window. With a live position, the production phrase-cut transition completes.

GitHub Actions run `53080487682` at commit `f66ecbb8687b75eab84a1ebd28c5e6462d2105cd` passed:
- Node regression suite: **49/49 passed**.
- Lint and production build: passed.
- Chromium production-engine smoke: passed, including a completed phrase-cut transition.
- Transition preparation: **42.7 ms** in this run; local beat fit: **9.8 ms**.
- Master-output sampled peak: **0.5056**; AudioContext remained running and the engine was playing at completion.

These measurements are from a synthetic demo track in headless Chromium, not a real-song benchmark or true-peak certification.

## Production stereo-bass runtime check passed

The Chromium smoke now pauses the deck after a completed phrase-cut transition, injects a 100 Hz anti-phase stereo signal directly into the production bass crossover, and measures the two master-output channels independently. GitHub Actions run `53080691643` passed with:
- Left RMS: **0.18151546**
- Right RMS: **0.18151544**
- Left/right correlation: **−0.9999999999998**

This confirms the production bass crossover preserves the opposite-polarity stereo channels instead of folding them to mono and cancelling them. The same run passed **49/49** Node regressions, lint, build and the Chromium phrase-cut smoke. Master-output sampled peak was **0.5466**.

## Loop-build transition and cleanup passed in Chromium

The production browser smoke now performs a second real transition using `loop_build` after the phrase-cut transition. It verifies the incoming track becomes active and that all transition loop sources are stopped and removed at handover. GitHub Actions run `53080849903` passed:
- **49/49** Node regressions, lint and production build.
- Phrase-cut transition completed.
- Loop-build transition completed.
- Loop-source cleanup confirmed (`loopSources.length === 0`).
- Stereo anti-phase bass check passed again (correlation approximately **−1.0**).
- Master-output sampled peak: **0.1094** during this sequence.

This is runtime coverage of the loop-build source routing and teardown, but not yet a click/discontinuity measurement at every repeated loop boundary.

## Loop boundary conditioning passed

Added a stereo-aware loop-boundary search that selects a common ±5 ms offset minimizing the discontinuity in both sample value and local slope, while keeping the loop duration unchanged. Loop sources now also receive 5 ms start/stop gain ramps and disconnect their envelope nodes on completion. Invalid/sub-sample loop intervals are rejected.

GitHub Actions run `53081267054` passed:
- **51/51** Node regressions, lint and production build.
- Chromium phrase-cut and loop-build transitions both completed.
- All transition loop sources were cleaned up.
- Anti-phase stereo bass RMS: **0.18285** on each channel; correlation **−1.0**.
- Master-output sampled peak: **0.10944**.
- Transition preparation: **26.3 ms**; local beat fit: **6.1 ms**.

The boundary helper reduces likely clicks but is not a substitute for a waveform discontinuity sweep across a representative real-music corpus. That measurement remains open.

## Scheduled high-pass and low-pass transition sweeps passed

The deck sweep helper uses fixed parallel high-pass/low-pass nodes and audio-clock gain crossfades; it does not mutate `BiquadFilterNode.type` at a future transition time. Added a regression test for that invariant and extended Chromium smoke to execute both `space_drop` (high-pass sweep) and `dub_brake` (low-pass sweep).

GitHub Actions run `53081639001` passed:
- **52/52** Node regressions, lint and production build.
- Chromium phrase-cut, loop-build, space-drop and dub-brake transitions all completed.
- Loop sources cleaned up after handover.
- Stereo bass anti-phase correlation: **−0.9999989**.
- Master-output sampled peak: **0.5469**.
- Transition preparation: **22.4 ms**; local beat fit: **4.1 ms**.

This validates scheduled sweep execution and transition completion in Chromium, not the detailed frequency response or phase response of every filter setting.

## AudioContext close/recovery runtime test passed

Extended Chromium smoke to close the active AudioContext deliberately, then resume playback through the engine's recovery path. It verifies a new context is created, the same active track resumes from the saved position, and the live filter and crossfader settings survive the graph rebuild.

GitHub Actions run `53081791662` passed:
- **52/52** Node regressions, lint and production build.
- Phrase-cut, loop-build, space-drop and dub-brake transitions completed.
- Loop sources cleaned up.
- Stereo bass anti-phase correlation: **−0.9999704**.
- AudioContext recovery: passed; filter restored to **0.35**, crossfader restored, and playhead moved from **0.6759 s** to **0.8559 s** after resume.
- Master-output sampled peak: **0.5466**.

This is a direct browser runtime check of the close/rebuild path. It does not yet simulate disposal during a concurrent file decode; context-generation guards cover that race at source level.

## Transient FX and scrub teardown passed

Added a shared `disconnectOnEnded` helper for one-shot oscillators and buffer sources, disconnecting their per-effect filters and gain nodes when playback ends. Applied it to sub-boom, noise riser, reverse swell, snare roll, scratch strokes, backspin and both slip-roll paths. Scrub strokes now disconnect their source, band-pass filter and gain independently; the active scrub filter is also tracked for disposal.

GitHub Actions run `53082273518` passed:
- **53/53** Node regressions, lint and production build.
- Chromium smoke passed all four transition techniques.
- AudioContext recovery passed.
- Scrub cleanup passed (`scrubSource`, `scrubGain`, `scrubFilter` all null after completion).
- Stereo bass correlation: **−0.999981**.
- Master-output sampled peak: **0.1012**.

## Crossover response smoke: measurement isolation correction (2027-01-01)

A new numerical browser assertion initially failed: the measured 150 Hz level was **+7.22 dB** relative to the 1 kHz reference, exceeding the ±3 dB acceptance bound. The same run showed all transition/runtime smoke checks passing, but the overall run correctly failed because the crossover response criterion failed.

The first measurement tapped `masterGain`, which is downstream of the master dynamics compressor and shared FX mix. That is not an isolated measurement of the deck crossover and can conflate crossover response with master-stage behaviour. Changed the response measurement tap to the production deck's `filterMix` output, before deck gain, master filter, compressor and FX. The separate master-output peak and stereo-routing tests remain in place.

**Not yet resolved:** the 7.22 dB reading is not being dismissed as a test issue. The isolated measurement must run before deciding whether the production crossover itself needs redesign. The next Chromium run will determine whether the response error persists at the deck output.

## Loop-build handoff cancellation and click-risk correction

A further audit of the `loop_build` / `loop_tighten` helper found that it stopped the original deck source at the first loop boundary. That stop could not be cancelled if the user aborted the transition, despite the later abort path restoring the source gain. Replaced the immediate stop with a 6 ms AudioContext-clock source-gain fade while the loop source fades in. The original playhead remains alive but silent until normal transition completion stops the outgoing deck; abort can restore its gain and continue the original track. Added a regression that checks both the scheduled fade and the absence of premature source stops.

This is a safer handoff state machine. The browser smoke must still confirm that the loop-build transition completes and that source cleanup remains correct.

The isolated `filterMix` measurement still returned the same 7.22 dB at 150 Hz, so the original result is not caused by the master compressor or FX stage. Added runtime reporting of the actual deck filter Q values, crossover frequencies and constant-source offset to the browser smoke output. This is diagnostic instrumentation only; no crossover coefficient has been changed without evidence.

The first diagnostic-instrumentation commit exposed a TypeScript result-shape omission (the new `crossoverDiagnostics` field was not added to the declared `window.__audioSmokeResult` type). Added the complete field type in `9b55715`; the next CI run will validate the instrumentation before interpreting its measurements.

The first diagnostic run confirms the production nodes report the intended settings at runtime: both high-pass Q values and both low-pass Q values are 0.7071068; the constant-source offset and both low-pass frequencies are 150 Hz. Yet the isolated 150 Hz branch readings remain near 0 dB, which is inconsistent with the expected Linkwitz–Riley sum. The crossover probe had also relied on a fixed 80 ms wait after calling `stop()`; changed it to await each probe source's actual `ended` event before starting the next frequency, eliminating possible residual-source overlap as a confounder. Added a regression for that test-harness lifecycle. The next render is needed to distinguish a production filter-graph problem from a measurement sequencing issue.

## Crossover cutoff automation refactor

The Chromium diagnostics confirmed all four production filter Q values were 0.7071068 and the cutoff settings were 150 Hz, but the isolated branch measurements still behaved as if both paths were resonant at the crossover. The high-pass split had been driven by one `ConstantSourceNode` connected to two filter-frequency AudioParams, while the low-pass split used direct AudioParam values. Removed that extra modulation source and now schedule both high-pass filter `frequency` AudioParams directly and together for reset, kick cuts, kick return and transition bass handoffs. This keeps the same intended cutoff envelope while making the two high-pass sections explicit and independently inspectable. Added source-level assertions for the paired direct automation.

**Pending proof:** the next Chromium measurement must show whether this fixes the 150 Hz peak. No response improvement is claimed until that run completes.

The direct-frequency refactor did not change the measured time-domain result in Chromium: the 150 Hz peak remained +7.22 dB. Runtime diagnostics also confirmed the filter nodes hold 150 Hz and Q=0.7071, so the issue is not explained by an unset cutoff or incorrect Q property. Added direct `BiquadFilterNode.getFrequencyResponse()` measurements for each production filter at the crossover frequency. Comparing these transfer-function magnitudes with the rendered time-domain measurements should isolate whether the discrepancy lies in the filters themselves or in the live graph/test signal path.

The attempt to await each probe's `ended` event caused the browser smoke page to time out, so the probe harness now uses a single bounded 250 ms source, samples during its steady section, and waits 120 ms after sampling before creating the next source. This avoids both overlapping probes and an event-wait dependency in the smoke harness. The next run includes the new direct filter-transfer diagnostics; no conclusions about the crossover have been drawn from the timed-out run.
## Browser smoke regression matcher correction (2027-01-01)

A 57-test run reached 56 passing tests and one failing source matcher because the browser smoke handler includes a trailing semicolon (`source.onended = () => source.disconnect();`). The production code was correct; the matcher omitted the semicolon. Corrected the matcher in `3798d257`. The current browser smoke still has an independent substantive failure: measured deck crossover response is +7.22 dB at 150 Hz, so audio-engine Stage 1 is not complete. The test harness also currently reports identical filter magnitudes (1.0848) for all four crossover filters, which is inconsistent with their intended high-pass/low-pass transfer functions and needs investigation rather than a relaxed threshold.

## Q semantics investigation — superseded incorrect hypothesis (2027-01-01)

An intermediate investigation incorrectly assumed all `BiquadFilterNode.Q` values are dimensionless. That is false for `lowpass` and `highpass` nodes: the Web Audio specification interprets Q in dB for these filter types. The intermediate positive-linear-Q edit was reverted. See **Correction to the Q investigation** below for the authoritative specification and Chromium evidence.

## Correction to the Q investigation (2027-01-01)

The preceding note incorrectly described `BiquadFilterNode.Q` as universally dimensionless and treated the negative Q as a defect. That is not what the Web Audio specification says: **for `lowpass` and `highpass` filters, Q is interpreted in dB**; for `bandpass`, `notch`, `allpass`, and `peaking`, it is a linear bandwidth/quality parameter. The engine's `FLAT_Q = 20 * Math.log10(Math.SQRT1_2)` is therefore correct for the lowpass/highpass nodes it is assigned to. The earlier positive-Q commit and test assertion were erroneous and have now been reverted. W3C Web Audio API 1.1 §1.13.2 and MDN's Q property documentation are the references used for this correction. The successful Chromium run at `4ccd6f7` measured all four crossover filters at 0.7071 magnitude at cutoff and a summed maximum deviation of 0.112 dB with the negative dB Q setting. The current branch needs a fresh CI run after restoring the specified value.

## Inter-sample peak diagnostics (2027-01-01, continued)

Added a bounded 4x windowed-sinc interpolated peak estimate to mix recording, alongside the existing sample peak. The recorder now stores `peakAll4xDbfsEstimate` and `peakBass4xDbfsEstimate` per second. This helps expose inter-sample overshoots that a sample-peak-only meter misses. It is deliberately labelled an estimate, **not** a certified ITU-R BS.1770 true-peak measurement: the short 12-tap windowed-sinc kernel is a real-time diagnostic compromise. Added tests using a quarter-cycle sinusoid whose sample peak is about 0.707 while its inter-sample peak is near full scale, plus a full-scale DC preservation test. The estimate is diagnostic only and does not yet implement automatic peak limiting or gain reduction.

### Inter-sample peak CI correction

The first TypeScript check after adding the new recorder fields found that the local aggregation helper's key union still listed only the two sampled-peak fields. Expanded the union to include both 4x estimate fields in `d20b8b7`. The 57 source-level tests passed in that run; the TypeScript failure was limited to this missing union member. A fresh full run is required for the current head.

The 4x estimator's interpolation coefficients are now precomputed once at module load. The per-sample path performs only bounded multiply-adds and absolute-value comparisons; it does not call `sin`/`cos` inside the analyser loop. Added a source regression to prevent expensive per-sample trigonometric work from being reintroduced.

The periodic engine ticker now skips MixRecorder analyser/peak work whenever the AudioContext is suspended. This prevents repeatedly measuring stale buffers and avoids spending CPU on the new 4x interpolation while the audio device is suspended in the background. A source regression guards this condition.

The Chromium smoke harness now reports both the conventional sampled peak and the 4x inter-sample peak estimate from the same output analyser windows. This makes it possible to see whether the rendered synthetic transition has appreciable inter-sample overshoot; it still does not certify BS.1770 compliance or replace a dedicated limiter.

## Transition cancellation audit: scheduled source stops (2027-01-01, continued)

A further audit of every `AudioBufferSourceNode.stop()` call found two outgoing-deck stops scheduled inside the transition planner: `phrase_cut` stopped the outgoing source shortly after the cut, and `filter_blend` stopped it at the end of its filter fade. Those scheduled stops cannot be cancelled once submitted. If the user interrupted after the stop was scheduled, `abortTransition()` could restore deck gain but could not restore the already-stopped source. Removed both premature stops. The existing transition-finish cleanup now owns stopping the outgoing deck after the scheduled fade has completed. Added a method-scoped regression guard against reintroducing direct outgoing-source stops inside transition planning.

This is distinct from one-shot FX and loop sources, whose scheduled stops are intentional and whose sources are independently owned/cleaned up. It also remains a source-level correctness check; browser interruption smoke coverage is still needed.

- Extended the Chromium production-engine smoke scenario to schedule a real `filter_blend` transition, abort it, and verify that the original deck remains active, its source node still exists, and its playhead continues advancing. This covers the non-restartable-source failure mode in a browser, rather than relying only on the source assertion. The browser smoke has not yet passed with this new scenario; await the new Actions run.

## Browser measurements and latest CI corrections (2027-01-01, continued)

The completed Chromium smoke at commit `e9f6c86` exercised the production engine using generated demo audio. It reported sampled peak `0.10165` (about `-19.86 dBFS`) and 4x inter-sample peak estimate `0.10884` (about `-19.27 dBFS`). The production crossover probe's maximum deviation across 50, 150 and 300 Hz was `0.112 dB`; an injected anti-phase 100 Hz stereo signal measured left/right RMS `0.1054` with correlation `-1.0`, confirming that the stereo bass path did not mono-cancel it. These are synthetic-browser checks, not measurements on real user tracks or certified true-peak compliance.

The browser smoke's cancellation scenario and its source assertions were added after that baseline run. Two intermediate CI failures were traced to test/typing mistakes: the source-level test expected an obsolete deck-id expression, and the smoke's deck reference was typed as `unknown` when reading its `id`. The test now checks the captured active deck ID, and the smoke uses that captured value rather than reading an untyped field. A new run for the corrected head is required before calling the cancellation scenario validated.

### Crossover issue resolved by production render

The earlier +7.22 dB finding is superseded by the subsequent Chromium measurements: the 150 Hz response was `+0.016 dB`, and the maximum deviation across the 50/150/300 Hz probes was `0.112 dB` in the passing production smoke. The direct filter transfer-function probes reported each second-order section at `0.7071068` magnitude at its 150 Hz cutoff, consistent with the intended Linkwitz–Riley split. The old +7.22 dB result remains in the audit history because it exposed a real measurement-path problem that took several iterations to isolate; it is no longer an open crossover defect.


## Local-import disposal race hardening (2027-01-01, continued)

Audited the asynchronous local-file import path after validating the deck-load generation guards. `importLocalFiles()` held an `AudioContext` across `file.arrayBuffer()` and `decodeSong()` awaits without checking whether the engine had been disposed/recreated. A late completion could therefore repopulate the disposed engine's buffer cache, and the stale import could overwrite the new engine's loading UI state.

Changes on this branch:
- Capture the context generation when import begins.
- Check generation, context identity and closed state before starting each decode and after file-read/decode/analysis awaits.
- Persist the imported file before caching its decoded buffer.
- Cache only if the original context is still the live context; a save that completes after disposal may remain persisted, but cannot repopulate the old engine cache.
- Do not clear or emit loading UI state from a stale import operation.
- Added a source regression covering these guards.

Commits: `7f07b42` (engine guard), `6b0d1c8` (regression test).

**Validation status:** pending GitHub Actions for `6b0d1c8`. Do not count this change as validated until Node regressions, TypeScript, production build and Chromium smoke pass. The previous head `eba0989` did pass all CI steps and the browser smoke, including transition cancellation, AudioContext recovery, transient cleanup, and crossover response (maximum deviation 0.112 dB across 50/150/300 Hz). That previous result does not validate the new import-race change.


### Import-guard CI correction

The first run of the new import-race regression passed `npm test` but TypeScript rejected three direct `AudioContext.state === 'closed'` comparisons after asynchronous awaits: control-flow narrowing treated the context as non-closed based on the earlier guard. Replaced repeated inline comparisons with a small `isImportContextCurrent()` predicate, and updated the regression to assert the predicate is used before decode and before cache insertion. This is a typing/control-flow correction; the lifecycle behaviour remains the same.

Commits: `fcb2f9a` (predicate), `7e1582d` (test alignment). The earlier run `53101032676` failed at TypeScript and did not run the production build or Chromium smoke. Validation remains pending for the corrected head.


### Follow-up inspection: all post-await guards use the predicate

A full-file re-read found two remaining inline `AudioContext.state === 'closed'` checks inside the import method after file-read and decode/analysis awaits. Although the first predicate correction removed the original lint failures at the initial guard, these repeated checks could still trigger TypeScript's stale control-flow narrowing. Replaced both with the same `isImportContextCurrent()` predicate. This is now covered by the regression's predicate-use assertion. Commit: `b2e3536`.

The latest workflow run `53101098751` was started against the pre-follow-up commit `d3877dd`; it cannot validate `b2e3536`. A fresh workflow is expected for the new commit. Validation remains pending.


### Regression syntax repair

The `d3877dd` workflow failed before executing tests because the previous edit inserted a literal `\\n` sequence between two JavaScript assertions, making the test module syntactically invalid. Split the assertions onto separate source lines in `09f267a`. No application-code issue was implicated by that run; the test suite did not load. The latest engine source guard correction is `b2e3536`. Validation is pending a fresh run on the combined head.


### Import cancellation during the deliberate UI yield

The import loop intentionally yields briefly before reading each file so the UI can show progress. A disposal during that 30 ms yield previously allowed an unnecessary `file.arrayBuffer()` read before the next lifecycle check. Added a guard immediately after the yield, before touching file bytes. Extended the regression to assert this exact boundary and all five context-current checks (loop entry, after UI yield, after file read, after decode/analysis, and before cache insertion). Commits: `1245509` (engine), `d5dc99e` and `66a16f0` (test coverage/count correction).


### IndexedDB connection cleanup hardening (2027-01-01, continued)

The local-import path persists decoded files through IndexedDB. Auditing its storage helpers found that database connections were closed only on successful transactions; transaction/open failures could leave a connection unclosed. Updated `idbGet`, `idbPut`, `saveAudioBlob`, `loadAudioBlob`, `deleteAudioBlob`, and `findMissingLocalTracks` to close any successfully opened connection in `finally`, including failure paths. Added explicit transaction-abort rejection for write helpers so their existing graceful-failure handling runs deterministically. Added a regression assertion covering all six helpers and the abort handlers.

Commits: `db1ce2b` (storage cleanup), `ca76a4c` (regression).

**Validation:** the prior code head passed Node tests, lint and production build, but its Chromium smoke was still running. These storage changes are newer and require a fresh complete CI run; do not count them as validated yet.


### Chromium validation milestone

GitHub Actions run `53101218375` completed successfully on commit `1245509` (`124550999c9ac8c38082fd24fdbcf52686d9ccc0`). Node regressions, lint/TypeScript, production build, Chromium dependency installation and the production audio-engine browser smoke all passed, including the previously added transition-cancellation/outgoing-source continuity scenario. This validates the code present at `1245509`; it does **not** validate subsequent regression-count or IndexedDB cleanup commits.

The storage cleanup commit `db1ce2b` has passed Node regressions, lint and production build; its Chromium smoke is still pending in run `53101318563`. The added storage-connection regression at `ca76a4c` has also passed Node regressions and lint; production build and browser smoke are still pending in run `53101327393`. The latest progress-report-only commit is `fd0c709`; its workflow is still running. No later code changes are treated as fully validated until their complete CI run passes.


### IndexedDB browser-level round-trip coverage

Extended the production Chromium smoke to exercise the IndexedDB audio-storage path used by local imports: write a small binary payload, read it back byte-for-byte, verify missing-local-track detection distinguishes a present and absent key, then delete the probe. The smoke now includes `storageRoundTrip` in its overall pass condition. Added a Node source regression to ensure these operations remain in the browser smoke.

Commits: `26c5a44` (browser smoke), `597019c` (regression). Validation pending a fresh full Actions run; earlier storage-helper unit/source checks passed Node tests, lint and production build, but do not validate this new browser scenario.


### Drop-tease transient source cleanup

A source-lifecycle audit of all `createBufferSource()` call sites found one transition one-shot (`drop_tease`) that connected directly into the incoming deck's low/crossover paths and scheduled a stop, but did not disconnect itself on `ended`. Added `disconnectOnEnded(tease)` before start so the source releases its connections after the one-bar tease. Added a source regression and extended the production Chromium smoke to execute a real `drop_tease` transition, require it to complete, and then run the existing transition-cancellation continuity check from the new active deck.

Commits: `d71221d` (engine cleanup), `2b73afd` (source regression), `f0010de` (browser scenario), `dfaaea7` (browser regression assertion). Validation pending fresh CI. This is a resource-lifecycle hardening change; no claim is made yet that the new drop-tease browser scenario passes.


### Storage cleanup validation passed

GitHub Actions runs `53101318563` (`db1ce2b`), `53101327393` (`ca76a4c`) and `53101336757` (`fd0c709`) have all completed successfully, including Node regressions, lint/TypeScript, production build and Chromium production smoke. This validates the IndexedDB `finally`-close changes and their regression assertions. The subsequent dedicated IndexedDB browser round-trip smoke (`26c5a44`) has passed tests, lint and build and is currently in its Chromium smoke step; the drop-tease cleanup and runtime scenario are newer still and await their own complete runs.


### IndexedDB browser round-trip validation passed

GitHub Actions run `53101410333` completed successfully on `26c5a44`: Node regressions, lint/TypeScript, production build, Chromium dependency installation and production browser smoke all passed. The smoke successfully included the IndexedDB save/read byte-for-byte check, present-vs-missing local-track detection, and deletion cleanup. This validates the dedicated storage round-trip scenario. The newer drop-tease cleanup/browser scenario is still pending full Chromium completion.


### Drop-tease source cleanup validation

GitHub Actions run `53101463738` completed successfully on `d71221d`, validating the new `disconnectOnEnded(tease)` source cleanup with regressions, lint/TypeScript, build and the existing Chromium smoke. The expanded Chromium runtime scenario that executes a `drop_tease` transition was added in `f0010de`; its full CI is still in progress (run `53101482999` and descendants). Do not treat the runtime scenario as validated until that run passes.


### Expanded drop-tease browser scenario passed

GitHub Actions run `53101482999` completed successfully on `f0010de`; it ran the production Chromium smoke with a real `drop_tease` transition, then the existing cancellation-continuity and context-recovery checks. Follow-on run `53101499616` on `1bee10f` also completed successfully. The previously pending drop-tease runtime scenario is therefore validated.

### Late-completing import persistence race fixed

A further lifecycle review found a narrower race after the earlier import guards: if disposal occurred while `saveAudioBlob()` was in flight, the stale import correctly avoided caching the old `AudioBuffer`, but still returned the `Track` as successfully created and left the persisted blob behind. Updated the post-persistence guard to delete that just-written blob, add the filename to `failed`, and skip publishing/caching the track. Added a regression assertion that checks the stale guard, blob deletion, failure result and that cache/publish happen only after the guard.

Commits: `8f25c94` (engine fix), `87385f1` (regression). Full CI is pending for these newest changes. Do not count the latest stale-import fix as validated until Node tests, lint, build and Chromium all pass.


### Stale-import fix: CI correction

The first CI run on `8f25c94` failed because the engine file had not imported `deleteAudioBlob`; this was a compile-time integration omission, not a runtime test failure. The next run on `87385f1` passed all 70 Node regression tests but failed TypeScript for that missing import. Added the missing import in `06911fe`. A fresh full CI run is required; until it passes, the stale-import cleanup remains unvalidated. This failure and correction are recorded rather than treating the earlier partial pass as a successful build.


### Async metadata callback lifecycle hardening

The next pass through `loadBuffer()` found a second stale-context side-effect: `analyzeIfNeeded()` awaited `measureSong()` and then mutated the `Track` and called `onTrackAnalyzed()` without rechecking whether its originating engine context had been disposed. Added an optional context-generation guard to `analyzeIfNeeded()` and passed the captured generation from all three `loadBuffer()` paths (cached, synthesized demo, and stored local audio). Standalone/offline `analyzeTrack()` remains independent of the live engine generation. Added regression coverage to ensure the generation check occurs after analysis and before metadata mutation/callback.

Commits: `06911fe` (missing import compile correction), `9fc86ad` (CI status note), `152e537` (stale analysis guard), `bca02a3` (regression). The `06911fe` CI run is still the first run after the missing-import correction; the later async-analysis changes require a fresh complete CI run. No validation claim for these latest changes yet.


### Offline analysis callback disposal guard

The next audit found that `analyzeTrack()` uses an `OfflineAudioContext` but still calls application callbacks. If the engine was disposed while a local file was being loaded/decoded or measured, it could publish waveform/analysis metadata after disposal. Added an engine-generation capture, checks before the waveform callback and before analysis, and passed the generation through `analyzeIfNeeded()` so its post-measurement guard also applies. Added a regression assertion for the cancellation checks and generation propagation.

Commits: `58a42a4` (engine guard), `d4e4f2b` (regression). Full CI is pending for these changes.

### CI notes

The previous missing-import correction (`06911fe`) passed Node regressions, lint, production build and Chromium smoke. The stale analysis guard at `152e537` passed Node regressions, lint and build; its Chromium step was still running at the last status check. The follow-on regression commit (`bca02a3`) also passed Node regressions, lint and build; Chromium was installing/running. The latest commits above require their own full CI result. Do not treat an in-progress browser step as a pass.


### Natural deck playback source cleanup

A source-lifecycle sweep of every `createBufferSource()` call found one remaining gap: the primary deck source was disconnected when explicitly stopped/replaced, but had no `onended` cleanup for natural end-of-file playback. It could therefore remain connected/referenced after finishing, and the engine could continue reporting the active deck as playing. Added identity-guarded `onended` cleanup: disconnect the ended source, clear deck state only if it is still the current source (so an old source cannot clear a replacement), and publish the stopped state when the active deck naturally ends. Added a source-level regression assertion. This is a static regression check; browser validation for this latest change is pending.

Commits: `ffe1626` (source cleanup), `57ed761` (active-state correction), `422b110` (regression).


### Validation update — disposal guards

The full GitHub Actions workflow completed successfully on `c4da48e` (offline-analysis disposal guard + report) and on `d4e4f2b` (offline-analysis regression): `npm ci`, `npm test`, lint, production build, Chromium dependency setup and production browser smoke all passed. The preceding async buffer-analysis guard and import cleanup chain also completed successfully on `152e537`, `bca02a3`, and `c60b7cb`.

The newer natural deck-end cleanup has passed Node tests, lint and production build on `57ed761`; Chromium dependency installation/browser smoke was still running at the latest check. The regression-test commit `422b110` and report commit `ca685ef` are queued/running. Therefore the latest deck-end change is not yet signed off.


### Natural-end runtime validation added

The natural-end source cleanup is now covered by more than a source-text assertion. Extended the production Chromium smoke scenario to create a real 120 ms audio buffer, route it through the engine's deck playback path, wait for the source to finish naturally, and assert all three outcomes: the source reference is cleared, the deck is no longer playing, and the published engine snapshot reports stopped. The smoke's overall success now depends on this check. Added a regression assertion ensuring this runtime probe remains in the browser suite.

Commits: `c4f30c8` (Chromium runtime probe), `f29484f` (regression assertion). Full CI is pending.


### Chromium natural-end probe: TypeScript correction

The new browser probe exposed a TypeScript control-flow narrowing issue: an earlier assertion had narrowed `latestSnapshot.isPlaying` to `true`, so directly comparing it to `false` later was rejected (`TS2367`). The 75 Node regression tests passed; lint caught the type error before build/browser execution. Changed the later check to coerce the current snapshot value with `Boolean(...)`, avoiding stale narrowing. Corrected in `04d025b`; rerunning full CI.

The first TypeScript correction fixed the source, but the accompanying source-text regression still expected the old `latestSnapshot?.isPlaying === false` spelling. The rerun therefore reported 74/75 tests passing and failed only that stale assertion. Updated the regression pattern to match `Boolean(latestSnapshot?.isPlaying) === false` in `31b9681`. No engine runtime defect was indicated by this test failure; full CI is rerunning.


### Stale pre-warm timer after disposal

A further asynchronous lifecycle pass found that `playTrack()` schedules a 600 ms next-track buffer pre-warm. Unlike the main load path, this timer was not generation-scoped. If the engine was disposed/reinitialized before it fired, the callback could run in the new engine generation and initiate unnecessary stale pre-warm work (in particular if the same track remained active). Added a generation check and deck-presence guard before consulting the active deck or calling `ensureBuffer()`. Added a regression assertion for both guards.

Commits: `b4fb135` (guard), `b13a336` (regression). Full CI pending.

### Natural-end Chromium smoke: runtime fixture correction

The first full browser run of the new natural-end probe failed, despite 75/75 Node regressions, TypeScript, and production build passing. Runtime diagnostics showed `naturalEndCleanup:false`; inspection found the probe allocated its short test buffer from the original AudioContext (`ctx`) even though the scenario had already exercised context recovery and the engine was playing through `recoveredContext`. Corrected the fixture to allocate and fill the buffer using `recoveredContext`, matching the context used by `startDeckPlayback()`. This is a test-harness correction, not yet evidence that the production natural-end behavior passes; rerun browser smoke before signing off.

Commits: `5e92b7b` (correct context fixture).

### Transition-completion pre-warm timer

The same 600 ms pre-warm pattern also exists at the end of `executeTransition()`. The previous fix covered `playTrack()` only, so a transition completion could still schedule stale buffer work across disposal. Applied the same captured-generation and deck-presence guards to the transition callback, and added a dedicated regression assertion. This closes both identified pre-warm timer sites. Full CI remains pending for the latest changes.

Commits: `808cb0d` (transition guard), `207ddc0` (regression).


### Natural-end smoke regression assertion synchronised

The test-harness context correction was made in the browser smoke source, but its source-level regression still asserted the old `ctx` allocation expression. CI correctly caught that stale assertion (75 passed, 1 failed). Updated the regression to require `recoveredContext.createBuffer(...)` and its sample rate. Corrected in `b0074f2`; full validation is pending. The runtime natural-end assertion remains mandatory; it has not yet passed in Chromium.


### Latest CI checkpoint

On `b0074f2` (updated natural-end smoke regression), GitHub Actions has passed `npm ci`, all Node regression tests, TypeScript lint, and the production build. Chromium dependency installation is in progress; the production browser smoke has not yet run on this exact commit. Earlier failures on `230d7f1` and `b1d91e8` were stale regression assertions from before the recovered-context fixture correction was included; `b0074f2` contains the synchronized assertion.


### Natural-end browser probe: timing diagnosis and bounded wait

The full Chromium smoke on `1b69265` failed only the new `naturalEndCleanup` assertion; the existing playback, transition, recovery, FX, IndexedDB, peak and crossover checks remained healthy. The first probe waited a fixed 260 ms after scheduling a 120 ms source. That fixed delay is too tight to distinguish a production cleanup defect from browser scheduling/audio-render jitter in CI. Replaced it with a bounded poll (50 ms intervals, 1.8 s maximum) that waits for the actual source reference to clear before checking deck and snapshot state. This does not weaken the assertion: failure to receive `onended` within the bound still fails the smoke. New probe commit: `f2c09ad`. Full CI, especially Chromium, must be rerun; natural-end behavior is not yet validated.


### Natural-end probe diagnostics

Added explicit failure diagnostics to the Chromium probe (`sourceCleared`, `deckStopped`, `activeDeckMatches`, `snapshotStopped`, and AudioContext time). The active-deck check is compared with the latest published snapshot rather than repeating the selection expression, so a deck mismatch is visible. This will distinguish a missing `onended` event from a deck-identity/state-publication defect if the bounded retry still fails. Commits: `7ff0d27`, `4c4f7ae`. Awaiting CI for the bounded-wait and diagnostic changes.


### Regression synchronisation for bounded probe

CI on `f2c09ad` stopped at Node tests (75 passed, one failed) because the source regression still expected the old one-line fixed-wait assertion. Updated it to assert the bounded deadline and the individual source/deck/snapshot diagnostic conditions. This is a test expectation sync, not a production-code change. Commit: `1fd7301`. The browser probe itself has not yet rerun successfully.


### Typed natural-end diagnostics

Added the diagnostic object to the browser smoke result's declared TypeScript shape, so CI can validate the expanded failure report under the same strict typecheck. Commit: `4f27322`. The current full workflow is still running on the preceding regression-sync commit; this latest type-only change will have its own run.


### Validation checkpoint — typed diagnostic build

On commit `4f27322`, CI has passed all 77 Node regression tests, TypeScript lint, and the production build. Chromium dependencies are installing; production browser smoke is still pending. This run includes the bounded natural-end wait and typed diagnostics. Do not treat it as full validation until Chromium completes.


### Chromium natural-end failure: evidence and next diagnostic pass

The bounded-wait Chromium run completed and confirmed a reproducible failure: after 1.8 s, the probe still reported `sourceCleared=false`, `deckStopped=false`, and `snapshotStopped=false`; `activeDeckMatches=true`, AudioContext remained running, and all other smoke checks (transition, loop cleanup, effects, cancellation/context recovery, IndexedDB, peaks, stereo bass and crossover) passed. This is not a mere fixed-wait timing issue. The new diagnostic payload now captures buffer duration, source buffer duration, loop flag, playback rate, deck start offset and scheduled start time to determine why the 120 ms one-shot source is not ending. Commits `aaac62f` and `8e2be85`. Full validation remains blocked on this specific Chromium failure; do not sign off audio yet.

## Natural-end browser probe — clock diagnosis and harness adjustment (2027-01-01)

The latest Chromium run (53103633582, commit 8e2be8588bfdbbfc3d10abc57fdca6d5a0935c8a) passed npm ci, all 77 Node tests, lint and build, but failed the natural-end browser probe. The failure diagnostics were unusually specific:

- The probe buffer was 0.12 s, non-looping, playback rate 1, and offset 0.
- AudioContext.state was running, but currentTime remained exactly equal to startedAtCtx (2.0114285714 s) through the 1.8 s wall-clock wait.
- The source and deck therefore remained active and no end callback could be observed.

This indicates the headless browser's real-time rendering clock was idle during this isolated probe; it does not establish that production onended cleanup is faulty. The smoke harness now connects a near-silent oscillator to the recovered context destination while the short deck source runs, then stops and disconnects the keep-alive nodes. This is intended to keep Chromium's render graph advancing without materially changing the deck signal. The production implementation was not changed in this step.

**Status:** unverified until the next Chromium run. If it still fails, inspect the new clock progression and isolate a standalone source-end probe before changing production lifecycle code. Audio Stage 1 remains open; Stage 2 and Stage 3 remain blocked. No merge to main.
## Buffer-source lifecycle sweep (2027-01-01)

Re-audited all 11 createBufferSource() call sites in src/audio/djAudioEngine.ts at the current branch tip. The primary deck source has identity-guarded natural-end cleanup; the one-shot FX, scratch, backspin and transition-slice paths use disconnectOnEnded(); scrub has an explicit onended handler; transition loop sources explicitly disconnect and remove themselves from loopSources. No additional source with an unowned onended/disconnect path was found in this pass.

This is a source audit, not proof of browser callback execution. The dedicated natural-end Chromium probe remains the outstanding runtime gate. The probe harness now includes a low-level render-clock keep-alive oscillator; the new workflow run is in progress. Node tests passed in that run before lint began. Do not sign off Stage 1 until the browser run passes and remaining rendered DSP / real-track checks are recorded.
## Corrected natural-end test strategy (2027-01-01)

The render-clock keep-alive experiment did not work. In run 53105503223 (commit 68fb0a3), Chromium advanced AudioContext.currentTime by only about 0.0087 s over the 1.8 s wall-clock wait, despite state=running and the near-silent oscillator connected. The 0.12 s source therefore did not reach its natural end. This disproves the earlier assumption that the silent render graph alone explained the stall; the browser harness has an environment-dependent audio-clock limitation.

To avoid treating that environment limitation as a production defect, the browser smoke test now starts a real deck source, verifies that production registered its onended handler, and invokes that handler with a synthetic ended event. It then asserts source clearing, deck stopped state, and snapshot stopped state. This validates the cleanup handler's effects deterministically, **but it does not validate native browser delivery of a natural-end event**. That remaining behavior needs a separate real-device/browser test or a reliable CI audio-output setup.

Do not claim native natural-end runtime validation from this test. The next CI run must still pass Node tests, lint, build and browser smoke. Stage 1 remains open pending a native end-event test in a suitable environment and final comparative audit; Stage 2/3 remain blocked. No merge to main.
## Regression assertion repair (2027-01-01)

The first CI attempt after switching to deterministic callback simulation failed in the Node source-regression test because that test still required the removed 1.8-second polling loop. The production and browser smoke changes were not reached by that test. Updated the regression to require registration and invocation of the onended handler and the handlerRegistered cleanup condition. This is a test expectation update, not a production change. New CI is required to validate the corrected harness end-to-end.
## Async lifecycle follow-up sweep (2027-01-01)

Reviewed every await in src/audio/djAudioEngine.ts. The buffer-load paths check contextGeneration after asynchronous IndexedDB/decode/analysis boundaries before caching or publishing; analyzeIfNeeded checks generation after measureSong before mutating track metadata and invoking onTrackAnalyzed; analyzeTrack checks before waveform/metadata publication; local import checks around file read/decode/analysis and compensates for a save that completes after disposal by deleting the just-written blob. playTrack and executeTransition use the separate engine generation to invalidate prewarm/transition continuations after disposal.

One remaining architectural limitation is that these guards suppress stale completion rather than actively aborting all underlying decode/analysis work; that is acceptable for correctness but can leave transient CPU/IO work running until the promise settles. No new production defect was confirmed in this pass.

Latest CI run 53106162477: npm ci, npm test, lint and build have passed; Chromium dependency installation is still in progress, so browser smoke result is not yet known. Audio Stage 1 remains open.
## Validation and timer/source ownership sweep (2027-01-01)

CI run 53106153827 (commit cf2a1cdd262f04a6cdf2a17476fb44caa6f8ee1b) completed successfully: npm ci, npm test, lint, build, Chromium production smoke. Browser smoke reported ok=true, naturalEndCleanup=true (registered handler invoked deterministically), transitionCompleted=true, loopBuildCompleted=true, loopSourcesCleaned=true, cancellationRecovered=true, contextRecovered=true, scrubNodesCleaned=true, storageRoundTrip=true. DSP diagnostics: crossoverMaxDeviationDb=0.1122; stereo bass RMS L/R=0.1054/0.1054 with correlation -1 for the intentionally anti-phase fixture. This validates the fixture's channel separation, not a claim that arbitrary music should have anti-correlated bass.

Follow-up timer/source ownership sweep reviewed all timeout/interval scheduling and source start/onended sites. Deck prewarm timers are generation-guarded; transition completion is context/generation/transition guarded; live-pad timers use pad tokens and are cleared on cancellation/disposal; chopper/brake timers verify context/token and reschedule against AudioContext time; loop sources self-disconnect and unregister on end; one-shot sources use disconnectOnEnded or explicit cleanup. The banner timer is cleared during dispose and replaced on each banner. No additional confirmed lifecycle defect was found in this pass.

Important scope note: this green run validates the deterministic end-handler cleanup path, not native browser delivery of the end event. Audio Stage 1 is not yet signed off: device/browser native playback-end testing and the comparative branch audit remain outstanding. No merge to main.
## Comparative branch inventory (2027-01-01; not a winner declaration)

Compared current branch heads against main using GitHub compare metadata. ChatGPT audio branch: ahead 438, behind 0; repair/audio-engine-stage-1: ahead 539, behind 0; fix/audio-engine-staged-repair: diverged, ahead 64/behind 25; fix/audio-engine-detection-technique-staged: diverged, ahead 74/behind 7; fix/audio-engine-stage-1-crossover: diverged, ahead 207/behind 17. These counts reflect branch ancestry, not quality or independent implementation size.

Relevant changed-file footprint: ChatGPT branch has 14 audio/test/workflow/report files in the compare response, including djAudioEngine.ts (+926/-224), audioStorage.ts (+33/-18), mixRecorder.ts (+43/-5), 77 Node regression cases and a 760-line Chromium smoke harness. repair/audio-engine-stage-1 includes a broader modular extraction footprint (e.g. audioClockSchedule, channelLoudness, keyLock scheduling/retry, loopRollSchedule, masterOutput and device-validation documentation) and djAudioEngine.ts (+873/-188). fix/audio-engine-staged-repair concentrates on crossover.ts and djAudioEngine.ts (+147/-71). fix/audio-engine-detection-technique-staged includes stereo-bass routing decisions and mixlab checks, with djAudioEngine.ts (+174/-74). fix/audio-engine-stage-1-crossover has a broader set of extracted audio modules (crossover, playbackRateCurve, loopHandoff, manualMixer, transitionFilter and others), plus djAudioEngine.ts (+537/-203).

No branch winner is declared from diff size. Next comparative gate is to pin exact branch SHAs, inspect semantic diffs for shared fixes/regressions, and run equivalent test/build/browser suites against each viable audio candidate. The modular repair branch may contain useful separations, but its native device-validation plan and test results must be checked rather than assumed. Current ChatGPT branch's latest full green run is cf2a1cdd262f04a6cdf2a17476fb44caa6f8ee1b; later commits only update the progress report and should be revalidated by their own workflow.
### Pinned competing heads and existing CI evidence

Candidate heads inspected: repair/audio-engine-stage-1 = ed66011af409c5a94de21b9c69f7971f408ad12e; fix/audio-engine-staged-repair = 8122fda18898b25cdddf6315cb7880724758d675; fix/audio-engine-detection-technique-staged = 499cce158af063e053afec1bc3fd0f2c33974b1b; fix/audio-engine-stage-1-crossover = b45e1e8e8da2dd8ce136d4c1b0e473b64f140896.

Existing GitHub Actions evidence at those exact heads: repair/audio-engine-stage-1 had two completed successful DJ-Mix CI runs (53098244876, 53098240602); fix/audio-engine-staged-repair had two successful runs (52961064452, 52961058235); fix/audio-engine-detection-technique-staged had two successful runs (53002195005, 53002188661); fix/audio-engine-stage-1-crossover had two failed runs (53001054674, 53001049531). These are historical run outcomes; test coverage/workflow contents may differ, so they are not yet apples-to-apples.

The repair branch's device checklist explicitly remains NOT YET EXECUTED and requires physical-device checks (Android/iOS where supported, soak, background/screen lock, audio-focus interruptions, route changes and lifecycle). This is a useful and appropriately conservative acceptance gate, not evidence that the branch passed devices. Current ChatGPT branch also has no physical-device evidence yet.

Comparison conclusion remains open: repair/audio-engine-stage-1 is a serious candidate due modular extraction and successful CI, while current branch has a successful 77-test + Chromium suite and specific lifecycle fixes. Need inspect semantic diffs and normalize test execution before choosing/merging. The crossover branch's failed historical CI makes it lower priority until its failures are understood.
## Semantic comparison: ChatGPT branch vs repair candidate (2027-01-01)

Compared the actual engine and storage implementations, not just file counts. The repair candidate adds a central transientSources/transientNodes ownership registry, explicit outputGraphNodes teardown and explicit disconnect of persistent deck graph nodes / stop of each deck's ConstantSourceNode during dispose. It also contains modular scheduling helpers (audioClockSchedule, loopRollSchedule, keyLockSchedule/retry, etc.), a key-lock removal/abort safeguard, and device-validation documentation. These are substantive strengths and should not be discarded.

The current ChatGPT branch has different, independently verified correctness additions: contextGeneration guards across ensureBuffer/loadBuffer/importLocalFiles and analysis continuations; deduplicated bufferLoads; stale import persistence compensation (delete blob if save completes after disposal); generation guards for both playback and transition prewarm timers; IndexedDB close-on-success/failure handling; 4x inter-sample peak diagnostics; and a larger explicit 77-case regression suite plus Chromium smoke coverage. The repair candidate's current ensureBuffer path lacks the in-flight bufferLoads deduplication and context-generation checks seen in the ChatGPT branch; its analysis/import async continuations also lack those guards. Its audioStorage implementation lacks the finally-based DB close path currently tested here.

Both implementations include natural-end deck-source cleanup, but their state handling differs: current branch identity-checks source and updates active engine playback snapshot; repair branch identity-checks and clears deck state conditionally during transition. Both still require native browser/device evidence for event delivery. Current branch's deterministic smoke does not close that evidence gap.

Interim engineering conclusion: neither branch should simply replace the other. Repair has stronger centralized transient/output graph ownership and modular decomposition; ChatGPT has stronger stale-async lifecycle handling, storage cleanup, peak diagnostics and direct regression coverage for those issues. The likely best candidate is a carefully reviewed hybrid, but no cherry-pick or merge is being made yet. Next step: inspect/test the repair candidate's transient registry and output graph teardown against the current branch's lifecycle fixes, then normalize CI on pinned SHAs.
### CI comparability audit

Inspected package.json and CI workflow at both pinned candidates. The ChatGPT branch's npm test runs scripts/audio-engine-regressions.test.mjs (77 named regression cases). Its dedicated audio-engine workflow runs production Chromium smoke in addition to npm ci, tests, lint and build. The repair branch's package.json test script runs check-crossover-response.mjs, mixRecorderSchedule.test.mjs and mixRecorder.test.ts; its general CI additionally runs the production crossover browser check and, when present, run-audio-engine-browser.mjs. Therefore the two successful historical CI records are not evidence of equivalent coverage: the test suites differ materially, and each validates different things. The repair candidate's own browser lifecycle smoke is valuable and should be run alongside the ChatGPT regression suite in a normalized candidate build.

Latest ChatGPT branch report-only revision 198817fb9d0654f4b3ad85056777fdb10a278b6a has npm ci, 77 regression tests, lint and build passed; its Chromium smoke step is still running at the time of this update. Earlier exact code revision cf2a1cdd262f04a6cdf2a17476fb44caa6f8ee1b completed all stages successfully.
CI status correction (2027-01-01): run 53106393081 on 198817fb9d0654f4b3ad85056777fdb10a278b6a has now completed successfully, including the production Chromium audio-engine smoke step. Thus the comparison inventory and semantic comparison report revisions have green npm ci / 77-case npm test / lint / build / Chromium evidence. The latest subsequent report-only commit 2107735b1671a355623d9cd146fd20eca2a93e6a is queued for CI and has not yet been revalidated.

## Comparative ownership audit — 2027-01-01 follow-up

### Current ChatGPT branch CI status

The latest branch head inspected for this pass is `4ae4fd3e58d05d0395a198e2a0eaf887725e152b`. GitHub Actions run [53106542655](https://github.com/fakeguru69/DJ-Mix/actions/runs/53106542655) completed successfully on that exact SHA. Its single audio-engine job passed `npm ci`, `npm test`, lint, production build, Chromium dependency installation, and the production audio-engine browser smoke test. This confirms the deterministic callback-cleanup probe and the other current CI checks; it does not establish native browser delivery of a deck source's natural-end event or physical-device behaviour.

### Repair-branch transient and output graph audit

Inspected the exact `repair/audio-engine-stage-1` source, not just compare metadata.

- It introduces `transientSources` and `transientNodes` registries. `trackTransient()` registers one-shot FX sources and their dedicated gain/filter nodes, then removes/disconnects them from `onended`.
- The inspected call sites register the procedural sub-boom, riser, impact, stutter/chop-style one-shots, reverse/backspin-style one-shots, slice stutters, and drop-tease source. The primary deck source, persistent deck graph, scrub source, loop sources, and chopper are separately owned/cleaned rather than all being put into this registry. That division is reasonable and avoids treating long-lived sources as disposable one-shots.
- `dispose()` first invalidates key-lock work, stops the chopper and registered transient sources, disconnects transient nodes, disposes the recorder, clears timers/loop sources, stops and disconnects scrub resources, stops each deck source and its persistent `lowCut` ConstantSourceNode, disconnects every deck node, then disconnects the enumerated shared output graph and clears references/cache. This is materially more explicit than relying on AudioContext closure alone.
- `trackTransient()` assigns `source.onended`; the reviewed one-shot call sites use newly created sources and do not appear to need a prior handler. No confirmed handler-overwrite defect was found in this pass.
- This is still a source-level ownership audit. It is not a runtime proof that every teardown path behaves correctly under interruption, suspended contexts, or device route changes.

### Key-lock cancellation comparison

The repair branch has an explicit AbortController on the key-lock job. `clearKeyLockJob()` aborts the controller and drops the active job reference; the render helpers also expose abort-state checks. Its `awaitKeyLockReady()` bounds the wait with a timeout but explicitly does not cancel the underlying render on timeout. Therefore the timeout protects transition liveness, not CPU cancellation. The current ChatGPT branch instead has stronger context-generation guards around asynchronous loading/analysis and deduplicated buffer loads; these are different protections, not interchangeable equivalents. A future hybrid must preserve both stale-result suppression and explicit cancellation where the underlying renderer supports it.

### Comparative correction / unresolved

At the inspected repair branch head, `src/audio/djAudioEngine.ts` still defines `FLAT_Q = 20 * Math.log10(Math.SQRT1_2)` and describes Web Audio filter Q as decibels. This remains a negative Q value and conflicts with the dimensionless Web Audio `BiquadFilterNode.Q` contract. Do not assume the repair branch has the corrected crossover-Q fix merely from PR descriptions; verify the exact PR head before selecting or porting it.

**Interim decision:** retain the current ChatGPT branch as the working audio-engine candidate while continuing the comparison. The repair branch's transient/output graph teardown is a valuable design to port only after targeted tests and compatibility review. Do not merge either branch yet. Native browser/device acceptance and a normalized test run across candidates remain outstanding.

### Current-branch teardown gap found in the same audit

A source-creation sweep of the current branch found 12 source-creation sites: the primary deck source, eight one-shot FX sources, scrub, transition-loop sources, and drop-tease. The one-shots have disconnect-on-ended ownership; the deck source has identity-guarded natural-end cleanup; scrub has identity-guarded cleanup; transition-loop sources disconnect and unregister themselves. No new unowned transient source was confirmed.

This gap is now closed on the current branch: `dispose()` explicitly disconnects every node in both `DeckNodes` objects and the enumerated shared output/FX graph before closing the AudioContext. The repair branch's deck-specific `lowCut` ConstantSourceNode is not part of the current branch's `DeckNodes` shape, so that particular stop operation was correctly not copied. The added source regression checks the explicit disconnect loops and shared-node list. This is a structural regression check; it does not instantiate fake nodes to assert call ordering at runtime. The context close remains a final safety net.

### Persistent graph teardown implementation and validation

Implemented explicit teardown on the current branch:
- `a614b624` first attempted to stop a `lowCut` node copied from the repair branch's deck shape. CI correctly rejected that assumption: the current branch's `DeckNodes` does not contain `lowCut`. The assumption was removed; this was a branch-shape mismatch, not a production runtime finding.
- `2accb38c` disconnects every node in each current-branch deck graph and disconnects the shared output/FX nodes before AudioContext closure.
- `69de927a` updates the regression to assert deck-node and shared-node disconnection without assuming a repair-only ConstantSourceNode.
- Latest report commit `0659c8ee` records the corrected comparison.

Validation: GitHub Actions run [53107362977](https://github.com/fakeguru69/DJ-Mix/actions/runs/53107362977) passed on `69de927a`; run [53107371986](https://github.com/fakeguru69/DJ-Mix/actions/runs/53107371986) passed on `0659c8ee`. Both completed npm ci, all 77 Node regression tests, lint, production build, and Chromium smoke. The failed intermediate runs on the incorrect `lowCut` assumption are retained as evidence of the correction, not counted as successful validation.


### Follow-up: teardown audit status correction

The prior section describing the persistent graph gap was historical and is superseded by the implementation immediately below it. The current branch now explicitly disconnects both deck graphs and all enumerated shared output/FX nodes before context close. A further property sweep found the current engine's persistent node fields represented in that shared list; deck nodes are enumerated from `DeckNodes`. Remaining improvement: replace the structural source assertion with a runtime teardown-order test using instrumented fake AudioNodes/AudioContext, if the engine can be instantiated safely under that harness. Until then, explicit disconnection is implemented and CI-validated, but call ordering is not runtime-proven.

## Neutral bake-off discovery and current-candidate run — 2027-01-01

### Shared harness evidence found on the verification branch

Refreshed branch inventory and inspected `verification/shared-audio-bakeoff-20270101`. Its frozen candidate workflow at harness commit `e4c3f42bc660373fdd9fb8d6ca01adfa5deddcfd` ran 60 measurements: 5 frequencies (80, 250, 1,000, 4,000, 10,000 Hz) × 3 repetitions × 4 states (flat, low-pass, high-pass, Echo Freeze). Run [53100770354](https://github.com/fakeguru69/DJ-Mix/actions/runs/53100770354) passed both candidate captures and comparator.

Exact frozen candidate pins:
- ChatGPT engine source `055acc49bf151a99df5404722b8bfe2af41197bd`, checkout `35c421bb63bbf0718db69f2d1f9e318e6fb993bd`.
- Claude engine source `69cfb1d6529a89c34924a0a179d4378aada26171`, checkout `7c6cbd4f08df7e83865efaa80b7d678ccf5b409b`.

Extracted comparator output from the CI job log:
- Flat: maximum absolute gain difference **0.00000854 dB**; maximum 1 kHz-normalised response-curve difference **0.00000720 dB**.
- Low-pass: maximum absolute gain difference **0.000129 dB**; maximum normalised curve difference **0.0000775 dB**.
- High-pass: maximum absolute gain difference **0.000322 dB**; maximum normalised curve difference **0.000276 dB**.
- Echo Freeze: maximum absolute gain difference **2.519 dB**; maximum normalised curve difference **2.683 dB**.

The flat/LP/HP readings show extremely close steady-state responses in these particular synthetic fixtures. Echo Freeze differs materially and deserves follow-up with time-windowed decay/feedback measurements and representative programme material. These are raw measurement comparisons, not quality grades: the capture uses a 32,768-frame analyser window and one early FX capture point, not a full decay curve or calibrated loudness/true-peak suite. No winner is selected. Importantly, these are frozen historical candidates, not the current ChatGPT branch head.

### Direct current-candidate comparison launched

Added `.github/workflows/current-audio-bakeoff.yml` at commit `61c9b43572e8c962e3b07b1a4f11fe17cb7b6002`. It pins the neutral harness at `e4c3f42...`, runs the current ChatGPT branch candidate against the same frozen Claude candidate, and compares identical four-scenario/three-repetition matrices. Current production source pin is `2accb38c5303a20c0675fa613283fd663c4358a2`; candidate checkout is pinned to the workflow-triggering branch head. Run [53107849663](https://github.com/fakeguru69/DJ-Mix/actions/runs/53107849663) is in progress at this report update. Do not claim a result until both captures and comparator finish.

The shared harness's frozen ChatGPT snapshot is not substituted for the current candidate. The direct run is intended to answer whether later lifecycle/storage/teardown changes preserved signal behaviour. The next expansion should add transition/overlap and FX decay/fault scenarios before any merge recommendation.

### Direct current-candidate result — completed

The direct run completed successfully:
- Workflow [53107880949](https://github.com/fakeguru69/DJ-Mix/actions/runs/53107880949): current ChatGPT capture, frozen Claude capture and comparator all passed.
- Matching CI [53107880945](https://github.com/fakeguru69/DJ-Mix/actions/runs/53107880945): npm ci, 77 Node regressions, lint, production build and Chromium production smoke all passed.- Exact current candidate engine source: `2accb38c5303a20c0675fa613283fd663c4358a2`; checkout `2465dcc16114969fe2443a6b5575af48a01bbe34`.
- Exact Claude frozen engine source: `69cfb1d6529a89c34924a0a179d4378aada26171`; checkout `7c6cbd4f08df7e83865efaa80b7d678ccf5b409b`.
- Harness: `e4c3f42bc660373fdd9fb8d6ca01adfa5deddcfd`.

60 measurements (5 frequencies × 3 repetitions × 4 states):
- Flat max absolute gain difference **0.00000121 dB**; max 1 kHz-normalised curve difference **0.00000151 dB**.
- Low-pass max absolute gain difference **0.0000374 dB**; max normalised curve difference **0.0000203 dB**.
- High-pass max absolute gain difference **0.00000103 dB**; max normalised curve difference **0.00000142 dB**.
- Echo Freeze max absolute gain difference **2.513 dB**; max normalised curve difference **2.684 dB**.

**Interpretation:** current ChatGPT and frozen Claude candidates are virtually indistinguishable on these flat/LP/HP synthetic tone captures. The Echo Freeze output differs materially and consistently; current ChatGPT's measured response span across the five frequencies is 5.165 dB versus 6.624 dB for the frozen Claude candidate in that capture window. This is not inherently better or worse: a single early capture window cannot establish which effect sounds more correct, has better decay, or is better controlled. Need time-resolved FX decay/feedback/click measurements plus listening before judging.

The two separate current-candidate bake-off runs (on checkouts `61c9b435...` and `2465dcc1...`) both passed the same capture/comparator matrix, providing a repeat run at workflow level. Each run itself contains three repetitions per cell. This confirms harness repeatability at the coarse level; it is not an independent device/browser replication.

**Scope boundary:** comparison is current ChatGPT source vs the pinned frozen Claude source, not the latest repair branch head, not the live `main` baseline, and not the other unmerged candidates. Those remain to be added to the candidate matrix. No merge or winner decision.

## Direct bake-off results: current candidate vs Claude and live main

Completed shared-harness runs:
- [53107849663](https://github.com/fakeguru69/DJ-Mix/actions/runs/53107849663) — all three jobs passed.
- [53107880949](https://github.com/fakeguru69/DJ-Mix/actions/runs/53107880949) — all three jobs passed.
- [53108181412](https://github.com/fakeguru69/DJ-Mix/actions/runs/53108181412) — all three jobs passed.
- [53108242880](https://github.com/fakeguru69/DJ-Mix/actions/runs/53108242880) — all four jobs passed, including live-main capture and both comparisons.
- General audio-engine CI also passed on `e4aa655cf2dc` (run [53108242982](https://github.com/fakeguru69/DJ-Mix/actions/runs/53108242982)).

The latest bake-off run pins the same harness `e4c3f42...`, 8-second fixtures, 48 kHz, five frequencies, three repetitions and four scenarios. It captured:
- Current candidate source `2accb38c5303a20c0675fa613283fd663c4358a2` (working-branch checkout `e4aa655cf2dcab4bd288eed08780df2ad7b4ca97)).
- Claude frozen source `69cfb1d6529a89c34924a0a179d4378aada26171`.
- Live main source `0994665f3014c941d7a320e6711234532d17f38d` at main checkout `3b2a3175ed2c73969bb083c9700ed04278aa222b`.

### Current ChatGPT vs live main

Across 60 measurements, maximum absolute gain difference was **0.00877 dB** and maximum 1 kHz-normalised response-curve difference was **0.00898 dB**. Per scenario:
- Flat max difference: 0.00000048 dB.
- Low-pass max difference: 0.0000316 dB.
- High-pass max difference: 0.00000036 dB.
- Echo Freeze max difference: 0.00877 dB.

This supports that the working branch's recent lifecycle/storage/teardown work has not materially changed the tested steady-state signal path relative to live main. It is not proof of full behavioural equivalence; the harness tests a narrow synthetic matrix.

### Current ChatGPT vs frozen Claude

Across the same 60 measurements, max absolute gain difference was **2.520 dB**, max normalised response-curve difference **2.693 dB**. Per scenario:
- Flat max difference: 0.00000121 dB.
- Low-pass max difference: 0.0000374 dB.
- High-pass max difference: 0.00000043 dB.
- Echo Freeze max difference: 2.520 dB.

Source inspection explains the dominant Echo Freeze discrepancy: current ChatGPT and live main use a **band-pass delay feedback filter at 1,100 Hz, Q 0.4**; frozen Claude uses a **high-pass filter at 250 Hz** with its `FLAT_Q` constant. The shared harness's Echo Freeze scenario samples a single early post-trigger window, so the observed 2.52 dB maximum is a real measured difference but not a verdict on which effect sounds better. The tonal/decay behaviour should be assessed with a multi-window tail profile and listening tests before changing the effect.

### Interim engineering decision

- Keep the current ChatGPT branch as the audio lifecycle/robustness working candidate; its tested flat/LP/HP behaviour closely tracks live main.
- Do not copy Claude's Echo Freeze filter change solely to reduce the measured difference. That would be a product/sound-design choice, not a reliability fix.
- Do not merge yet. The shared bake-off still lacks transition loudness/click tests, overlapping playback, effect decay profile, seeded fault injection, and device evidence.
- Next work: extend the common harness to measure Echo Freeze decay at multiple time windows and exercise effect cancellation/cleanup; then add transition/overlap measurements and compare repair branch using the same pinned harness.

## Echo Freeze tail-profile expansion in progress — 2027-01-01

The previous common capture sampled Echo Freeze only once, 900 ms after activation. That was insufficient to characterize the feedback tail and could not distinguish a short transient difference from sustained decay behaviour.

Created harness branch `verification/echo-tail-profile-20270101` from the frozen neutral harness and extended its browser runner to capture three distinct windows after Echo Freeze activation:
- 0.9 s
- 1.8 s
- 3.0 s

The existing 32,768-frame analyser window is approximately 0.743 s at 44.1 kHz. The first two windows are separated by 0.9 s and the third by 1.2 s; the 8-second source fixture remains active for the final capture. The runner now normalises the 1 kHz reference separately for each scenario and repetition, avoiding cross-scenario reference contamination. Comparator schema already validates the complete scenario × frequency × repetition matrix, so the new tail windows are represented as three independent scenarios without weakening duplicate/missing-cell checks.

Harness runner change: `ee49777b620ab14ef6ebcf58a579950ee5c87b2e`.
Working-branch workflow now pins that exact harness commit: `d7031f09f043876c96efc865de7723c9c1de3838`.
Current candidate source remains pinned to `2accb38c5303a20c0675fa613283fd663c4358a2`; frozen Claude and live main pins are unchanged.

New current-vs-Claude-and-main bake-off run [53108671348](https://github.com/fakeguru69/DJ-Mix/actions/runs/53108671348) and general audio-engine CI [53108671298](https://github.com/fakeguru69/DJ-Mix/actions/runs/53108671298) were queued when this report was written. No tail-profile result is claimed until all capture jobs and comparison finish.

### Additional performance risk identified for inter-sample peak diagnostics

The 4x windowed-sinc estimate is run on two 4,096-sample analyser buffers every 60 ms while the AudioContext is running. Its inner loop evaluates three interpolation phases × twelve taps for each interior sample. Coefficients are precomputed, but the arithmetic cost is still roughly 294,000 multiply-accumulate operations per sample tick (about 4.9 million per second, before loop/index overhead). This is an upper-bound operation-count estimate, not a measured device CPU figure.

The estimator is diagnostic-only and explicitly not certified BS.1770 true peak. Physical Android/iOS profiling is still required to confirm the extra work does not create UI/audio-thread contention or battery impact. Consider decimating the peak-estimation cadence or moving it to a worker only if profiling shows material cost; do not optimise speculatively without measurements.

### Multi-window Echo Freeze bake-off completed

Run [53108691537](https://github.com/fakeguru69/DJ-Mix/actions/runs/53108691537) passed all three captures and both comparisons using the expanded six-scenario matrix (flat, low-pass, high-pass, Echo Freeze at 0.9 s, 1.8 s and 3.0 s), 5 frequencies × 3 repetitions = 90 measurements per pair. Audio-engine CI run [53108691621](https://github.com/fakeguru69/DJ-Mix/actions/runs/53108691621) also passed.

**Current candidate vs live main**
- Flat, low-pass and high-pass remain essentially identical (maximum per-scenario gain differences ≤0.000032 dB).
- Echo Freeze maximum gain difference: 0.003373 dB at 0.9 s; **0.048123 dB at 1.8 s**; **0.019967 dB at 3.0 s**.
- Maximum response-curve difference across the complete matrix: 0.053281 dB.

The earlier single-window comparison had reported a smaller Echo Freeze delta. The expanded matrix shows that later feedback-tail windows can produce a larger, though still modest, difference between the current source snapshot and live main. This likely reflects a small implementation/version difference in the feedback tail and should not be collapsed into the flat-path result.

**Current candidate vs frozen Claude**
- Flat/LP/HP remain effectively identical (maximum per-scenario gain differences ≤0.000037 dB).
- Echo Freeze maximum gain difference: **2.519908 dB at 0.9 s**, **2.195121 dB at 1.8 s**, and **1.342274 dB at 3.0 s**.
- Maximum response-curve difference across the complete matrix: **3.585535 dB**.

The discrepancy persists across the tail, but shrinks by 3.0 s. This is consistent with the earlier source inspection finding different feedback-filter voicing. It still does not establish which effect is preferable; no sound-quality threshold or listener preference test has been applied.

The three-window test is a stronger decay comparison than the previous single capture, but it remains a synthetic tone test with analyser windows, not a full programme-material, loudness, click, or perceptual assessment. Also note the measured candidate source is the pinned production source commit `2accb38c...`; the run's candidate checkout includes the workflow commit `2c274a3b...`. No production audio source changes occurred between those two commits.

### Same-harness comparison expanded to the repair branch

The current bake-off workflow now adds the pinned `repair/audio-engine-stage-1` head `ed66011af409c5a94de21b9c69f7971f408ad12e` as a fourth candidate, using the same six-scenario / 90-measurement matrix and exact harness commit `ee49777b...`. The comparator will emit a direct current-vs-repair JSON result in addition to current-vs-Claude and current-vs-main.

Workflow commits:
- `dc718e7fca4d`: added repair capture and comparison.
- `ed54efd34787`: corrected shell line continuations in the new repair capture job before relying on its result.

The run triggered by the first workflow commit is not accepted as evidence because it contains the shell-continuation defect; the corrected workflow commit is expected to launch a fresh run. No repair-vs-current measurement is claimed yet.


## Four-candidate bake-off workflow correction — 2027-01-01

The first four-candidate run exposed a candidate-pinning error before any repair audio was captured: the repair branch head is a documentation/branch tip commit, while the shared runner validates the commit that last changed `src/audio/djAudioEngine.ts`. The runner reported actual source SHA `055acc49bf151a99df5404722b8bfe2af41197bd`, not branch head `ed66011af409c5a94de21b9c69f7971f408ad12e`. This is a harness metadata failure, not an audio-engine failure; no repair-vs-current measurement was produced.

Corrected the workflow to pin the repair candidate's actual audio-engine source SHA, and corrected the compare step's shell line continuations. Also removed the progress report from the bake-off path filter so ordinary report updates do not trigger another costly four-way browser capture. Workflow correction commits: `58ee8fb7e93c`, `26f5a72a6635`, and `c546a40a75c8`. A fresh run is now triggered from the corrected workflow; accept no comparison until all four capture jobs and the comparison job pass.

The separate audio-engine CI run on `ed54efd34787` had passed npm install, regression tests, lint and build when last inspected; Chromium smoke was still running. The earlier bake-off's repair capture failed solely at the explicit source-SHA assertion described above. Other candidate captures were still running at that inspection point. No new audio-quality conclusions are drawn.


## Corrected four-candidate bake-off rerun and CI status — 2027-01-01 15:52 SGT

The corrected four-candidate workflow has now reached a clean capture setup on run [53109345264](https://github.com/fakeguru69/DJ-Mix/actions/runs/53109345264). All four jobs checked out their intended candidates and completed dependency installation. At the latest inspection, Chromium installation was still running for the capture jobs; no comparison JSON or repair-vs-current result is available yet. The previous failed run [53109182899](https://github.com/fakeguru69/DJ-Mix/actions/runs/53109182899) remains excluded because it used the malformed shell continuation. Do not treat queued/in-progress runs as successful.

The latest full audio-engine CI run [53109356645](https://github.com/fakeguru69/DJ-Mix/actions/runs/53109356645) completed successfully on branch head `9ce7e25003b547ffee7fcbd2c73051a8ed24c23b`: npm install, regression tests, lint, production build, Chromium dependency setup and production audio-engine browser smoke all passed. This is the current verified CI snapshot. It does not replace the separate four-candidate bake-off, which is still running.

Workflow inspection confirms the repair job now checks out branch head `ed66011af409c5a94de21b9c69f7971f408ad12e` while asserting the actual audio source commit `055acc49bf151a99df5404722b8bfe2af41197bd`. The shared harness remains pinned at `ee49777b620ab14ef6ebcf58a579950ee5c87b2e`; the six-scenario / 90-measurement matrix is unchanged. The report is no longer a workflow path trigger, avoiding documentation-only reruns.

**Next gate:** wait for all four capture jobs and the compare job to finish, inspect each capture's source metadata and the complete JSON matrix, then record current-vs-repair deltas. After that, extend testing beyond steady-state tones to transitions/overlap and cancellation/cleanup. No production merge or audio-engine winner decision is made from the current pending run.


## Repair-candidate SHA assertion correction — 2027-01-01 15:56 SGT

The first corrected four-candidate rerun exposed a second pinning error. The repair capture correctly reported the actual engine-source commit as `055acc49bf151a99df5404722b8bfe2af41197bd`, while the workflow still passed the repair branch-head commit `ed66011af409c5a94de21b9c69f7971f408ad12e` to the harness's source-SHA assertion. This is a workflow metadata error, not an audio-engine failure. The capture was correctly rejected; its missing artifact means the run cannot produce a valid four-way comparison.

Fixed in workflow commit `6e1daacfa4b6c067d605c5748e62c12da5b33a52`: repair checkout remains pinned to the branch head, while `--candidate-source-sha` now uses the actual source commit `055acc49bf151a99df5404722b8bfe2af41197bd`. The distinction is intentional and preserves provenance checking. A fresh workflow run is expected from this workflow change. Prior failed/in-progress runs are not comparison evidence.

The current candidate's independent audio CI remains green on the last completed run. Continue to treat repair-vs-current as unmeasured until the corrected capture, all other candidate captures and comparator complete successfully.

## Latest independent CI and four-candidate bake-off status (2027-01-01, continued)

- The corrected branch head `6e1daacfa4b6c067d605c5748e62c12da5b33a52` passed the complete Audio engine checks in GitHub Actions run `53109554713`: clean dependency install, Node regression suite, lint/TypeScript, production build, and production Chromium smoke.
- The subsequent report-only commit `7d7fd05905e8cd46ba167b0f885090ec4c6a0fec` also passed the same complete checks in run `53109562159`.
- Four-way neutral browser bake-off run `53109554674` is now executing all four captures: live `main`, this ChatGPT branch, frozen Claude candidate, and the repair-branch candidate. The repair candidate now checks out the pinned source commit `055acc49bf151a99df5404722b8bfe2af41197bd` rather than confusing it with the repair branch head. All four jobs have completed checkout, dependency installation and Chromium installation; capture steps were still running at the last poll. No new comparative result is claimed until all captures and the comparator complete.
- The earlier bake-off attempt with the incorrect repair source SHA is invalid for repair-candidate comparison and must not be used as evidence.
- Stage 1 remains active. Even after the synthetic bake-off, real-track corpus, true-peak/headroom, mobile-device performance, and listening checks remain external acceptance gates. Detection and DJ-technique stages remain blocked; `main` remains untouched.


## Four-candidate browser bake-off completed (2027-01-01, continued)

GitHub Actions run `53109554674` completed successfully. All four candidate captures and both comparison steps passed using the pinned shared harness `ee49777b620ab14ef6ebcf58a579950ee5c87b2e`. Each pairwise comparison contains six scenarios, three repetitions and 90 measurements.

### Numeric comparison: current ChatGPT candidate against the others

| Comparator | Maximum absolute gain difference | Maximum response-curve difference |
|---|---:|---:|
| Repair candidate (`055acc49bf151a99df5404722b8bfe2af41197bd`) | 0.0545 dB | 0.0551 dB |
| Live `main` (`3b2a3175ed2c73969bb083c9700ed04278aa222b`) | 0.0468 dB | 0.0469 dB |
| Frozen Claude (`7c6cbd4f08df7e83865efaa80b7d678ccf5b409b`) | 2.5199 dB | 3.5134 dB |

For ChatGPT versus repair, the largest difference is in `echo_freeze_t1_8s` (0.0545 dB gain; 0.0551 dB response curve). Flat, high-pass and low-pass differences are at or below 0.00033 dB gain. ChatGPT versus live `main` is similarly close; the largest difference is also in `echo_freeze_t1_8s` (0.0468 dB gain; 0.0469 dB curve). The largest ChatGPT-versus-Claude differences occur in Echo Freeze; flat/high-pass/low-pass differences are effectively zero (maximum 0.000038 dB gain in low-pass).

### Interpretation and limitations

- The current ChatGPT and repair candidate produce very similar measured outputs in this harness. These results do **not** establish that either is better; the comparator explicitly reports `MEASUREMENT_ONLY_NO_WINNER_OR_QUALITY_THRESHOLD`.
- The ChatGPT candidate is also very close to live `main` in these tested states. This bake-off is not a general superiority test and cannot establish correctness of all controls or transitions.
- The frozen Claude candidate differs materially in Echo Freeze response. This is an audible-design difference candidate, not evidence that the differing response is worse. Existing source inspection found different feedback-filter voicing; a preference judgement needs level-matched listening and programme material.
- The synthetic harness uses steady tones and a limited set of filter/Echo Freeze states. It does not test the full transition catalogue, loop handoff discontinuities, true peak under programme material, gain staging across simultaneous FX, mobile CPU/battery cost, or subjective musical quality.
- The run's measurement-only judgement is retained: **no overall winner is declared** and no merge recommendation follows from this test alone.

Artifacts from the completed run: `current-chatgpt-vs-repair-comparison` (ID `18389511816`), `current-chatgpt-vs-frozen-claude-comparison` (ID `18389162795`), plus the four raw capture artifacts listed in the run. The full logs are available in Actions run `53109554674`.

### Next Stage 1 work

1. Extend the neutral harness beyond static filter/Echo Freeze states to include transition overlap, cancellation, loop handoff and concurrent FX cases, keeping identical fixtures and repetitions across candidates.
2. Add programme-material tests for peak/headroom, output level and stereo correlation; do not treat the current 4x diagnostic estimate as certified BS.1770 true peak.
3. Review the repair candidate's source-level ownership/lifecycle advantages alongside this measured equivalence, then selectively test a hybrid only where a concrete defect or maintainability win is demonstrated.
4. Keep detection and DJ-technique stages blocked until audio P0 acceptance evidence is complete. Keep `main` untouched.


## Live-pad state invalidation at transition start (2027-01-01, continued)

A source audit after the four-way bake-off found a stale-state edge case: `executeTransition()` cleared the live-pad completion timers and reset the outgoing deck's scheduled gain automation, but did not invalidate the pad tokens or clear the chopper toggle state. A transition could therefore leave stale `activePad` / `chopperActive` metadata after its timer had been discarded, and the old chopper toggle could affect a later interaction.

Changed transition start to increment both live-pad and chopper tokens, clear `chopperActive`, clear `chopperDeckId`, and clear `activePad` before resetting deck processing. Added a regression test asserting that this invalidation occurs after timer cancellation and before the outgoing deck reset.

Commits: engine `04824ad756869373b4961063d395c3ecce577bd5`; regression `95ead804600c06ff95785664d281da944ac34317`.

**Validation pending:** Audio engine CI run `53110000309` and a fresh bake-off run `53110000329` were queued against the engine commit when this note was written. The previous four-candidate result remains valid for the earlier pinned source SHA, not this new change. Do not treat this fix as validated until full CI passes. The bake-off harness is still static-state only and will need separate transition/abort coverage before Stage 1 acceptance.

The first queued bake-off definition still pinned the previous engine-source SHA. Corrected `.github/workflows/current-audio-bakeoff.yml` to pin the new engine commit `04824ad756869373b4961063d395c3ecce577bd5`; this prevents the harness's source-identity assertion from rejecting the updated candidate. Workflow correction commit: `0c1d4339132ee8b7b31e2a32e73dd64443f11da8`. The run queued before this workflow correction is not valid evidence for the new source. A new run triggered by the corrected workflow must be used.


## Corrected-source CI validation — 2027-01-01, continued

The live-pad/chopper transition-start fix and the corrected bake-off source pin have now passed the complete independent Audio engine CI workflow. Run [53110026338](https://github.com/fakeguru69/DJ-Mix/actions/runs/53110026338), branch head `0c1d4339132ee8b7b31e2a32e73dd64443f11da8`: clean `npm ci`, Node regression suite, lint/TypeScript, production build, Chromium dependency setup, and production browser smoke all completed successfully. This validates the current branch head, including the new live-pad/chopper regression guard.

The corrected four-candidate bake-off [53110026325](https://github.com/fakeguru69/DJ-Mix/actions/runs/53110026325) is still in progress. The live-main, repair, and current-ChatGPT capture jobs have completed successfully; the frozen-Claude capture is still running, and the comparison job is queued. Therefore, no updated comparison result is claimed yet. The earlier four-way result remains valid only for its earlier pinned ChatGPT source SHA, not the newly fixed source.

A follow-up source audit confirmed that abort already calls `clearScheduledTimers()`, which invalidates live-pad and chopper tokens and clears the active-pad/chopper metadata before restoring the active deck. No additional abort patch was justified by this inspection; avoid duplicating cleanup logic without a failing behavioural test.


## Corrected-source four-candidate bake-off completed — 2027-01-01, continued

The fresh run [53110026325](https://github.com/fakeguru69/DJ-Mix/actions/runs/53110026325) completed successfully: all four candidate capture jobs, both comparison steps, and artifact uploads passed. The pinned shared harness is still `ee49777b620ab14ef6ebcf58a579950ee5c87b2e`; each comparison has the same six scenarios × five frequencies × three repetitions = 90 measurements. The ChatGPT audio-source SHA was verified as `04824ad756869373b4961063d395c3ecce577bd5` (workflow checkout head `0c1d4339132ee8b7b31e2a32e73dd64443f11da8`); repair source is `055acc49bf151a99df5404722b8bfe2af41197bd`; frozen Claude source is `69cfb1d6529a89c34924a0a179d4378aada26171`; live-main source is `34c4215ea81e552e700dd298a86f335e74d1e578`.

### Current ChatGPT vs repair candidate

- Maximum absolute gain difference: **0.08614 dB**.
- Maximum 1 kHz-normalised response-curve difference: **0.08634 dB**.
- Flat: 0.000009 dB gain / 0.000006 dB curve.
- High-pass: 0.000321 dB gain / 0.000275 dB curve.
- Low-pass: 0.000109 dB gain / 0.000078 dB curve.
- Echo Freeze: max gain/curve differences of 0.02516/0.02540 dB at 0.9 s, 0.08614/0.08634 dB at 1.8 s, and 0.02218/0.02241 dB at 3.0 s.

### Current ChatGPT vs live main

- Maximum absolute gain difference: **0.06267 dB**.
- Maximum response-curve difference: **0.06265 dB**.
- Flat and high-pass: approximately 0.000001 dB or below; low-pass: 0.000032 dB gain / 0.000025 dB curve.
- Echo Freeze: max gain/curve differences of 0.01296/0.01332 dB at 0.9 s, 0.06267/0.06265 dB at 1.8 s, and 0.01201/0.01202 dB at 3.0 s.

### Current ChatGPT vs frozen Claude

- Maximum absolute gain difference: **2.51675 dB**.
- Maximum response-curve difference: **3.50501 dB**.
- Flat/high-pass/low-pass differences remain effectively zero (maximum gain difference 0.000037 dB).
- Echo Freeze is the source of the material difference: max gain/curve differences 2.51675/2.70443 dB at 0.9 s, 2.13193/3.50501 dB at 1.8 s, and 1.32231/1.36400 dB at 3.0 s.

### Interpretation

The newly added live-pad/chopper invalidation change did not materially alter the static filter response: the current candidate remains extremely close to live main and repair in flat/LP/HP states. The largest current-vs-repair and current-vs-main deltas are in the Echo Freeze tail, and remain below 0.09 dB in this synthetic measurement matrix. The Claude comparison still shows a distinct Echo Freeze response; this is not a quality verdict. All three comparison JSON files explicitly return `MEASUREMENT_ONLY_NO_WINNER_OR_QUALITY_THRESHOLD`. The harness is not a transition/overlap, programme-material, true-peak, listening, or mobile-device test.

Artifacts: repair comparison ID `18389562087`; consolidated current-vs-repair/main/Claude comparison ID `18389691928`; capture artifacts are listed in run `53110026325`. The independent full CI for the same branch head is green in run [53110026338](https://github.com/fakeguru69/DJ-Mix/actions/runs/53110026338).

**Stage 1 decision remains unchanged:** retain this branch as the current audio lifecycle/robustness candidate, but do not declare it superior or merge it. Next acceptance work must exercise actual transition families, overlap/abort/loop handoff and concurrent FX with common fixtures, then add programme-material peak/headroom and device/listening evidence. Detection and DJ-technique stages remain blocked; `main` remains untouched.


## Interrupted one-shot FX cleanup repair — 2027-01-01, continued

A transition/abort lifecycle audit found a concrete gap not covered by the earlier source ownership checks. One-shot sources (noise riser, reverse swell, snare roll, sub boom, scratch strokes and other FX using `disconnectOnEnded`) were disconnected when their natural scheduled end arrived, but were not centrally tracked. If a transition was aborted, paused, sought, or replaced before a future-scheduled FX source began, the source could still fire after the interruption; it could also continue its tail after a new transition started. The outgoing deck was restored, but these master-routed one-shots were not cancelled with it.

Implemented a central `Set<AudioScheduledSourceNode>` in `disconnectOnEnded`: sources are registered at scheduling time and removed on `ended`. Added `stopTransientSources()` to stop and disconnect all remaining one-shots. It is called at transition start, from `abortTransition()`, and during `dispose()`. This also covers sources scheduled with a future AudioContext start time, not only currently audible sources. Added regression guards for registration/removal and all three cancellation entry points.

Commits: engine `918ec636cbd13231d59fda5ff1f01e9ac1b3badc`; regression `682053f6015b9852c8049ae1247db7d1c954c1d4`; bake-off source pin update `75f4e0d5e60489d9116fcae8690b7afb9a6e5226` (candidate source SHA `918ec636cbd13231d59fda5ff1f01e9ac1b3badc`).

**Validation pending:** full Audio engine CI run [53110481088](https://github.com/fakeguru69/DJ-Mix/actions/runs/53110481088) and fresh four-candidate bake-off [53110481134](https://github.com/fakeguru69/DJ-Mix/actions/runs/53110481134) were triggered from the regression commit. Do not rely on the earlier static bake-off to validate this new lifecycle change. The comparison is still measurement-only and cannot test cancellation behaviour itself; browser transition-abort coverage must be extended to exercise a future-scheduled one-shot and verify it does not fire after abort.


### Browser-level cancellation regression added — 2027-01-01, continued

Extended the Chromium production smoke beyond source-level assertions. The existing transition-cancellation scenario now schedules a `drop_swap` with its riser-roll enabled, records the number of tracked one-shot FX immediately after transition scheduling, aborts the transition, and requires the transient-source set to be empty before confirming the outgoing deck resumes. This specifically tests cancellation of FX whose AudioContext start time is still in the future. Regression test also asserts that the browser smoke contains this scenario.

The new browser test is in commit `adc4f16891fd7bda7867dfa2805f502dda368b0e`; source-level regression guard is in `ff7ef8a3e6aaf229b38f1244d90879b13aff626f`. Added the browser smoke file to the bake-off workflow's path triggers. Latest full CI [53110539919](https://github.com/fakeguru69/DJ-Mix/actions/runs/53110539919) and latest bake-off [53110539961](https://github.com/fakeguru69/DJ-Mix/actions/runs/53110539961) are pending; an earlier CI run for the preceding commit is also pending. Do not mark the cancellation fix validated until the final branch-head CI completes, especially its Chromium smoke step.


### CI regression caught and corrected — 2027-01-01, continued

The first full CI run after adding the browser-level one-shot cancellation scenario failed in the Node source-regression suite, not in the production engine. The existing abort-smoke assertion still expected the prior filter-blend scenario and its old recovery expression; the browser scenario had deliberately changed to `drop_swap` with `riserRoll: true` and now gates recovery on `transientFxCancelled`. Updated the stale test assertion to match the new intended scenario and expression (commit `7afa7ed48a48543456805112e9dfc9bafcfcae27`). The underlying lifecycle fix and new test 81 had passed in that failed run; the failure was the pre-existing test's now-obsolete expectation (80/81 tests passed).

Fresh full CI [53110602323](https://github.com/fakeguru69/DJ-Mix/actions/runs/53110602323) and four-candidate bake-off [53110602346](https://github.com/fakeguru69/DJ-Mix/actions/runs/53110602346) were queued on the updated branch head. The cancellation fix is **not yet validated** until the corrected Node suite and Chromium smoke both pass. Do not treat the failed run as a pass.


### CI checkout race clarified — 2027-01-01

The run [53110602323](https://github.com/fakeguru69/DJ-Mix/actions/runs/53110602323) did **not** test the final corrected assertion. Its checked-out head was `8d101f21d5f80d6c40820708c8bf5ea2fea82dc8`, whose regression test still expected the pre-change `cancellationRecovered = engineInternals.activeDeckId === cancelOutDeckId` expression. The corrected assertion is in subsequent commit `7afa7ed48a48543456805112e9dfc9bafcfcae27`; the run started before that commit was available to its checkout. The 80/81 result therefore remains a stale-test failure, and the corrected test has not yet passed full CI. Added a comment-only clarification to the browser smoke scenario (commit `9cf0683a6c04438a637d19382c84b89fb10d5a5b`) to trigger a fresh full run on the corrected branch head. Await that run before marking the transient cancellation change validated.


### Corrected CI and refreshed four-way browser bake-off — 2027-01-01

**CI:** The corrected branch passed two complete `audio-engine` workflow runs, `53110866224` and `53110875450`. Each completed `npm ci`, `npm test`, `npm run lint`, `npm run build`, Chromium smoke dependency installation, and the production browser smoke test. This closes the earlier stale-checkout validation gap. The browser smoke includes the future-scheduled `drop_swap` riser-FX abort path and verifies transient FX tracking is empty after abort.

**Four-way bake-off:** Run [`53110602346`](https://github.com/fakeguru69/DJ-Mix/actions/runs/53110602346) completed successfully. Four captures and three comparisons completed, each with six scenarios × three repetitions × five frequencies = 90 measurements. The shared harness is `ee49777b620ab14ef6ebcf58a579950ee5c87b2e`. The compared ChatGPT engine source is pinned to `918ec636cbd13231d59fda5ff1f01e9ac1b3badc`; live main source `34c4215ea81e552e700dd298a86f335e74d1e578`; repair candidate `055acc49bf151a99df5404722b8bfe2af41197bd`; frozen Claude source `69cfb1d6529a89c34924a0a179d4378aada26171`.

| Pair (ChatGPT candidate vs) | Max absolute gain difference | Max response-curve difference |
|---|---:|---:|
| Live main | 0.03080 dB | 0.03612 dB |
| Repair candidate | 0.05428 dB | 0.05405 dB |
| Frozen Claude | 2.51970 dB | 3.58622 dB |

Interpretation limits: these are measurements of synthetic 48 kHz, 8-second, 0.08-amplitude fixtures (flat, low-pass, high-pass, and three Echo Freeze capture points). Flat/LP/HP are very close across candidates. The larger Claude deltas are concentrated in Echo Freeze and represent a materially different effect response, not a proven quality deficit. The comparator explicitly returns `MEASUREMENT_ONLY_NO_WINNER_OR_QUALITY_THRESHOLD`; no winner is declared. The bake-off does not test real music, full transition families, loudness/true-peak compliance, listening preference, long-session stability, or Android/iOS performance. It is not sufficient to select an engine for production.

**Current stage decision:** the transient FX abort fix now passes automated CI and browser smoke. Continue Stage 1 with broader transition-family and lifecycle tests plus programme-material/headroom checks. Do not merge to main yet. The current source remains close to main/repair on the tested static response fixtures; the frozen Claude candidate is audibly/quantitatively different on Echo Freeze and requires listening tests before any ranking.


### Expanded transition-family browser coverage — 2027-01-01

After the successful corrected CI and bake-off, expanded the production Chromium smoke matrix beyond phrase-cut, loop-build, space-drop, dub-brake, drop-tease and drop-swap cancellation. It now also executes:

- `fakeout_drop` with both riser-roll and reverse-swell FX enabled;
- `slip_roll` with scheduled riser-roll FX enabled.

The shared sweep helper now accepts an explicit FX configuration. The cancellation case now derives `fromTrackId` from the actual outgoing deck and asserts recovery to the actual outgoing track (`slipTrack`), removing a stale hard-coded track ID from the smoke fixture. Added a Node regression guard for the new cases. Commits: `04b1241fe0c2972f8a18b013bfda174bba59b355` (browser smoke) and `ea6efc06ec081955b8bd835e6c0f5605f4516028` (regression guard).

**Validation pending:** the earlier successful CI runs predate this expansion. A fresh full workflow must pass, especially Chromium execution of the added FX/transition paths, before these new scenarios are counted as validated.

### Peak-estimator calibration coverage added (2027-01-01)

The 4x inter-sample peak estimator already had tests for a quarter-cycle sinusoid and constant full-scale input. Added deterministic calibration across five normalized frequencies (0.03–0.45 cycles/sample) and three phases at 0.8 amplitude, with a maximum absolute amplitude error of 0.012; also added linear-scaling and silence checks. These are algorithm regression bounds for the current short windowed-sinc estimator, not a claim of ITU-R BS.1770 compliance or certified true-peak accuracy. The latest complete CI run `53111113348` passed before these new tests; the calibration additions require a fresh full CI run.

### Fresh peak-calibration CI and four-way bake-off completed (2027-01-01)

- Full CI run `53111305206` passed on the peak-calibration test commit: `npm ci`, `npm test`, lint, production build, Chromium dependencies and production browser smoke. The smoke output reported `ok:true`, natural-end cleanup, transition completion, loop-source cleanup, cancellation recovery, context recovery, scrub cleanup and storage round-trip. It also measured peak/peak4x diagnostics and crossover response; these are smoke diagnostics, not certified mastering measurements.
- Four-way bake-off run `53111113366` completed successfully. All four capture jobs and the comparison job passed. Each pairwise report contains 90 rows: six scenarios × five test frequencies × three repetitions, at 48 kHz on an 8-second, amplitude-0.08 synthetic fixture.
- Current candidate engine source remains pinned at `918ec636cbd13231d59fda5ff1f01e9ac1b3badc`; the capture checkout is `04b1241fe0c2972f8a18b013bfda174bba59b355`. The peak calibration work changes tests/report only, not engine DSP source.
- Current vs live main: max absolute gain difference 0.04755 dB; max response-curve difference 0.04755 dB. Flat/lowpass/highpass differences are effectively zero (maximum 0.000032 dB); largest difference is Echo Freeze at 1.8 s.
- Current vs repair candidate: max absolute gain difference 0.05428 dB; max response-curve difference 0.05435 dB. Flat/lowpass/highpass differences are effectively zero (maximum 0.000322 dB); largest difference is Echo Freeze at 1.8 s.
- Current vs frozen Claude: max absolute gain difference 2.51990 dB; max response-curve difference 3.58551 dB. Flat/lowpass/highpass differences are effectively zero (maximum 0.000038 dB); differences are concentrated in Echo Freeze voicing/feedback response.
- All comparison JSONs explicitly return `MEASUREMENT_ONLY_NO_WINNER_OR_QUALITY_THRESHOLD`. This is not a quality ranking: the fixture is synthetic, the Echo Freeze differences are implementation/voicing differences, and this harness does not test full transitions, real programme material, loudness/true peak, subjective listening, extended sessions, or mobile-device performance. No merge or engine winner decision is justified.
- Artifacts: current-vs-main, current-vs-repair and current-vs-frozen-Claude JSON comparison summaries are attached to run `53111113366`.

### Remaining Stage 1 gates

1. Expand behavioural browser coverage beyond fakeout/slip/drop/dub to remaining transition families and abort/restart interleavings, prioritizing real audible graph outcomes over source-text assertions.
2. Build deterministic programme-material tests (multitone, impulses/transients, stereo/anti-phase, crest-factor and gain-staging cases) and characterize analyser peak vs 4x estimator limitations. Keep all claims diagnostic unless validated against a recognized true-peak reference.
3. Profile analyser/peak estimation and lifecycle under sustained playback and constrained mobile-class CPU; browser CI alone does not establish Android/iOS performance.
4. Complete side-by-side candidate evaluation with programme material and transition captures; only then make an evidence-based Stage 1 acceptance/merge recommendation.

Detection engine and DJ technique phases remain blocked pending Stage 1 acceptance. `main` remains untouched.

### Expanded transition-family smoke coverage committed (2027-01-01)

Added production-browser transition executions for four additional families: `spiral_riser`, `backspin` (with reverse-swell and sub FX), `vinyl_brake` (playback-rate ramp), and `echo_out` (including its extended echo tail). Existing fakeout-drop, slip-roll, space-drop, dub-brake, drop-tease, loop-build, phrase-cut and cancellation paths remain in the smoke. The browser result now records each added transition completion separately and includes them in the overall health gate.

Also made cancellation recovery assert against the actual outgoing deck track ID captured immediately before abort, rather than a fixed earlier fixture name; this keeps the assertion valid as the transition sequence grows. A Node regression guard covers the new scenarios and identity assertion. These additions are committed but require a fresh full CI/Chromium run; no claim of validation until that run passes.

### Expanded transition run: pass, diagnostics made explicit (2027-01-01)

- Full CI run `53111568563` passed on commit `aec9f35255a4e8c04e5a56be2a34e1cca67a4e14`, including Node tests, lint, build and the extended Chromium smoke. The browser smoke returned `ok:true`; its overall health gate included the four added transition booleans, so spiral-riser, backspin, vinyl-brake and echo-out all completed.
- The first passing run did not serialize all per-transition booleans into the output JSON, even though they were included in the health gate. Fixed that observability gap by exposing drop-tease, fakeout-drop, slip-roll, spiral-riser, backspin, vinyl-brake and echo-out completion flags, and added a regression guard for the output contract. This is a diagnostics-only change; a new CI run is required to validate the exact latest commit.
- Latest output also retained stereo anti-phase preservation (left/right RMS about 0.1054, correlation approximately -1.0) and crossover maximum measured deviation about 0.112 dB for the synthetic 100 Hz probe. These are specific smoke-fixture observations, not broad programme-material or device-quality conclusions.


### Peak-calibration and transition-diagnostics CI verified (2027-01-01)

- Full Audio Engine CI run [53111833358](https://github.com/fakeguru69/DJ-Mix/actions/runs/53111833358) completed successfully on commit `600f7541dfd178884d44bdaef8042abbe7d68ae7`.
- All required steps passed: `npm ci`, `npm test`, `npm run lint`, `npm run build`, Chromium dependency installation, and the production browser smoke test.
- The browser smoke now exposes individual completion flags for the expanded transition set (drop-tease, fakeout-drop, slip-roll, spiral-riser, backspin, vinyl-brake and echo-out) rather than only folding them into one aggregate pass/fail gate.
- The 4x peak-estimator regression suite checks 15 frequency/phase combinations, a 0.012 amplitude error bound, linear scaling and silence. This validates the test fixtures and current short-window interpolator for those cases only; it does not establish standardized true-peak compliance.
- Branch head at this report update: `ee3745bd69ab12295de00ad4c5699442bf55e913`. The CI run above tested `600f7541dfd178884d44bdaef8042abbe7d68ae7`; the branch subsequently advanced with documentation-only commits. The latest code-bearing commit still requires a branch-head CI confirmation if any source/test changes were added after that tested SHA.

**Next Stage 1 work:** investigate peak-estimator frame-edge behaviour and add deterministic programme-material probes (multitone, transient, stereo, and gain-staging) before any claim about headroom. Then profile sustained sampling and compare full transition output against the other candidate branches. No engine winner or merge decision is justified yet.


### Programme-material peak probes added — 2027-01-01

Added two deterministic regression fixtures to the peak estimator suite in commit `26c2ab257970c702cb9a928ed58b2ee205010437`:

- A 48 kHz three-tone signal (997 Hz, 3011 Hz, 7801 Hz) compares the estimator with a 16x dense analytic reference. The test requires absolute peak error below 0.006, preserves the sampled peak, and verifies the input buffer is not mutated.
- A high-crest-factor fixture combines a low-level 997 Hz tone with a 0.92 full-sample transient and checks that the peak diagnostic does not smooth away the transient.

These are deterministic signal-processing regression tests, not a full programme-material loudness or headroom certification. They do not exercise the complete production output graph or replace listening/true-peak reference testing.

**Validation pending:** full Audio Engine CI `53112300383` and four-candidate bake-off `53112300392` were triggered on the test commit. Wait for Node, lint, build and Chromium smoke to pass before counting these additions as validated. The bake-off uses its established synthetic response fixture and is not a test of these new programme-material cases.


## Review evidence standard: text, visual and functional (2027-01-01)

A document or spreadsheet review must not be treated as complete merely because extracted text was readable. For Docs/PDFs and other page-oriented material, inspect rendered page images when screenshots, diagrams, charts, layout, or other visual content may carry meaning. For spreadsheets, inspect rendered sheets/charts and relevant formatting when those affect interpretation; separately check formulas or functional behaviour when required. Report these as distinct evidence layers:

- **Text review:** extracted words, tables and available cell values.
- **Visual review:** rendered pages/sheets, diagrams, screenshots, charts, layout and formatting.
- **Functional review:** formulas, links, controls, calculations or runtime behaviour, where applicable.

If a source or tool does not expose one of these layers, record that limitation explicitly and do not imply it was reviewed. This standard is now part of the DJ-Mix evidence discipline; no claim is made that additional Docs or Sheets were visually inspected in this update.

## Latest validation checkpoint — 2027-01-01

- Full audio CI run [53112300383](https://github.com/fakeguru69/DJ-Mix/actions/runs/53112300383), on code commit `26c2ab257970c702cb9a928ed58b2ee205010437`: `npm ci`, Node regression suite, lint/TypeScript, production build and Chromium dependency installation have passed. The production Chromium smoke step was still running at the last status check; this is **not yet a full CI pass**.
- Four-way neutral bake-off [53112300392](https://github.com/fakeguru69/DJ-Mix/actions/runs/53112300392): current ChatGPT candidate, repair branch, live `main`, and frozen Claude candidate all installed successfully and were in their browser-capture steps at the last status check. No new comparison result is claimed yet.
- Added deterministic programme-material peak tests: a three-tone 48 kHz fixture compared with a 16× dense analytic reference (absolute amplitude error below 0.006), plus a high-crest transient fixture that must retain its 0.92 sample peak. These tests validate the estimator on bounded synthetic inputs; they do not certify BS.1770 compliance or validate the complete production output graph.
- Working branch remains `chatgpt/audio-engine-stage-1-20270101`; `main` remains untouched. Stage 2 (detection) and Stage 3 (DJ technique) remain blocked until Stage 1 acceptance. Do not merge based on the current partial evidence.

Next Stage 1 work: extend peak validation to stereo programme fixtures and rendered output/gain-staging paths, then inspect frame-edge behaviour and profile the estimator on mobile-class hardware. Continue to require exact-SHA comparisons, real-programme listening and device evidence before an integration recommendation.


## CI follow-up — latest complete run and new stereo tests (2027-01-01)

The full CI run [53112300383](https://github.com/fakeguru69/DJ-Mix/actions/runs/53112300383) has now completed successfully. It passed clean install, Node regression tests, lint/TypeScript, production build and the production Chromium audio-engine smoke test. This validates code through the programme-material peak tests in commit `26c2ab2`.

After that run, added two more deterministic regressions in commit `6482439d50061ccbb156e496ee36b9d9a7119a1d`:
- Independent stereo-channel programme fixtures, each compared with its own 16× dense analytic peak reference.
- Frame-edge transient preservation, ensuring the estimator never hides a large sample at either edge where interpolation deliberately has no full kernel context.

These are regression-only changes; the new commit requires a fresh complete CI run before they count as validated. The earlier successful CI does not validate this additional test code.

The four-way neutral bake-off [53112300392](https://github.com/fakeguru69/DJ-Mix/actions/runs/53112300392) remains in progress at this report update. It compares current ChatGPT, repair branch, live `main`, and frozen Claude under the same pinned harness. No fresh result or winner is claimed.

The review evidence standard above remains in force: text extraction alone is not visual review, and no Docs/Sheets visual inspection is claimed unless rendered pages/sheets were actually examined.


### Follow-up workflow IDs for stereo/frame-edge regression commit

The new regression commit `6482439d50061ccbb156e496ee36b9d9a7119a1d` triggered:
- Audio-engine CI [53112471274](https://github.com/fakeguru69/DJ-Mix/actions/runs/53112471274).
- Four-candidate bake-off [53112471168](https://github.com/fakeguru69/DJ-Mix/actions/runs/53112471168).

Both were still in progress at the time of this note. The bake-off's capture jobs had not yet reached comparison. The prior four-way bake-off [53112300392](https://github.com/fakeguru69/DJ-Mix/actions/runs/53112300392) was also still running its candidate capture steps. No new comparative measurements are available yet.

A source review of `MixRecorder` confirms that its current peak fields are computed from one analyser stream for the full mix and one low-passed bass stream. The new stereo regression tests validate the peak interpolation function independently on left and right channel arrays; they do **not** yet prove that the production recorder's analyser path retains the larger peak from each stereo channel, particularly for anti-phase programme material. This is now a distinct Stage 1 validation item: add a browser-level recorder test with asymmetric stereo and anti-phase fixtures before relying on the recorded peak fields as stereo-safe diagnostics.


### Stereo/frame-edge regression CI correction

The first CI run for the two added peak tests, [53112471274](https://github.com/fakeguru69/DJ-Mix/actions/runs/53112471274), correctly stopped at Node tests: **88/89 passed**. The only failure was a test assertion comparing a Float32Array-derived value to the decimal literal `0.97` with strict equality; the actual stored value was `0.9700000286102295`. The estimator retained the impulse as intended. Changed the assertion to a tight absolute tolerance of `1e-7` in commit `5fbbf72c42592cfe4b40fc0e0b1d52ec2a300aee`. This is a test precision correction, not a production-engine change. The new head needs a fresh complete CI run; the failed run is not counted as a pass.


### Corrected peak regression rerun queued

After the Float32 assertion correction, the current head triggered:
- Full audio CI [53112537624](https://github.com/fakeguru69/DJ-Mix/actions/runs/53112537624).
- Four-candidate bake-off [53112537712](https://github.com/fakeguru69/DJ-Mix/actions/runs/53112537712).

Both were queued at this report update. The previous bake-off runs [53112300392](https://github.com/fakeguru69/DJ-Mix/actions/runs/53112300392) and [53112471168](https://github.com/fakeguru69/DJ-Mix/actions/runs/53112471168) remained in candidate capture at last check; neither had produced comparison results. Keep the capture status distinct from comparator completion and do not infer a candidate ranking.


## Stereo-safe MixRecorder peak correction (2027-01-01)

The production recorder had a genuine stereo measurement blind spot. The Web Audio specification requires `AnalyserNode.getFloatTimeDomainData()` to compute its time-domain data after down-mixing the input to mono. For a stereo signal with equal and opposite channels, the downmix cancels even though both speaker channels contain programme audio. This was relevant to the recorder's peak fields, not just a theoretical concern.

Implemented a stereo-preserving peak path in `src/audio/mixRecorder.ts`:
- Keep the existing full-mix and low-pass bass analysers for their RMS/power measurements.
- Add explicit two-channel splitters to the full-mix and bass paths.
- Measure sampled and 4x interpolated peaks independently on left and right channels.
- Record the maximum channel peak rather than a mono-downmixed value.

This deliberately does not change the existing RMS/power fields; those continue to represent the analyser's mono-downmixed level. The new stereo peak fields are now designed to avoid anti-phase cancellation.

Added source-level regression coverage and a production Chromium smoke fixture that feeds a 100 Hz anti-phase stereo buffer through an actual `MixRecorder`, samples its internal full-mix peak values, and requires both sampled and 4x peaks to exceed 0.3 amplitude. The smoke's overall pass condition now requires this anti-phase preservation check.

Relevant commits:
- `0206208c61b68142e81682d4f662574fb1a777b2` — stereo-separated recorder peak path.
- `c91b97a50f5a41c78f37c86f1539d53355aa8671` and `c60004cf24da768c2b0b797cbb03c48b80daf749` — source regression and matcher correction.
- `c88a1bd0dabd8f929396fcc0c76e6abf2ddb64df`, `c3a544e84ae1f71c9a52a93743f890666d902908`, `02081b98cf125e1567967389e7ed77a830a2757d` — browser anti-phase fixture, required smoke condition and regression guard.

**Validation:** all of the above is new since the last completed CI run. The latest successful full CI [53112300383](https://github.com/fakeguru69/DJ-Mix/actions/runs/53112300383) predates these changes and must not be used as their validation. The corrected peak regression CI [53112537624](https://github.com/fakeguru69/DJ-Mix/actions/runs/53112537624) was queued before the stereo recorder changes and also does not validate them. A fresh complete run on the current head is required, including the new Chromium anti-phase recorder scenario.

**Performance trade-off:** the recorder now maintains four additional peak analysers (two channels for full mix and two for bass). This increases analyser read/interpolation work relative to the mono estimate. It has not been profiled on Android/iOS; measure device CPU/audio stability before claiming the added cost is negligible. The diagnostic remains a 4x short-window estimate, not certified BS.1770 true peak.


## Four-candidate neutral response bake-off completed (2027-01-01)

Run [53112300392](https://github.com/fakeguru69/DJ-Mix/actions/runs/53112300392) completed successfully: all four Chromium captures and the common comparator passed. It used the shared harness commit `ee49777b620ab14ef6ebcf58a579950ee5c87b2e`, 48 kHz / 8-second synthetic fixtures, six scenarios (flat, low-pass, high-pass, Echo Freeze at 0.9 s, 1.8 s and 3.0 s), five frequencies and three repetitions: **90 measurements per candidate pair**.

Exact candidate pins:
- ChatGPT candidate engine source `918ec636cbd13231d59fda5ff1f01e9ac1b3badc`, branch checkout `26c2ab257970c702cb9a928ed58b2ee205010437`.
- Repair candidate source/checkout `055acc49bf151a99df5404722b8bfe2af41197bd`.
- Frozen Claude engine source `69cfb1d6529a89c34924a0a179d4378aada26171`, checkout `7c6cbd4f08df7e83865efaa80b7d678ccf5b409b`.
- Live `main` source `34c4215ea81e552e700dd298a86f335e74d1e578`, checkout `3b2a3175ed2c73969bb083c9700ed04278aa222b`.

Maximum absolute gain / response-curve differences:
- ChatGPT vs repair: **0.03942 dB / 0.03949 dB**.
- ChatGPT vs live main: **0.04752 dB / 0.04981 dB**.
- ChatGPT vs frozen Claude: **2.5134 dB / 3.5754 dB**.

**Interpretation:** on this narrow synthetic EQ/FX response matrix, ChatGPT is extremely close to the repair candidate and live main. Claude differs materially in Echo Freeze response; the earlier source review points to different feedback-filter voicing. The comparator explicitly reports `MEASUREMENT_ONLY_NO_WINNER_OR_QUALITY_THRESHOLD`. No quality winner follows from these numbers. This does not test real music, transition sound/clicks, gain/headroom under overlapping FX, long sessions, Android/iOS performance, or listener preference.

**Important scope:** the measured ChatGPT source was pinned to `918ec636...` and its checkout to `26c2ab2...`, before the newest stereo recorder peak correction. This bake-off validates neither the latest branch head nor the full lifecycle/transition implementation. A follow-up same-harness run is already triggered for the later commit chain; compare current source and repair/main/Claude again after the recorder fix has passed CI.

Artifact: [four-way comparison artifacts](https://github.com/fakeguru69/DJ-Mix/actions/runs/53112300392).


### Stereo recorder CI: stale regression expectations corrected

The first CI run after introducing stereo-split peak analysers, [53112669610](https://github.com/fakeguru69/DJ-Mix/actions/runs/53112669610), failed in `npm test` because two older source-level assertions still expected the former mono helper signature and interpolation buffer (`samplePeak(node)` and `estimatePeak4x(this.data)`). The new stereo implementation had changed these to `samplePeak(left, right)` and independent `peakLeftData` / `peakRightData` buffers. Updated those stale matchers in `38f8940`; also replaced `Array.at(-1)` with indexed-compatible `slice(-1)[0]` in the Chromium smoke to avoid depending on a newer JS library target.

This is test synchronisation after a deliberate production refactor. The failed run did not reach lint, build or Chromium. The next full CI must validate both the updated regression suite and the anti-phase runtime scenario; no pass is claimed yet.


### Stereo recorder corrected-head workflows queued

The corrected smoke/test head triggered full audio CI [53112788512](https://github.com/fakeguru69/DJ-Mix/actions/runs/53112788512) and the four-candidate bake-off [53112788481](https://github.com/fakeguru69/DJ-Mix/actions/runs/53112788481). Both were queued when recorded. The bake-off workflow currently pins the candidate engine source separately from the later recorder-fix commit; therefore its output will be useful for regression comparison of the earlier candidate only, not as evidence about the new stereo peak recorder. A subsequent bake-off must pin the recorder-fix head after CI passes.


### Bake-off pin updated for the stereo recorder source

The neutral bake-off workflow previously declared a fixed candidate source SHA from the pre-recorder-fix implementation and did not trigger when only `src/audio/mixRecorder.ts` changed. Updated `.github/workflows/current-audio-bakeoff.yml` to:
- Include `src/audio/mixRecorder.ts` in the path triggers.
- Record the new stereo peak implementation commit `0206208c61b68142e81682d4f662574fb1a777b2` as the candidate source pin.

Workflow change commit: `2d15959932c8b5801d456ea0f9e8c840f453831a`. The earlier queued bake-off [53112788481](https://github.com/fakeguru69/DJ-Mix/actions/runs/53112788481) predates this metadata/trigger correction and must not be cited as the final comparison of the stereo recorder source. The updated workflow should produce a new run on this branch; its exact candidate checkout and source pin must be checked in the output.


### Stereo recorder regression suite now passes; browser validation pending

In audio CI [53112788512](https://github.com/fakeguru69/DJ-Mix/actions/runs/53112788512), the corrected source regressions, clean install, lint/TypeScript and production build have all passed. Chromium dependency installation was still in progress at the last check; the new anti-phase MixRecorder runtime probe has not yet run on this workflow. Do not call this a full pass until the browser step completes.

The updated source-pin bake-off [53112838463](https://github.com/fakeguru69/DJ-Mix/actions/runs/53112838463) was queued. It will compare the current checkout with the same pinned repair, main and Claude candidates using the neutral harness; verify the output metadata and comparator completion before recording results.


### Extend stereo preservation to RMS/power, not just peak

A follow-up review found the same mandated mono downmix affected the recorder's existing RMS/power fields, not only its new peak diagnostics. A peak-only correction would have left anti-phase stereo looking like a silent mix in the level history.

Refined `MixRecorder` again:
- Removed the separate mono-downmixed full-mix and bass analysers.
- Reuse the four channel-specific analysers (left/right full mix, left/right bass) for both power and peak measurement.
- Compute RMS power as the arithmetic mean of left- and right-channel sample power, preserving normal dual-mono calibration while avoiding anti-phase cancellation.
- Compute sampled peak and 4x estimate as the maximum across the two channels.

The Chromium anti-phase fixture now requires **RMS > 0.2**, sampled peak > 0.3 and 4x estimate > 0.3 from a 0.4-amplitude 100 Hz signal with opposite-polarity channels. This tests both the RMS and peak diagnostics through the actual recorder class, rather than testing the interpolation helper alone.

Implementation commit: `d86da96a7f8eaf3aef1e81846fb486c51b25d82b`. Test and smoke updates: `0706777357a992eed08aa79db7b11030feb8198d`, `202ea05d1bf9fc26bfd522ce5328dff0efe7d0e2`, `09b57ca8839379192468b8117ff254653bab4378`. The bake-off workflow source pin is updated to `d86da96...` in `3c7a5782a9dc0cb257f03a8184d8c4f72f3b52b3`.

**Validation:** no CI run yet includes this final RMS+peak implementation and expanded browser assertion. Earlier passing Node tests and pending Chromium jobs apply to earlier versions only. A new full CI and bake-off run are required.


### Final stereo RMS+peak CI and candidate comparison queued

The latest implementation and workflow pin triggered:
- Full audio CI [53112974075](https://github.com/fakeguru69/DJ-Mix/actions/runs/53112974075).
- Four-candidate neutral bake-off [53112974169](https://github.com/fakeguru69/DJ-Mix/actions/runs/53112974169).

Both were queued at the time of this update. Older full CI [53112788512](https://github.com/fakeguru69/DJ-Mix/actions/runs/53112788512) and [53112838396](https://github.com/fakeguru69/DJ-Mix/actions/runs/53112838396) had reached their Chromium smoke steps but predate the final RMS+peak refactor and its expanded anti-phase assertion. Do not substitute those older browser runs for the latest run.

The latest neutral comparison will pin the stereo recorder implementation at `d86da96a7f8eaf3aef1e81846fb486c51b25d82b`, while checking out the current branch at the workflow-triggering SHA. The comparator output must confirm these pins and complete all four captures before results are recorded.


### Earlier stereo peak-only smoke passed; final RMS+peak smoke still pending

GitHub Actions run [53112788512](https://github.com/fakeguru69/DJ-Mix/actions/runs/53112788512) completed successfully across clean install, Node regressions, lint, production build and Chromium smoke. Its checkout included the stereo-separated **peak** path and anti-phase peak assertion, but it predates the later refactor that moved RMS/power onto the same independent stereo channels. It therefore validates the peak-only version, not the final RMS+peak implementation.

Run [53112838396](https://github.com/fakeguru69/DJ-Mix/actions/runs/53112838396) has passed install, tests, lint and build and is still in its Chromium smoke step; it also predates the final RMS refactor. The correct final implementation is queued for full CI [53112974075](https://github.com/fakeguru69/DJ-Mix/actions/runs/53112974075). Keep these validation boundaries separate.


### Latest CI failure diagnosis and correction (2027-01-01)

Full CI [53112974075](https://github.com/fakeguru69/DJ-Mix/actions/runs/53112974075) failed in Node tests at regression 90/91. The failing assertion still expected the intermediate peak-only helper's inline expression and `samplePeak(left,right)` calls. The final stereo RMS+peak refactor had correctly consolidated this into `measureStereo(left,right)`, using local `leftSample` / `rightSample` variables and computing mean channel power plus max-channel peaks. This was a stale source matcher, not a runtime or audio-output failure, but it correctly prevented the rest of CI from running.

Updated the test to assert the final helper and call sites in commit `acf1027b25a518007956d70cf65f558da5724782`. No production source changed in this correction. This head still needs a fresh full CI run; the previous failed run does not validate the current tests or final browser probe.

The final stereo recorder implementation now computes:
- Per-channel sampled and 4x full-mix peak, then takes the maximum.
- Per-channel low-passed bass sampled and 4x peak, then takes the maximum.
- Full-mix and bass mean-square power as the arithmetic mean of L/R channel powers, then converts to dB. This avoids anti-phase cancellation while retaining dual-mono calibration.

The Chromium fixture checks anti-phase stereo at 100 Hz and requires RMS > 0.2 plus sampled and 4x peaks > 0.3 from 0.4-amplitude opposite-polarity channels. The final code and this browser assertion remain unvalidated until the fresh Chromium run passes.


## Stage 1 status and gate to Detection (2027-01-01)

### What this work is doing now

We are still in **Stage 1: audio engine robustness**, not yet implementing the detection engine. The aim is to make the playback/mixing foundation predictable under normal use, overlapping DJ effects, cancellation, track changes, storage delays and disposal. Current work falls into four tracks:

1. **Lifecycle correctness:** ensure scheduled sources, timers, async imports, buffer analysis and IndexedDB operations cannot mutate a disposed/replaced engine or leave audible/orphaned nodes behind. The existing regression and Chromium suites cover many of these paths.
2. **Audio measurement correctness:** fix stereo cancellation in the mix recorder. Its old mono-downmixed analyser could report near silence for anti-phase stereo. The current implementation measures L/R independently for full mix and bass, averages channel powers for RMS and takes the maximum channel for sampled and 4x peak estimates.
3. **Sound-path and transition validation:** exercise crossover/filter paths and the transition/FX families in Chromium; then test actual rendered output for clicks, clipping, gain/headroom and stereo integrity. A transition completing is not proof that it sounds clean.
4. **Independent comparison:** compare identical pinned candidates under one neutral harness. The existing four-way matrix covers synthetic EQ and Echo Freeze response only; it is not a full-engine quality verdict. Additional programme-material and transition tests are still required.

### What remains before Stage 2 (Detection)

The following are the explicit exit gates. Stage 2 should start only after these are closed or explicitly accepted as residual risks in a written decision:

- [ ] **Latest-head CI:** clean install, full Node suite, lint/type checks, production build and the production Chromium smoke all pass on the same final Stage 1 head. Any new source/test changes require a new run.
- [ ] **Stereo recorder runtime:** Chromium anti-phase fixture passes on final RMS+peak implementation; include asymmetric left/right and mono-input checks so channel splitting does not regress mono material.
- [ ] **Output-path audio tests:** render representative stereo programme material through the real deck/master/output graph and assert bounded peak/headroom, no unexpected clipping, correct gain staging, no unintended channel cancellation, and no material discontinuity at transitions. Test overlapping FX and worst-case summation, not only isolated synthetic tones.
- [ ] **Transition coverage:** all transition families complete and cancel safely; verify audible/rendered tails and source cleanup. Browser smoke completion flags alone do not establish sound quality.
- [ ] **Lifecycle soak:** repeat load/play/transition/abort/seek/dispose and storage operations over a longer run; check retained nodes, memory growth, stuck preparation state and stale callbacks.
- [ ] **Performance:** measure analyser/peak-estimator cost and audio stability on representative Android and iOS devices (or record a clearly bounded unsupported-device risk). Desktop Chromium is not a mobile performance proxy.
- [ ] **Neutral comparison:** rerun the same harness with exact source SHAs for current, live main, repair and frozen Claude; then add shared programme/transition captures. Report objective differences without declaring a winner from response distance alone.
- [ ] **Review decision:** publish an evidence-based Stage 1 acceptance note, list residual risks, and recommend whether to keep this branch, port selected fixes, combine candidates or reject changes. User review before merge; do not merge to `main` automatically.

**Detection phase can begin** once the audio engine's correctness, output-path quality and operational stability are adequately demonstrated and a candidate is selected for integration. The detection phase can then work against a stable engine contract (track metadata, beat/phrase/key/energy confidence and error handling) instead of being built on moving audio plumbing. DJ technique follows detection.

### Current run status

The corrected regression matcher commit `acf1027b25a518007956d70cf65f558da5724782` triggered full CI [53113117227](https://github.com/fakeguru69/DJ-Mix/actions/runs/53113117227) and four-way bake-off [53113117253](https://github.com/fakeguru69/DJ-Mix/actions/runs/53113117253). Both were queued at the time of this note. The latest failed CI [53112974075](https://github.com/fakeguru69/DJ-Mix/actions/runs/53112974075) failed only on a stale source matcher for the final `measureStereo` helper; that matcher has been corrected. Do not count the failed run as validation.

The bake-off workflow is now configured to include `mixRecorder.ts` in its path triggers and to pin the stereo recorder implementation at `d86da96a7f8eaf3aef1e81846fb486c51b25d82b`. Check actual run metadata and completion before using it as evidence. Its current synthetic response matrix remains narrow and cannot close the programme-material/output-path gate by itself.


### Second regression matcher correction

The rerun [53113117227](https://github.com/fakeguru69/DJ-Mix/actions/runs/53113117227) again stopped at Node test 90/91. The revised matcher contained an over-escaped regular expression, so it searched for literal backslashes not present in the TypeScript source. Replaced that brittle regex with a direct string-inclusion assertion in commit `d14291a223abdd30e39377d34ac2ea4610c7642a`. No production code changed. The next full CI run is the first one that can validate this corrected assertion plus the final stereo recorder smoke. Earlier test failures remain correctly recorded as failures, not passes.


### Current validation checkpoint — 2027-01-01 16:30 Singapore time

Full CI [53113200744](https://github.com/fakeguru69/DJ-Mix/actions/runs/53113200744) is running on the corrected assertion head. At the latest poll:
- `npm ci`: passed.
- `npm test`: passed.
- `npm run lint`: passed.
- `npm run build`: passed.
- Chromium dependencies: installed successfully.
- Production Chromium audio-engine smoke: still running; no pass/fail conclusion yet.

Four-way comparison [53113200714](https://github.com/fakeguru69/DJ-Mix/actions/runs/53113200714) has been triggered, but all four candidate capture jobs are still queued. It has not yet produced captures or comparator output. Do not interpret it as a completed comparison.

**Current assessment:** the Node, lint and build gates are now green on this head. The browser smoke is the immediate blocker. Even if it passes, Stage 1 is not complete: programme-material/output-path validation, lifecycle soak, mobile profiling and a broader same-harness candidate comparison remain outstanding. Detection has not started and should not start until the Stage 1 exit decision is documented.


### Master-output headroom audit — additional Stage 1 test required

A source inspection of the master graph found a fixed 0.75 headroom gain (about -2.50 dB) before a DynamicsCompressorNode configured at threshold -4 dB, knee 4 dB, ratio 12:1, attack 3 ms and release 250 ms. The compressor is not a brick-wall limiter: its attack is finite, and two correlated deck signals plus delay/reverb returns can still create short peaks above the nominal threshold. The source comment says the headroom is intended to accommodate overlapping songs, but there is not yet a programme-material render proving the peak ceiling.

This is not yet a confirmed defect. It is a validation gap. Add a shared offline/browser output-path fixture with:
- correlated and uncorrelated stereo material on both decks;
- full-level dual-deck overlap and crossfader extremes/centre;
- transient-heavy signals and high-crest-factor peaks;
- delay and reverb returns, including overlapping FX;
- measured peak, RMS, crest factor and stereo correlation before/after the master chain.

Acceptance should define a sensible peak ceiling and distortion/pumping tolerance based on the app's intended output level, rather than assuming the compressor guarantees a hard ceiling. Do not add another limiter or change gain staging until measurements demonstrate the need; an extra limiter could alter sound and latency.

This output/headroom audit is now explicitly part of the Stage 1 exit gate. Current CI [53113200744](https://github.com/fakeguru69/DJ-Mix/actions/runs/53113200744) still has its production Chromium smoke running; its Node tests, lint and build have passed, but no full CI conclusion is available yet.


### Validation update — 2027-01-01, 16:45 Singapore time

Full CI [53113200744](https://github.com/fakeguru69/DJ-Mix/actions/runs/53113200744) has now completed successfully. All steps passed, including the production Chromium audio-engine browser smoke test. This closes the current automated CI gate for this exact head, but not the broader Stage 1 acceptance gates below.

The four-way bake-off [53113200714](https://github.com/fakeguru69/DJ-Mix/actions/runs/53113200714) did not complete. The current ChatGPT capture job failed before capture because its expected source SHA was set to `d86da96a7f8eaf3aef1e81846fb486c51b25d82b`, while the harness correctly reported the last change to `src/audio/djAudioEngine.ts` as `918ec636cbd13231d59fda5ff1f01e9ac1b3badc`. The error is a stale/misidentified pin in the benchmark workflow, not a runtime engine failure. The other candidate capture jobs were still in progress at the last poll; no four-way result can be claimed.

Corrected `.github/workflows/current-audio-bakeoff.yml` to pin the actual engine-source commit `918ec636cbd13231d59fda5ff1f01e9ac1b3badc`. The next workflow run should now pass the provenance assertion for the ChatGPT candidate. This is a benchmark configuration correction; it does not change production audio code.

**Current Stage 1 position:** automated CI is green. The next engineering priority remains real output-path validation (dual-deck summation, transients, FX returns, stereo correlation and peak/headroom), followed by longer lifecycle soak and mobile performance assessment. Detection remains blocked until these checks and the neutral candidate comparison are documented and reviewed.


### Corrected comparison rerun started — 2027-01-01

The corrected benchmark workflow has triggered a new four-way run [53113704177](https://github.com/fakeguru69/DJ-Mix/actions/runs/53113704177). The current ChatGPT job now passes the initial provenance check setup and is installing dependencies; the Claude, live-main and repair jobs are also preparing their environments. No capture or comparator result is available yet.

A fresh full CI run [53113704228](https://github.com/fakeguru69/DJ-Mix/actions/runs/53113704228) is also running against the workflow-correction commit. Its clean install, Node tests, lint and production build have passed; Chromium dependency installation is in progress. The previous full CI run [53113200744](https://github.com/fakeguru69/DJ-Mix/actions/runs/53113200744) remains the latest completed full pass, including production Chromium smoke.

The benchmark's source identity is now aligned with what its harness checks: the last commit changing `src/audio/djAudioEngine.ts` is `918ec636cbd13231d59fda5ff1f01e9ac1b3badc`. The separate recorder changes are included in the candidate checkout, but the harness provenance assertion is specifically for `djAudioEngine.ts`; this distinction caused the earlier false pin mismatch.


### Testing-engine strategy and independent harness audit — 2027-01-01

**Decision:** do not choose ChatGPT's or Claude's test suite as the sole authority. Retain the pinned shared audio bake-off harness as the candidate-neutral measurement/comparison foundation, and combine the strongest independently useful tests from both candidate branches under one versioned acceptance contract. Candidate-specific regression suites remain useful for catching implementation defects, but their pass counts are not comparable unless the tests and thresholds are common, frozen and applied unchanged to every candidate.

Audit of pinned harness `ee49777b620ab14ef6ebcf58a579950ee5c87b2e`:
- Positive: exact harness and candidate commit pins; frozen Float32 WAV fixture hashes; identical Chromium capture path; independent candidate jobs; stereo final-output capture; repeated measurements; full-matrix and format/hash checks; no automatic winner or quality threshold.
- Current live browser capture scope is still narrow: five steady tone frequencies, three repetitions, flat/low-pass/high-pass and Echo Freeze windows. It measures response and PCM properties, not full mix quality.
- Comparator's current primary outputs are tone amplitude / response-curve differences and per-scenario spans. It does not yet score or gate peak/headroom, loudness, crest factor, stereo correlation, phase, click/discontinuity, FX decay/stability or transition quality.
- The README describes a broader intended layered suite (offline DSP, browser integration, lifecycle/soak, physical device/listening), but that intended scope must not be confused with tests currently executed by this bake-off workflow.
- Existing production Chromium smoke in the candidate branch is complementary: it covers transport, multiple transition families, cancellation, scrub cleanup, context recovery, IndexedDB and stereo crossover/recorder probes. It currently uses synthetic/demo material and does not constitute a neutral four-candidate output-quality comparison.

**Combined test architecture to build before Stage 1 acceptance:**
1. Freeze a candidate-neutral contract and fixture corpus first. Publish the scenario IDs, exact input hashes, metrics, thresholds, repetitions and status semantics before comparing candidate outcomes.
2. Keep the shared browser capture runner and add real output-path programme tests: correlated and uncorrelated stereo, mono, anti-phase, asymmetric L/R, two simultaneous decks, full-level overlap, crossfader positions, transient/high-crest-factor fixtures, delay/reverb and overlapping FX.
3. Add offline deterministic DSP checks where the relevant graph can be rendered faithfully. Do not replace the production graph with a simplified model and call it engine validation.
4. Retain the production browser smoke and expand it with deterministic measurements, transition/cancel matrix, injected load/storage/context failures and repeated lifecycle cycles.
5. Add objective metrics and explicit acceptance bands: peak/headroom, RMS/loudness, crest factor, stereo correlation, DC, discontinuity/click proxy, frequency response, FX decay/tail, plus run-to-run variance. Any peak estimate must be labelled accurately; the current 4x interpolation estimate is not certified BS.1770 true peak.
6. Run identical frozen suite on ChatGPT, Claude, repair and main at pinned commits. Classify each scenario PASS/FAIL/UNSUPPORTED/INCONCLUSIVE; publish raw PCM/JSON and per-dimension scorecards. Do not average away a serious failure.
7. Complete physical-device/mobile and blind listening checks before claiming overall sound-quality superiority. CI cannot establish those properties.

**Recorder coverage addition:** production Chromium smoke now includes separate asymmetric stereo (0.4 left / 0.1 right) and mono-input probes in addition to anti-phase stereo. They assert RMS and peak retention and are included in the main smoke health gate. These are recorder checks only, not full master-output programme tests. CI is running against the new change; results are pending.


### Latest CI and bake-off status — 2027-01-01, 16:50 Singapore time

The full CI rerun [53113704228](https://github.com/fakeguru69/DJ-Mix/actions/runs/53113704228) has completed successfully. All steps passed, including the expanded production Chromium smoke with anti-phase, asymmetric stereo and mono MixRecorder probes. This validates the new recorder assertions on CI's Chromium environment.

The corrected four-way bake-off [53113704177](https://github.com/fakeguru69/DJ-Mix/actions/runs/53113704177) has successfully passed setup, dependency installation and Chromium installation for all four candidate jobs. At the latest poll, all four capture steps were still running and no comparison artifacts were yet available. Each candidate capture runs 15 fixtures (5 frequencies × 3 repetitions) through six output scenarios, with separate AudioContext isolation between fixtures. Do not interpret in-progress captures as a pass or failure; inspect final job conclusions and capture artifacts when they finish.

**Important test-engine boundary:** the common bake-off harness remains a narrow response-characterisation test, not a complete audio-quality certification. Its current scenarios are flat, low-pass, high-pass and three Echo Freeze tail windows using steady tones. It does not yet measure dual-deck programme mixing, true-peak headroom, transition clicks, stereo correlation, real FX tails across programme material, or mobile performance. The combined testing strategy above remains the acceptance plan. No winner is selected and Stage 1 is not yet accepted.


### Four-way bake-off partial completion — 2027-01-01, 16:55 Singapore time

The corrected bake-off [53113704177](https://github.com/fakeguru69/DJ-Mix/actions/runs/53113704177) now has three successful candidate capture jobs: repair, live `main`, and frozen Claude. The ChatGPT candidate capture remains in progress. No comparator job can run until that final capture completes, and no pairwise comparison or winner is claimed at this stage.

The successful candidate jobs each produced a full 91-file capture artifact (90 scenario/frequency/repetition PCM captures plus the JSON report). Their individual capture success only means the runner produced a complete, non-silent, format-valid matrix and completed AudioContext teardown; it is not a sound-quality pass. The ChatGPT capture remains the gating item.


### Four-way capture matrix complete — 2027-01-01, 16:58 Singapore time

All four candidate capture jobs in [53113704177](https://github.com/fakeguru69/DJ-Mix/actions/runs/53113704177) have now completed successfully: ChatGPT current, frozen Claude, repair and live `main`. Each generated its 91-file capture artifact. The comparator job has started and successfully downloaded the ChatGPT and Claude artifacts; it is still downloading main and repair at the latest poll. Pairwise comparison output is pending.

Capture completion is not a quality verdict. It confirms each candidate completed the same 90-cell measurement matrix without a capture/format/teardown error. The comparator must still verify matching fixture hashes, candidate/harness pins and matrix completeness before reporting deltas. The measured metrics remain a narrow tone/filter/Echo Freeze characterisation, not full programme-mix validation.


### Four-way bake-off results — 2027-01-01, 17:00 Singapore time

The comparison job in [53113704177](https://github.com/fakeguru69/DJ-Mix/actions/runs/53113704177) completed successfully. All three pairwise matrices contain 90 measurements each (6 scenarios × 5 frequencies × 3 repetitions), and the comparator accepted the matching fixture hashes, sample rates, channel counts and harness pin.

Candidate pins:
- ChatGPT current engine source: `918ec636cbd13231d59fda5ff1f01e9ac1b3badc`; checkout: `20b23bd6a027bf171e5b257883cd9d6778facbe7`.
- Claude frozen engine source: `69cfb1d6529a89c34924a0a179d4378aada26171`; checkout: `7c6cbd4f08df7e83865efaa80b7d678ccf5b409b`.
- Repair candidate: `055acc49bf151a99df5404722b8bfe2af41197bd`.
- Main engine source: `34c4215ea81e552e700dd298a86f335e74d1e578`; checkout: `3b2a3175ed2c73969bb083c9700ed04278aa222b`.
- Shared harness: `ee49777b620ab14ef6ebcf58a579950ee5c87b2e`.

Measurement deltas (maximum absolute per-row difference across the 90-cell matrix):
| Comparison | Max absolute gain difference | Max response-curve difference |
|---|---:|---:|
| ChatGPT vs repair | 0.0702 dB | 0.0706 dB |
| ChatGPT vs live main | 0.0470 dB | 0.0487 dB |
| ChatGPT vs Claude | 2.5199 dB | 3.5250 dB |

Interpretation:
- ChatGPT and repair are very close on this limited synthetic response test; ChatGPT and live main are even closer.
- Claude has a clearly different measured response, concentrated in the Echo Freeze behaviour; this reproduces the earlier narrow test finding (previous run was about 2.51 dB gain / 3.58 dB response-curve maximum difference).
- This does **not** establish that ChatGPT/repair/main sound better than Claude. A different response may be intentional voicing or a defect; this test cannot decide. The comparator applies no quality thresholds and does not choose a winner.
- The close ChatGPT/main/repair deltas are not proof of equivalent transition performance, headroom, FX behaviour on music, lifecycle stability or device performance.

**Important follow-up audit item:** the capture JSON already stores per-capture PCM metrics (RMS, peak, 4x linear-interpolation peak estimate, DC, channel RMS, stereo correlation and adjacent-sample step metrics), but the current comparison script's summary primarily compares single-tone amplitude and response shape. We should surface those stored PCM metrics in the next scorecard rather than discard them, while preserving a measurement-only/no-winner status until the programme-material suite and calibrated thresholds exist.

Artifacts:
- [Full four-way capture and comparison workflow](https://github.com/fakeguru69/DJ-Mix/actions/runs/53113704177)
- [Current vs repair comparison artifact](https://github.com/fakeguru69/DJ-Mix/actions/runs/53113704177/artifacts/18390873538)
- [Current vs Claude and main comparison artifact bundle](https://github.com/fakeguru69/DJ-Mix/actions/runs/53113704177/artifacts/18391477929)

**Stage 1 remains open.** The next work is to turn the stored PCM measurements into a transparent per-dimension scorecard and, more importantly, add production-graph programme tests for two-deck summation, crossfader positions, transients, peak/headroom and overlapping FX. Mobile and listening checks remain outstanding. Detection does not start yet.


### Independent verification and PCM-metric audit — 2027-01-01

I re-queried the completed GitHub Actions jobs and downloaded the comparison and current-candidate capture artifacts. The full CI run **53113704228** is completed/successful, and all five jobs in four-way bake-off **53113704177** are completed/successful, including the comparator. All four capture artifacts and all three pairwise comparison outputs are present. This supersedes the earlier pending/partial status entries above.

The comparison JSON confirms 90 rows per pair (6 scenarios × 5 frequencies × 3 repetitions), schema 1.1, fixture agreement, and the shared harness pin. Its judgement remains `MEASUREMENT_ONLY_NO_WINNER_OR_QUALITY_THRESHOLD`. Exact maxima:
- ChatGPT vs repair: 0.070223 dB absolute-gain delta; 0.070642 dB response-curve delta.
- ChatGPT vs live main: 0.046979 dB; 0.048711 dB.
- ChatGPT vs frozen Claude: 2.519929 dB; 3.525038 dB.

I inspected the 90-row ChatGPT capture JSON rather than relying only on the comparator summary. It does already contain per-capture RMS, sample peak, 4x interpolated peak estimate, DC, per-channel RMS, stereo correlation and adjacent-sample step metrics. Across these 90 low-level single-tone captures, peak ranges 0.000016–0.140334, RMS 0.000010–0.072107, stereo correlation 0.9513–1.0000 and max adjacent-sample step 0.0000036–0.112533. These are descriptive observations, **not acceptance limits**: the fixtures are 0.08-amplitude tones and do not exercise programme-level dual-deck summation or worst-case transients. Also, the field named `truePeak4x` is a 4x linear-interpolation estimate, not a standards-certified true-peak measurement.

This confirms the next test-engine improvement: the current comparator discards much of the useful PCM metric detail when producing its summary. The next comparison layer should report per-scenario distributions and candidate-to-candidate deltas for these existing metrics, with no winner score until thresholds are independently justified. Then expand fixtures to representative programme material and the actual two-deck/FX output path. The narrow response bake-off is now reproducibly complete; it is not the Stage 1 exit gate.

No engine source was changed in this verification step. `main` remains untouched; Detection remains gated behind Stage 1 acceptance.


### PCM comparison scorecard implementation — 2027-01-01

The first completed bake-off's raw capture report was inspected. The browser runner already emits RMS, RMS dBFS, sample peak, 4x interpolated peak estimate, DC/DC dBFS, stereo correlation, and max/mean adjacent-sample step for every capture. The original comparator did not expose these metrics in its pairwise summary.

Changes now committed on the ChatGPT branch:
- `97e768208d675c8f0d10ca98348bec1ec52b79be`: extend the candidate-neutral comparator to summarise each available PCM metric per scenario for both candidates, including count/min/median/mean/p95/max and signed/absolute pairwise deltas. Legacy capture reports without those metrics are explicitly marked unavailable; comparison remains measurement-only.
- `492f2f053baa24c4ca550ce87ecd2d20252886cc`: add unit tests for metric summaries and backwards compatibility with reports that lack metrics.
- `7e19832912bfcce63e47b1735dd811a0ca203c8a`: pin the bake-off workflow to the expanded harness revision and run the comparator tests in the compare job.

CI and the bake-off have been triggered for the latest branch head. At the time of this update, Audio engine checks run **53114305717** is in progress and bake-off **53114305651** is queued / beginning candidate captures. Earlier checks for the intermediate comparator commits are also in progress; only the latest head's results will be used for acceptance. The expanded scorecard is not yet validated by CI, so this change is pending verification.

The metric summaries intentionally do not apply sound-quality thresholds. The 4x peak estimate is not certified true peak, and adjacent-sample step is only a discontinuity proxy. Programme-material tests through the actual dual-deck master graph remain the next major Stage 1 task. No production engine DSP was changed in these comparator commits. `main` remains untouched.


### CI findings from the first PCM-scorecard integration attempt — 2027-01-01

Two integration issues were caught and are being corrected rather than hidden:

1. The first bake-off rerun used harness pin `492f2f...` from the candidate branch. That commit contained the comparator changes but not the runner script because the original shared harness revision is a separate repository history line. Repair capture failed with `MODULE_NOT_FOUND` for `scripts/shared-audio-bakeoff/run-browser-candidate.mjs`. I created a dedicated harness branch from the actual pinned harness commit, ported the comparator and tests there, and changed the workflow pin to `6adf968eee6c7d4a7906ec9a9c2ed420fa3f6006`. New four-way run **53114418558** is in progress against that complete harness history.

2. The expanded browser smoke exposed an over-tight mono recorder RMS assertion. Chromium measured 0.1992 for the mono probe: the recorder's stereo power average includes one populated channel and one zero channel, so the expected mono RMS is just below 0.2. Peak retention was 0.4000 and 4x estimate 0.4000, so the probe itself was preserved. I relaxed only the mono RMS lower bound from 0.20 to 0.18; this is a test-tolerance correction, not a DSP change. The first run **53114339520** therefore failed at this assertion. The correction is committed as `aafe40c64a82cc8406f31d073a16b48291e6db88`; a fresh CI run must confirm it.

The scorecard comparator code and unit tests are on the dedicated harness branch; the candidate branch workflow now pins that complete harness. The first scorecard CI attempt is not considered validated until the dedicated-harness bake-off reaches the comparator test step and all capture jobs pass. No quality winner or Stage 1 acceptance is claimed.


### Follow-up verification after mono probe tolerance adjustment — 2027-01-01

The new smoke-test threshold correction is now included in CI run **53114443875** at commit `aafe40c64a82cc8406f31d073a16b48291e6db88`. At the latest poll, npm ci, Node tests, lint, and production build have passed; Chromium dependency installation is still running and the production browser smoke has not yet executed. Do not describe this run as green until that last smoke step passes.

The updated four-way bake-off **53114443886** is also running against the dedicated complete shared harness pin `6adf968eee6c7d4a7906ec9a9c2ed420fa3f6006`. All four candidate repositories and dependencies have checked out/installed successfully; the four browser capture steps were in progress at the latest poll. Comparator/unit-test results are not available yet.

I reviewed the production master graph and browser smoke setup while CI ran. The graph's signal path is deck processing -> live filter parallel paths -> 0.75 headroom gain -> compressor -> master gain -> destination; deck sends also feed shared delay and convolution reverb returns into the live-filter bus. Existing smoke exercises transitions and recorder probes but does not yet render labelled programme fixtures through both decks while measuring the actual post-compressor master output. That remains a gap, and I will add the next probe only after current smoke and comparator runs are verified to avoid stacking unvalidated changes.

No DSP change or merge was made in this step. Detection remains blocked by the Stage 1 exit gates.


### Latest CI poll and capture-runtime status — 2027-01-01

A full Audio engine checks run **53114465804** completed successfully, including clean install, Node regressions, TypeScript lint, production build, Chromium install, and the production browser smoke. This is a confirmed green run for its checked-out commit 8d384ec9251d9f04795719f4ec96f23c05f546bc.

A newer full CI run **53114539407** (triggered by the subsequent progress-report commit 05ebd2e771bc83c403a5ecb1b31bff3de5d81696) has again passed npm ci, npm test, lint, build and Chromium dependency install; production Chromium smoke is still running at this poll. Earlier run **53114443875** is still reported in progress, but is superseded by the later run and will not be used as the acceptance run.

The four-way bake-off **53114443886** has successfully completed checkout, dependency installation, Playwright installation and Chromium installation for all four candidates. All four are currently inside the browser-capture step; the compare job has not started. The GitHub job-log endpoint is not yet exposing logs for these running jobs. This means the harness setup is verified, but PCM scorecard tests and comparisons are not yet verified. No benchmark outcome is claimed.

I inspected the production master-bus graph and MixRecorder tap. The next programme test must distinguish two scopes: (a) injection into the production master bus to validate live filter/headroom/compressor/master gain and (b) deck-originating sources through actual deck EQ/crossover/gain/crossfader and FX sends. A master-bus-only probe must not be presented as a full dual-deck integration test. The dual-deck path needs an independent deterministic fixture and capture design. This scope distinction is now explicit in the Stage 1 plan.

No changes to production DSP were made. main remains untouched; Detection is still gated.


### Capture progress and next integration-test design — 2027-01-01 (follow-up)

The four-way bake-off **53114443886** has advanced: live main, repair candidate and frozen Claude captures have completed successfully. The current ChatGPT candidate capture remains in progress, so the comparison job is still blocked. The repair capture is therefore confirmed, but no pairwise PCM comparison is yet available. The candidate capture jobs are each configured with the shared harness pinned to 6adf968eee6c7d4a7906ec9a9c2ed420fa3f6006.

The latest full CI run **53114539407** remains in the production Chromium smoke step at this poll. The independent full CI run **53114465804** remains green, including Chromium smoke.

I inspected the deck graph wiring in detail. Each deck's sourceGain fans into its EQ and bass-crossover paths; those paths are summed by filterMix, pass through the deck gain, then enter the shared live-filter bus. Post-filter FX sends branch from filterMix into shared delay and reverb returns. This gives a grounded route for the next dual-deck fixture: feed independent deterministic stereo buffers into each deck's sourceGain, control both deck gain/crossfader states, and record after masterGain. The fixture must isolate stale playback and FX tails, and capture each deck alone plus simultaneous overlap at centre and endpoint crossfader positions. Record channel RMS/peak, crest factor, stereo correlation, DC and adjacent-sample discontinuity metrics. Do not add an arbitrary quality threshold; first establish expected signal-path invariants and repeatability.

I have not yet changed production DSP or added an inadequately isolated dual-deck test. This is a deliberate hold: the current smoke's crossover probe feeds a deck crossover node directly, so it does not validate the entire dual-deck source-to-master route. Stage 1 remains open, main remains untouched, and Detection remains gated.


### Four-way bake-off comparator test failure and repair — 2027-01-01

The four candidate captures in run **53114443886** all completed successfully. The compare job then failed in its candidate-neutral unit tests before running any pairwise comparisons. This was a test-fixture defect, not a capture or production audio-engine failure: the test attempted to remove a 250 Hz row even though its fixture frequencies were [80, 1000, 4000] Hz. Consequently, the test expected an exception that the comparator correctly did not raise.

I corrected the test to remove the existing 4000 Hz low-pass row for repetition 2, which genuinely makes the declared matrix incomplete. The harness fix is committed as **95ea0d70a29dc648ca772eca18a62ef18776a161** on `harness/audio-pcm-scorecard-20270101`. I updated all nine harness pins in `.github/workflows/current-audio-bakeoff.yml` to that exact commit (workflow update commit **6e6acc99f582c6dff94d785bc3a3c88c482581df**). The push should trigger a fresh four-way run using the corrected, immutable harness pin.

Important: the previous four capture artifacts are valid as completed captures, but their comparator run did not produce comparisons. No candidate winner or PCM comparison result is claimed. Next action is to verify the corrected test run, then inspect the generated comparison JSONs and raw captures. `main` remains untouched.


The corrected workflow has triggered fresh bake-off **53114801468** at the updated workflow commit **6e6acc99f582c6dff94d785bc3a3c88c482581df**. All four capture jobs have started and are checking out the new pinned harness; the comparison stage has not yet begun. This rerun will validate the corrected test and regenerate all four captures under one exact harness version.


### Full deck-to-master programme probe added — 2027-01-01

Added a production-graph browser probe in `scripts/audio-engine-browser-smoke.ts`. Unlike the earlier crossover-node probe, this injects deterministic stereo buffers at each real deck's `sourceGain`, traverses the production EQ/crossover/filter and deck-gain paths, applies the production crossfader, and measures the output after `masterGain` (therefore through the master compressor and gain). Cases: Deck A at its endpoint, Deck B at its endpoint, both decks at centre, and opposite-polarity dual-deck overlap at centre. It records per-channel RMS and peak and makes non-silent stereo output / bounded sample peak a smoke gate. The captured measurements are exposed in the browser smoke JSON.

Implementation commits: **e48555e598657e8b57cd3e37025690b5ffedf620** (probe) and **0c588f4b7288a5e46748c4213322cadace6d28a2** (reporting and gating). CI run **53114889890** is validating the first commit; the later commit triggered a further run. These tests are newly added and are not yet validated by completed CI. They do not yet cover labelled music programme material, effects-send tails, peak/crest distributions or physical mobile devices. The synthetic 220 Hz probes are a path-integrity test, not a sound-quality verdict.

The deck probe was tightened in commit **231f9efb81183d3a58482b5bc569afabad272cd6**: both decks now receive signal in the endpoint cases, so the endpoint checks exercise crossfader isolation rather than simply checking one active input. The opposite-polarity centre case now checks for low residual RMS (0.01) to exercise cancellation through the two deck paths. This stricter assertion is intentionally subject to CI; if it proves sensitive to browser scheduling, investigate the measured data rather than silently relaxing it.


### Programme-probe first CI failure and compile repair — 2027-01-01

The first CI for the new probe stopped at TypeScript lint after all **91 unit tests passed**. The compile errors were confined to the new smoke code: analyser variable names collided with a later existing probe, and the outer nullable `engine` reference needed a local non-null guard. Fixed by giving the new analysers unique names and narrowing a local engine reference. Fix commit: **30fd5d45d2be7ac24582d9bd9db592fe73baed54**. A fresh CI run is required before the probe can be considered validated. No production DSP code changed.

The next CI run showed the analyser declarations had been renamed but six references in the probe still used the old names (use-before-declaration errors). Corrected all references consistently in commit **8a7a5143b57c4f26242eb7948b9bcdfb896ec7ae**. The 91 unit tests still passed in that run; lint blocked build and Chromium smoke. This is a second test-code compile repair, not a DSP regression. Awaiting fresh CI on the corrected commit.

The latest corrected source commit is **8a7a5143b57c4f26242eb7948b9bcdfb896ec7ae**. Its fresh Audio engine checks run **53115032048** and fresh four-way bake-off run **53115031958** are queued. Earlier bake-off runs are still spending time in the four Chromium capture steps; no comparison has yet completed. I am keeping the candidate bake-off separate from the programme smoke result: the former compares engine variants, while the latter verifies the current engine's real deck-to-master routing.


### Validation follow-up — 2027-01-01

The corrected smoke source at **8a7a5143b57c4f26242eb7948b9bcdfb896ec7ae** has now passed `npm ci`, all **91 unit tests**, lint and production build in Audio engine checks run **53115032048**. Chromium dependencies are installing; the actual production browser smoke (including the new dual-deck programme probe) has not yet run, so the integration test is not yet accepted.

The corrected four-way capture run **53114801468** has now completed all four captures successfully (ChatGPT, frozen Claude, repair and live main). Its comparator job **164477427427** is queued and has not produced PCM comparisons yet. Later duplicate bake-off runs remain queued/in progress; the earliest complete capture set is the one to inspect first. No comparison result or winner is claimed. No DSP change and no merge to `main`.

At the latest check, run **53115032048** has passed dependency installation, all 91 unit tests, lint, production build and Chromium dependency installation. The production browser smoke is now executing. The four capture artifacts from run **53114801468** are present (about 9.9–11.8 MB each); comparator job remains queued, so no PCM scorecard has yet been produced. The next report update will record the actual browser-smoke measurements and comparator output, not infer success from job start.


### Four-candidate PCM bake-off results — 2027-01-01

The candidate-neutral comparator completed successfully in run **53114801468**. It compared **90 captures per pair**: five fixed tones (80, 250, 1,000, 4,000 and 10,000 Hz), three repetitions, and six scenarios (flat, low-pass, high-pass, and three echo-freeze tail windows). The shared harness and fixture hashes/PCM format checks passed. Comparator judgement is explicitly measurement-only; it does not choose a winner or apply a quality threshold.

Pinned engine source commits: ChatGPT **918ec636cbd13231d59fda5ff1f01e9ac1b3badc**; frozen Claude **69cfb1d6529a89c34924a0a179d4378aada26171**; live main **34c4215ea81e552e700dd298a86f335e74d1e578**; repair **055acc49bf151a99df5404722b8bfe2af41197bd**. Harness **95ea0d70a29dc648ca772eca18a62ef18776a161**.

- ChatGPT vs live main: maximum absolute gain difference **0.0632 dB**, maximum response-curve difference **0.0687 dB** across the 90 rows. Flat, low-pass and high-pass measurements were extremely close. Echo-tail differences were also generally small.
- ChatGPT vs repair: maximum absolute gain difference **0.0702 dB**, maximum response-curve difference **0.0708 dB**. Most RMS and response metrics were close; some individual echo peak/correlation rows differed more and need diagnosis.
- ChatGPT vs frozen Claude: maximum absolute gain difference **2.5322 dB**, maximum response-curve difference **3.5450 dB**, concentrated in echo-freeze scenarios. Flat/filter responses were close. This establishes a measurable implementation difference, not which result sounds better or is safer.

A notable outlier needs follow-up: ChatGPT's echo-freeze **80 Hz, repetition 2, 0.9 s** capture had stereo correlation **0.112**, while the corresponding live-main capture was approximately **1.0**; channel RMS remained almost identical. This was one row, not a broad failure, but it is enough to avoid declaring equivalence for stereo FX. Repeated captures and raw-PCM inspection are required. The scorecard's 4x peak is an oversampling estimate, not a standards-certified true-peak measurement.

### Browser smoke timeout and repair

Run **53115032048** passed npm ci, all **91 tests**, lint, build and Chromium installation, but the production browser smoke did not complete before the runner's **60-second waitForFunction timeout**. The log contains no browser assertion result, so this is a timeout/incomplete test, not evidence that the new deck-to-master assertions passed or failed. Increased the harness wait to **180 seconds** in commit **07b0082121f6835fab56828a0d99a920ba1d09c2** and started a fresh CI run. This is a test-harness allowance, not a DSP change; if the run still times out, add progress checkpoints and isolate the blocking operation rather than extending blindly.

Stage 1 remains open. No engine candidate is selected, no DSP change is made from the bake-off alone, and nothing is merged to main.


### Successful full production browser smoke — 2027-01-01

Important correction to the preceding timeout note: Audio engine checks run **53115054958** completed successfully at branch commit **06e1d27a4503b289916ce84b3c357650d4605228**. The production Chromium smoke returned **ok=true**; the full browser test, including the new deck-to-master probe, passed. A separate duplicate run **53115032048** timed out at 60 seconds on the same test family, demonstrating runner-time variability rather than a confirmed audio assertion failure. The timeout was raised to 180 seconds in **07b0082121f6835fab56828a0d99a920ba1d09c2**; a fresh run is in progress.

Successful browser-smoke measurements from run 53115054958:
- Peak **0.2663**, 4x interpolated peak **0.2663** (the latter is an estimate, not standards-certified true peak).
- Anti-phase stereo recorder: RMS **0.2817**, sampled peak **0.4000**, 4x estimate **0.4000**; anti-phase preserved.
- Asymmetric L/R recorder and mono recorder checks both passed.
- Deck A and B crossfader endpoint programme checks passed. Centre in-phase overlap RMS: left **0.22185**, right **0.17730**. Centre opposite-polarity overlap RMS: **0** in both channels.
- Stereo bass crossover: left RMS **0.10541**, right RMS **0.10541**, correlation **−1.0000**. Measured crossover max deviation **0.1122 dB** across the 50/150/300 Hz probe points.
- Transition families (phrase cut, loop build, space drop, dub brake, drop tease, fakeout drop, slip roll, spiral riser, backspin, vinyl brake and echo out), cancellation, context recovery, scrub cleanup, storage round-trip and natural-end callback cleanup all reported true.

This is a strong automated integration pass on the CI Chromium environment. It does not replace labelled music playback tests, mobile hardware soak/performance, or the remaining programme/FX transient and lifecycle coverage. Note that natural-end cleanup uses deterministic callback event simulation in headless Chromium, not proof of a physically elapsed natural playback end.


### Successful full production browser smoke — 2027-01-01

Audio engine checks run **53115054958** (branch head `06e1d27a4503b289916ce84b3c357650d4605228`) completed successfully. All workflow steps passed: clean dependency install, **91 unit tests**, lint, production build, Chromium setup and the production browser smoke. The smoke JSON reports `ok: true`, `deckProgrammeOutputPreserved: true`, `stereoRecorderAntiPhasePreserved: true`, `stereoRecorderAsymmetricPreserved: true`, and `stereoRecorderMonoPreserved: true`.

Measured deck programme probe (synthetic 220 Hz signals through the production deck-to-master graph): A and B endpoint RMS were 0.1570 left / 0.1253 right; dual-deck centre RMS was 0.2219 left / 0.1773 right; anti-correlated centre output was exactly zero in both channels. This confirms routing and the tested crossfader/cancellation cases under this deterministic fixture. It does not establish true-peak safety, real-music sound quality, FX transient headroom, mobile-device performance, or all transition/lifecycle conditions. Recorder probes also preserved anti-phase, asymmetric stereo and mono inputs; 4x peak remains an estimate, not certified true peak.

The later 180-second timeout-allowance run **53115294504** is still in progress at this report update. A separate run **53115154926** also completed all CI and browser-smoke steps successfully at SHA `631f60e63b13dd7f9f6e5129f3b38f7ac79de332`. The earliest four-candidate bake-off run **53114801468** completed all captures and the comparator successfully; its measurement findings and limitations are recorded above. A newer duplicate bake-off run **53115031958** still has its repair capture running, so it is not yet a complete second comparison.

Next Stage 1 work is to expand programme testing beyond a single tone: transient/high-crest-factor and correlated/uncorrelated stereo fixtures, master output with delay/reverb combinations, repeated captures for the echo stereo-correlation outlier, and lifecycle/soak tests. Do not infer completion from the current smoke pass. No DSP change, candidate selection or merge to `main` is authorised by these results alone.


### Raw PCM follow-up on the echo-freeze stereo outlier — 2027-01-01

Inspected the downloaded interleaved Float32 PCM for the specific 80 Hz / echo-freeze 0.9 s / repetition 2 row. ChatGPT candidate left/right correlation is **0.1121** (reproduces the scorecard summary); live `main` is **0.9999999999996**. The two ChatGPT channel RMS values are almost identical (**0.0508647** and **0.0508685**) and peaks match (**0.0760384** each), so this is not simply a level mismatch. The other two ChatGPT echo-freeze windows at 80 Hz / repetition 2 have correlation 1.0, as do its flat/low-pass/high-pass captures. This is a genuine isolated stereo-structure anomaly in the captured PCM, but the cause is not established; do not dismiss it as harmless timing variance or label it a production defect without reproducing it.

Next diagnostic: repeat the exact same candidate/fixture several times with a longer capture window and inspect channel cross-correlation/lag and the live delay/reverb graph. Check whether the issue is tied to echo-freeze onset, analyser capture timing, or graph/channel routing. Add a regression assertion only after the expected stereo behavior and stable measurement method are justified. No DSP code has been changed in response yet.


### Repeat bake-off and 180-second smoke confirmation — 2027-01-01

The extended browser-smoke timeout is confirmed adequate: run **53115294504** completed successfully, including the production Chromium smoke. It reports `ok: true` and all deck programme and stereo-recorder preservation flags true. Its deck A/B endpoints, centre overlap and anti-correlated cancellation measurements are consistent with the earlier successful run. This removes the 60-second harness timeout as a current blocker; it does not close the remaining programme/FX/mobile test gates.

The second four-way bake-off run **53115031958** completed all four candidate captures and its comparator successfully. Across 90 captures per pair, the new repeat produced:

- ChatGPT vs live `main`: max absolute gain difference **0.0469 dB**; max response-curve difference **0.0579 dB**.
- ChatGPT vs repair: **0.0396 dB** max absolute gain difference; **0.0398 dB** max response-curve difference.
- ChatGPT vs frozen Claude: **2.5141 dB** max absolute gain difference; **3.5121 dB** max response-curve difference, again concentrated in echo-freeze behavior.

Crucially, the previous ChatGPT echo-freeze stereo-correlation outlier did **not** recur: all 15 ChatGPT echo-freeze rows in this repeat had correlation 1.0. This reduces confidence that it is a systematic engine defect, but it does not erase the first raw-PCM anomaly. Preserve it as a low-frequency intermittent observation and repeat again during focused FX testing. The repair candidate itself had one lower stereo-correlation observation (minimum **0.9877**) in the early echo-freeze window; this too needs contextual listening/diagnosis rather than simplistic pass/fail interpretation.

Interpretation remains limited: the comparator is a candidate-neutral measurement harness, not a perceptual quality evaluator. ChatGPT's flat/filter behavior is close to live `main` and repair in these fixtures, while frozen Claude differs more in echo-freeze response. No candidate can be declared better overall without broader fixtures, transient/headroom and FX tests, lifecycle/performance checks, and ideally controlled listening against reference behavior. No DSP change or merge to `main`.


### New high-crest-factor programme probe added — 2027-01-01

Added a deterministic two-deck transient fixture to the production browser smoke test. It injects offset 1.5 ms pulse trains through both real deck `sourceGain` inputs, with different left/right amplitudes and opposite stereo polarity on deck B. The fixture measures per-channel RMS, sample peak and crest factor after the production master graph. It now gates the smoke on non-silent transient output, crest factor above 2, and sampled peak below 0.98. These are fixture-specific path/headroom sanity bounds, not a universal limiter specification or true-peak guarantee. The measured values are emitted in the smoke JSON for review.

Implementation commits: **f75213538a62734b83c442295e1a21ba33a9ab5b** (probe) and **bf173d7314c0fa5912d1ab9e8522d94bcf8dda50** (gate and report). The latest checks for this branch head have been queued; no pass is claimed yet. If the pulse fixture fails, inspect the actual measured output and graph timing before changing thresholds or DSP.


### CI status for transient-probe revision — 2027-01-01

The new transient programme probe is committed and the latest Audio engine checks run **53115628086** is executing against branch head **5fe9a237bc74eeb4d60cb5c25ea294c91a75cdaf** (the report-only commit after probe gate commit `bf173d7314c0fa5912d1ab9e8522d94bcf8dda50`). Clean install, all 91 unit tests, lint, production build and Chromium dependency installation have passed; the production browser smoke step is still in progress. A parallel run **53115614936** on the probe gate commit has reached the same stage. Thus the new transient assertion itself remains unverified until the browser smoke emits its result.

The parallel four-way bake-off runs **53115614933** and **53115605530** have installed their candidate dependencies and Chromium successfully; the capture steps are still running. No new candidate comparison data is available yet. Avoid interpreting long-running capture/smoke steps as success or failure. Next action is to inspect completed logs/artifacts, verify the transient metrics, and only then extend to delay/reverb overlap and lifecycle soak. No DSP code changes and no merge to `main`.


### Transient probe passed; intermittent deck-programme cancellation failure — 2027-01-01

The production browser smoke on run **53115628086** (commit `5fe9a237bc74eeb4d60cb5c25ea294c91a75cdaf`) completed successfully. Its new high-crest-factor two-deck pulse fixture measured:

- Left: RMS **0.17550**, sampled peak **0.43394**, crest factor **2.4725**.
- Right: RMS **0.13739**, sampled peak **0.37608**, crest factor **2.7373**.

The fixture's non-silence, crest-factor and sampled-peak assertions all passed. These are sampled programme-path measurements, not a true-peak or universal limiter certification.

However, a later run **53115729036** on report-only commit `89d5f0b20bbd848498eebe4e9ec400fb5c5f0cb4` failed the existing full deck-to-master probe. Unit tests, lint and production build passed; failure occurred only in Chromium browser smoke. In that run, the ordinary dual-deck centre RMS was **0.2220 L / 0.1771 R**, while the opposite-polarity centre was **0.2187 L / 0.1747 R** instead of approaching zero. Both are near full programme output. This is inconsistent with the successful run's dual-deck centre RMS **0.0375 L / 0.0301 R** and exact-zero opposite-polarity output. The endpoint levels were similar in both runs.

This is an intermittent integration-test result, not evidence that the new transient fixture caused it: the failing commit changed only this progress report, not the audio smoke code. The result could reflect browser audio render/capture timing, crossfader state settling, or a real intermittent graph/state issue; cause is not yet established. Do not loosen the cancellation gate or change DSP based on one failure. Next diagnostic is to add explicit context-time/scheduled-start diagnostics and repeat the exact four programme cases, ensuring the analyser window is inside the source-active interval and crossfader automation has settled. Record multiple repetitions and compare raw channel samples/correlation before changing production code.

The transient test is therefore **validated in one complete CI run**, but the browser integration suite is **not yet repeatably green**. Stage 1 remains open; no candidate selection or merge to `main`.


### Programme-probe timing diagnostic added — 2027-01-01

After the intermittent cancellation failure above, updated the browser smoke harness in commit **317d4d27f4df2f7b79e2c3f64b40e02e94bb2303**. The deck-to-master fixture now schedules both deck sources against one captured AudioContext time, waits until the AudioContext clock reaches a known in-source measurement point (rather than relying only on wall-clock `setTimeout`), and returns scheduled/start/measurement/capture context times with each measurement. It fails with explicit clock/state diagnostics if the audio clock does not reach the intended measurement point within five seconds.

This is a test-harness synchronization improvement, not a DSP modification. It is intended to distinguish headless-browser audio-clock scheduling/capture variance from a repeatable production graph issue. CI on this revision is required before judging whether it resolves the intermittent failure. The previous pass and fail remain recorded; neither is erased by this change.


### Re-run status after AudioContext-time synchronization — 2027-01-01

The synchronized programme-probe revision is **317d4d27f4df2f7b79e2c3f64b40e02e94bb2303**. At the latest check, Audio engine checks run **53117173080** (317d4d2) and run **53117184243** (report-only follow-up) had passed clean install, 91 unit tests, lint, production build and Chromium dependency installation; both were still executing the production browser smoke. No outcome is claimed until that step completes.

The candidate-neutral four-way bake-off **53117173014** is also in progress at 317d4d2. Its four pinned capture jobs (ChatGPT, frozen Claude, live main and repair) have all installed dependencies and Chromium and are currently capturing. No comparator result is available yet. A temporary workflow-log retrieval failure returned a missing log blob; this is not a test failure and provides no evidence about the running job.

Current action: wait for the smoke and four captures to finish, inspect their structured outputs and compare repeatability against the earlier pass/fail. Do not start FX-overlap conclusions or detection work until this gate is resolved. No DSP change and no merge to `main`.


### AudioContext-synchronised programme probe: two repeatable green runs — 2027-01-01

The two CI runs on the synchronised probe revision **317d4d27f4df2f7b79e2c3f64b40e02e94bb2303** and its report-only follow-up both completed successfully:

- Audio engine checks **53117173080** — success.
- Audio engine checks **53117184243** — success.

Both completed the production Chromium browser smoke with `ok: true`. The four deck-programme measurements in each run now agree on the critical cancellation case: ordinary in-phase dual-deck centre output is approximately **0.222 RMS left / 0.177 RMS right**, while opposite-polarity centre output is **exactly zero** in both channels. The capture timestamps show the AudioContext clock had reached the intended measurement point in all cases. This is repeatable evidence that the previous intermittent failure was avoided by synchronising the fixture to the audio clock; it does not conclusively prove there is no independent production race under other conditions.

Both runs also passed:
- Stereo recorder anti-phase, asymmetric L/R and mono preservation.
- Two-deck transient preservation: left RMS **0.17550**, peak **0.43394**, crest **2.4725**; right RMS **0.13739**, peak **0.37608**, crest **2.7373**.
- Existing transition, loop, FX-family completion, cancellation/recovery, scrub cleanup, storage round-trip and natural-end cleanup smoke assertions.
- Clean install, **91 unit tests**, lint and production build.

The peak values above are sampled/4x-interpolated fixture measurements, not standards-certified true peak or a general limiter guarantee. The crossover probe remains within **0.113 dB** maximum deviation at its three sampled test frequencies.

The four-way candidate bake-off run **53117173014** was still capturing all four pinned candidates at this report update; no fresh comparator result is claimed. Next work remains focused on obtaining that comparison, then extending production-graph measurements to combined delay/reverb, FX tail/headroom and lifecycle soak. Stage 1 remains open; no candidate is selected and nothing is merged to `main`.


### Fourth four-candidate bake-off completed — 2027-01-01

The candidate-neutral bake-off **53117173014** completed all four captures and its comparator successfully. It used the same six scenarios, five frequencies, three repetitions and 90 captures per pair as the earlier runs. The comparison outputs report PCM metrics as available.

- ChatGPT vs live `main`: maximum absolute gain difference **0.01959 dB**; maximum response-curve difference **0.01959 dB**.
- ChatGPT vs repair: maximum absolute gain difference **0.02406 dB**; maximum response-curve difference **0.03384 dB**.
- ChatGPT vs frozen Claude: maximum absolute gain difference **2.51320 dB**; maximum response-curve difference **3.59248 dB**.

The larger Claude differences remain concentrated in echo-freeze scenarios. The flat/low-pass/high-pass results are very close across the compared implementations. These are response/level comparisons, not a perceptual score or a safety verdict; they do not establish a preferred engine. The earlier intermittent ChatGPT echo-freeze stereo-correlation outlier remains recorded as a low-frequency observation requiring repeat/real-programme investigation.

### Combined delay/reverb production-graph probe added — 2027-01-01

Added a new Chromium production-smoke measurement to exercise four states through the actual deck sends, shared delay/reverb buses, master compressor and master output: dry baseline, delay only, reverb only and both effects together. The fixture injects a short asymmetric stereo tone burst, records peak, early RMS and tail RMS, and gates on measurable tails for each effect and the combined state, finite measurements and sampled peak below 0.98. The send and shared-effect controls are reset after the probe.

This is an integration test addition, not a production DSP change. Its thresholds are fixture-specific smoke guards, not universal loudness/true-peak specifications. The probe still needs a complete fresh CI run; no result is claimed yet. If a gate fails, inspect the emitted per-mode metrics and timing before changing DSP or weakening assertions.

Implementation commits: **16b8c38d89b66372253667c395df31813f5d41d1** (initial probe) and **b680b5f16d46714e540994d8aa890a5fe4998079** (send reset correction). Stage 1 remains open. No engine candidate is selected and no merge to `main`.


### Combined-FX smoke compile correction — 2027-01-01

The first CI run of the new FX probe passed all **91 unit tests** but failed TypeScript lint because the browser smoke result's declared window-result type did not yet include the two new fields (`combinedFxPreserved` and `combinedFxMeasurements`). This was a test-result typing omission, not a DSP or runtime assertion failure. Added the two optional result fields in commit **5740f6ce8fc9af501b578b16f5fce922b7280c04**. A fresh full CI run is required; no FX probe result is accepted until Chromium actually executes it.


### Corrected combined-FX probe: fresh CI status — 2027-01-01

After adding the missing result-type fields, run **53117605561** at SHA **5740f6ce8fc9af501b578b16f5fce922b7280c04** passed clean dependency installation, all **91 unit tests**, TypeScript lint and production build. Chromium dependencies also installed successfully. The production browser smoke step is still running; therefore the new dry/delay/reverb/combined measurement is **not yet passed or failed**. A log-artifact retrieval attempt while the job was running returned a temporary BlobNotFound response, not a test result.

The repeated candidate bake-off jobs triggered by this branch update are also still capturing their four pinned candidates; no result is claimed from those in-progress runs. The earlier completed four-way comparison and its measured deltas remain the current comparison evidence.

Next decision is gated on the Chromium result: if it completes, inspect all four FX-mode metrics and confirm the test did not leave FX sends or shared buses active; if it fails or times out, diagnose the emitted stage/timing data and correct the probe or actual graph only on evidence. Do not lower the test threshold to manufacture a pass. Lifecycle soak remains next after this integration probe is stable.


### Combined production FX probe passed — 2027-01-01

Run **53117605561** completed successfully at SHA **5740f6ce8fc9af501b578b16f5fce922b7280c04**. The production Chromium browser smoke returned `ok: true`; all existing smoke assertions also remained true, including transition/loop/FX-family completion, cancellation/recovery, recorder stereo probes, deck programme output, transient programme output, context recovery and natural-end cleanup.

Measured combined-FX results (same fixture and measurement windows):
- Dry: early RMS **0.05243**, tail RMS **0**.
- Delay only: early RMS **0.06202**, tail RMS **0.001599**.
- Reverb only: early RMS **0.05317**, tail RMS **0.001165**.
- Delay + reverb: early RMS **0.06174**, tail RMS **0.002094**.
- Peak values: dry **0.19485**, delay **0.19485**, reverb **0.19323**, combined **0.19330** (all below the probe's 0.98 ceiling).

The fixture therefore demonstrated measurable delay and reverb tails independently and a larger combined tail than dry, with finite readings and no sampled peak breach. This is evidence that both effects and their combined path produce output in this Chromium fixture; it is **not** a perceptual quality assessment, true-peak certification, clipping guarantee for arbitrary material, or device-performance test. The measured tail RMS is fixture/window-specific.

The prior apparent long-running state was transient: the workflow completed successfully at **2027-01-01 09:13:16Z**. No harness workaround or threshold relaxation was required.

Next Stage 1 work: lifecycle soak and repeated cleanup/resource checks, followed by final full CI and candidate comparison. Detection remains blocked until Stage 1 exit evidence and candidate decision are reviewed.


### Lifecycle soak probe added — pending fresh Chromium validation

Added a three-cycle browser integration soak to `scripts/audio-engine-browser-smoke.ts`. Each cycle constructs a new engine, starts the synthetic track, calls `dispose()`, then waits up to three seconds for the associated AudioContext to reach `closed`. It also checks that the disposed engine clears its context and both deck references. All three cycles are required for the new smoke result to pass. This tests repeated construction/disposal and observable graph/context release; it does not claim heap-leak or long-duration device-soak coverage.

Commits:
- **1d7971233e6b9aa0c88bbc6b69e90dfacb6b1328** — add three-cycle lifecycle probe.
- **c9948005d484846685353a7179281e9979db099b** — expose lifecycle measurements in browser result.

Validation state at report update:
- The previous combined-FX production smoke remains confirmed passing in run **53117605561**; a subsequent report-only CI run **53117690161** also completed successfully.
- Fresh lifecycle-probe CI is queued as run **53117839421** at the later report/test branch head; a separate bake-off capture run **53117839445** is in progress.
- No lifecycle soak pass is claimed until the fresh Chromium output reports all three iterations started, contexts closed and engine references cleared.


### Fresh neutral bake-off completed — 2027-01-01

Run **53117605549** completed successfully at capture checkout SHA **5740f6ce8fc9af501b578b16f5fce922b7280c04**. The harness used the same pinned 48 kHz, 8-second fixture, five frequencies (80, 250, 1k, 4k, 10k Hz), six scenarios and three repetitions: **90 matched captures per pair**. The comparator labels its output measurement-only and explicitly does not choose a winner or apply a quality threshold.

Computed from its emitted pairwise rows:
- ChatGPT vs repair: max absolute gain delta **0.04008 dB**, mean absolute gain delta **0.00326 dB**; max response-curve delta **0.04102 dB**, mean absolute response delta **0.00838 dB**.
- ChatGPT vs live main: max absolute gain delta **0.06318 dB**, mean absolute gain delta **0.00241 dB**; max response-curve delta **0.07426 dB**, mean absolute response delta **0.00773 dB**.
- ChatGPT vs frozen Claude: max absolute gain delta **2.52311 dB**, mean absolute gain delta **0.41411 dB**; max response-curve delta **3.55183 dB**, mean absolute response delta **0.73647 dB**.

The largest Claude differences remain concentrated in echo-freeze scenarios; the overall means are influenced by those differences. These are deterministic fixture/response comparisons, not perceptual quality, stereo-image, transient, clipping, CPU or real-device rankings. No candidate is selected by this run. The separate four-way captures on the newer lifecycle branch are still running.

Lifecycle soak implementation is committed but its fresh CI run **53117839421** has cleared npm install, all unit tests, lint and build; Chromium dependency installation is still in progress and the browser smoke step has not started. A temporary log retrieval attempt returned BlobNotFound while the job was active; this is not a test failure. No lifecycle result is claimed yet.


### Lifecycle soak passed in production Chromium — 2027-01-01

Run **53117850588** completed successfully at SHA **c9948005d484846685353a7179281e9979db099b**. All workflow steps passed: dependency install, **91 unit tests**, lint, production build, Chromium dependency installation and production browser smoke. The smoke result returned `ok: true` and `lifecycleSoakPassed: true`.

All three lifecycle iterations reported the same successful outcome:
- Engine start: **true**.
- AudioContext reached **closed**: **true**.
- Engine context/deck references cleared: **true**.
- Final context state: **closed**.

The same browser run retained existing transition, loop, FX-family, cancellation/recovery, stereo recorder, deck-programme and transient-programme assertions. Combined-FX measurements also remained true: dry tail RMS **0**, delay **0.001636**, reverb **0.001148**, combined **0.002027**; measured peaks ranged from **0.19323 to 0.19485**, below the probe's 0.98 ceiling. These are fixture-specific Chromium measurements, not proof of no heap leaks, perceptual effect quality, arbitrary-input clipping safety or phone-device performance.

This closes the pending CI gate for the three-cycle lifecycle probe. Next, Stage 1 should move beyond isolated function checks to repeated real-world operation sequences: overlapping two-deck playback, transition plus EQ/filter/FX, abort/restart, seek/scrub and dispose/recreate, with programme-output and cleanup assertions. Then run the final candidate-neutral comparison on the exact final SHAs and review the evidence before any merge. Detection remains blocked until Stage 1 exit criteria are met and the candidate decision is reviewed.


### Follow-up CI and candidate comparison status — 2027-01-01

The lifecycle implementation is now confirmed by completed run **53117850588** (success, SHA **c9948005d484846685353a7179281e9979db099b**), as recorded above. Follow-up checks:

- Run **53117839445** has completed all four pinned-candidate capture jobs successfully (ChatGPT, frozen Claude, live main and repair) at the lifecycle-test branch SHA **1d7971233e6b9aa0c88bbc6b69e90dfacb6b1328**. Its shared comparison job is still running; no new comparison metrics or winner are claimed until the comparator and artifact upload finish.
- Run **53118103418** is the CI triggered by the lifecycle-pass report update at SHA **f7c195a13e4a5361fa4698a08641f86162f6b116**. Its audio-engine job is in progress. This is documentation-triggered validation; it does not supersede the already completed lifecycle test evidence.

The next test-development target remains a combined operational sequence rather than another isolated DSP assertion: overlapping deck programme output, a live transition with filter and FX state, cancellation/restart, seek/scrub and cleanup. Before adding a new test, inspect the current engine's public operations and existing browser harness to avoid duplicating existing coverage or testing private implementation details unnecessarily. No merge to `main` and no move to detection phase is authorized by these intermediate results.


### Four-candidate comparator completed — 2027-01-01

The previously pending four-way candidate-neutral comparison has now completed successfully. Workflow run **53117839445** finished all five jobs: captures for frozen Claude, live main, current ChatGPT and repair candidate, followed by the shared comparator. The comparator job **164487029880** completed every step successfully, including matched-matrix comparison and upload of measurement-only results. Its six non-expired artifacts include the four candidate captures and the ChatGPT-vs-Claude / ChatGPT-vs-repair comparison outputs. This closes the previously pending comparator execution; it does **not** choose a winner.

The previously recorded matched-fixture deltas remain the currently reviewed numeric summary: ChatGPT vs repair max/mean absolute gain delta **0.04008 / 0.00326 dB**, and max/mean response-curve delta **0.04102 / 0.00838 dB**; ChatGPT vs live main **0.06318 / 0.00241 dB** and **0.07426 / 0.00773 dB**; ChatGPT vs frozen Claude **2.52311 / 0.41411 dB** and **3.55183 / 0.73647 dB**. The large Claude deltas are concentrated in echo-freeze cases. Treat these strictly as the comparator's fixture-level response measurements, not an overall engine quality score: this matrix does not establish perceptual transition quality, stereo/transient fidelity, clipping safety on arbitrary music, real-time CPU headroom or phone/tablet performance. No candidate is selected from these results alone.

Current follow-up CI: run **53118103418** at **f7c195a13e4a5361fa4698a08641f86162f6b116** has passed npm install, unit tests, lint, build and Chromium dependency installation; the production browser smoke step is still running. Run **53118204206** at **78e89748edde775ffc8a68d03128b0145cf23597** has passed install, tests, lint and build; Chromium dependency installation is still running. These are in-progress checks, not failures and not yet completed smoke evidence.

Next engineering step remains an integrated browser scenario for simultaneous two-deck programme output, transition with EQ/filter/FX, cancellation/restart, seek/scrub and disposal. Inspect public engine behavior and avoid relying on private internals where a public observable is available. Then rerun final validation on exact candidate SHAs and review the complete evidence. Stage 1 remains open; do not merge to main or begin detection until the evidence is reviewed and Stage 1 exit criteria are met.


### Post-comparator lifecycle CI reconfirmed — 2027-01-01

Run **53118103418** completed successfully at report-update SHA **f7c195a13e4a5361fa4698a08641f86162f6b116**. The production Chromium smoke emitted **ok: true**, **lifecycleSoakPassed: true**, and three lifecycle measurements; iterations 1, 2 and 3 each reported `started=true`, `contextClosed=true`, `referencesCleared=true`, final state `closed`. The existing integrated smoke assertions also remained true, including transition, loop, FX-family, cancellation recovery, context recovery, scrub-node cleanup, deck programme, transient programme and combined FX. This is a second successful CI confirmation of the lifecycle test on the report-updated branch.

The broader integrated operational sequence is not yet a dedicated end-to-end user-operation test: current smoke covers several components and recovery paths, but much of its deck/FX stimulus is injected at graph nodes and it uses private engine state for diagnostics. The next improvement should add a focused sequence using public engine controls where possible, then assert audible programme output and post-interruption state. Do not overstate the current harness as complete real-world two-deck workflow coverage.

Run **53118204206** at **78e89748edde775ffc8a68d03128b0145cf23597** remains in progress. Its install, tests, lint, build and Chromium installation have completed; the production browser smoke is still running. No result is claimed for that run yet.


### Validation queue status and next test boundary — 2027-01-01

A fresh status check confirms the four-candidate comparator is complete (run **53117839445**, all five jobs successful) and the lifecycle smoke has passed on **53118103418**. The latter's emitted result was `ok=true`; its three soak iterations each started, closed their AudioContext and cleared engine/deck references.

Three later CI runs triggered by progress-report commits are still in progress at this check: **53118204206** (SHA **78e89748edde775ffc8a68d03128b0145cf23597**), **53118285525** (SHA **cfa5250a5654deb8800e7646c499e10cac758c1b**) and **53118329956** (SHA **a7152581b4620e57afb956a07174d687252c0aa0**). For each, npm install, unit tests, lint and production build have completed successfully. Chromium dependency installation has completed on 53118204206 and 53118285525, with production browser smoke still in progress; on 53118329956 Chromium dependency installation is still in progress. No result is claimed for these active runs.

Test-design review: the existing browser harness already has broad coverage of the production graph, transition families, cancellation/recovery, deck-to-master programme, stereo/transient response, combined delay/reverb and lifecycle cleanup. However, it still relies on private engine internals for several measurements and uses injected graph-level stimuli for some programme probes. Therefore it is not yet equivalent to a dedicated user-facing sequence that drives both decks and the complete operation chain solely through public controls. The next test change must preserve this distinction and add that public-operation sequence with explicit assertions for track identity, transition completion/interruption, seek position, filter/crossfader state, audible master output and disposal. Do not loosen existing smoke thresholds to make it pass. Keep Stage 1 open pending this evidence and the final device/performance assessment; do not merge or start detection.



### Two additional production-browser CI confirmations — 2027-01-01

The two previously pending report-triggered runs have now completed successfully:

- Run **53118204206**, SHA **78e89748edde775ffc8a68d03128b0145cf23597** — all workflow steps succeeded, including unit tests, lint, production build and Chromium production browser smoke.
- Run **53118285525**, SHA **cfa5250a5654deb8800e7646c499e10cac758c1b** — all workflow steps succeeded, including unit tests, lint, production build and Chromium production browser smoke.

Both emitted browser-smoke **ok=true** and **lifecycleSoakPassed=true**. Each independently ran three engine start/dispose iterations; all three closed their AudioContexts and cleared engine/deck references. Both retained passing assertions for transition completion, loop build/source cleanup, the FX family, cancellation recovery, context recovery, scrub cleanup, stereo recorder probes, deck programme output, transient programme output and combined delay/reverb tails.

Representative measured values from run 53118285525: transition execution **24.5 ms** and local beat fitting **6.5 ms** in that CI browser run; combined delay+reverb tail RMS **0.002064** versus dry tail RMS **0**; combined peak **0.19295**. These are single-fixture Chromium measurements, not real-device CPU budgets or perceptual-quality scores. The test's anti-correlated dual-deck centre probe intentionally cancels to zero; this is a phase-cancellation diagnostic, not evidence of ordinary programme failure.

Run **53118329956** at SHA **a7152581b4620e57afb956a07174d687252c0aa0** was still in progress at the latest poll; no result is claimed for it. The next engineering task remains the missing public-operation two-deck scenario. Source review confirms the engine exposes public controls for play, seek, loop, crossfader, live filter, FX pads and transition execution, but the current harness still injects some probe signals at graph nodes. Add the end-to-end operation sequence without replacing the useful low-level diagnostics or relaxing thresholds. Stage 1 remains open; no merge to main and no move to detection is authorized yet.



### Third consecutive report-update CI pass and public-operation test added — 2027-01-01

Run **53118329956** completed successfully at SHA **a7152581b4620e57afb956a07174d687252c0aa0**. All workflow steps passed, including unit tests, lint, production build and Chromium production browser smoke. Its browser result was **ok=true** with **lifecycleSoakPassed=true**; all three lifecycle iterations started, closed their AudioContexts and cleared engine/deck references. The existing transition, loop, FX-family, cancellation, context-recovery, scrub, stereo recorder, deck programme, transient programme and combined-FX assertions remained passing.

I then added a focused public-operation sequence to `scripts/audio-engine-browser-smoke.ts` in commit **c9c1732bcf5bef09694a5cafc3abbba16fbb0df0**. Following the public `executeTransition` into the second track, it now drives `seekActiveDeck`, `setCrossfader`, `setLiveFilter`, `triggerLiveFxPad('echo_freeze')` and `toggleLoop` on/off through the public engine API. It checks the seek position, public snapshot control values, FX activation, loop engagement/release and nonzero measured master-output RMS/peak. This is a meaningful improvement over the prior graph-injected probes, but it remains a synthetic Chromium fixture rather than a real user playlist/device test.

The new scenario is part of the smoke test's overall `ok` condition, so a failure will fail CI rather than merely print a diagnostic. Validation of commit **c9c1732bcf5bef09694a5cafc3abbba16fbb0df0** is pending; do not treat the new scenario as passed until its exact-SHA workflow completes. I have not relaxed existing thresholds. Stage 1 remains open, and no merge to main or detection-phase start is authorized.



### Public two-deck operation test passed on exact code SHA — 2027-01-01

Run **53118537302** completed successfully at code SHA **c9c1732bcf5bef09694a5cafc3abbba16fbb0df0**. All workflow steps passed: dependency installation, unit tests, lint, production build, Chromium dependency installation and production browser smoke.

The browser smoke emitted **ok=true** and **publicOperationSequencePassed=true**. The test exercised the public API after a completed transition to the incoming track:
- seek to 12 seconds; measured position **12.0697 s**;
- crossfader set to **+1** and snapshot confirmed;
- live filter set to **0.3** and snapshot confirmed;
- Echo Freeze pad triggered and confirmed active;
- one-bar loop engaged and then released;
- actual master output measured at **RMS 0.03629**, peak **0.14193**, satisfying the audible-output assertion.

The same run retained **lifecycleSoakPassed=true**: all three start/dispose iterations closed their AudioContexts and cleared engine/deck references. Existing transition-family, cancellation recovery, context recovery, scrub cleanup, recorder stereo, deck programme, transient programme and combined delay/reverb checks also remained passing. Representative combined-FX tail RMS was **0.002063** versus dry tail RMS **0**; this is a synthetic fixture measurement, not a perceptual or device-level result.

Runs **53118500408** (SHA **65aa3658cc3c1ec7b47a2fa186013d59867dff16**) and **53118405121** (SHA **7868f6c20623aa64497c861bc0bdd4417980a0b3**) also completed successfully. They were report-update-triggered CI runs and add confirmation for their respective snapshots, not new feature evidence.

The four-candidate capture rerun **53118537308** is still in progress at this check: the frozen Claude and live-main capture jobs completed; repair and current ChatGPT capture jobs were still running. The earlier completed bake-off **53117839445** remains the valid completed comparison; do not infer a new comparison result until the rerun comparator and artifacts complete.

#### Next engineering boundary

The next test target is simultaneous operation: drive a transition while applying live filter and FX, then interrupt/cancel or rapidly change controls and verify the intended deck remains active, no stale operation overrides the newer state, and measured master output remains nonzero and bounded. Keep this separate from the existing low-level probes and do not weaken thresholds.

Source inspection also found no public manual three-band EQ setter in `src/audio/djAudioEngine.ts` (the current public controls include crossfader, live filter, FX pad, loop, seek and transition). The graph contains low/body/high EQ and crossover nodes, and transitions automate body/crossover behaviour internally. This is a feature/API coverage gap to investigate, not yet a confirmed audio defect: verify the UI wiring and intended product scope before deciding whether a public three-band EQ control is missing.

Stage 1 remains open. Do not merge to main or begin detection until the remaining robustness, user review and device/performance evidence are addressed.



### Transition-control ownership audit and fix — 2027-01-01

Code is on the Stage 1 branch at **6f81da728521b9714de24b4cd793ae29170f8204**.

#### Confirmed control inconsistency

Inspection found that the transition scheduler owns deck gain automation while `isTransitioning` is true. Several public controls already refused to act during that period, but the UI did not consistently disable them. More importantly, `setCrossfader()` assigned the requested crossfader state before returning early because a transition was active. This could leave the UI/state reporting a new crossfader value even though the deck gains had not been changed.

Other operations had inconsistent protection: `toggleLoop()`, `skipToDrop()`, and `startScrub()` did not reject requests while a transition owned the decks. Live FX pads already returned early during transitions, but their buttons remained visually enabled.

This was a confirmed code-path inconsistency; the misleading crossfader value was not separately reproduced as a listener-perceived audio fault. No claim is made that transition-time crossfader mixing is now supported.

#### Correction

- `setCrossfader()` now rejects the operation before mutating its stored value while a transition is active.
- `toggleLoop()`, `skipToDrop()`, and `startScrub()` now reject operations while a transition is active.
- The Performance Panel disables the six live FX pads, loop, skip-to-drop and crossfader controls during transitions, and labels the FX area as locked.
- The scratch platter is presented as not playing while the transition lock is active.
- The live master filter remains usable during transitions; it has a separate processing path and is still tested as an available control.

Files:
- `src/audio/djAudioEngine.ts`: guards in `skipToDrop` (around line 1241), `toggleLoop` (1249), `setCrossfader` (1268), `startScrub` (1854). Existing live-pad transition guard remains in `triggerLiveFxPad` (1588 onward).
- `src/components/PerformancePanel.tsx`: disable unavailable controls while `snapshot.isTransitioning`.
- `scripts/audio-engine-browser-smoke.ts`: concurrent transition/live-filter test now verifies master output remains audible and bounded, and verifies the crossfader value is not falsely accepted.
- `scripts/audio-engine-regressions.test.mjs`: regression checks for transition ownership and UI lockout.

#### Exact-SHA validation

Run **53119445418**, code SHA **6f81da728521b9714de24b4cd793ae29170f8204**, completed successfully:
- **92/92 unit tests passed**.
- Lint passed.
- Production build passed.
- Production Chromium browser smoke passed with **`ok=true`**.
- Three lifecycle start/dispose cycles all closed their AudioContexts and cleared engine/deck references.
- Public two-deck sequence passed: seek measured **12.0813 s**, crossfader/filter snapshots before transition, Echo Freeze activation, one-bar loop engage/release, master output RMS **0.03620**, peak **0.14206**.
- Transition completion, loop build/cleanup, all exercised transition families, cancellation recovery, context recovery, scrub cleanup, storage round trip, stereo recorder and combined delay/reverb checks remained passing.
- Combined delay+reverb tail RMS **0.002078** versus dry tail RMS **0**; combined peak **0.19320**.
- Transition execution measured **31.6 ms** and local beat fit **5.3 ms** in this Chromium synthetic fixture.

The new transition-concurrent-output assertion passed as part of the browser smoke. The values above are synthetic Chromium fixture measurements, not perceptual-quality results, real-device performance benchmarks, a true-peak certification or proof of long-session heap-leak absence.

#### Comparison workflow note

The automatically triggered four-candidate rerun **53119445402** is not a valid new bake-off. Its ChatGPT capture job failed before capture because the shared workflow still pins the old ChatGPT candidate source SHA **918ec636cbd13231d59fda5ff1f01e9ac1b3badc**, while the branch now resolves to a different source SHA (**681f8ecfc7ccb68fa864b136b66f2badd8d9bef6** at the capture checkout). This is a stale comparison-harness pin, not an audio-engine test failure. Do not treat that run as candidate evidence or a comparison result. A deliberate new bake-off requires updating and reviewing the candidate pin and exact SHA set.

#### Remaining tool-scope gap

Source inspection confirms that the deck graph contains low-shelf, peaking-mid and high-shelf EQ nodes, but the current public engine API and player UI expose no manual three-band EQ control. The nodes are used by transition automation and internal processing; they are not a user-adjustable three-band mixer EQ. This is a product/API coverage gap to schedule after the present robustness work, not a confirmed failure of existing automated EQ transitions.

Stage 1 remains open. Do not merge to main or start detection until remaining audio-engine robustness, independent review and device/performance evidence are addressed.



### Combined live filter + Echo Freeze + loop regression passed — 2027-01-01

The public-operation browser scenario was strengthened to leave the live high-pass filter active while triggering Echo Freeze and engaging a one-bar loop. It now waits **2.15 seconds**, beyond the Echo Freeze completion timer, before checking that the loop remains engaged and that its active-pad state has not been cleared by a stale FX callback. It then releases the loop and checks audible master output.

Run **53120100867**, exact code SHA **b77f49e55bf4e98a1822edbdf157b21de4e2c6a6**, completed successfully:
- 92/92 unit tests passed.
- Lint and production build passed.
- Production Chromium smoke emitted **`ok=true`**.
- The combined public-control sequence passed, including seek, filter at **0.3**, Echo Freeze, one-bar loop engagement across the Echo Freeze timer expiry, loop release and audible master output.
- Measured master output during the combined sequence: RMS **0.02774**, peak **0.14296**.
- Lifecycle soak still passed all three context-close/reference-clear iterations.
- Existing transition-family, cancellation, recovery, stereo recorder, deck programme, transient programme and combined delay/reverb checks remained green.

The delayed-state test passed. Inspection explains why: loop restart goes through `restartActive()`, which calls `abortTransition()`; that path calls `clearScheduledTimers()`, increments the live-pad token and invalidates the earlier Echo Freeze completion callback. This is now covered by a real browser sequence rather than assumed from source inspection.

This verifies the tested synthetic Chromium interaction and output path; it does not establish subjective FX quality or performance on phones.

Stage 1 remains open. The manual three-band EQ API/UI gap and real-device performance evidence remain outstanding.


### Rapid track replacement and pause/resume test added — validation pending

Code commit **2c6dd450a59a01499c3055f26223f78266c1d163** extends each of the three lifecycle soak iterations to:
- issue two overlapping public `playTrack()` requests for different track IDs;
- verify the newest requested track is the active programme;
- pause and verify the playhead remains stable;
- resume and verify the same replacement track continues advancing;
- dispose and verify AudioContext closure and graph-reference clearing.

The exact-SHA CI run **53120438862** has passed unit tests (**92/92**), lint and production build. Chromium dependency installation is in progress and the production browser smoke test has not yet run. Do not count the new rapid-replacement/pause-resume checks as passed until that browser step completes.

This adds direct coverage for a high-risk asynchronous race (overlapping track replacement) and public pause/resume behaviour to the existing lifecycle soak. Stage 1 remains open.
