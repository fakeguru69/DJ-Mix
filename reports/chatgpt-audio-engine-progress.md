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

- **Rendered crossover response:** fixed parallel LP/HP topology exists, but phase, summed magnitude and handoff transient have not yet been rendered or measured.
- **Gain staging / true peak:** the master DynamicsCompressorNode is not a true-peak limiter. No production mix corpus has yet been rendered to quantify peak overshoot, clipping or loudness jumps.
- **Loop boundary quality:** loop-roll/loop-bridge now use audio-clock source handoffs and the source position model accounts for clipped loops, but no waveform discontinuity/click measurement or listening validation exists.
- **FX ownership/headroom:** backspin and scratch/slip-roll gain paths have been corrected; noise riser, reverse swell, snare roll and sub-boom remain master-FX sources by design. Their combined headroom and tail behavior still need rendered measurement.
- **EQ path:** the low shelf is explicitly reset to 0 dB and remains a dormant/unity stage in the inspected engine; no separate active low-shelf control was found.
- **Browser stress:** source-level guards cover disposal, context recovery and cancellation, but real-browser stress and mobile performance are still unverified.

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

- Loop-roll and loop-bridge still toggle `AudioBufferSourceNode.loop` and adjust `loopEnd` using wall-clock timers. Those properties are not AudioParams. Replacing this safely requires a scheduled source handoff at a verified loop boundary; do not claim these audible boundaries are sample-accurate yet.
- The parallel sweep repair has source-level coverage only; the filter-sum response, handoff transient and stereo phase still require actual rendering.
- The slip-roll dry duck is a level mitigation, not a true phase-continuous slip-roll implementation.
- Noise FX are repeatable now, but their direct-to-master routing, headroom and tails still need rendered measurement.

## Backspin routing re-audit correction (2027-01-01, continued)

A stricter method-scoped review found that the earlier backspin change had added a `deckGain` parameter and updated the call site, but the method body still connected its output to `liveFilter`. The earlier broad source test could pass by matching an unrelated occurrence and therefore did not prove this route. Corrected the actual backspin connection to `deckGain` and rewrote the regression to inspect only the `fireBackspinBuffer` method, explicitly rejecting a direct master connection. This is a test-quality correction as well as a routing correction; earlier notes claiming the backspin route was already fixed should be read as premature.

## CI evidence and corrective actions (2027-01-01, continued)

GitHub Actions run `53074839165` executed at commit `d6f1f06507d6b2db9fdf577b6ccecffe4649df20`. `npm ci` completed successfully, but `npm test` failed: 8 passed, 2 failed. The failures were useful:
1. The backspin method-scoped assertion exposed that the source still connected backspin to the master filter rather than its new deck-gain parameter. Fixed in `5ea4e5182dec263b87c0cbbd4248636451fd73f8`, and narrowed the test to inspect only that method in `6f31bcf3aa1ae788e98ea5773ccff4bcc3d3ca90`.
2. The procedural-noise test searched for a method boundary that appears earlier in the file than the riser method. Fixed the test boundary in `ea1f694f18042a339b719ba2afd8cc189027890f`.

Because the run checked out the earlier `d6f1f065` commit, it did not include those corrections or the subsequent filter-sweep work. The run therefore provides no passing evidence for the current branch head. Lint and build were skipped after the test failure. The current head still needs a fresh full CI run.

## Audio-clock loop handoffs (2027-01-01, continued)

- Added a per-deck source gain stage before the main and bass crossover branches. Ordinary deck playback now passes through this stage; it can be faded independently of the deck fader.
- Replaced the `loop_roll` and `loop_bridge` wall-clock toggles of `AudioBufferSourceNode.loop` / `loopEnd` with pre-scheduled loop sources created through the existing audio-clock `loopPlay` helper.
- At the scheduled transition boundary, the original deck source is faded through its source gain and stopped; the loop source feeds both full-band and bass crossover branches. Loop-roll tightening uses a second source only at a whole-loop boundary to avoid deliberately starting the shorter loop halfway through the previous loop cycle.
- Loop sources now disconnect and remove themselves from the tracking array on `ended`, avoiding indefinite retention of completed sources.

**Caveat:** this is an audio-clock source handoff, not yet a verified click-free handoff. The source switches to the chosen drum-safe loop point; actual rendered boundary discontinuity and phase must still be measured. The global loop source list also needs stress/cancellation tests. The source-level test suite now guards these handoffs and cleanup.

- Follow-up edge-case review: when a one-bar loop-roll had no tightening phase, the first scheduled loop source would have stopped at the hit while the fade continued for another beat. Changed its stop time to the release point when the second phase is omitted, and added a regression assertion for that case.

## Loop-handoff CI follow-up

A later Actions run at `64f9183` installed dependencies successfully and executed 14 source-level tests: 12 passed, 2 failed because two assertions did not match the implementation's actual grouped filter-reset loop and the `nodes.sourceGain` property path. These were test selector defects, not runtime failures. Corrected the loop-roll release edge case and the assertions in commits `3e4ba5d`, `a2bbcbdd`, `8b07ecc`, and `3818f7e`. A fresh CI run for the corrected head is still required; no green result is claimed.

