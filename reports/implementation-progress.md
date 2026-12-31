# DJ-Mix staged repair — implementation progress

Last updated: 2026-12-31

## Current Git state

- Base: `main`
- Working branch: `fix/audio-engine-stage-1-crossover`
- Pull request: [#2 — Audio engine repairs](https://github.com/fakeguru69/DJ-Mix/pull/2)
- Branch remains ahead of `main`; `main` is unchanged. See the latest branch comparison for the live commit count.
- All work below is committed to the repair branch. `main` has not been modified.
- PR remains a draft and must not be merged until executable and audio validation is complete.

## Completed source changes (not yet fully validated)

### Stage 1 — crossover Q correction
- The first Stage 1 edit incorrectly used the linear value `Math.SQRT1_2` directly. This was corrected in Stage 9 after checking the Web Audio specification: for `lowpass` and `highpass`, `BiquadFilterNode.Q` is interpreted in dB, so the Butterworth value is `20 * Math.log10(Math.SQRT1_2)` (approximately -3.0103 dB).
- The corrected production LR4 graph and stereo low branch now live in `src/audio/crossover.ts`; see Stage 9 for rendered evidence and remaining device/real-music limits.

### Stage 2 — auxiliary source routing
- Changed the transition loop-source helper to route the loop source into both the deck body path and bass low-pass path.
- Routed `drop_tease` into both paths.
- Required validation still outstanding: render the affected loop techniques and drop tease; verify bass balance, no double-routing, clicks or phase problems.

### Stage 3 — echo automation ownership
- Generic transition setup no longer seeds the feedback AudioParam with 0.2 for `echo_out`.
- The `echo_out` branch cancels prior feedback automation and owns its feedback envelope.
- Required validation still outstanding: render echo tails, measure peak/RMS decay and feedback stability, verify no residual effect leaks into the next transition.

### Stage 4 — backspin gain staging
- Passed the outgoing deck's level compensation into the backspin buffer renderer.
- Scaled both the backspin gain and its release endpoint by that compensation because the effect routes directly to the live output.
- Required validation still outstanding: rendered level comparison at several outgoing gain trims; check peak, loudness and tail behaviour.

## Source issues inspected but not yet repaired

1. **Filter sweep scheduling:** the local `sweep()` helper changes `BiquadFilterNode.type` immediately, even when the requested sweep starts in the future. Filter type is not an AudioParam and cannot be scheduled with `setValueAtTime`. It also schedules the starting frequency at `ctxNow`, potentially changing the filter before the intended start. This needs a topology-level solution (e.g. parallel fixed-type filter paths with audio-clock gain crossfades) rather than a wall-clock timeout.
2. **Slip-roll pad:** current implementation mutes the dry deck during the roll and restores it at the end of the two-beat roll. Confirm with rendered peak and click tests before changing it; source inspection alone does not establish whether the layered roll is clean.
3. **Wall-clock timers:** remaining `window.setTimeout` / `setInterval` calls are used for UI state, prewarming, and some performance-pad status/timing. Separate UI-only timers from audio-critical scheduling. Any audio event must be scheduled against `AudioContext.currentTime`, not a browser timer.
4. **Stereo bass path:** source currently explicitly sums the low-frequency path to mono before duplicating it to stereo. Opposite-polarity and partially correlated bass can cancel. Needs controlled stereo tests and an intentional design decision; do not change blindly.
5. **Build/test automation:** package scripts expose build and lint, but no dedicated test script was found in the inspected package manifest. Add deterministic audio graph/regression tests and a rendered OfflineAudioContext suite.


## Stage 5 investigation — filter sweep architecture (2026-12-31)

### Confirmed call-site scope
The transition-local `sweep()` helper is called for five transitions:
- `fakeout_drop`: high-pass sweep, scheduled to begin before the blackout.
- `filter_blend`: high-pass sweep beginning at the handover midpoint.
- `space_drop`: high-pass sweep from transition start.
- `dub_brake` / `vinyl_brake`: low-pass sweep from transition start.
- The remaining high-pass call is in the filter-blend/exit path.

The helper currently assigns `deck.nodes.filter.type` immediately, then schedules frequency at `ctxNow` and `t0`. Web Audio does not expose filter `type` as an AudioParam, so assigning it cannot be scheduled for a future audio-clock time. The existing deck graph uses one serial filter node for the combined body and bass signal and feeds both the master path and post-filter FX sends from it.

### Safe implementation design — not yet coded
Avoid trying to defer `BiquadFilterNode.type` with a JavaScript timer. Instead, preserve a stable graph with parallel filter branches:
1. Keep the current all-pass path as the neutral/default path.
2. Add dedicated high-pass and low-pass biquad nodes, with their types fixed once during graph construction.
3. Feed the same pre-filter deck mix into all three branches.
4. Give each branch an explicit gain stage and sum those branches before the existing deck output gain and FX sends.
5. For a sweep, schedule the target filter's frequency and Q on the AudioContext clock; schedule the branch-gain crossfade at `t0` and completion at `t1`.
6. At transition reset/abort, cancel branch gain and frequency automation and restore the neutral all-pass branch at the current audio time.
7. Ensure post-filter delay/reverb sends receive the same summed signal as the audible deck path; avoid accidentally duplicating sends or changing their gain structure.

### Required regression tests before calling Stage 5 complete
- Future-start test: output before `t0` must match neutral baseline within tolerance.
- Start/end timing: branch crossfade begins at `t0` and reaches target by `t1` within one render quantum.
- Both sweep directions and filter types: high-pass rise, low-pass fall, cancellation and overlapping/replaced sweeps.
- FX routing: delay/reverb send receives one correctly summed signal, not parallel duplicates.
- Transition reset: a subsequent ordinary transition starts with a neutral filter and no stale automation.
- Peak and RMS: no material gain jump during crossfade; check stereo render.

### Implementation decision
No source change was made in this investigation. The filter node is embedded in the deck graph and is also reset elsewhere; a safe parallel-path change must update the node type, construction, routing, reset and disposal paths together. A one-line helper edit would only hide the scheduling defect or introduce an audible discontinuity. Keep Stage 5 open until the graph-level change and rendered tests are implemented.


## Stage 5 — parallel filter paths implemented (2026-12-31)

### Source change committed
Commit: `a96a5b2d5fd4748acac7b0f8e9c5d4e0956c6650`

In `src/audio/djAudioEngine.ts`:
- Replaced the single mutable-type transition filter with three fixed-type paths: all-pass (neutral), high-pass and low-pass.
- Added explicit branch gain stages and a summing gain node. The combined signal still feeds the deck gain and the existing post-filter delay/reverb sends, so the sends receive one summed signal rather than separate duplicated branches.
- Rewrote the transition `sweep()` helper to schedule the selected filter cutoff and a neutral-to-filtered branch crossfade using AudioContext time. It no longer changes `BiquadFilterNode.type` at runtime or sets the cutoff at `ctxNow` before a future `t0`.
- Updated both the standard deck reset and the transition handover reset to cancel branch automation and restore the all-pass path.

### Static checks performed
- The source transformation asserted each expected old code fragment occurred exactly once before replacement.
- A static scan confirmed no remaining `nodes.filter.type`, `nodes.filter.frequency` or `nodes.filter.Q` references.
- Confirmed the high-pass and low-pass branches are connected to the summed filter output and that existing delay/reverb sends remain connected to that output.

### Validation still required — Stage 5 is not closed
- Run TypeScript lint/build in the actual project environment.
- Render future-start tests: audio before `t0` should remain neutral; transition should begin at the scheduled audio time.
- Measure high-pass/low-pass sweep response, phase, gain continuity, peak and RMS through the crossfade.
- Test transition cancellation, repeated sweeps, and a following normal transition for stale automation.
- Confirm delay/reverb tails are unchanged and not doubled.
- Benchmark CPU on representative mobile hardware. The new graph adds parallel biquad processing; the cost must be measured rather than assumed negligible.

The branch change is committed, but it is not yet proven perceptually or by rendered regression tests.


## Stage 6 — stereo bass and polarity audit (2026-12-31)

### Initial finding (superseded by Stage 9)
The original branch explicitly folded the low-frequency path to mono before duplicating it to stereo. The audit correctly identified that opposite-polarity low-frequency material could cancel in that fold. Stage 9 removed this internal mono fold and replaced it with a stereo-preserving production crossover.

### Current policy boundary
The production crossover now preserves left and right low-frequency channels independently. This avoids destructive cancellation inside the deck graph, but it does not guarantee that every downstream mono playback system will preserve anti-phase bass. Mono compatibility remains a separate output/product policy and must be tested at the master/output stage and on real playback systems.

## Overall implementation plan

| Priority | Workstream | Status | Exit evidence |
|---|---|---|---|
| P0 | Crossover Q correction | Corrected Q and LR4 source committed; synthetic Chromium render passed | Branch and summed response at 12 frequencies; mobile/browser-engine validation pending |
| P0 | Loop/drop-tease routing | Audio-clocked handoff and 12 ms seam crossfade; synthetic helper/seam renders passed | Real-music loop points, full deck transition, FX sends and cancellation tests pending |
| P0 | Echo feedback ownership | Source committed; validation pending | Echo tail peak/RMS and decay report |
| P0 | Backspin gain staging | Source committed; validation pending | Rendered gain-trim matrix |
| P0 | Transition clocking and completion | Post-transition rate glide scheduled on AudioContext time; suspended-context state guard added | Rendered rate glide; background/suspend/resume integration still pending |
| P0 | Filter sweep scheduling | Shared scheduler source and synthetic Chromium render passed | Future-start, LP/HP response and reset passed; full deck/FX and mobile CPU tests pending |
| P0 | Stereo bass/polarity | Stereo-preserving low branch; synthetic anti-phase render passed | Partial-phase, one-sided, real-music, mono-output and device tests pending |
| P0 | Loudness/true peak | Not started | BS.1770 loudness and oversampled true-peak checks |
| P1 | Key-lock readiness/cache correctness | Cache identity repair and bounded retry-after-failure policy; identity/cooldown assertions passed | Actual worker rejection/retry, async readiness, time-stretch quality, memory and device tests pending |
| P1 | Effect automation and playhead accuracy | Trans Chopper now oscillator/AudioParam-driven with isolated gain and rendered gate test; exponential vinyl-brake playhead model remains open | Gate rhythm/restore passed; exponential-rate position integration and live device tests pending |
| P1 | Audio lifecycle/disposal | Deck source disconnect hardened for already-stopped sources; full lifecycle/disposal tests not started | Live/offline context lifecycle and repeated handoff/disposal tests |
| P1 | Vocal phrase analysis | Not started | Ground-truth vocal phrase precision/recall |
| P1 | Kick vs sustained bass analysis | Not started | Separate onset/kick and bass-energy validation |
| P1 | Beat grid/local tempo | Not started | Tempo-change, swing and weak-transient test corpus |
| P1 | Candidate-based transition planner | Not started | Candidate trace, hard constraints and rendered scoring |
| P1 | Whole-playlist energy sequencing | Not started | Multi-track sequence evaluation |
| P2 | New creative techniques and effects | Deferred | Only after P0/P1 audio quality gates pass |

## Verification policy

A source change is not considered complete merely because it is committed or the TypeScript build succeeds.

For every stage, record separately:
1. Source change and commit SHA.
2. Build/lint result.
3. Unit/regression test result.
4. Rendered audio measurement result.
5. Device/listening validation, if actually performed.

Do not invent test results. If this environment cannot execute the project, mark the relevant checks as pending and provide reproducible commands for a developer environment.

## Current PR decision

Keep PR #2 as draft. Do not merge until the project build/lint and relevant rendered audio tests have actually run and the remaining failures are documented.


## Stage 7 — executable filter-sweep regression harness (2026-12-31)

### Production refactor
- Extracted the exact filter-sweep AudioParam scheduling used by `DjAudioEngine` into `src/audio/transitionFilter.ts`.
- The production engine now calls `scheduleTransitionFilterSweep()` and `resetTransitionFilter()`; the regression suite imports those same functions. This avoids testing a second hand-written copy of the automation logic.
- No extra runtime dependency was added to the application bundle.

### Browser-render regression coverage
Added `scripts/verification/crossover.html` and `scripts/verification/run-crossover-browser.mjs`. The browser suite renders the production scheduling helper through stereo `OfflineAudioContext` and checks:
1. A future-start sweep leaves the pre-start output unchanged.
2. A high-pass sweep attenuates the low-frequency test tone.
3. The high-pass passband tone remains substantially intact.
4. A low-pass sweep preserves its low-frequency passband.
5. The low-pass sweep attenuates its high-frequency test tone.
6. Reset after a sweep restores the neutral audible path in a rendered signal.

The test uses deterministic synthetic tones at 48 kHz and measures sinusoidal amplitude in a post-sweep window. It is a focused regression test for the extracted scheduler, not a substitute for full-track listening or the full deck graph.

### CI integration and status
- Updated `.github/workflows/ci.yml` so pushes to this repair branch run CI as well as pull requests to `main`.
- The existing workflow conditionally installs Playwright/Chromium and runs the browser render when the runner script exists; this condition now resolves true. The runner uses Vite's development server to load the production helper source module, while the production bundle is checked separately by the build step.
- Previous run #124 completed successfully for dependency install, TypeScript check and production build, but the browser steps were skipped because the runner did not yet exist. At that point there was no Node test script; Stage 11 adds a real dependency-free PCM metric suite.
- PR run #130 completed successfully for the initial six-check filter suite. Run #127 was superseded/cancelled during the first attempt while Chromium was being installed. The later PR run #142 completed successfully on the key-lock repair head: dependency install, TypeScript check, production build, Playwright/Chromium installation and the 14-assertion OfflineAudioContext/cache-matcher browser suite all passed.
- Browser render measurements: pre-start maximum sample difference = 0; high-pass low-tone amplitude ratio = 0.00694; high-pass passband ratio = 1.0493; low-pass passband ratio = 1.0900; low-pass high-tone ratio = 0.00935; reset low-tone ratio = 1.0000. These are synthetic 48 kHz test tones, not commercial music. The passband checks now bound gain to 0.80–1.20.
- There is no Node `test` script in `package.json`; the CI workflow no longer includes a no-op `npm test --if-present` step. The browser regression is the actual automated audio test in this stage.

### Scope limitations — still not validated
This suite tests the production scheduling helper, but constructs a minimal test graph. It does not yet exercise the complete `DjAudioEngine` deck construction, all transition call sites, loop/drop-tease routing, echo/reverb tails, backspin gain, bass mono-fold policy, true peak, or real-device CPU/battery use. Stages 1–6 remain subject to their respective rendered/device exit criteria. Keep PR #2 as draft.


## Stage 8 — key-lock cache identity repair (2026-12-31)

### Confirmed defect
The engine stored key-lock preparation identity as track ID, rate, mix-in position and bar count, but the transition path only checked the track ID prefix and approximate playback rate. A ready copy could therefore be reused for the same track/rate even when the requested entry position or mix duration had changed. The prepared copy also depends on its hold and glide durations.

### Source repair
- Added `src/audio/keyLockCache.ts` with a single cache matcher.
- Cache reuse now requires the same track, exact mix-in position, exact bar count, matching hold/glide durations (within 1 ms), a ready buffer, and the existing bounded playback-rate tolerance (<0.012).
- The preparation identity now stores the actual processing parameters rather than an encoded string.
- When pitch correction is below the existing 0.3-semitone threshold, any previous prepared copy is cleared so it cannot accidentally be reused.
- Both deck-processing reset paths now use the shared `resetTransitionFilter()` helper, removing duplicate filter-reset logic.

### Regression coverage added
The OfflineAudioContext browser suite now also tests key-lock cache matching:
- accepts a matching ready copy within the bounded rate tolerance;
- rejects wrong track, entry position, bar count, hold duration, glide duration, out-of-tolerance rate, and an unready buffer.

The updated suite currently has 22 assertions in total: six rendered filter checks, six crossover/stereo checks, eight cache-identity checks, and two rendered loop-handoff checks. The new cache tests are pure matching tests; they do not render Signalsmith time-stretch audio or prove the preparation completes before a real transition.

### Validation status
- The previous repair head passed TypeScript, production build and the six-check browser render in PR run #135.
- PR run #142 tested the key-lock source change and eight new cache assertions; all 14 then-existing browser assertions, TypeScript checking and production build passed.
- Still outstanding: asynchronous preparation readiness/failure behaviour, real time-stretch quality, memory peak from full-length corrected buffers, and real-device performance.


## Stage 9 — correct crossover Q and preserve stereo bass (2026-12-31)

### Correction to the earlier Q decision
The earlier Stage 1 change from a dB-style expression to `Math.SQRT1_2` was incorrect. The Web Audio specification defines `BiquadFilterNode.Q` as interpreted in dB for `lowpass` and `highpass` filter types. The Butterworth section value must therefore be `20 * Math.log10(Math.SQRT1_2)` = approximately `-3.0103 dB`. The production helper now applies that value to each of the two cascaded sections in both LR4 branches.

### Production graph and routing
- Added `src/audio/crossover.ts` as the production LR4 graph builder.
- The pre-split deck EQ node feeds both the high-pass and low-pass branches, so the EQ affects the full signal.
- Removed the explicit mono fold and stereo channel merger. The low-pass branch remains stereo into the deck bass gain.
- Main deck playback, transition loop sources and `drop_tease` now enter through the pre-split node once; the crossover helper fans the signal into both branches. This avoids duplicate direct source connections to the low branch.
- The helper is used by `DjAudioEngine` and imported by the browser test, so the crossover render exercises the production graph builder rather than a copied implementation.

### Browser render evidence
PR run #154 completed successfully at commit `04b48b27eb60ae1ca10a0b7aa1a6e15b26433530`:
[GitHub Actions run #52965226137](https://github.com/fakeguru69/DJ-Mix/actions/runs/52965226137)

- TypeScript check: passed.
- Production build: passed.
- Browser OfflineAudioContext suite: 20 assertions passed.
- The LR4 summed response at 12 frequencies from 40 Hz to 8 kHz stayed within approximately ±0.00004 dB of unity in this synthetic render (acceptance threshold ±1 dB).
- At the 150 Hz split, the low branch measured `-6.02058 dB` and the high branch measured `-6.02058 dB`.
- With 60 Hz anti-phase stereo input, each low-branch channel retained 97.50% of its input amplitude (approximately -0.22 dB), and the output channel correlation remained `-1.0`.
- The same suite also passed the future-start filter, high-pass/low-pass attenuation, passband-gain, reset and key-lock cache-identity checks. The later Stage 10 loop-handoff checks are described below.

### Validation boundary
These results are deterministic synthetic 48 kHz Chromium OfflineAudioContext renders. They do not establish behaviour across Safari/iOS and Android WebView implementations, mono fold-down compatibility on every system, real-music phase behaviour, transient/true-peak behaviour, or mobile CPU/battery performance. Do not call the overall audio engine validated or merge the PR on the strength of this suite alone.


## Stage 10 — audio-clocked loop bridge and loop roll (2026-12-31)

### Production changes
- Added `src/audio/loopHandoff.ts`, a reusable handoff helper that starts a replacement looping source at an explicit AudioContext time and crossfades source gains over 20 ms. The old source is stopped just after the fade and disconnected on `ended`.
- Added a source-gain stage to each deck and tracked retired sources so they can be stopped/disconnected during deck replacement or disposal.
- Added a scheduled-loop timeline to deck state. `getDeckPosition()` selects the latest handoff that has actually started and integrates any remaining playback-rate ramp; queuing a future second loop no longer rewrites the current playhead position early.
- Replaced wall-clock `setTimeout()` loop activation/tightening in `loop_bridge` and `loop_roll` with AudioContext-scheduled handoffs. `loop_roll` shortens the loop at the next complete loop boundary after the transition midpoint.

### Rendered helper test
PR run #166 completed successfully at commit `a8c66495cdbb7d241c4ee6b9d7e811bce9290088`:
[GitHub Actions run #52966015713](https://github.com/fakeguru69/DJ-Mix/actions/runs/52966015713)

- TypeScript check: passed.
- Production build: passed.
- Browser regression suite: 22 assertions passed.
- A periodic 100 Hz stereo loop was handed off at a one-second loop boundary. Maximum rendered sample error over the handoff and next repeat was `0.0000251` (threshold `0.001`); peak amplitude was `0.250025` (threshold `0.26`).

### Validation boundary
The loop test proves the helper's source scheduling and gain crossfade for an exactly periodic synthetic signal. It does not prove phase-safe loops on arbitrary music, loop-point selection quality, transition abort/replacement under every timing race, or the full `loop_bridge`/`loop_roll` path on physical devices. Keep these as open validation gates.


## Stage 11 — reusable PCM metrics and Node unit tests (2026-12-31)

### Test primitives
- Added `scripts/verification/dsp-metrics.mjs` with sample peak, RMS, linear-to-dB, dBFS peak/RMS, stereo correlation and windowed RMS helpers.
- Added six dependency-free Node tests covering normalized PCM measurements, finite silence floor, in-phase/anti-phase correlation, undefined constant-channel correlation, deterministic RMS windows and invalid-input rejection.
- Added `npm test` (`node --test scripts/verification/*.test.mjs`) and restored a real CI Unit tests step. The earlier no-op `npm test --if-present` step was intentionally removed; this is now a genuine automated test command.

### Validation
PR CI run #176 completed successfully at commit `c1a3e679a9c7ee37d430fc7a2a52b4f8df7a90b2`:
[GitHub Actions run #52966356465](https://github.com/fakeguru69/DJ-Mix/actions/runs/52966356465)

- TypeScript check: passed.
- Node unit tests: 6 passed, 0 failed.
- Production build: passed.
- Chromium OfflineAudioContext suite: 22 assertions passed.

### Measurement limitations
These helpers report sample peak and ordinary RMS only. They are not BS.1770 integrated/short-term/momentary LUFS and are not oversampled true-peak/dBTP measurements. Do not use them as substitutes for those metrics; add reference-vector-tested implementations in a later loudness/true-peak stage.


## Stage 12 — crossfaded phrase-loop boundaries (2026-12-31)

### Production changes
- Added `createCrossfadedLoopBuffer()` to `src/audio/loopHandoff.ts`. It copies the selected stereo/mono phrase into a compact loop buffer and blends the final 12 ms into the beginning using a cosine-shaped linear crossfade.
- `scheduleDeckLoop()` now prepares this buffer before scheduling the source handoff. The source loops over the prepared buffer, rather than abruptly jumping from the original phrase end to its start.
- The overlap shortens the repeated phrase by 12 ms; the scheduled playhead timeline uses the resulting loop duration so reported position does not drift relative to the actual repeated buffer.
- Preparation is a one-off copy/mix during transition setup, not work in an AudioWorklet render callback. CPU and UI impact on supported phones still require profiling.

### Rendered regression evidence
PR run #187 completed successfully at commit `cafa268635c8cf930467180296a2a5d57419c6e1`:
[GitHub Actions run #52967073047](https://github.com/fakeguru69/DJ-Mix/actions/runs/52967073047)

- TypeScript check: passed.
- Node PCM unit tests: 6 passed, 0 failed.
- Production Vite build: passed.
- Chromium OfflineAudioContext suite: 24 assertions passed.
- On a deliberately non-periodic 137 Hz loop segment, the absolute last-to-first sample discontinuity fell from `0.07702` to `0.002204` (approximately 97.1% lower).
- The existing periodic loop-handoff continuity test remained within its sample-error and peak thresholds.

### Validation boundary
This is a deterministic synthetic boundary test. It does not prove that the heuristic `drumStart()` chooses musically appropriate loop points, that 12 ms is optimal for every tempo/material, or that the crossfade preserves perceived transient energy on real music. Linear crossfades can reduce level for weakly correlated material; inspect RMS/peak and listening results across representative tracks. Profile the buffer-copy cost and main-thread responsiveness on low-tier phones. Full transition, repeated-loop, cancel/replace, stereo-phase and device tests remain open.


## Stage 13 — audio-clocked post-transition pitch normalization (2026-12-31)

### Production changes
- Added `src/audio/playbackRate.ts` with `schedulePlaybackRateGlide()`, which schedules the incoming deck's return from its beatmatch rate to unity using AudioParam automation.
- The engine now schedules this glide at `transitionStartCtx + endAfter`, rather than waiting for a JavaScript `setTimeout()` callback to run. The deck's position model receives the same future ramp start/end metadata, so playhead calculations integrate the planned rate curve.
- The transition-completion callback is now state-guarded: if the AudioContext is suspended or its clock has not reached the planned transition end, the callback defers deck ownership/UI cleanup instead of finalizing early. This protects against wall-clock timers firing while audio time is frozen during backgrounding/interruption.

### Rendered regression evidence
PR run #199 completed successfully at source commit `5af02179287870b9c63fc4c9e910a66a7b710a9f`:
[GitHub Actions run #52968130784](https://github.com/fakeguru69/DJ-Mix/actions/runs/52968130784)

- TypeScript check: passed.
- Node PCM unit tests: 6 passed, 0 failed.
- Production Vite build: passed.
- Chromium OfflineAudioContext suite: 26 assertions passed.
- A 440 Hz test tone measured 462.5 Hz while the 1.05 beatmatch rate was held, then 440 Hz after the scheduled 1.5-second glide to unity.
- The same run retained the loop seam improvement (0.07702 to 0.002204) and all 24 preceding assertions.

### Validation boundary
The rate glide helper is rendered in isolation and used by the production transition path. The full transition planner/callback is not yet driven through a simulated suspended/resumed AudioContext. Browser background throttling, iOS interruption and Android lifecycle behaviour still need integration/device tests. The state guard is source- and typecheck-verified, not yet covered by a dedicated suspend/resume test.


## Stage 14 — idempotent deck source cleanup (2026-12-31)

`stopDeckSource()` previously placed `source.stop()` and `source.disconnect()` in the same `try` block. If `stop()` threw because a source had already ended or had a scheduled stop, execution skipped the disconnect. The current source and retired-source cleanup now use separate guarded stop/disconnect operations; retired gain nodes are also disconnected independently. This is source-level cleanup hardening. The Stage 13 CI run #199 passed after this change was committed, including TypeScript, production build, six Node tests and 26 browser assertions. A dedicated repeated-stop/disposal test remains to be added.


## Stage 15 — remaining playback-rate and FX timer audit (open)

Continued source review found two concrete follow-up defects; no source change is included in this stage.

### 15.1 Vinyl-brake playhead integration (resolved in Stage 18)
The live-pad and transition-brake rate curves are now recorded as explicit linear/exponential segments and integrated by the playhead model. See Stage 18 for implementation and rendered regression evidence.

### 15.2 Trans Chopper timer (resolved in Stage 16)
The source audit finding was confirmed and repaired in Stage 16 below. The original `setInterval()` gate and shared deck-gain automation have been removed.

### Priority
The playhead/rate-curve model and chopper timer have been repaired in Stages 16 and 18. Continue validating the remaining audio-clock and mobile lifecycle behaviours; synthetic renders do not replace device testing.


## Stage 16 — audio-rate Trans Chopper gate (2026-12-31)

### Production changes
- Added `src/audio/chopperGate.ts`. A square oscillator at `2 * BPM / 60` drives a dedicated gain-stage AudioParam, producing alternating 1/16-note open/closed intervals without a JavaScript interval timer.
- Added a separate `chopper` gain node between the deck transition filter sum and the deck's main transition gain. FX sends remain upstream so echo/reverb tails are not chopped by the dry gate.
- The live pad now toggles the oscillator gate. Stopping the gate uses a 6 ms release and restores unity; transitions, source replacement and other live pads stop the active gate.
- Removed `chopperTimer` and the main-thread `setInterval()` scheduling path. The only remaining engine interval is the UI/auto-transition ticker; it is not used for the chopper's audio-rate gate.

### Rendered regression evidence
PR run #220 completed successfully at source commit `257e3db51132b09098c52fb9039622084fd8eca4`:
[GitHub Actions run #52969407386](https://github.com/fakeguru69/DJ-Mix/actions/runs/52969407386)

- TypeScript check: passed.
- Node PCM unit tests: 6 passed, 0 failed.
- Production Vite build: passed.
- Chromium OfflineAudioContext suite: 28 assertions passed.
- At 120 BPM, rendered open-window RMS was `0.13062`, closed-window RMS `0.01074` (approximately 12.16:1 contrast), and post-stop RMS `0.14142`. The post-stop level was within the test's ±10% restoration threshold.

### Validation boundary
This validates the oscillator gate helper and its open/closed/release envelope in synthetic Chromium audio. It does not prove perceptual click-free behaviour on real music, phase/timing across device sample rates, or pause/background/transition interruption behaviour on iOS/Android. Profile and listen on supported phones before treating the effect as production-complete.


## Stage 17 — key-lock retry repair and auto-transition scheduling audit (partially resolved)

### 17.1 Key-lock preparation failure can become sticky (repaired)
Source inspection found that `prepareKeyLock()` assigned `this.keyLocked = job` before starting `keyLockedCopy()`. Its old rejection handler only logged a warning, leaving a matching job with a null buffer; later calls with the same request identity returned early and suppressed retries.

Repair committed:
- Added `src/audio/keyLockRetry.ts` with an explicit request identity, retry-cooldown policy and testable async copy-job lifecycle.
- On rejection, the engine clears the failed job only if it is still the current job, then blocks that exact request for five seconds before allowing a retry.
- A stale job's rejection cannot overwrite the state of a newer request.
- Added Node tests with injected rejected/resolved promises to verify failed-job clearing, five-second cooldown, successful retry and stale-job isolation.

CI run #236 at source commit `fed74a76f02b594ec0310510221fcc78ab9e8ef5` passed:
[GitHub Actions run #52970789738](https://github.com/fakeguru69/DJ-Mix/actions/runs/52970789738)
- TypeScript check, six Node unit tests, production build.
- Chromium OfflineAudioContext suite: 31 assertions passed.

Validation boundary: the engine now uses the tested promise-lifecycle helper, and tests inject synthetic worker promises. The real Signalsmith/OfflineAudioContext `keyLockedCopy()` implementation has not yet been forced to reject in an integration test.

### 17.2 Auto-transition trigger depends on a main-thread ticker (open)
`startLoopTicker()` calls `checkAutoTransition()` from a 60 ms `window.setInterval()`. The trigger threshold is `fireAtSec(...) - LOOKAHEAD_SEC`, with `LOOKAHEAD_SEC = 3`. The actual transition audio is scheduled on AudioContext time once planning starts, but the decision to start preparation/planning still depends on the main-thread interval. If the app is background-throttled or interrupted for longer than the 3-second lookahead, the transition may be initiated too late. This is a mobile lifecycle risk, not yet a reproduced failure.

Proposed repair: measure actual timer throttling and AudioContext continuity on supported Android/iOS devices, then decide whether to increase preparation lookahead, precompute a transition schedule earlier, or use an audio-clock/statechange-driven orchestration model. Do not replace the ticker blindly: the planner and buffer/key-lock preparation are asynchronous and must remain off the real-time render callback.

The background auto-transition risk remains open and is not covered by the 31-assertion suite.


## Stage 18 — exact playback-rate curve and vinyl-brake playhead (2026-12-31)

### Production changes
- Added `src/audio/playbackRateCurve.ts`, a dependency-free piecewise playback-rate model supporting linear and exponential segments.
- `playbackRateAt()` evaluates the same curve used by the AudioParam schedule. `integratePlaybackRate()` integrates source-time exactly over constant, linear and exponential intervals. The exponential integral uses the closed-form integral of `r(t) = r0 * exp(k t)` rather than treating the ramp as linear.
- `replacePlaybackRateSegments()` preserves completed history, truncates an in-flight segment at the cancellation time and replaces only future automation. `remainingPlaybackRateSegments()` carries still-active/future automation across a loop source handoff.
- `getDeckPosition()` now uses the same absolute rate timeline as `rateAt()`. Scheduled loop positions derive elapsed source-time from the shared deck timeline, avoiding a second, potentially divergent copy of rate metadata.
- The live `vinyl_brake_hold` pad records both exponential ramps (current rate → 8% → current rate). It no longer assumes the deck must start at exactly 1.0x, so it preserves a non-unity current rate if triggered while a normalization glide is still active.
- The outgoing `vinyl_brake` and `dub_brake` transition slowdown is also recorded in the same rate timeline; prior scheduled automation before the brake start is preserved.
- Updated the Node test command to load the TypeScript helper through the existing `tsx` dev dependency; no new runtime dependency was added.

### Regression evidence
GitHub Actions run #259 at source commit `3fe255f3b70c4a34e6559499d130c138afadc28f` passed:
[GitHub Actions run #52972223219](https://github.com/fakeguru69/DJ-Mix/actions/runs/52972223219)
- TypeScript check: passed.
- Node unit tests: **12 passed, 0 failed** (six existing plus six playback-rate curve tests).
- Production Vite build: passed.
- Chromium OfflineAudioContext regression: **32 assertions passed**.
- Browser render compares the analytical exponential-rate integral against the actual rendered AudioBufferSource phase at 48 kHz; the assertion tolerance is 0.012 normalized sample amplitude.

### Validation boundary
The regression validates the curve math and its correspondence to a synthetic rendered source. It does not yet prove exact playhead behaviour through a full production deck transition, repeated loop handoffs during a brake, source cancellation, or real-device audio interruptions. Those remain integration/device tests.


## Stage 19 — key-lock promise lifecycle integration (2026-12-31)

### Production changes
- Extracted `startKeyLockCopyJob()` into `src/audio/keyLockRetry.ts` and wired `prepareKeyLock()` to use it. The helper owns the current job, buffer assignment, failure cooldown and stale-job guard.
- A current job's rejected promise clears the cache entry and records the five-second cooldown. A stale job rejection cannot clear a newer job or set its failure state. A successful retry populates the currently active job's buffer.
- The engine uses this same helper; tests are not merely testing a disconnected duplicate implementation.

### Regression evidence
GitHub Actions run #273 at branch source commit `711a7daf4d86b4773d159b7d33f2e080019ce6c3` passed:
[GitHub Actions run #52973199334](https://github.com/fakeguru69/DJ-Mix/actions/runs/52973199334)
- TypeScript check and production build: passed.
- Node unit tests: **14 passed, 0 failed**. Two new tests inject an actual rejected promise, confirm the current job is cleared and cooldown set, then verify a later successful retry; a second test confirms a stale rejection cannot affect a newer job.
- Chromium OfflineAudioContext suite: **34 assertions passed**.

### Validation boundary
The rejection is injected at the promise boundary. The real `keyLockedCopy()` / Signalsmith time-stretch path has not yet been instrumented to force a genuine worker/rendering rejection. That remains an integration test, particularly for device memory pressure and long-track preparation.


## Stage 20 — key-lock cache entry alignment tolerance (2026-12-31)

### Confirmed mismatch
- `prepareKeyLock()` prepares against `plan.mixInSec`.
- `executeTransition()` may adjust the actual entry to `plan.mixInSec + platter(inBeat.offsetSec, ...)`.
- The `platter()` correction is explicitly bounded to ±30 ms, but `matchesKeyLockCache()` previously required exact entry-position equality. Thus a valid local beat-fit correction could invalidate an otherwise matching prepared copy.

### Repair
- Cache matching now permits an entry-position difference up to 35 ms, leaving a 5 ms numerical margin beyond the maximum ±30 ms platter correction.
- Track, bar count, hold/glide duration remain checked; rate retains its existing 0.012 tolerance. A 40 ms offset still fails the matcher.
- Browser assertions cover a valid 30 ms nudge and rejection beyond the new tolerance.

### Regression evidence
The same run #273 passed with **34 Chromium assertions**, including the 30 ms accepted / 40 ms rejected cache-identity cases.

### Validation boundary
The tests validate the cache matcher and promise lifecycle; they do not yet prove that every planned key-lock request completes before a real transition or that the Signalsmith result sounds clean on long commercial tracks. Keep readiness/fallback and device memory profiling as merge gates.


## Stage 21 — longer automatic-transition scheduling lead (2026-12-31)

### Source finding
- Automatic transition checks are polled by a 60 ms main-thread interval. The actual transition is scheduled on the Web Audio clock, but the old three-second lookahead left little recovery time if mobile browsers throttled or delayed the polling callback.
- A JavaScript timer cannot be relied upon to run at 60 ms while an app is backgrounded or a device is under power pressure. The audio graph can continue only if the platform keeps its AudioContext active; no web-only change can guarantee that across iOS/Android lifecycle policies.

### Change
- Increased the scheduling lookahead from 3 to 12 seconds. The transition still targets the planned musical fire point; only the point at which the engine begins preparation/scheduling is earlier.
- Extracted the lookahead decision into `src/audio/autoTransitionScheduler.ts` and added unit tests for the exact threshold, boundary behaviour, zero window and invalid clock inputs.
- This is a mitigation for delayed foreground polling and short scheduling interruptions, not a promise of uninterrupted background playback. Native audio-session/background-mode configuration and device testing remain separate work.

### Validation
- Added two Node tests. Await CI for typecheck, production build and the full audio regression suite before treating this stage as validated.

### Remaining lifecycle work
- Add explicit visibility/page lifecycle telemetry and recovery messaging when an AudioContext is suspended by the OS.
- Verify background playback and scheduled transitions on actual Android WebView/Capacitor and iOS WKWebView devices. The current project manifest does not declare `@capacitor/app` or a native app-state listener; do not assume a browser visibility event covers native app lifecycle transitions.
- Test screen lock, app switching, incoming calls/audio focus changes, Bluetooth route changes, and returning from background. Never silently claim that the engine can resume audio without a user gesture if the platform requires one.


## Stage 22 — foreground recovery after mobile audio interruption (2026-12-31)

### Source finding
- The engine's `isPlaying` flag could remain true after the OS/browser suspended or closed its AudioContext in the background. On return, the UI could still show Pause even though no audio was running. Tapping the button would call the ordinary pause path rather than clearly reconciling the interrupted state.
- Automatically calling `AudioContext.resume()` from a visibility event is not reliable: mobile browsers may require a user activation. Do not assume a foreground event is a valid playback gesture.

### Change
- Added `DjAudioEngine.handleAppVisibilityRestored()`. If the engine believes it is playing but its AudioContext is not running, it safely stops/reset the active source, preserves the playhead through the normal pause path, clears transition scheduling, and updates the snapshot to paused.
- The banner distinguishes an ordinary suspended context (tap Play to resume) from a closed context (reload the app to recreate the audio engine).
- `App.tsx` listens for `visibilitychange` and `pageshow`, and calls the engine recovery method only when the document is visible. Listeners are removed on component cleanup.
- No automatic resume is attempted. The next Play button interaction remains the explicit user gesture that can resume a suspended context.

### CI validation
GitHub Actions run #288 at commit `7f4715c4d81a5688ccc4cabcb5a5e396fa2d28f3` passed:
[GitHub Actions run #52974337369](https://github.com/fakeguru69/DJ-Mix/actions/runs/52974337369)
- TypeScript check: passed.
- Node unit tests: **16 passed, 0 failed**.
- Production Vite build: passed.
- Chromium OfflineAudioContext regression: **34 assertions passed**.

### Validation boundary
No real OS interruption has been simulated. CI validates compilation and the existing synthetic DSP suite, not the lifecycle behaviour on a physical device. This web-level recovery does not keep audio alive while backgrounded, configure a native audio background mode, or handle every native audio-focus/route event. Android WebView and iOS WKWebView device testing remains mandatory.


## Stage 23 — inter-sample peak regression primitive (2026-12-31)

### Change
- Extended `scripts/verification/dsp-metrics.mjs` with an offline 4x oversampled peak estimator using windowed-sinc reconstruction. It measures between-sample maxima that ordinary sample peak misses.
- Added an inter-sample test signal at one quarter of the sample rate with a 45-degree phase offset: sample peak is approximately 0.7071 while the reconstructed inter-sample peak should approach 1.0.
- Added DC-preservation and invalid-input tests. The helper is explicitly for offline regression diagnostics, not the real-time audio thread.

### Important standards limitation
- This is a practical oversampled peak estimate, **not** a standards-certified ITU-R BS.1770 Annex 2 true-peak meter. Its finite windowed-sinc reconstruction is not the exact specified filter design.
- Do not use it to claim EBU R128 / BS.1770 compliance or as a broadcast delivery certification. A standards-conformant meter requires the specified oversampling filter and validation vectors. The master limiter/clipping policy remains open.

### CI validation
GitHub Actions run #296 at commit `d9ebba588ad0441cb54aad8327ff7ce4dfc679df` passed:
[GitHub Actions run #52974749987](https://github.com/fakeguru69/DJ-Mix/actions/runs/52974749987)
- TypeScript check and production Vite build: passed.
- Node unit tests: **18 passed, 0 failed**.
- Chromium OfflineAudioContext regression: **34 assertions passed**.
- The inter-sample test confirms a 0.7071 sample peak can conceal a reconstructed peak above 0.98.


## Stage 24 — deterministic audio-engine disposal (2026-12-31)

### Confirmed lifecycle defects
- `dispose()` previously closed the AudioContext and stopped sources, but did not invalidate the generation token used by asynchronous `playTrack()` / `executeTransition()` work. A decode/preparation promise resolving after component unmount could therefore continue into a closed engine and schedule playback or callbacks.
- The banner-expiry timeout was not cleared on disposal and could emit a snapshot after the React component had unmounted.
- Two next-track prewarm timeouts were not tracked by `clearScheduledTimers()`, so they could launch new decode/analysis work after disposal.

### Repair
- `dispose()` now increments the generation token before cleanup, resets preparing/initializing/playback/transition state, clears key-lock and warm-up references, stops sources, clears the buffer cache and closes the context.
- It explicitly clears the banner timeout and resets the banner state.
- Both prewarm timeouts are now stored in the engine's managed timer list, so transition abort and disposal cancel them with the existing cleanup path.
- Added a disposed-state guard to snapshot/banner emission, loop ticker startup, play/transition entry points, and async buffer loading/analysis continuations. If decode or analysis completes after unmount, it no longer repopulates the cache or invokes React callbacks.
- Disposal is idempotent and prevents a second cleanup pass from touching an already-closed context.
- No new runtime dependency or real-time DSP work was added.

### CI validation
GitHub Actions run #306 at commit `c4cd8bdbb2f93d151605e391af5ad672df0cf265` passed:
[GitHub Actions run #52975249175](https://github.com/fakeguru69/DJ-Mix/actions/runs/52975249175)
- TypeScript check and production Vite build: passed.
- Node unit tests: **18 passed, 0 failed**.
- Chromium OfflineAudioContext regression: **34 assertions passed**.

### Validation boundary
There is not yet an engine-level test that unmounts during a real decode/key-lock promise and asserts that no callback or source is created afterward. That remains a targeted lifecycle integration test; physical-device memory and interruption testing is still required.


## Stage 25 — real key-lock rejection and retry regression (2026-12-31)

### Test improvement
- The existing Node tests injected rejected promises into the lifecycle helper, but did not exercise the actual `keyLockedCopy()` implementation.
- Extended the Chromium regression page to call the real Signalsmith Stretch / OfflineAudioContext path using a short synthetic stereo buffer.
- The first call injects a failure at the destination AudioBuffer allocation boundary after the stretch render has completed. The test verifies that the actual `keyLockedCopy()` promise rejects, the active job clears, and the retry cooldown is recorded.
- The second call runs the same key-lock operation with a valid OfflineAudioContext destination and verifies that the successful AudioBuffer populates the current cache job and clears the failure state.
- This exercises real time-stretch initialization/rendering and promise rejection/recovery, but it does not force a genuine WASM worker crash or low-memory failure.

### CI validation
GitHub Actions run #312 at commit `412cfb1b3bfd843c876f14857c6ed91ee14871e3` passed:
[GitHub Actions run #52975618850](https://github.com/fakeguru69/DJ-Mix/actions/runs/52975618850)
- TypeScript check and production Vite build: passed.
- Node unit tests: **18 passed, 0 failed**.
- Chromium OfflineAudioContext regression: **37 assertions passed**, including actual Signalsmith key-lock rejection and successful retry.


## Stage 26 — engine-level disposal race regression (2026-12-31)

### Test improvement
- Extended the Chromium regression to instantiate the actual `DjAudioEngine` with callback spies.
- Starts a real `ensureBuffer()` demo-track preparation, which yields asynchronously before synthesis. The test disposes the engine during that yield.
- Verifies the pending preparation resolves to `null`, no waveform/analysis callbacks or late snapshots are emitted, repeated disposal is harmless, and new buffer requests are rejected after disposal.
- This covers a real engine-level post-disposal race, not just the pure helper or source inspection. It does not yet simulate unmount during a long file decode or Signalsmith time-stretch operation.

### CI validation
GitHub Actions run #318 at commit `387295f7cae502a6ac59eda10826a05cdb8f2359` passed:
[GitHub Actions run #52975932188](https://github.com/fakeguru69/DJ-Mix/actions/runs/52975932188)
- TypeScript check and production Vite build: passed.
- Node unit tests: **18 passed, 0 failed**.
- Chromium OfflineAudioContext / engine lifecycle regression: **41 assertions passed**.
- The real engine preparation race returned `null` after disposal; no late callback/snapshot was emitted; repeated disposal and post-disposal buffer requests behaved as expected.

### Validation boundary
This uses the actual engine with its asynchronous demo-track preparation path. It does not yet simulate unmount during a long user-file decode or a real Signalsmith stretch operation.


## Stage 27 — prevent late screen wake-lock leaks (2026-12-31)

### Confirmed lifecycle race
- `startLoopTicker()` requests the Screen Wake Lock asynchronously. If the user pauses or disposes the player before `navigator.wakeLock.request('screen')` resolves, the previous implementation could assign the newly granted lock after playback had already stopped.
- That stale lock could keep the display awake unnecessarily and was not owned by the stopped playback session.

### Repair
- Added a monotonically increasing wake-lock request ID. Stopping the ticker invalidates any in-flight request before releasing the current lock.
- A request that resolves after stop/disposal checks the request ID, engine disposal and playback state; if stale, it releases the returned lock immediately instead of retaining it.
- Release failures are contained so browser wake-lock API errors do not escape cleanup.
- No audio-thread work or runtime dependencies added.

### Regression test
- Added a Chromium lifecycle test with a deliberately delayed fake Screen Wake Lock promise. It pauses the engine before resolving the promise and verifies the granted lock is released exactly once and never retained by the engine.

### CI validation
GitHub Actions run #326 at commit `9c9074e039a2f5f9c338dd94fd5b0430448e72be` passed:
[GitHub Actions run #52976302308](https://github.com/fakeguru69/DJ-Mix/actions/runs/52976302308)
- TypeScript check and production Vite build: passed.
- Node unit tests: **18 passed, 0 failed**.
- Chromium OfflineAudioContext / lifecycle regression: **42 assertions passed**.
- The delayed wake-lock test confirms a grant arriving after pause is released and not retained.


## Stage 28 — reacquire screen wake lock after background release (2026-12-31)

### Confirmed lifecycle gap
- The browser may automatically release a Screen Wake Lock when the document becomes hidden. The engine previously retained its sentinel reference, so on return to the foreground it could incorrectly assume the lock was still held and never request a replacement.
- This affects the optional keep-screen-awake behaviour, not the underlying audio stream. It does not solve OS background audio suspension.

### Repair
- Listen for the wake-lock sentinel's `release` event and clear the engine reference only if it still refers to that same sentinel.
- On foreground restoration, if playback and AudioContext are still running, request a screen wake lock when no valid lock or pending request exists.
- Track pending requests to avoid duplicate browser requests. Stopping playback invalidates pending requests as in Stage 27.

### Regression test
- Simulate browser release of the first sentinel while audio remains running, then trigger foreground recovery and verify a second lock is requested and later released on disposal.

### CI validation
GitHub Actions run #336 at commit `e45a059a0602f5f7519ab9419a01f804ba789b94` passed:
[GitHub Actions run #52976792522](https://github.com/fakeguru69/DJ-Mix/actions/runs/52976792522)
- TypeScript check and production Vite build: passed.
- Node unit tests: **18 passed, 0 failed**.
- Chromium OfflineAudioContext / lifecycle regression: **46 assertions passed**.
- The first attempt exposed an incomplete mock AudioContext in the test fixture; the fixture was corrected to implement `close()`, and the full CI rerun passed.


## Stage 29 — react to AudioContext interruption while app remains visible (2026-12-31)

### Confirmed lifecycle gap
- Foreground recovery previously depended on `visibilitychange` / `pageshow`. An audio interruption (e.g. OS audio focus loss, route change or phone call) can suspend or close the AudioContext while the document remains visible, leaving the player UI reporting playback until a later timer or visibility event.

### Repair
- Attach a `statechange` listener to the production AudioContext after the deck graph is initialized.
- If the context leaves the running state while the engine still believes it is playing, preserve the playhead through the normal pause/transition-abort path and show an interruption-specific banner. If the context is closed, tell the user to reload.
- Ignore stale context events after engine disposal or context replacement. A user gesture is still required to resume; this does not add unsupported automatic recovery.

### Regression test
- Simulate a suspended AudioContext and a closed AudioContext without any document visibility event. Verify both reconcile to paused and show the correct recovery instruction.
- Browser assertion count increased from 46 to 48. Await CI.


## Stage 30 — distinguish scheduled transitions from audible transitions (2026-12-31)

### Confirmed UI/state defect
- Automatic transition scheduling starts up to 12 seconds before the musical handover so Web Audio nodes can be scheduled ahead of main-thread timer throttling.
- `executeTransition()` set the single `isTransitioning` flag as soon as the graph was scheduled, not when the AudioContext reached `transitionStartCtx`.
- The UI therefore labelled the mix as already in progress and disabled deck cue/style controls during the entire lead-in. It also exposed the scheduled mix as a running mix with negative elapsed time before its start.
- This was a real state-model mismatch, not an audio-render defect.

### Repair
- Kept the engine's internal transition lock so duplicate transitions and conflicting edits remain blocked once scheduling has been committed.
- Added `isTransitionScheduled` to the snapshot. It is true while the graph is committed but the AudioContext has not reached the planned start.
- `isTransitioning` now means the audio-clock start has actually been reached. Transition progress and `getRunningMix()` remain inactive until that boundary.
- The UI now says “Mix scheduled” during the lead-in, reserves “Mixing” for audible transition time, and keeps controls/analysis gated while either scheduled or active.
- No DSP graph or audio timing changed; the 12-second lookahead remains intact.

### Regression coverage
- Added pure audio-clock phase tests and an engine snapshot regression that advances a fake AudioContext from just before to exactly at the scheduled start.
- Browser regression assertion count increases from 48 to 52. Await CI before treating the repair as validated.


### Stage 30 CI result
GitHub Actions run #354 at commit `39e1e7df3c2515e5b8e81b9f8eea997b4053e1ad` passed:
[Run #52977898872](https://github.com/fakeguru69/DJ-Mix/actions/runs/52977898872)
- TypeScript check: passed.
- Node tests: **19 passed, 0 failed**.
- Production Vite build: passed.
- Chromium OfflineAudioContext / engine lifecycle regression: **52 assertions passed**.
- The new regression confirms the transition remains scheduled (not active) at 1 ms before the audio-clock start, becomes active exactly at the start, and exposes zero elapsed time at that boundary.



## Stage 31 — native mobile background-audio architecture gate (2026-12-31)

- Repository tree audit confirms there are no checked-in `android/` or `ios/` projects and no Capacitor runtime, CLI, platform or App plugin dependencies. The existing `capacitor.config.ts` alone does not configure native background audio.
- Added [`reports/mobile-audio-lifecycle-requirements.md`](mobile-audio-lifecycle-requirements.md), covering iOS `AVAudioSession` / Background Modes, Android foreground media service / MediaSession, interruption and route handling, architecture options for retaining Web Audio vs moving the graph native, and device acceptance criteria.
- No generic native audio plugin or platform project was added: the app's custom dual-deck Web Audio graph, real-time effects and key-lock pipeline must be proven compatible before choosing a native transport/backend. A single-file background player is not automatically a replacement for this engine.
- Stage 31 is an architecture/research milestone, not implementation of background playback. Physical-device screen-lock and interruption tests remain mandatory.


## Stage 32 — native audio-engine architecture decision (2026-12-31)

- Inspected the production source: a 60 ms main-thread interval initiates automatic transition planning; `executeTransition()` constructs the next transition; `finishTransition` uses a wall-clock timeout to update deck ownership and request/warm the following track. The audio graph is scheduled on AudioContext time, but future transition planning remains JavaScript-driven.
- This confirms the key limitation: a 12-second lookahead protects against short timer stalls, not indefinite WebView suspension. The completion timeout's audio-clock guard prevents early state changes but does not guarantee that JS will run to schedule later transitions.
- Reviewed official platform guidance: Capacitor Background Runner is opportunistic/time-limited rather than persistent; Android MediaSessionService is for a player/media session; Apple AVAudioEngine is a native real-time node graph; Android recommends Oboe for low-latency native audio and callback-based rendering.
- Added [`reports/native-audio-engine-architecture.md`](native-audio-engine-architecture.md): compares four options and recommends prototyping a shared C++ transport/DSP core with Oboe on Android and Core Audio/AVAudioEngine adapter on iOS, retaining TypeScript for UI/planning.
- This is an architecture recommendation, not native implementation. No native packages or platform projects were added; no claims of screen-locked reliability are made.
- Next stage: separate native prototype branch; first prove platform lifecycle, then a minimal two-deck sample-clock renderer and offline golden tests before porting effects/key-lock.


### Stage 32 documentation verification
- GitHub Actions run [#362](https://github.com/fakeguru69/DJ-Mix/actions/runs/52978690935) passed after the architecture report was added: TypeScript/build passed, **19 Node tests passed**, and **52 Chromium assertions passed**.
- Stage 32 did not change production audio code. It documents the verified scheduling dependency and the proposed native prototype path.


## Stage 33 — web DJ capability and real-time audio audit (2026-12-31)

- Added [web DJ capability and real-time audio audit](web-dj-capability-audit.md).
- Audited all 24 catalogue IDs against the production `DjAudioEngine.executeTransition()` branches and the planner's eligibility rules.
- Classified core mixer capabilities, automatic/semi-automatic techniques, console features not evidenced in the reviewed source, and shared implementation families. The catalogue's 24 labels are not 24 independent DSP engines.
- Confirmed the Web Audio architecture can schedule concurrent gain, EQ, filter, loop, playback-rate and FX operations on the AudioContext clock. This is a sound approach for browser real-time audio, but does not prove CPU headroom on phones.
- Confirmed remaining reliability limits: future transition planning is JavaScript-driven; track decode/key-lock preparation must finish in time; loop/roll compound techniques create multiple sources; shared FX tails and full graph gain need render tests; no physical-phone profile exists.
- Current Mix Lab baseline remains **14/19 handovers passing**, with four loudness jumps and one pitch-change failure in `reports/mixlab-after.md`. The existing harness instantiates the production `DjAudioEngine`, calls `executeTransition()` and renders its transition/master graph in `OfflineAudioContext`; however, the corpus is synthetic mono 22.05 kHz and the latest report covers only three technique IDs. It is a genuine production-engine integration render, but narrow coverage—not real-music or device validation.
- Found three planner issues to fix before relying on automatic technique selection:
  1. `setStage()` returns `peak` for every track in arc mode, so warm-up/build/closing are not modelled.
  2. Missing vocal maps are sometimes treated as zero vocal activity (unknown becomes “no singer”).
  3. `steadyDrums()` uses bar-bass energy as a proxy for drum/kick stability.
- No production runtime code changed in Stage 33. PR #2 remains draft and unmerged; PR #3 native prototype remains parked.
- Audit commit: `6b311273f439554eb2c8e1b87768c7b504af0689`.
- Next: extend this existing production-engine harness to stereo 48 kHz and all distinct execution branches, then address planner analysis-confidence defects and profile real phones.



## Stage 34 — restore position-aware arc stages (2026-12-31)

### Confirmed defect and repair
- The audit confirmed `setStage()` returned `peak` for every track in `arc` mode. The UI label map also displayed “Up” for all four stage values.
- Replaced the constant with position-aware stages based on the target track's position in the arc queue:
  - first 20%: warm-up;
  - 20–55%: build;
  - 55–85%: peak;
  - final 15%: closing.
- Queues shorter than eight tracks retain the documented short-set behaviour: no artificial warm-up/closing phase; stage remains peak.
- Updated stage labels to “Warm-up”, “Build”, “Peak” and “Closing”.
- This changes planner eligibility for stage-gated drops/scratches/fake-outs in full-length arc playlists. It does not change the DSP graph.

### Regression tests
- Added `scripts/verification/set-stage.test.mjs` covering a 20-track progression, short queues, non-arc mode, unknown track IDs and labels.
- Source commit: `4e0822bb84b028ac41b62c14416c068c0bab88df`.
- Test commit: `66cd840dd2d23ca5f077cf5cc9754a010a543cda`.
- GitHub Actions run [#380](https://github.com/fakeguru69/DJ-Mix/actions/runs/52982275296) passed at commit `8066685`; TypeScript, unit tests, production build and Chromium audio regression all succeeded. The subsequent CI-workflow-only commits add the Mix Lab render job and are awaiting their own run.
- Required next check: rerun Mix Lab after the stage change. Its planner will now see warm-up/build/peak/closing instead of peak for every song, so the old 14/19 report is a pre-fix baseline, not a result for this revision.

### Validation boundary
- The thresholds are a first explicit position-based policy, not a claim that every playlist's musical energy arc is ideal. Evaluate stage distribution and technique choices on different playlist lengths before locking the thresholds.
- No real-music or phone performance result is added by this source fix.


### Stage 35 — add the production-engine Mix Lab to CI
- The previous CI pipeline did not execute `scripts/mixlab/run.py`; its 14/19 report was a manually run baseline from before Stage 34.
- Added a dedicated CI step that installs an isolated Python Playwright environment, starts Vite on port 3200, and runs the existing Mix Lab browser harness against the production `DjAudioEngine`.
- The harness renders every adjacent handover in the synthetic 20-track corpus and records the per-technique choices and musical fault metrics. It does not create a duplicate test engine.
- This first CI integration intentionally preserves the current mono 22.05 kHz corpus and current judge logic. Stereo 48 kHz, broader technique-branch coverage and physical-device tests remain separate follow-up work.
- Workflow commits: `cd07073` (add runner), `af52901` (isolate Python dependencies).
- The ordinary CI run at the Stage 34 code head passed. The new Mix Lab CI job has not yet been confirmed; inspect the Actions run triggered by `af52901` before treating the harness as automated or the new planner result as passing.


### Stage 35 — production-engine Mix Lab result (CI run #52987660979)

- CI completed successfully at commit `140cd8d202ca7cdf91262a8b685047c28e86862a`: TypeScript, unit tests, production build, Chromium audio regression, production-engine Mix Lab render and artifact retention all passed.
- The Mix Lab report was retained as artifact [`mixlab-stage34-52987660979`](https://github.com/fakeguru69/DJ-Mix/actions/runs/52987660979/artifacts/18340060070), containing Markdown and JSON reports (30-day retention).
- Latest synthetic-corpus outcome: **9/19 handovers pass every judge check (47%)**. Fault totals: 7 harmonic clashes, 2 blend entries on a singer, 2 loudness jumps. Beat-grid judge reported 0/20 songs measured wrongly.
- Production key-lock buffer was observed on 14/19 handovers; where used, the report's maximum residual pitch offset was 0.13 semitones. This is not a 14/19 key-lock success rate: the other five cases have not yet been individually classified as below the preparation threshold, not requiring correction, or preparation/selection failures. The next diagnostic must report the expected-lock predicate and actual selected buffer per handover.
- The harness still uses synthetic mono 22.05 kHz tracks. Its 47% result is a useful regression signal, not a production-music quality score or a phone performance result.
- This result supersedes the Stage 33 pre-fix 14/19 baseline for the current Stage 34 planner revision; do not compare the two as like-for-like.
- Follow-up priority: complete the actual-control interaction/AudioContext regression matrix, then broaden production-engine render coverage and diagnose the five key-lock cases. Keep PR draft and unmerged.

### Stage 36 — tool reliability verification plan (not yet implemented)

The current CI evidence does not yet establish end-to-end reliability of every user-facing tool. Build browser-driven tests against the real app and production engine, with deterministic local audio fixtures and observable state/audio output. Cover:
- Import/decode, persistence/reload, track selection, play/pause, seek, previous/next and deck switching.
- Crossfader and channel gain; low/mid/high EQ; filter neutral/reset and scheduled sweeps.
- Loop enable/disable and loop-size changes; live FX pads; scratch/scrub start-move-release.
- Manual mix/jump-to-mix, scheduled automatic handover, cancellation/replacement and repeated rapid control changes.
- AudioContext suspend/resume, page visibility restoration, disposal during decode/key-lock work, and no stale source/automation after reset.
- Assertions must check both control state and rendered audio behaviour (gain, frequency response, timing, silence/clicks, clipping and tail decay). A DOM click or snapshot change alone is not proof the sound path works.
- Separate synthetic OfflineAudioContext coverage from physical-device tests. CI cannot certify Android Chrome/iOS Safari performance, thermal headroom, route changes, interruptions or screen-locked playback.
- Do not advance to detection-engine tuning until the tool matrix is passing or each remaining failure is explicitly documented and bounded.


### Stage 37 — independent manual deck mixer controls (implementation pushed; validation pending)

- Added independent low-shelf, peaking-mid and high-shelf manual EQ stages to each deck, with ±12 dB range. These sit after the transition-processing/chopper path, so automated transition EQ no longer shares or overwrites the manual EQ AudioParams.
- Added a separate per-deck channel gain stage after the existing transition/crossfader gain. The channel fader therefore scales the deck's dry output without changing the transition/crossfader automation; already-routed delay/reverb tails intentionally continue after a dry channel cut.
- Added live public engine methods `setDeckEq(A|B, low|mid|high, dB)` and `setChannelVolume(A|B, 0..1)`, plus per-deck snapshot values and touch-sized UI sliders in the Performance panel.
- Manual EQ and channel-volume values are held independently of track state and are not reset by `resetDeckProcessing`, so they persist when the deck loads another track and when a transition resets its processing graph.
- Validation pending: typecheck, unit tests, production build, browser interaction and rendered frequency/gain tests. This stage is not complete until CI proves both control state and actual output response.


### Stage 38 — remove the manual-mixer transition-gain bypass (2026-12-31)

- A source-level graph audit found that the manual mixer factory connected `HIGH → channelGain`, while the production deck separately connected `HIGH → transitionGain → channelGain`. This created two parallel paths: one bypassed transition/crossfader gain and the other passed through it.
- Corrected the shared factory to accept the production transition-gain node and wire one series chain: `manual LOW → MID → HIGH → transition gain → channel fader`. The engine no longer adds a second connection.
- Updated the Chromium OfflineAudioContext regression helper to pass the same transition node into the factory. Added a hard-mute assertion: transition gain at zero must reduce the complete mixer output below the test's near-silence threshold.
- Source commits: `55f22ea` (factory), `d1af60f` (engine), `b5160db` (test topology), `4555019` (mute assertion).
- Prior-head CI run [#52991198964](https://github.com/fakeguru69/DJ-Mix/actions/runs/52991198964) completed successfully: TypeScript, unit tests, production build, 58 Chromium audio assertions and production-engine Mix Lab all passed. The Mix Lab produced 10/19 passing handovers (53%), with 7 harmonic clashes, 2 singer-start entries and 1 two-singer overlap. This CI run predates the Stage 38 graph fix and does not validate it.
- The updated branch head has no GitHub Actions run visible yet. The only combined commit status currently returned is the Vercel build-rate-limit failure. Do not claim the Stage 38 fix is tested or validated until a fresh CI run executes.
- PR #2 remains draft and unmerged. Next gate: run TypeScript, unit tests, production build and the revised Chromium audio regression, then inspect the Mix Lab separately. Follow with an engine-level two-deck test proving deck A/B transition gain isolation, manual EQ/fader independence and lifecycle persistence.


### Project execution order — robustness gates (2026-12-31)

The controlling plan is now `reports/robustness-roadmap.md`. The required order is explicit and sequential:

1. **Audio engine robustness** — current gate. First make every existing tool reliable end-to-end in the real app and production engine, including two-deck isolation, rendered output, lifecycle/race/cancellation/disposal, complete transition coverage and physical-device profiling.
2. **Detection engine robustness** — begins only after Gate 1 exits. Fix unknown-vs-silence semantics, replace weak bass-energy proxies with tested transient/onset features, validate detectors on labelled holdout tracks, define confidence/abstention thresholds and profile phone-chip cost.
3. **DJ technique robustness** — begins only after Gates 1 and 2 exit. Map advertised techniques to actual distinct execution branches, define preconditions/fallbacks, evaluate each branch on stereo 48 kHz and real-track Mix Lab scenarios, then improve musical quality and phone execution.

These are release gates, not parallel feature tracks. Research/specification may proceed, but implementation and claims must not skip a gate. Every stage must record commit, exact evidence class, test counts, corpus/device scope and remaining risks. See [the ordered robustness roadmap](robustness-roadmap.md).

**Current Gate 1 checkpoint:** Stage 38's transition-gain bypass repair is committed. CI run #52991961634 has passed TypeScript, unit tests, production build and the 59-assertion Chromium audio regression step; the production-engine Mix Lab is still in progress. The two-deck isolation suite and full real-app tool/lifecycle matrix are not yet complete. Gate 1 remains open; Gates 2 and 3 are blocked from production implementation until Gate 1 exit criteria pass.


### Stage 39 — rendered two-deck mixer isolation regression

- Extended the Chromium OfflineAudioContext regression to render Deck A and Deck B through two independent instances of the production manual-mixer factory in one shared stereo output graph.
- Added four hard assertions:
  1. Muting Deck A's transition gain silences A while B remains at baseline.
  2. Muting Deck B's transition gain silences B while A remains at baseline.
  3. Boosting Deck A's LOW EQ changes A while leaving B's high-frequency output unchanged.
  4. Muting Deck A's channel fader leaves Deck B's output unchanged.
- Updated the reported Chromium regression count from 59 to **63**.
- This covers the factory topology used by the production engine, but it is not yet a full engine-level integration test of both decks' actual runtime state, and it does not cover FX-send isolation, lifecycle persistence or the complete user-facing tool matrix.
- A push of this stage triggers a fresh CI run. Until that run completes, the 63 assertions are implemented but **not yet verified**.
- The required project order is recorded in [reports/robustness-roadmap.md](robustness-roadmap.md): (1) audio engine robustness, (2) detection engine robustness, (3) DJ technique robustness. Gate 1 remains active; Gates 2 and 3 are blocked pending its exit criteria.


### Stage 40 — production-engine manual control persistence

- Added a Chromium browser regression that instantiates the actual `DjAudioEngine` with a real browser `AudioContext` and accesses the two constructed production deck graphs.
- Applies distinct LOW/MID/HIGH EQ and channel-volume values to both decks, waits for scheduled AudioParam targets to settle, and asserts all eight values are independently applied.
- Calls the production `resetDeckProcessing` path on both decks and asserts all eight manual values remain intact. This verifies that transition/track processing reset does not overwrite the user's manual mixer settings.
- Updated the reported browser regression count from 63 to **73** (10 added assertions: eight application checks and two per-deck reset-persistence checks).
- Scope is production-engine node state in Chromium. It does not yet prove persistence across actual track reload, measure acoustic output after reset, or cover context interruption/disposal races.
- The Stage 39 CI run is still in progress on its earlier commit. Stage 40 has a newer head and requires its own fresh CI run; this stage is implemented but **not yet verified**.


### Stage 41 — manual mixer UI state before audio initialization

- Found a real UI-state defect while auditing the tool path: `setDeckEq` and `setChannelVolume` stored values before an AudioContext existed but returned without emitting a snapshot. In addition, `getSnapshot()` reported neutral EQ/fader values whenever deck nodes had not yet been created. Since the PerformancePanel sliders are controlled by the snapshot, users opening the FX deck before first playback could move a slider and see the control snap back or fail to display the stored setting.
- Fixed both setters to emit snapshots regardless of AudioContext state, while only scheduling AudioParam automation when the corresponding production deck node exists.
- Changed snapshot construction to read persistent per-deck manual control state even when deck nodes are not initialized.
- Added two browser assertions: setters emit the updated state before audio initialization, and a direct pre-init snapshot includes both decks' manual MID/HIGH EQ values.
- The Stage 40 production-node persistence tests remain; total Chromium assertion count is now **75**.
- Updated the headless Chromium launch policy to allow AudioContext autoplay, because this test suite now exercises real-time AudioParam scheduling and needs a running context rather than an autoplay-suspended context.
- The new code and tests are committed, but the latest CI run has not yet completed. No pass is claimed for Stage 41.


### Stage 42 — cancel local-file import after engine disposal

- Identified an asynchronous lifecycle race in `importLocalFiles`: disposal during the 30 ms staging delay, file read, decode or analysis could allow the loop to continue after the engine was torn down. In particular, a decode completing after `dispose()` could repopulate the cleared buffer cache.
- Added disposed checks before starting each file and after each awaited boundary before further work, cache insertion or IndexedDB persistence.
- Added a browser race regression with a deliberately deferred `File.arrayBuffer()`: begin import, dispose the engine while the read is pending, release the read, and assert that the import is cancelled without returning a track or misreporting a decode failure.
- Added two assertions and updated the Chromium suite count from 75 to **77**.
- This closes the local-file import/disposal race tested here; other asynchronous decode, key-lock, scheduled transition and browser interruption races remain in the Gate 1 matrix.
- Latest head requires fresh CI. Stage 42 is implemented but **not yet verified**.


### Stage 42 follow-up — close all import teardown boundaries

- Tightened the Stage 42 guard after review: a disposed engine now refuses a new `importLocalFiles` call before `ensureContext()`, checks again after IndexedDB persistence before returning a track, and does not append a file to the failure list when an asynchronous operation rejects after disposal.
- The existing deferred-read regression exercises the key race. A dedicated post-save and reject-after-dispose regression is still desirable; this stage's current 77 assertions do not cover those two paths independently.


### Stage 42 follow-up — remove orphaned audio if disposal races IndexedDB save

- Closed the remaining import teardown edge: if disposal occurs while `saveAudioBlob` is already in flight, the completed write is now deleted before the cancelled import exits. This prevents a local audio blob from being left orphaned without a corresponding library track.
- This cleanup path is implemented but does not yet have a dedicated forced IndexedDB transaction-race assertion; the existing deferred file-read test covers cancellation before decode/persistence.


### Stage 43 — production crossfader response

- Extended the actual `DjAudioEngine` browser integration regression to exercise `setCrossfader` on live production deck nodes.
- At centre, asserts equal-power gains of approximately (1/\sqrt{2}) per deck.
- At the left endpoint, asserts Deck A is at unity and Deck B is effectively muted; at the right endpoint, asserts the inverse.
- Added three assertions. Total Chromium suite count is now **80**.
- This checks control-to-AudioParam response and isolation endpoints in the production engine; it does not yet render two actual deck source buffers through the complete production engine during crossfader motion.
- Latest changes require a fresh CI run. Stage 43 is implemented but **not yet verified**.


### Stage 43 — CI parse failure and correction

- CI run [#52993428332](https://github.com/fakeguru69/DJ-Mix/actions/runs/52993428332) completed with failure. TypeScript, unit tests and production build passed; the Chromium regression page failed to compile because the newly added delayed-import test redeclared the existing top-level `disposalEngine` identifier.
- This was a test-harness syntax failure, not an audio assertion failure. The browser suite did not execute, and the Mix Lab steps were skipped. No browser or Mix Lab pass is claimed for this run.
- Renamed the delayed-import test instance to `delayedImportEngine` in commit `c2687f9`.
- Updated `scripts/verification/README.md` to document the 80 implemented browser assertions and their coverage/limitations. Updated `reports/robustness-roadmap.md` with the exact CI failure and ordered gate status.
- The next CI run on the corrected documentation/test head must pass before Stage 43 is considered verified. Gate 1 remains active; Gate 2 and Gate 3 remain blocked by the mandatory sequence.


### Stage 44 — corrected-head CI and Gate 1 persistence review

- Corrected-head PR CI run [#52993825405](https://github.com/fakeguru69/DJ-Mix/actions/runs/52993825405) completed successfully: TypeScript, unit tests, production build, Chromium audio regression suite (**80 assertions**) and production-engine Mix Lab runner all completed without a CI step failure.
- The retained Mix Lab report is a separate quality result, not a pass: **9/19 handovers (47%)** passed every judge check. Faults: clashing notes in 7 handovers, singer-entry collisions in 2, and loudness jumps in 2. Production key-lock was used in 14/19; maximum residual pitch offset was 0.13 semitones. The beat-grid subcheck reported 0/20 songs measured wrongly. This is a 19-handover Stage 34 fixture run, not proof of all techniques or real-device performance; it does not change the gate order.
- The duplicate push-triggered CI run was still executing its Mix Lab step at the last poll; the PR-triggered run is the completed result above.
- Gate 1 code review found a startup race worth closing: the asynchronous IndexedDB library hydration can replace React track state after the app has mounted. A local import completed before the IndexedDB read resolves could therefore be overwritten by the later `setTracks(idbTracks)`. This is a code-path finding, not yet a reproduced browser regression or a confirmed data-loss incident. Next step is to gate/serialize startup hydration and import, then add a deterministic browser test that delays the metadata read and imports a track before releasing it.
- No Gate 2 detector changes or Gate 3 technique tuning were made. Gate 1 remains open; physical Android/iOS device evidence remains absent.