- **Cancellation safety follow-up:** review found that stopping the original source 25 ms after a loop handoff was scheduled would make an interrupted transition unrecoverable: abort could stop the loop but could not restart the already-stopped source. The handoff now leaves the original source running silently behind the loop, and `abortTransition()` cancels the source-gain automation and restores the active source gain. Normal completion still stops the outgoing deck through the existing transition cleanup. Added guards for cancellation restoration and absence of premature source stops.

## First complete CI pass

GitHub Actions run `53075195655` at `3818f7e` passed `npm ci`, `npm test`, `npm run lint`, and `npm run build`. Run `53075205691` at `569a70d` also passed all four steps. This verifies the source and test state through those commits. The subsequent cancellation-safe loop handoff and its tests are newer; their own runs are in progress/queued and must pass before treating the current branch as green.

## Live chopper timing repair (2027-01-01, continued)

- Replaced the chopper pad's `setInterval` loop and wall-clock gain updates with 1/16-note AudioParam events scheduled on the AudioContext clock.
- The pad schedules a bounded 64-bar gate pattern with short ramps between open and 4%-level closed states, then restores the deck level. Manual off, another pad taking ownership, and transition cancellation all cancel the scheduled gain events and restore the deck gain.
- UI state cleanup still uses a wall-clock timeout, but the audible gate pattern is fully scheduled ahead of time and does not depend on that timeout.
- Added regression guards for audio-clock scheduling and cancellation ownership.

This is still a finite scheduled pattern rather than a continuously running AudioWorklet gate. It avoids interval jitter and keeps scheduling bounded; rendered gate transient and mobile performance checks remain part of the outstanding DSP validation.

## Latest CI pass after loop cancellation and chopper changes

GitHub Actions run `53075407535` at commit `12af9cf675145f5b69e5064a6a3e6374d4e8bb5d` passed:
- `npm ci` — success (0 reported vulnerabilities).
- `npm test` — **18/18 passed**.
- `npm run lint` — success.
- `npm run build` — success.

This run includes the scheduled filter topology, scheduled loop sources, loop cancellation restoration, live chopper scheduling and their source-level regression tests. It does not replace rendered DSP/listening validation; it only establishes clean install, static regression, type-check and build success at that commit.

## Playback-rate position tracking (2027-01-01, continued)

- Audit found that the live `vinyl_brake_hold` pad changed `AudioBufferSourceNode.playbackRate` exponentially but left the deck position model at a constant rate. That could make the playhead, remaining-time estimate and automatic transition timing drift during the effect.
- Added explicit exponential/linear rate-segment support to `playedSeconds()` and `rateAt()`, including the analytic integral for exponential ramps.
- The live vinyl brake now records both speed phases (1→0.08 and 0.08→1), rebases the deck position after the effect, and resets rate-segment state on deck restart/reset.
- Starting a transition while a manual brake is active rebases the playhead and cancels the old manual rate curve. The transition's own dub/vinyl brake now records its exponential speed segment as well.
- Added source-level regression checks for rate integration, manual brake segment metadata and transition rebase.

The new rate model is source-tested but still needs rendered/browser timing validation, especially when a user interrupts a brake effect or starts a transition mid-ramp.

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

## Critical crossover root cause found and corrected (2027-01-01)

The latest branch source had regressed the Butterworth constant to `20 * Math.log10(Math.SQRT1_2)` and its test explicitly asserted that incorrect interpretation. This contradicted the Web Audio API: `BiquadFilterNode.Q` is a dimensionless linear quality factor, not a decibel value. The negative value is not a valid Butterworth Q and explains why the browser smoke showed each filter's response near unity at the nominal cutoff, rather than the expected approximately -3 dB per second-order section. Restored `FLAT_Q = Math.SQRT1_2` and replaced the test so it rejects the decibel mapping. This is a source-level correction; the new Chromium run must confirm the measured summed response and crossover behavior before the issue is considered closed.

## Correction to the Q investigation (2027-01-01)

The preceding note incorrectly described `BiquadFilterNode.Q` as universally dimensionless and treated the negative Q as a defect. That is not what the Web Audio specification says: **for `lowpass` and `highpass` filters, Q is interpreted in dB**; for `bandpass`, `notch`, `allpass`, and `peaking`, it is a linear bandwidth/quality parameter. The engine's `FLAT_Q = 20 * Math.log10(Math.SQRT1_2)` is therefore correct for the lowpass/highpass nodes it is assigned to. The earlier positive-Q commit and test assertion were erroneous and have now been reverted. W3C Web Audio API 1.1 §1.13.2 and MDN's Q property documentation are the references used for this correction. The successful Chromium run at `4ccd6f7` measured all four crossover filters at 0.7071 magnitude at cutoff and a summed maximum deviation of 0.112 dB with the negative dB Q setting. The current branch needs a fresh CI run after restoring the specified value.
