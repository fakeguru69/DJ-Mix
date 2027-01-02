# DJ-Mix Engineering Roadmap

**Repository:** `fakeguru69/DJ-Mix`  
**Default branch:** `main`  
**Working branch:** `repair/audio-engine-stage-1-envelope-validation`  
**Updated:** 2027-01-02

## Product objective

Build a dependable automatic DJ mixing web product that can analyse tracks, choose musically appropriate transitions, and execute them cleanly in real time on phone-class hardware. Reliability and musical quality take precedence over adding effects or UI features.

## Mandatory work order

1. **Audio engine robustness** — signal integrity, routing, timing, gain, effects, lifecycle, performance and output quality.
2. **Detection engine robustness** — beat grid, tempo changes, downbeats, key/harmony, vocals, kick/bass, sections, drops and confidence.
3. **DJ technique robustness** — candidate generation, phrase-aware transition selection, technique execution, playlist flow and musical judgement.

Do not advance the priority order merely because a later area is more visible or exciting. Detection and technique work may be prototyped in parallel only when it does not distract from closing audio-engine P0 defects.

## Stage 1 — Audio engine correctness (active)

### A1. Crossover filter Q and response
- [x] Correctly interpret Web Audio lowpass/highpass `BiquadFilterNode.Q` as a dB resonance value.
- [x] Use `20 * Math.log10(Math.SQRT1_2)` (approximately -3.0103 dB) for each Butterworth second-order section.
- [x] Correct the misleading Web Audio Q comment.
- [x] Add a deterministic mathematical response regression check for the cascaded low-pass/high-pass sections and their summed magnitude.
- [x] Run TypeScript/build checks in CI: TypeScript, mathematical regression and production build passed on the latest completed run.
- [x] Validate the standalone rendered Web Audio LP4/HP4 response and phase in Chromium OfflineAudioContext. On CI run `53042583802`, each cascaded branch measured -6.021 dB at 120 Hz; the complex sum was 0.000 dB, independent impulse DFT sum was 0.000 dB, and worst summed-response deviation was 0.000 dB across 0.1×–10× crossover (limit ±0.35 dB). Stereo anti-phase preservation also passed. Physical-device, listening and full production deck-graph validation remain outstanding.

### A2. Bass and stereo integrity
- [ ] Trace all programme and bass-source connections end-to-end. Loop/drop-tease source routing is repaired, but full effect/one-shot routing remains open.
- [x] Added Chromium OfflineAudioContext anti-phase stereo preservation regression. Mono, correlated and partially correlated stereo listening/measurement cases remain outstanding.
- [x] Removed forced mono fold-down from the bass crossover path to preserve stereo channel content; downstream mono-PA compatibility remains a separate mastering/system concern.
- [ ] Measure bass level and cancellation before/after the routing decision.

### A3. Routing completeness
- [ ] Audit every transition-created source (loops, rolls, teasers, backspin and one-shots).
- [x] Ensure loop-build, loop-tighten, intro-loop and drop-tease sources reach both full-band and bass crossover paths.
- [x] Add source-level regression assertions for loop and drop-tease branch routing. Rendered bass-level and duplicate-signal tests remain outstanding.

### A4. Audio-clock scheduling and effects
- [ ] Replace wall-clock timers for audible event boundaries with AudioContext-clock scheduling.
- [x] Guard transition-completion cleanup with `AudioContext.currentTime`: wall-clock timers now re-check the audio clock and reschedule while it is suspended or behind the scheduled handover. Browser interruption/resume and physical-device validation remain outstanding.
- [ ] Give each AudioParam automation envelope a single owner per event; cancel/hold prior automation before scheduling a new envelope.
- [ ] Fix and test echo-tail feedback automation, slip-roll dry duplication and drop-tease fade.
- [x] Replace immediate sweep filter-type mutation with stable parallel HP/LP branches and AudioParam gain automation. Rendered timing, phase, level and transition-peak validation remain outstanding.
- [ ] Bound feedback and prove tails decay.
- [ ] Test loop boundary clicks and scheduling under main-thread load/backgrounding.

### A5. Gain, loudness and output protection
- [ ] Measure channel-aware loudness and true peak; do not treat sample peak or one-channel RMS as a loudness standard.
- [ ] Add gain staging and overlap-aware gain envelopes.
- [ ] Avoid relying on the current aggressive compressor as a true-peak limiter.
- [ ] Test clipping, loudness jumps, correlated-signal summation and FX tail peaks.

### A6. Lifecycle and phone performance
- [ ] Verify AudioContext and OfflineAudioContext cleanup separately.
- [x] Make key-lock readiness explicit; transition awaits the matching render and discloses pitch-shifted fallback on render failure. Owner-scoped invalidation now discards stale render output before full-track copy; actual OfflineAudioContext work remains uninterruptible. Runtime lifecycle, latency and fallback behaviour still need tests.
- [x] Expand key-lock cache identity to include both tracks, rate, entry, bars, outgoing BPM, hold/glide timing and buffer format. Other processed-buffer caches still require audit.
- [ ] Bound decoded audio, analysis buffers, worker memory and concurrent jobs.
- [ ] Test suspend/resume, interruption, track changes and low-memory behaviour.

## Stage 2 — Detection engine robustness (after audio P0)

- [ ] Replace crude downsampling with anti-aliased resampling.
- [ ] Track local tempo and beat phase, not only one global BPM.
- [ ] Estimate downbeats, meter/phrase confidence and tempo drift.
- [ ] Add confidence and ambiguity for key detection; support section-level harmonic changes.
- [ ] Improve vocal activity and phrase-boundary resolution; distinguish unknown from confidently absent.
- [ ] Separate kick/transient detection from sustained bass energy.
- [ ] Improve section, breakdown, build and drop detection.
- [ ] Build a labelled evaluation set with royalty-free or user-authorised audio and difficult edge cases.
- [ ] Report precision/recall, timing error, confidence calibration and phone CPU/memory/latency.

## Stage 3 — DJ technique robustness (after detection P0)

- [ ] Generate multiple cue-point and duration candidates per track pair.
- [ ] Reject candidates with hard timing, pitch, vocal, bass, loudness or harmonic conflicts.
- [ ] Rank surviving candidates with transparent, calibrated features and confidence penalties for missing analysis.
- [ ] Evaluate rendered transitions rather than relying only on planner heuristics.
- [ ] Differentiate techniques by actual audible behaviour; remove misleading labels where implementations are equivalent.
- [ ] Optimise playlist-level energy, key movement, genre/groove continuity and transition variety.
- [ ] Add user corrections/feedback only after the automatic baseline is reliable.

## Verification policy

Every stage must record:
- exact branch and commit SHA;
- files changed;
- defect/root cause and chosen design;
- tests actually run, exact commands and outputs;
- tests not run and why;
- measured results and remaining risks.

Never label a feature "fixed" based only on a successful TypeScript build. Separate source inspection, unit tests, offline rendering, browser testing and listening validation.

## Acceptance targets (provisional; calibrate with listening)

- No unintended clipping or runaway FX.
- No unexplained discontinuity at handover; target loudness change within ±3 dB for transitions classified as level-matched.
- Beat alignment target within 10 ms where the detector confidence supports such precision.
- No unintended dual-bass conflict for bass-swap techniques.
- No unintended vocal overlap for transitions explicitly classified vocal-safe.
- No audible loop-boundary click.
- No silent fallback to pitch-shifted playback when key lock is required.
- All acceptance claims must include reproducible test evidence.

## Current stage record

### Stage 1 — Audio engine repairs
- Commits: `9385bf3` (roadmap), `9784264` (Q correction), `70a7783` (response regression), `eefddf0` (test path correction), `4cc6f03` (loop/tease routing), `50e593e` (routing regression assertions), `7bd4447` (Chromium crossover regression), `a6949dc` (roadmap update), `5b26d88` (stereo bass preservation), `b1d8431` (stereo browser regression), `2547d30` (mono-fold-down guard).
- Regression script: `node scripts/check-crossover-response.mjs` (wired to `npm test`) and Chromium render script `scripts/verification/run-crossover-browser.mjs` both pass on `923ef27`. The standalone rendered cascade matches the expected Linkwitz–Riley 4th-order response; the production deck graph and physical devices still need validation.
- Mathematical cross-check performed independently: ideal cascaded LP4 + HP4 response sums to approximately 0 dB across 0.1–10× crossover. This does not prove browser AudioContext rendering.
- Loop and drop-tease routing: corrected both to feed the full-band path and crossover/bass path; source-level assertions added. Forced mono bass fold-down removed; Chromium anti-phase stereo preservation regression added. Remaining: rendered bass-level under varied stereo correlations and physical-device measurements.
- Corrected finding: `BiquadFilterNode.Q` for lowpass/highpass is a dB resonance parameter; the earlier linear-Q interpretation was wrong. The correct Butterworth value is -3.0103 dB.
- Latest relevant commit: `6bc6a14354498ebbe5f2532451f6cc6c31534030` (render-test measurement window/diagnostics).
- Branch: `repair/audio-engine-stage-1`
- Status: standalone Chromium crossover regression now passes on `923ef27`; Stage 1 remains active because production graph, device/listening, loudness, timing and lifecycle gates are still open.


### Key-lock readiness correction (commit `b7624b0`)
- Changed key-lock preparation jobs to retain their Promise as well as the completed buffer.
- `executeTransition()` now waits for the exact key/rate/entry/bars render before scheduling an overlapping incoming deck when pitch correction is materially required.
- If rendering fails, playback continuity is retained but the engine surfaces an explicit banner that the transition will use pitch-shifted playback; it no longer silently presents this as key-locked.
- Generation/play-state is checked after the await so an aborted/stopped mix does not continue scheduling stale work.
- Verification: pending CI typecheck, unit tests and production build. Audio timing/listening verification remains outstanding.

### Chromium crossover investigation update (commit `4797422`)
- The browser regression still fails materially: measured summed response is +7.435 dB at 120 Hz, despite the ideal mathematical model passing. This is not being waived or hidden.
- The browser test now routes LP and HP outputs to separate OfflineAudioContext channels and logs each branch's RMS response plus their manually summed response. This distinguishes filter response from implicit GainNode/channel summing behavior.
- The underlying cause is not yet established. Do not change the acceptance threshold or mark the crossover complete until the branch measurements identify the defect and the corrected render passes.
- Key-lock readiness fix is in `b7624b0`; its CI verification was superseded by subsequent commits before completion. Re-run on the latest head.

### Loop boundary scheduling correction (commit `2abc1d7`)
- `loop_bridge` and `loop_roll` now enable `AudioBufferSourceNode.loop` immediately after setting loopStart/loopEnd, allowing the Web Audio render thread to handle the first loop boundary instead of relying on a delayed `window.setTimeout` callback.
- `loop_roll` still changes `loopEnd` halfway through via a wall-clock callback. This remains a known timing weakness because `loopEnd` is not an AudioParam; a future robust implementation needs a pre-scheduled replacement source/crossfade or another audio-clock-safe strategy.
- Verification: pending CI. No claim of audible click-free loop behavior until rendered boundary tests exist.

### Regression coverage extension (commit `8fa182b`)
- Added source-level guards proving loop_bridge and loop_roll arm their initial loop boundary directly on the Web Audio source.
- Added source-level guards proving transition execution awaits key-lock rendering and explicitly discloses fallback when key-lock rendering fails.
- These checks protect the intended control-flow invariants; they do not replace browser-rendered timing tests, physical-device tests, or listening tests.
- Verification: pending CI on latest branch head.

### Scheduled filter sweep correction (commit `d6bc4c9`)
- Replaced immediate `BiquadFilterNode.type` mutation with permanently wired high-pass and low-pass sweep branches plus a dry bypass branch.
- Sweep branch gain selection and cutoff automation now use AudioParam scheduling at the requested audio-context time. A future sweep no longer changes the outgoing deck's filter type immediately.
- Deck reuse resets the parallel sweep mix to dry at its scheduled playback start, preventing a prior outgoing-deck sweep from contaminating the next incoming track.
- Added source-level regression guards for stable branch topology and scheduled gain crossfade.
- Verification: pending CI on latest branch head. Rendered sweep tests (including timing, response and transition peak) are still required; the new parallel paths may need gain/phase tuning based on browser measurements.

### Chromium crossover measurement investigation (commits `b8be1e0`, `d9c2247`)
- CI on `60a17a6`: TypeScript, unit tests and production build passed; Chromium rendered crossover test failed. At 120 Hz it reported LP and HP branch levels both +1.414 dB and summed +7.435 dB. The stereo preservation check passed (L/R RMS 0.515, correlation -1.000).
- The previous browser harness routed both branches through a ChannelMergerNode and estimated gain from a short-window RMS. This does not provide a sufficiently clean diagnostic of each branch's complex transfer response.
- Reworked the harness to render each branch independently in mono OfflineAudioContexts, estimate its complex gain by sine/cosine least-squares projection (including finite-window cross terms), and sum the complex responses so phase is preserved.
- This is a measurement-method correction, not a fix to the crossover. The response tolerance remains unchanged. Next: run CI on the new harness; if the rendered result still fails, inspect actual Web Audio filter coefficients/response and the production deck crossover topology before changing audio parameters.
- Stage gate remains closed: do not claim crossover or Stage 1 complete until rendered response and listening/device checks pass.

### Crossover follow-up: isolate transfer measurement (commit `4cb2c20`)
- The phase-aware independent-branch test still failed: LP and HP each measured +1.414 dB at 120 Hz, and the summed response was +7.435 dB. The out-of-band readings also showed a suspicious +2.741 dB at 60 Hz and 240 Hz. This is not consistent with the expected passive low-pass/high-pass response and is not being accepted as a valid crossover result.
- Updated the browser harness to capture the unfiltered oscillator and filtered output simultaneously in separate channels of the same OfflineAudioContext, then calculate the complex transfer ratio. This removes reference oscillator phase and finite-window normalization as possible causes of the previous measurement artefact.
- The updated harness still needs a fresh Chromium CI run. If it continues to report an impossible response, inspect the channel-merger/output channel layout and use BiquadFilterNode.getFrequencyResponse as an independent browser-side coefficient check before touching production EQ values.
- No production crossover parameter has been changed in response to the anomalous measurement. Stage 1 remains blocked on a valid rendered response.

### Reproducible synthetic reverb (commit `29561bb`)
- Replaced `Math.random()` in the generated stereo reverb impulse with a fixed-seed xorshift sequence. The impulse is now reproducible across reloads and automated tests while preserving a deterministic stereo noise response.
- This is a testability/reproducibility improvement, not a claim that the reverb is acoustically realistic or fully tuned. Further work: assess decay profile, spectral shaping, stereo decorrelation and CPU/memory cost on phone-class devices.

- Added a source-level regression guard in `scripts/check-crossover-response.mjs` to prevent the generated reverb impulse from reverting to unseeded `Math.random()` noise (commit `8fca66a`).

### Independent coefficient diagnostics (commits `fa317c7`, `cc23413`)
- Added `BiquadFilterNode.getFrequencyResponse()` coefficient-response calculations alongside the rendered sine-transfer measurements in Chromium. CI output will now show rendered summed response and coefficient-derived summed response side by side.
- This should distinguish an actual filter coefficient/configuration issue from an OfflineAudioContext render/measurement/channel-routing issue. The acceptance tolerance remains unchanged. Awaiting a CI run for the latest head.

### Key-lock cache identity correction (commits `b2cb2c0`, `2fa3e8d`)
- Audit found the key-lock cache identity omitted the outgoing track/BPM and used coarse rounding for rate and entry position. Two transitions could therefore reuse a render produced with different hold/glide timing when incoming track/rate/entry/bars happened to match.
- Expanded the cache identity in both prewarm and execution paths to include incoming and outgoing track IDs, precise rate/entry values, bars, outgoing BPM, derived hold/glide durations, and buffer sample rate/length. Both paths construct the same identity from their respective transition inputs.
- Added source-level regression guards for both sides of the identity. This reduces stale-render reuse risk; runtime cancellation, memory and long-render latency still need dedicated tests.


### CI result and next audio-engine fixes (2027-01-01; commits `2b7de6a`, `f77e421`)
- CI run `53040241429` completed **failure** on head `5dbb1a5d13146cc0c3803d1a73b3e5cf6cdf9121`. TypeScript, unit tests and production build passed; Playwright and Chromium installation passed; the Chromium OfflineAudioContext crossover regression failed.
- Exact browser measurements: stereo preservation passed (L/R RMS 0.515, correlation -1.000). Rendered summed response was +0.100 dB at 12 Hz, +2.741 dB at 60 Hz, +7.435 dB at 120 Hz, +2.741 dB at 240 Hz and +0.100 dB at 1200 Hz. At 120 Hz each branch measured +1.414 dB. The harness's `getFrequencyResponse()` coefficient calculation also reports implausible +7.093 dB at 12 Hz and +8.190 dB at 120 Hz. This strongly suggests the coefficient diagnostic or its phase/gain interpretation is itself wrong, but the rendered measurement also remains unexplained. Neither result is accepted as a valid crossover response.
- Next crossover investigation: validate the raw `getFrequencyResponse()` dB and phase values for each single biquad independently against a known reference; test a single low-pass and high-pass section before cascading; verify phase sign/units and the complex-sum calculation. Keep the ±0.35 dB acceptance limit unchanged. Do not alter production crossover Q or gain to compensate for a broken diagnostic.
- Backspin gain staging: `fireBackspinBuffer()` now accepts an initial gain and scales its exponential tail relative to that gain. The transition passes `outLevel * 0.24`, so the reverse-buffer FX no longer bypasses the outgoing deck's intentional attenuation with a fixed 0.85 gain.
- Live slip-roll release: cancel prior deck-gain automation, hold the deck muted through the roll, then restore its level with a 12 ms AudioContext-clock ramp instead of an instantaneous gain step.
- Added source-level regression guards for the backspin gain relationship and slip-roll release envelope. These are source assertions only; rendered peak, loudness, roll-end click and FX overlap tests remain necessary.
- Current commits from this increment: `2b7de6a` (audio fixes), `f77e421` (regression guards). CI for these commits has not yet run. Do not mark either change fully validated until CI and rendered tests pass.
- Stage order unchanged: finish audio-engine P0 correctness and rendered validation first; only then advance to detection robustness, followed by DJ technique robustness.


### Regression-guard harness correction (commit `80f7a69`; 2027-01-01)
- CI run `53040567412` on head `0cb4fdf6f5a7e8ab740cc71ff2833befd07f58b8`: TypeScript passed; unit tests failed because two newly added source guards over-escaped their regular expressions and therefore did not match the actual source text. Production build and Chromium render were skipped by the workflow after the test failure.
- Corrected the new guards to use direct source-string checks. This is a test-harness correction, not a change to audio behaviour.
- The corrected guard commit is `80f7a69`. Its CI has not yet completed. The crossover browser failure from run `53040241429` remains unresolved and is still a Stage 1 gate.
- Echo audit also found shared feedback automation in live echo_freeze, transition defaults, spiral_riser, dub_brake and echo_out. In particular, the generic transition feedback value of 0.2 is scheduled at the same transition start that echo_out later expects to control with its own tail envelope. Before changing it, map event ordering and add a rendered feedback-envelope/tail test; do not make a speculative global change.


### Latest browser rerun and crossover isolation (2027-01-01; commits `78488fc`, `fd28320`)
- CI run `53040663578` on head `e9c7743`: TypeScript, source-level unit tests, production build, Playwright setup and Chromium installation all passed. The rendered Chromium crossover test still failed.
- Rendered summed response remained +0.100 dB at 12 Hz, +2.741 dB at 60 Hz, +7.435 dB at 120 Hz, +2.741 dB at 240 Hz and +0.100 dB at 1200 Hz. At 120 Hz each rendered branch measured +1.414 dB. Anti-phase stereo preservation continued to pass (L/R RMS 0.515, correlation -1.000).
- The coefficient-sum diagnostic remains inconsistent (e.g. +7.093 dB at 12 Hz), so it cannot be treated as a trusted oracle. Added single-biquad rendered measurements at each frequency to determine whether the anomaly exists in one Web Audio section or only in cascaded sections. This is diagnostic-only; no production crossover values changed.
- The current test does not prove the production graph because it constructs a simplified two-branch graph. After isolating the browser behaviour, add a rendered test for the exact deck topology: two high-pass stages on the full-band path and two low-pass stages on the bass path, including the actual crossover controls and gain nodes.
- Stage 1 remains blocked. No detection-engine or DJ-technique stage work is authorised until the crossover and other audio P0 gates are resolved with reproducible evidence.


### Deck-reuse sweep reset correction (in progress)
- Audit finding: `resetDeckProcessing()` reset the conventional EQ/filter nodes but omitted the permanent parallel sweep dry/high/low gains and sweep cutoff frequencies. A deck reused after a sweep could carry the previous track's spectral state into the next track.
- Correction added: cancel scheduled values for all three sweep gains; restore dry=1, HP=0, LP=0; cancel cutoff automation and restore HP=20 Hz / LP=20 kHz at the deck reset audio time.
- Regression guard added to assert all reset/cancel operations remain present.
- Verification: CI pending for this increment. The Chromium crossover response remains an independent failing P0 blocker; no acceptance threshold has been widened.


### Deck-reuse sweep reset CI correction (2027-01-01)
- CI run `53041092930` for commit `d698871641a69457b1ad3bbc9c62f8be92d948d1` passed TypeScript but failed the unit/source regression test. The implementation used a loop over the three gain nodes, while the new guard incorrectly expected three separate explicit calls. The production reset code was present; the guard was over-specific.
- Corrected the guard to assert the three-node iteration and its shared `node.gain.cancelScheduledValues(now)` call, plus each explicit gain/cutoff reset. This changes test matching only, not audio behaviour.
- The browser crossover regression was skipped because unit tests failed first. Crossover remains an unresolved Stage 1 P0 gate.


### Chromium crossover diagnostic root cause — Web Audio response units (2027-01-01)
- CI run `53041265251` completed with failure. TypeScript, unit tests, production build, Playwright setup and Chromium installation passed; the rendered crossover regression failed.
- The coefficient diagnostic contained a definite unit bug: `BiquadFilterNode.getFrequencyResponse()` writes linear magnitude values to `magResponse`, not decibels. The harness incorrectly converted those linear values using `10 ** (value / 20)`. At the 120 Hz crossover, a correct Butterworth magnitude near 0.707 was therefore misread as +0.707 dB. This explains the implausible coefficient-derived +7 to +8 dB sum and is now corrected to use the linear magnitude directly with the returned phase.
- Important: this correction does NOT yet explain or clear the separately rendered sine-projection failure, which still reports +7.435 dB at crossover. The test will now print corrected coefficient-derived branch and summed levels so they can be compared against the rendered measurement. Do not claim the crossover is fixed until the independent rendered response and production topology are validated.
- The run also confirms the sweep reset regression guard is now passing; the browser test was the only failing step.


### Chromium sine-render isolation correction (2027-01-01)
- Follow-up to commit `2b25c61`: removed the two-channel ChannelMergerNode reference path from the rendered transfer measurement. The filtered oscillator now renders directly to a mono OfflineAudioContext destination; its known unit-amplitude sine is fitted with a two-basis least-squares projection to recover real/imaginary transfer coefficients.
- Rationale: the previous reference/merger arrangement added avoidable channel-routing and ratio-normalisation variables to a test intended to measure a single biquad. The corrected coefficient path already uses linear magnitude plus phase from `getFrequencyResponse()`; the direct mono render is intended to provide an independent comparison.
- This is still diagnostic code. The actual LP4/HP4 response and production deck topology remain unaccepted until a fresh Chromium CI run passes and the production graph is covered.


### Echo-out feedback ownership correction (2027-01-01)
- Confirmed scheduling conflict in transition setup: shared setup cancels feedback automation and schedules generic feedback=0.2 at now; the echo_out branch scheduled its intended 0.62 at throwAt (often earlier than now) and then again only at now + 2 beats. The generic 0.2 event therefore won at the transition start, suppressing the initial echo feedback envelope.
- Correction: echo_out now explicitly schedules 0.62 at now as well as at the throw point and two-beat hold, before its existing ramp down to 0.05 at the tail end. Other techniques retain the shared 0.2 setup.
- Added a regression guard for throw-point feedback, transition-start ownership, and tail decay. This is a source-level scheduling regression only; a rendered OfflineAudioContext feedback-envelope and tail-energy test remains required.
- CI: latest browser diagnostic run was still in Chromium installation at time of this commit; its run may be cancelled by this new branch update. Re-run the full workflow against this commit.
- Stage 1 remains blocked on rendered crossover response and broader audio P0 gates.


### Chromium crossover: confirmed real response anomaly (2027-01-01)
- CI run `53041659168` for `be98a47` completed: TypeScript, unit tests, production build, Playwright installation and Chromium installation passed. The browser crossover test failed at 120 Hz: summed response +7.435 dB (limit ±0.35 dB). Stereo anti-phase preservation passed (L/R RMS 0.515, correlation -1.000).
- Corrected coefficient-derived results and independent rendered sine projections agree at every tested frequency. The earlier coefficient-unit and channel-merger hypotheses were not the cause of the +7.435 dB result. At crossover, both LP and HP single sections measure +0.707 dB, and cascaded branches +1.414 dB each; at 60 Hz, LP single +1.107 dB / HP single -10.934 dB. This is inconsistent with the expected Butterworth section response and requires a deeper Web Audio parameter/response investigation.
- Added raw `getFrequencyResponse()` magnitude/phase and actual `frequency`/`Q` property diagnostics at crossover. Next step is to compare those raw values with an independent impulse-response DFT and verify the browser's effective parameter values before touching production Q or topology.
- No tolerance was widened and no production crossover values changed. Stage 1 remains blocked.


### Independent impulse-response crossover diagnostic (2027-01-01)
- Follow-up diagnostic review found a harness bug in commit `4fd75bb`: the raw first-stage diagnostic was attached to the accumulated result object and then overwritten by the second cascade iteration. It therefore would not have been printed. Corrected by retaining first-stage values separately and returning them after the cascade.
- Added an independent impulse-response DFT at the crossover frequency. It measures the complex transfer from a rendered unit impulse and does not reuse the oscillator sine projection or `getFrequencyResponse()` API. The next CI result will compare all three methods and report the actual filter frequency/Q values.
- This is diagnostic only; no production EQ/Q changes and no tolerance change. The crossover remains a Stage 1 P0 blocker.


### Chromium Q sweep required after failed independent DFT (2027-01-01)
- CI run `53042052562` completed with failure in `Render production crossover in Chromium`. TypeScript, unit tests and production build passed; Chromium installed successfully. Rendered sine projection, Web Audio coefficient response and independent impulse DFT all agree: at 120 Hz each single LP/HP section is +0.707 dB, each two-stage branch is +1.414 dB, and the summed crossover is +7.435 dB. Anti-phase stereo preservation passed.
- Historical raw API values at 120 Hz (`Q=+0.707`, `|H|=1.084814`) were consistent with the Web Audio dB interpretation, not a browser defect. This diagnostic observation led to the corrected Q mapping in `923ef27`.
- Added a diagnostic Q sweep (0.25 through 2.0) measuring single-stage rendered response, raw API magnitude and coefficient response. This maps the browser's actual response to Q before any production adjustment. The ±0.35 dB acceptance threshold and production Q remain unchanged.
- `loop_roll` still has a wall-clock `setTimeout` that mutates `AudioBufferSourceNode.loopEnd`; do not replace it with a naive new source until exact source phase/start offset and overlap-free handoff are established. `tightenLoop()` is an existing audio-clock pre-scheduled pattern but its 4/2/1/0.5-beat cascade changes technique semantics and needs a separate safe design.
- Stage 1 remains blocked. Detection and technique work stay gated behind audio acceptance.


### Scheduled loop-source lifecycle cleanup (2027-01-01)
- Found that pre-scheduled loop sources stopped at their AudioContext time but stayed connected and retained in `loopSources` until a later transition, cancellation, or disposal. Repeated loop-build transitions could therefore retain completed source nodes longer than necessary.
- Added `onended` cleanup to disconnect each scheduled loop source and remove it from the retained collection.
- Made bulk cancellation snapshot and clear the collection first, detach `onended`, then stop/disconnect each source. This avoids callback-driven array mutation during cancellation.
- Added deterministic source guards. This is lifecycle hardening, not proof of click-free loop boundaries or phase-continuous `loop_roll`; those still require rendered browser tests and a separate handoff design.
- The Q-sweep CI completed successfully in run `53042583802`; it confirms -3.0103 dB is the Butterworth value and the corrected rendered crossover passes.


### Crossover Q semantics correction — authoritative Web Audio definition (2027-01-01)
- The earlier diagnosis that `BiquadFilterNode.Q` for lowpass/highpass is linear was incorrect. The Web Audio API specification and MDN define this parameter as a resonance value in dB for these filter types. See [MDN Q property](https://developer.mozilla.org/en-US/docs/Web/API/BiquadFilterNode/Q) and [Web Audio API specification](https://www.w3.org/TR/webaudio/).
- Chromium's measured Q sweep confirmed the mapping: `Q=+0.707` produces a +0.707 dB single-section response, while the Butterworth target requires `Q=20*log10(1/sqrt(2))=-3.0103 dB`.
- Corrected production `FLAT_Q` to -3.0103 dB. The ideal RBJ regression continues to use the equivalent linear Butterworth factor `1/sqrt(2)` in its coefficient math; only the Web Audio parameter is expressed in dB.
- Updated the browser test to use the correct dB Q and added negative/zero/positive Q sweep points. The sweep now compares one rendered stage against one coefficient stage, avoiding the earlier two-stage-vs-one-stage diagnostic mismatch.
- This supersedes the previous roadmap statements and commit descriptions claiming that `Math.SQRT1_2` was the correct direct `BiquadFilterNode.Q` value. Do not loosen the ±0.35 dB gate.


### Current Stage 1 checkpoint — crossover gate passed (2027-01-01)
- Latest validated head at this checkpoint: `923ef27a9776bcf901332080224878816bec2f44`.
- CI run `53042583802` completed successfully: TypeScript, unit tests, production build, Playwright/Chromium install and rendered crossover regression all passed.
- Chromium measured LP4 and HP4 branches at -6.021 dB each at 120 Hz; their complex sum was 0.000 dB. Independent impulse DFT gave -6.021/-6.020 dB branches and 0.000 dB sum. Worst summed response across the measured 0.1×–10× sweep was 0.000 dB against the ±0.35 dB gate.
- The earlier positive-Q diagnosis was incorrect and is explicitly superseded: Web Audio lowpass/highpass Q is dB. Production `FLAT_Q` is now -3.0103 dB. The mathematical RBJ model correctly uses the equivalent linear factor 0.7071 internally.
- The loop-source lifecycle cleanup in `7a63b64` disconnects ended scheduled sources and avoids callback-driven mutation during bulk cancellation.
- Remaining P0: full production deck graph response/phase, device listening and phone-class measurements; `loop_roll` still mutates `loopStart/loopEnd/loop` immediately during scheduling and uses a wall-clock timer to tighten `loopEnd`, so it is not yet AudioContext-clock safe. Do not begin Stage 2 until all Stage 1 P0 gates have reproducible evidence.


### One-shot FX graph cleanup (2027-01-01)
- Added `onended` disconnection for the procedural sub-boom oscillator, noise riser, reverse swell, snare-roll hits, scratch strokes and backspin source chains.
- This bounds retained Web Audio graph connections after one-shot FX finish; it does not change audible envelopes or event timing.
- Added deterministic source guards covering each affected FX method. CI must verify typecheck/unit/build and the Chromium crossover gate at the new head.
- Remaining lifecycle audit: slip-roll transition/pad sources, tease/one-shot sources and deck graph teardown. Physical-device and long-session memory profiling remain outstanding.


### Slip-roll and scrub transient cleanup (2027-01-01)
- Added `onended` cleanup to each scheduled live-pad and transition slip-roll slice, disconnecting both the source and per-hit gain node after its scheduled stop.
- Added scrub-source cleanup for source, bandpass and gain nodes. Cleanup clears the current scrub references only when the ending source is still the active scrub source, preventing an older source's delayed `onended` from clearing a newer gesture.
- Added source-level regression assertions for both slip-roll paths and scrub.
- Remaining audio P0 includes safe loop-roll scheduling/phase handoff, full production graph measurement, deck teardown, and device/long-session profiling. This commit does not claim those are solved.


### Drop-tease source cleanup (2027-01-01)
- The scheduled drop-tease buffer source now disconnects on `ended`, after its scheduled stop. It continues to route through both full-band and crossover paths until the event completes.
- Added a source-level regression assertion. This completes cleanup for the inspected one-shot transition FX paths; it does not resolve loop_roll's unschedulable loopEnd mutation.


### CI correction — unique drop-tease test identifiers (2027-01-01)
- CI run `53043027259` caught a TypeScript lint failure in the appended drop-tease regression: its `teaseStart`/`teaseEnd` identifiers collided with existing source-check variables in the same module scope.
- Renamed the new check variables to `dropTeaseCleanupStart`/`dropTeaseCleanupEnd`. No production audio code changed in this correction.
- Rerun required for full typecheck, unit tests, production build and Chromium browser regression.


### Defensive stop/disconnect cleanup (2027-01-01)
- Hardened deck-source and scrub-source replacement so graph disconnection runs in `finally` even if `AudioBufferSourceNode.stop()` throws because a source has already ended.
- Added deterministic regression guards for both deck source slots and scrub replacement.
- This closes a teardown edge case; the loop-roll scheduling problem and the remaining rendered production-graph/device acceptance work are still open.

 
### Loop-technique abort restoration (2027-01-01)
- Found a state-leak in both `loop_roll` and `loop_bridge`: they mutate the currently playing outgoing source's loop properties, but `abortTransition()` only stopped the incoming deck. Aborting could therefore leave the outgoing track unexpectedly looping with altered boundaries.
- Added a snapshot of the outgoing source's original `loop`, `loopStart` and `loopEnd` before either technique mutates them. Abort restores those values only if the same source is still active; successful transition completion clears the snapshot after stopping the outgoing source.
- Added deterministic source guards for snapshot-before-mutation and abort restoration.
- This fixes abort rollback, **not** the existing wall-clock `loop_roll` tightening or its non-AudioContext-scheduled boundary change. Phase-safe scheduled handoff remains open.
- Removed a stale source comment that incorrectly described Web Audio Q as linear; the active constant and tests use dB semantics.


### Latest continuation — 1 January 2027

- CI run `53043340213` on `32b981c` exposed a regression-test selector defect, not a TypeScript error or a demonstrated runtime audio failure: the test searched for a `loop_bridge` `else if` branch, while the implementation intentionally groups `loop_bridge` under the following `else` block. The test boundary now anchors on the existing `// harmonic_fade / loop_bridge` section marker (commit `777c300`). The next CI run must confirm this correction.
- Re-inspection confirms `loop_roll` still uses `window.setTimeout` to mutate `AudioBufferSourceNode.loopEnd`. This remains an unresolved P0 timing defect. Abort rollback prevents persistent loop-state leakage, but it does not make the mid-transition loop tightening audio-clock-safe or phase-continuous.
- Do not replace that timer with an immediate restart or a blind loop-source jump. A safe implementation must derive the outgoing source's exact audio-clock playback position (including its rate ramp), schedule the replacement source at a future `AudioContext.currentTime`, preserve phase/loop-boundary semantics, crossfade only enough to avoid a click, and cancel/restore safely on abort. Add OfflineAudioContext rendered boundary and cancellation tests before accepting it.
- The existing Chromium crossover test is still an isolated filter-path regression. Full production deck graph response/phase/stereo and transition-level measurements remain open. No Stage 2 or Stage 3 work is authorised until Stage 1 P0 evidence is complete.


### CI refresh — 1 January 2027

- Latest workflow run `53043492720` on commit `0060f1a`: dependency installation, TypeScript, unit tests, and production build have passed. Chromium installation is in progress; the rendered browser crossover check has not yet run. Do not describe the full workflow as passing until that final check succeeds.
- The cancelled run `53043469500` did not validate the test-selector correction because a newer push superseded it. The current run is the authoritative validation attempt.
- Code review reconfirmed that the current `loop_roll` changes `loopEnd` from a wall-clock callback. The current deck position helper integrates the linear playback-rate ramp, but a correct source handoff also needs to account for loop wrapping and source scheduling. No unsafe replacement has been committed. Keep this as a P0 blocker and require a rendered regression covering the handoff, cancellation, and boundary clicks.


### Browser regression refinement — 1 January 2027

- Commit `f6f42b9` aligns the browser-rendered stereo preservation check with the production deck's actual `FLAT_Q` value. The prior stereo-only subtest used `Math.SQRT1_2` as a linear Q, which is not the Web Audio dB resonance setting. The subtest now uses `20 * Math.log10(Math.SQRT1_2)`, matching the two production low-pass sections.
- This correction improves fidelity of the stereo-path regression; it does not upgrade the isolated crossover experiment into a full production deck graph test. A production-topology render, full deck routing, and device validation remain outstanding.
- The loop-roll wall-clock `setTimeout` mutation remains a P0 defect. A source handoff must preserve exact phase through the current playback-rate ramp, schedule entirely on the audio clock, and be cancellable without leaving a second source or altered loop state. No runtime workaround has been merged without rendered evidence.
- Stage ordering remains strict: finish Stage 1 audio acceptance before starting Stage 2 detection; Stage 3 technique work follows Stage 2.


### CI execution reliability — 1 January 2027

- Run `53043716102` repeatedly remained in the Chromium installation step after typecheck, unit tests, and production build had passed. The log endpoint did not return usable job output, so the exact stall cause is not confirmed.
- Commit `a484930` removes Playwright's `--with-deps` apt/system-package bootstrap from the browser-install step and adds a 20-minute job timeout. This makes the browser stage less dependent on a long apt operation and prevents an indefinitely running validation job. If Chromium launch later reports missing system libraries, restore only the specific required dependency installation.
- The current browser test measures a standalone two-stage LP/HP crossover and a separate anti-phase stereo path. It does not yet instantiate the complete production deck graph, including the EQ, vocal, sweep, gain, send and master routing. This remains a distinct Stage 1 integration-test requirement.
- Code review identified a coverage hole: the static loop-roll regression currently verifies that looping is enabled, but does not assert that the wall-clock `setTimeout` mutation has been eliminated. The runtime still contains that timer; it remains a P0 defect and must not be marked complete by the current test.
- Do not proceed to detection or technique upgrades until loop-roll scheduling, full production routing, loudness/true-peak, FX overlap, key-lock readiness, and device performance gates have rendered or device-backed evidence.


### Verified browser CI result — 1 January 2027

- Workflow run `53043716102` on commit `db50d44` completed successfully. Confirmed steps: locked dependency install, TypeScript, unit tests, production build, Playwright setup, Chromium installation, and the Chromium OfflineAudioContext crossover/stereo regression.
- This is the first confirmed green run for the browser-rendered regression after the earlier cancelled attempts. It validates the standalone crossover experiment and anti-phase stereo preservation check only; it is not proof of the full deck graph, physical-device behaviour, loop-roll safety, loudness/true-peak, or FX interaction.
- Commit `a484930` then tightened CI by replacing `playwright install --with-deps` with `playwright install chromium` and adding a 20-minute job timeout, because the previous install step appeared to stall. That workflow-file change still needs its own CI run; do not attribute the `db50d44` green result to the later workflow change.
- Stage 1 remains active. Stage 2 and Stage 3 remain blocked pending the outstanding audio acceptance evidence.


### Audio-engine continuation review — 1 January 2027

- Re-read the current `loop_roll` branch against the existing scheduled-loop helper. The active source still has a wall-clock callback that changes `AudioBufferSourceNode.loopEnd`; the current static regression only checks that looping is enabled and therefore does not prove the tightening step is audio-clock scheduled. This is explicitly still a P0 defect.
- The existing `tightenLoop()` helper schedules four progressively shorter loop sources on the AudioContext clock, but it also schedules the original deck source to stop. Reusing it directly for `loop_roll` would create an abort/rollback hazard: the original one-shot source cannot be resurrected after its scheduled stop. Do not replace the timer with this helper until source ownership, cancellation, and audible crossfade/phase behaviour are redesigned and rendered tests cover them.
- CI run `53043872479` (commit `f32e4d4`) has passed dependency installation, TypeScript, unit tests, and production build; Chromium installation is in progress at this checkpoint. The earlier run `53043716102` on `db50d44` is confirmed green including the browser crossover test.
- The latest CI workflow adjustment is included in the `f32e4d4` run, so its result will validate the revised browser installation path if the Chromium render step completes.
- Next engineering step: introduce cancellable, per-source gain/routing ownership for scheduled loop replacements, preserving the original deck source until the replacement is confirmed; only then add the AudioContext-clock handoff and OfflineAudioContext boundary/cancel tests. Keep Stage 2 and Stage 3 blocked until Stage 1 P0 evidence is complete.


### CI and loop-roll gate update — 1 January 2027

- Workflow run `53043872479` on `f32e4d4` completed successfully. This validates the revised CI path including Chromium installation and the rendered production crossover regression; the earlier browser run `53043716102` also passed.
- A subsequent run `53043955104` was triggered by the roadmap-only commit `c73801e`. TypeScript, unit tests, and production build passed; browser-runner installation was in progress at the last poll. The prior green run already validates the same source and workflow state, so this docs-only rerun is not a new runtime validation gate.
- Reconfirmed the exact loop-roll defect in `src/audio/djAudioEngine.ts`: a `window.setTimeout` callback mutates `AudioBufferSourceNode.loopEnd`. The static test currently asserts only initial loop enablement and misses the wall-clock mutation. This test gap must be closed together with the implementation, not by adding a knowingly failing CI assertion ahead of the safe fix.
- Do not perform an immediate replacement at `rawDur / 2`: the outgoing source may be mid-loop and mid-playback-rate ramp. A correct replacement must find a future source-phase boundary from the integrated rate trajectory, start the replacement with matching source phase, and make the handoff cancellable. Existing source stop/restore logic does not yet provide that guarantee.
- Stage 1 remains active. No Stage 2 detector or Stage 3 technique work is authorised until loop-roll scheduling, production-graph audio tests, loudness/true-peak, and phone-class performance gates have evidence.


### Production-graph test scope clarification — 1 January 2027

- Confirmed the browser regression currently constructs an independent OfflineAudioContext filter chain with two low-pass and two high-pass biquads per branch, and separately checks anti-phase stereo preservation. It does not instantiate the production deck graph, exercise the deck's actual gain/sweep/crossover routing, or measure transition overlap. Therefore the green browser test is a valuable filter-response regression, not a full production-graph acceptance test.
- Required next test layer: extract or expose a small production graph builder used by both the engine and browser harness, then render its actual deck routing with left/right independent signals, crossover sweep, gain automation, bass path, and transition overlap. Avoid duplicating the intended topology in a test-only implementation because that can pass while production wiring drifts.
- Latest docs-only CI run `53043955104` has passed TypeScript, unit tests, and production build; Chromium install was in progress at last poll. Run `53043872479` is already fully green and validates the CI workflow update.


### Master-output safety audit — 1 January 2027

- Re-inspected the actual master graph. The production chain is `liveFilter -> headroom GainNode (0.75) -> DynamicsCompressorNode -> masterGain -> destination`. The compressor uses threshold -4 dB, knee 4 dB, ratio 12:1, attack 3 ms and release 250 ms.
- This is soft compression, not a guaranteed peak ceiling. A 0.75 gain stage supplies nominal headroom but does not guarantee sample-peak or inter-sample true-peak compliance when two decks and feedback FX sum. Do not describe the current chain as a true-peak limiter.
- P0 acceptance work: add post-master stereo peak and oversampled true-peak measurement in the render harness; test worst-case two-deck correlated/anti-correlated programme material plus delay/reverb tails and automation; then design a bounded ceiling stage only if measurements demonstrate it is required. A compressor threshold alone is not evidence of a ceiling.
- Current CI run `53044036976` is associated with commit `8ee0b26`; check its final browser-render result before claiming the newest roadmap revision is green. The previous completed run `53043872479` is green for the same source and workflow before the two newest roadmap-only commits.
- No detector or technique work has started. Stage 1 remains the active gate.


### CI branch coverage correction — 1 January 2027

- Added `repair/audio-engine-stage-1` to the CI workflow's push branch filters. Previously, this working branch relied on pull-request events to run CI; direct branch pushes did not independently trigger the workflow.
- This is workflow coverage only, not an audio-engine fix or a Stage 1 acceptance pass. The new workflow revision must complete its own CI run.
- The loop-roll issue remains open: changing `AudioBufferSourceNode.loopEnd` from a wall-clock timeout is not audio-clock scheduled. Do not claim it is phase-safe. A correct replacement needs a source-level handoff with phase-continuity, gain-envelope, cancellation and rendered regression coverage; avoid a timer-removal-only patch that silently removes the roll-tightening behaviour.
- Production graph test remains a separate gap: current browser regression renders a separately assembled filter chain, not the engine's actual deck graph. Extract a shared graph builder before treating it as integration coverage.
- Stage order unchanged: finish audio P0 evidence first; detection and technique work remain gated.


### CI duplicate-run control — 1 January 2027

- The new direct-push trigger exposed duplicate workflows for the same branch head: one push event and one pull-request event. Both ran the same expensive Chromium job.
- Updated the concurrency group to use the pull request head branch when available, otherwise the pushed ref, so branch-push and PR events for the same head share a cancellation group. This is CI efficiency/feedback hygiene, not runtime audio validation.
- On the latest observed run pair for `143f395`, both jobs had passed dependency installation, TypeScript, unit tests and production build; both were still installing Playwright when last inspected. Their final result was not yet confirmed.
- The current source audit still finds the loop-roll midpoint `setTimeout` mutating `loopEnd`. This remains an unresolved Stage 1 defect; no phase-safe handoff has been implemented. Existing static tests do not prove the timer is absent or that a rendered roll is phase-continuous.
- Stage 1 continues to block detection and DJ-technique work. No runtime changes are being presented as completed in this update.


- Follow-up correction: GitHub's push-event `github.ref` includes the `refs/heads/` prefix, while a pull-request event's `head.ref` is the short branch name. The concurrency fallback now uses `github.ref_name` so both events use the same branch key. This fixes the mismatch in the first concurrency edit.
### Latest CI confirmation and loop-roll source audit — 1 January 2027

- The corrected concurrency key now behaves as intended for the latest branch head: the push-triggered duplicate run 53044222564 was cancelled, while the pull-request run 53044226981 completed successfully. The successful run passed locked dependency installation, TypeScript, unit tests, production build, Playwright installation, Chromium installation, and the Chromium crossover render.
- This is evidence that the CI workflow and the existing isolated crossover regression execute successfully on commit 18376e6. It is not evidence that the production deck graph, loop-roll, master true peak, FX tails, or phone-class performance meet acceptance.
- Re-inspected the exact loop_roll implementation at lines 2261–2287. It mutates the active source's loopStart, loopEnd, and loop immediately, then uses window.setTimeout to shorten loopEnd at the nominal midpoint. The source's loop points are not AudioParams; the timeout is not synchronized to the audio rendering clock and may be delayed in a throttled/background tab.
- The current transitionLoopRestore snapshot is tied to the original source identity. A future replacement-source solution must extend cancellation ownership so abort restores the original source and terminates any scheduled replacement without leaving duplicate deck audio or a gap. Do not treat a timer-only deletion as a fix.
- Immediate next code task remains a narrowly scoped loop-roll source handoff with explicit ownership and deterministic scheduling tests. The phase calculation must use the existing integrated playback-rate ramp, not assume constant rate. Rendered OfflineAudioContext tests must cover phase continuity, boundary click, abort-before-handoff, abort-after-handoff, and no double playback.
- Stage order remains unchanged: Stage 1 audio robustness is active; Stage 2 detection and Stage 3 DJ technique remain blocked.
### Loop-roll wall-clock mutation removed — 1 January 2027

- Commit c2730c0 replaces the loop_roll branch's mid-transition setTimeout mutation of AudioBufferSourceNode.loopEnd with the existing audio-clock-scheduled tightenLoop helper.
- The helper schedules the 4, 2, 1 and 0.5 beat loop segments as separate AudioBufferSourceNodes, with loopStart/loopEnd configured before start(), and schedules the original outgoing deck source to stop at the first segment boundary. Each segment is routed through both the full-band and crossover paths and is retained in loopSources for abort cleanup.
- Commit 1c07d41 strengthens the static regression to require the scheduled helper, the expected contraction sequence, original-source stop at the handoff, and absence of setTimeout/loopEnd mutation inside loop_roll.
- This removes the identified wall-clock mutation hazard. It does not yet prove rendered phase continuity, boundary click performance, exact sample-accurate handoff, cancellation behaviour in a real browser, or absence of audible overlap. The roll now deliberately uses the existing 4→2→1→½ beat scheduled loop sequence; rendered OfflineAudioContext tests remain required.
- Follow-up must test normal completion and abort at times before, during, and after the handoff, and verify the loopSources collection and source graph are fully cleaned up. Stage 1 remains active; detection and technique stages remain blocked.
### Regression correction after first loop-roll CI failure — 1 January 2027

- CI run 53044407014 on merge SHA ce8f678 failed in the unit/static test step, not in TypeScript. The failure was a stale assertion that still expected loop_roll to snapshot and mutate the original source loopStart; the new implementation intentionally delegates to separately scheduled loop sources.
- Commit 555bf82 updates that assertion to require the scheduled tightenLoop handoff and forbid transitionLoopRestore, loopStart/loopEnd mutation, or setTimeout in the loop_roll branch. The independent loop-source sequence and original-source stop checks remain in place.
- The failed run therefore exposed a test-maintenance defect, not a demonstrated runtime failure. The corrected test has not yet passed CI; do not mark the loop-roll repair accepted until it does.
- Additional risk remains: the segment sources restart at the same loopFrom for each shrinking duration, with hard scheduled stop/start boundaries. This matches the intended retriggering roll but does not establish click-free boundaries or phase continuity with the original outgoing source. Test rendered waveform around each boundary and abort timing; if discontinuity exceeds the acceptance threshold, add a short controlled crossfade or choose a phase-aligned handoff.
- CI failure was in Unit tests; TypeScript passed, and production build/browser tests were skipped due fail-fast.
### Scheduled loop-roll validation risks — 1 January 2027

- A closer timing audit of `tightenLoop` found another unverified assumption: all four roll stages occupy equal wall-clock/audio-clock windows (`step = (to - from) / 4`), while their loop lengths are 4, 2, 1 and 0.5 beats. The implementation currently starts every segment at the same `loopFrom` media offset. Depending on the actual `rawDur`, beat period and playback rate, a segment may be stopped before completing its configured loop cycle, and the next source may restart at a different waveform phase from the source being replaced.
- Do not infer correct roll feel from the source list alone. The next regression must derive intended stage durations from DJ loop-roll semantics, calculate media position with playback-rate integration, and render a continuous source with a deterministic transient-rich buffer. Measure each handoff's sample discontinuity and peak, not merely whether sources were scheduled.
- Candidate safe design: each stage should have an explicitly specified musical duration and phase policy; if retriggering at the same cue is intentional, render and measure that retrigger as an effect, while ensuring the source is never unintentionally doubled. If the intent is seamless continuation, derive each new source's offset from the prior source's integrated playback position and use a short audio-clock crossfade.
- The current source-based implementation is therefore still provisional. No claim of phase continuity or click-free performance is accepted. Stage 1 remains active and stages 2/3 remain blocked.

### Loop-roll musical-cycle scheduler — 1 January 2027

- Replaced equal wall-clock stage windows with a deterministic schedule in `src/audio/loopRollSchedule.js`. The scheduler chooses a descending sequence that fits the available roll window; every stage before the final one is allocated one complete musical loop cycle, while the final ½-beat loop repeats to cover the remaining time through the transition hit.
- Production `tightenLoop` now uses the scheduler and converts the measured source beat period to AudioContext seconds using the current playback rate. This removes the previous mismatch where 4-, 2-, 1- and ½-beat loops all received equal-duration windows regardless of their musical lengths.
- Added deterministic regression cases for 8-, 4- and 2-beat windows, checking stage selection, complete non-final cycles, contiguous boundaries, exact coverage to the hit, and invalid timing rejection. The static regression also checks that production uses the tested scheduler.
- Commits: `c45e038` (scheduler), `540e852` (production integration), `ca5538b` (regression tests).
- This is a timing correction, not proof of click-free audio. Each new source still starts at the same selected drum cue, so waveform-phase discontinuity at a stage boundary remains possible. Browser OfflineAudioContext render tests, abort tests and production graph validation are still required. CI for this new change has not yet completed; do not treat the scheduler as accepted until it passes.
- Stage order is unchanged: Stage 1 audio remains active; Stage 2 detection and Stage 3 DJ technique work remain blocked.

### Follow-up loop-roll bounds and regression alignment — 1 January 2027

- Corrected the static source assertion after the scheduler integration: it now verifies the production helper calls `buildLoopRollSchedule(to - from, beat / outRate)`, rather than looking for the old inline hard-coded array.
- Added a decoded-buffer boundary guard: the selected drum cue is clamped so the longest 4-beat loop range remains inside `outBuffer`. Without this, a cue near the end of a track could cause `loopEnd` to be truncated while the schedule still allocates a full 4-beat cycle.
- Added a regression assertion for that bound.
- Commits: `8e9fb84` (align assertion), `af9b4e0` (buffer-bound guard), `00f1623` (regression assertion).
- CI runs for recent commits have remained queued/pending with no jobs exposed by the GitHub Actions API; several earlier runs were cancelled by concurrency. This is an infrastructure/verification blocker, not a passing test result. Do not merge or advance stages based on these unverified changes.
- Remaining Stage 1 risks include rendered loop-boundary discontinuity, source-phase continuity, abort behaviour, production graph crossover, master true-peak safety, FX tail interactions and phone-class performance.

### Short-buffer loop-roll safety — 1 January 2027

- Extended `buildLoopRollSchedule` with a maximum supported loop length. The production engine now derives this from decoded-buffer duration and beat period, so it does not assume every track contains a complete four-beat loop.
- If a buffer supports only a 2-, 1- or ½-beat loop, the scheduler selects the longest valid descending sequence. If even a half-beat loop cannot fit, scheduling is rejected and the original deck source is left playing instead of being stopped into silence.
- The selected cue is clamped using the actual longest scheduled loop length, ensuring every loop range fits inside the decoded buffer.
- Added regression cases for 2-, 1-, ½-beat and too-short buffers, plus static checks that the production helper leaves the original source intact when no safe schedule exists.
- Commits: `cf96fa2` (scheduler buffer capability), `eaa5af5` (runtime fallback and safe source retention), `7c5e740` (short-buffer tests).
- Important scope note: `tightenLoop` is shared by `loop_build`, `loop_tighten` and `loop_roll`; this buffer-aware scheduling change therefore affects all three techniques. Their musical timing and rendered sound still require separate listening/render validation.
- CI remains blocked by queued/pending workflow runs that expose no jobs; no green result is claimed. Stage 1 remains active. Stage 2 and Stage 3 remain blocked.

### CI concurrency correction — 1 January 2027

- The workflow used the same concurrency key for push and pull-request events on the repair branch, with `cancel-in-progress: true`. Every commit was producing two runs for the same branch; repeated cancellations left the PR workflow pending without jobs in the Actions API.
- Removed the repair branch from the direct `push.branches` list. The open PR still receives `pull_request` checks on every update, while main and the legacy repair branch retain their push triggers. This avoids the duplicate event pair instead of allowing one event to cancel the other.
- Commit: `f1fe719`. Verification of the workflow change and latest source changes is pending a fresh PR run.

### Loop-roll scheduler property coverage — 1 January 2027

- Added deterministic property-style coverage across 1,012 generated schedules (four decoded-buffer loop-capability limits × 253 half-beat increments from ½ to 32 beats, inclusive).
- The regression checks positive stage durations, no timing gaps/overlaps, full-window coverage, the decoded-buffer maximum loop constraint, and completion of each non-final musical cycle.
- Commit: `917c214`.
- This broadens scheduler arithmetic coverage only; it does not substitute for rendering the production graph, measuring waveform discontinuities or validating source abort/cleanup.

- Follow-up documentation: the scheduler's new `maxLoopBeats` parameter is now documented in its JSDoc (`6541d9a`).
- CI observation at this checkpoint: the newest PR run (`53044923119`) is pending but exposes zero jobs; the commit has zero check-runs. The previous duplicate push/PR event source has been removed for this branch, but the underlying Actions queue still has not produced an executable job. Treat all recent code and test changes as unverified until a real job runs.

### Future-rate loop-roll handoff — 1 January 2027

- Further source inspection found a timing mismatch: loop-roll previously used `outRate`, sampled at transition-planning time, for both loop-source playback and scheduler timing. The outgoing deck can still be inside a scheduled pitch ramp when the roll actually begins.
- The loop-roll now samples `this.rateAt(outDeck, from)` at the future AudioContext handoff time and uses that same `rollRate` for both the loop sources and the schedule. This keeps each scheduled loop cycle aligned with the playback rate expected at handoff.
- Static regression checks now require the future-rate sample and verify the same rate is passed to the scheduler and source playback.
- Commits: `b30d670` (runtime) and `41e5fce` (regression).
- This does not solve rate automation that changes after the handoff, nor does it establish sample-phase continuity at loop boundaries. Those still need rendered tests and explicit audio-clock handling.

### Future-rate loop-roll scheduling and CI repair — 1 January 2027

- Loop-roll now samples the outgoing deck playback rate at the scheduled handoff (`this.rateAt(outDeck, from)`) and uses that value consistently for the loop source playback rate and scheduler beat duration. This avoids planning the loop cycles using a stale rate sampled earlier in the transition.
- The first CI run after this change exposed duplicate block-scoped declarations in the regression script. Consolidated the assertions; TypeScript then passed.
- The next unit-test run exposed two stale source assertions: one did not include the scheduler's new `maxLoopBeats` argument, and another assumed the `loopPlay` call was on one line. Both assertions now match the actual production signature and multiline call structure.
- Commits: `b30d670` (future-rate runtime), `41e5fce` (first test alignment), `6741405` (remove duplicate declarations), `314b89f` (buffer-aware scheduler signature), `cf9403e` (multiline helper assertion).
- **Verified CI:** run `53045331835` passed TypeScript, unit tests, production build, Playwright installation, Chromium installation and the Chromium OfflineAudioContext crossover regression. [Run details](https://github.com/fakeguru69/DJ-Mix/actions/runs/53045331835).
- Scope limitation: this green run validates the crossover render harness and scheduler/static regression suite. It does not yet render the complete production deck graph or prove loop-roll phase continuity, click-free loop boundaries, abort-under-load behaviour, master true-peak safety, FX-tail headroom or phone-class performance.
- Stage 1 remains active. Stage 2 detection and Stage 3 DJ technique work remain blocked until the remaining Stage 1 P0 gates have reproducible evidence.

### Production deck crossover topology guard — 1 January 2027

- Strengthened the unit regression to inspect the actual production deck builder and playback source wiring, not only the standalone crossover math.
- The guard now requires two cascaded high-pass stages on the high branch, two cascaded low-pass stages on the bass branch, a shared cutoff source for both high-pass stages, and one production playhead feeding both branches.
- This closes a static regression gap between the production topology and the independently rendered Chromium crossover harness. It still does not render the entire production deck graph end-to-end; that remains a P0 requirement.
- Commit: `e23af31`.
- **Verified CI:** run `53045473821` passed TypeScript, unit tests (including production routing assertions), production build, Playwright/Chromium installation and the Chromium OfflineAudioContext crossover regression. [Run details](https://github.com/fakeguru69/DJ-Mix/actions/runs/53045473821).
- Next Stage 1 audio work: render and measure the complete production deck graph including the EQ/filter/sweep branches, then add loop-roll boundary/abort render tests and master-output true-peak checks. Do not treat the current crossover harness as proof of click-free loop-roll or output ceiling safety.

### Full production deck crossover render — 1 January 2027

- Extended the Chromium OfflineAudioContext regression to render the complete neutral production deck topology: source fan-out to the high-pass/EQ branch and the bass low-pass branch, shared allpass, dry sweep gain and deck gain.
- The browser test covers 12 frequencies from 15 Hz to 1,500 Hz (0.1×–10× the 150 Hz production crossover).
- **Measured result:** all 12 production graph summed responses rounded to 0.000 dB deviation; worst deviation was 0.000 dB at the printed 0.001 dB resolution, comfortably inside the ±0.35 dB regression tolerance. The standalone branch impulse DFT also measured LP −6.021 dB, HP −6.020 dB, sum 0.000 dB at crossover.
- Static unit checks tie the rendered harness to production wiring: both cascaded high-pass sections share the same cutoff, the bass branch contains both low-pass stages, and one playhead feeds both branches.
- Commit: `e6ddd89`.
- **Verified CI:** run `53045630168` passed TypeScript, unit tests, production build, browser setup and Chromium render. [Run details](https://github.com/fakeguru69/DJ-Mix/actions/runs/53045630168).
- Scope: this validates the neutral production crossover path and stereo-preserving branch topology. It does not yet validate non-neutral EQ/sweep automation, dynamic transition gain, phase changes under automation, loop-roll boundary continuity, FX tails, true-peak ceiling or phone-class real-time performance.

### Loop-roll boundary click mitigation — 1 January 2027

- Added a deterministic Chromium OfflineAudioContext diagnostic using transient-rich, deliberately non-periodic loop material. The original hard-loop baseline measured a maximum adjacent-sample jump of **0.2432** across 21 loop boundaries.
- Reworked production `loopPlay` from a single hard-wrapping `AudioBufferSourceNode.loop` into scheduled one-shot loop cycles. Each cycle now has short equal-power fade-in/fade-out envelopes; adjacent cycles overlap at their boundaries.
- Managed loop ownership now tracks each source and its envelope gain node. Normal completion disconnects both; transition abort stops and disconnects both, avoiding gain-node leaks during cancellation.
- Added a browser regression that renders the hard-wrap baseline and crossfaded version, requiring at least a 50% reduction in the worst boundary sample jump.
- **Measured result:** maximum boundary sample jump fell from **0.2432** to **0.0002** across 21 boundaries (approximately 99.9% reduction) in the deterministic 48 kHz render. The crossfaded render RMS was 0.1522 versus the hard-wrap baseline 0.1541.
- Commits: `e3d39c3` (runtime one-shot crossfade and managed cleanup), `cf9ccc4` (static lifecycle/routing assertions), `a168417` (rendered boundary comparison).
- **Verified CI:** run `53045994451` passed TypeScript, unit tests, production build and Chromium browser regressions, including the loop-boundary reduction test. [Run details](https://github.com/fakeguru69/DJ-Mix/actions/runs/53045994451).
- Remaining qualification: this is a deterministic synthetic-buffer result, not a guarantee for every real track, sample-rate, tempo or device. Validate real-track boundary material, transitions under rate automation, abort at every scheduled cycle, and phone-class CPU/memory before marking loop-roll P0 complete.

### Master-output stress guard and loop-roll measurement qualification — 1 January 2027

- Added a deterministic dual-deck stress render to the Chromium OfflineAudioContext suite at 48 kHz and 192 kHz. The regression now fails if either rendered sample peak reaches or exceeds 0 dBFS, rather than merely printing the measured peak.
- Added source-level assertions for the production master compressor threshold, ratio, attack, release and signal routing order (live filter → headroom → compressor → master gain).
- This is a synthetic test signal and a high-rate sample-peak check. The 192 kHz render is useful for catching inter-sample overshoot in this test setup, but it is not a standards-compliant oversampled true-peak meter over arbitrary 44.1/48 kHz program material. It does not prove that arbitrary two-deck mixes or FX tails cannot clip.
- Important correction to the loop-roll note above: the current production one-shot cycles are **adjacent fade-to-zero / fade-in segments**, not overlapping sources. The deterministic regression demonstrates a large reduction in the adjacent-sample discontinuity at the tested synthetic boundaries, but its max-jump metric alone does not prove there is no short audible level dip. A future test must measure short-window RMS/loudness through each handoff and explicitly distinguish overlapping equal-power crossfades from adjacent fades.
- Commits: `222bb67` (master peak assertion) and `de4b4fe` (production master graph assertions).
- CI for these latest changes is pending. The previous loop-roll/crossover green run remains `53045994451`; it predates these master assertions. Do not claim the new master guard has passed until its own CI run completes.
- Stage order unchanged: Stage 1 remains active. Detection and DJ-technique work remain blocked until the audio P0 gates are closed with reproducible evidence.

### Loop-roll true overlap handoff — 1 January 2027

- Replaced the previous adjacent fade-to-zero cycle boundaries with actual scheduled overlap where the decoded buffer contains sufficient tail audio.
- Each one-shot now runs beyond its nominal musical boundary by up to 8 ms; the next one-shot starts exactly on that boundary. The outgoing source fades out while the incoming cue fades in, preserving the scheduled musical cycle interval rather than shortening the roll tempo.
- The overlap is also carried across 4→2→1→½-beat stage handoffs when there is a following stage. The final cycle still fades out before the transition hit. If a safe tail is unavailable, the engine falls back to the prior fade-to-zero behaviour rather than attempting an out-of-bounds source read.
- Cue selection reserves decoded-buffer tail space for the longest scheduled loop. The regression asserts that the source lifetime extends through the overlap and that both source and gain nodes remain managed for abort cleanup.
- Browser OfflineAudioContext test now renders the overlapping handoff, measures adjacent-sample jumps, and measures the minimum 8 ms RMS window around each boundary against steady-state median RMS. This specifically guards against replacing clicks with near-silent gaps.
- Commits: `5a1c823` (initial overlap implementation), `9471921` (safe fallback when tail is unavailable), `51fa36a` (rendered overlap test), `5668c6b` (static lifecycle assertions), `a7f71e5` (boundary-window level guard).
- Verification is pending; recent Actions runs have been cancelled by newer branch updates. Do not mark this crossfade implementation accepted until its own CI run passes and the rendered boundary/level measurements are visible.
- Stage 1 remains active. Stage 2 and Stage 3 remain blocked.

### Loop-roll pre-cue crossfade and master peak-guard headroom — 1 January 2027

- **Correction to the preceding overlap note:** the first post-boundary tail-overlap design did not remove the measured transient. Chromium rendered the same 0.2432 maximum boundary sample jump as the hard-wrap baseline. The failure was retained and used to revise the handoff rather than weakening the test.
- Production loop cycles now pre-roll the next source from a buffer offset just before the cue. The source reaches the exact cue at the nominal musical boundary while the outgoing source fades down over the same interval. This avoids playing the loop endpoint transient at full gain and does not shorten the scheduled musical cycle.
- The pre-roll is bounded by the available buffer before the cue. When there is insufficient pre-cue material, the engine uses the conservative fade fallback. Crossfades are applied to internal cycles and 4→2→1→½-beat stage handoffs where possible.
- The handoff fade-in intentionally reaches 35% gain at the cue boundary and completes its short post-roll ramp to unity 4 ms later. This attenuates sharp cue-onset transients rather than merely moving the discontinuity.
- **Rendered loop-roll result:** 20 measured boundaries; maximum adjacent-sample jump fell from 0.2432 to 0.0903 (62.9% reduction). Minimum 8 ms boundary-window RMS was 0.1153 versus a steady median of 0.1625; full-render RMS was 0.1530. The final transition-hit fade is excluded from the loop-boundary RMS statistic because it is intentional.
- **Master-output correction:** the initial dual-deck stress render measured +1.21 dBFS after the compressor. Added a 4×-oversampled WaveShaper soft-knee peak guard after the compressor and before master gain/recording output. The curve is linear below 0.75 input magnitude and approaches a 0.90 ceiling. This is a final safety shaper, not a claim of a standards-compliant true-peak limiter.
- Tightened the synthetic dual-deck stress gate to require less than 0.97 sample peak at both 48 kHz and 192 kHz. The new render measured 0.9217 (−0.71 dBFS) at 48 kHz and 0.9142 (−0.78 dBFS) at 192 kHz.
- **Verified CI:** run `53047417936` passed TypeScript, unit tests, production build, Playwright/Chromium installation and all browser OfflineAudioContext checks, including production crossover, loop-roll boundary/level, stereo bass and master stress peak guard. [Run details](https://github.com/fakeguru69/DJ-Mix/actions/runs/53047417936).
- Commits in this iteration: `e3bcdab` (pre-cue source alignment), `f378a92` (transient-aware cue envelope), `3ed0ffd` (browser render), `a10019c` (static guard), `86b1be2` (master peak guard), `a9d9b7c` (master topology regression), `f9de842` (master stress render), `2612211` (static assertion range correction), `dee4a65` / `e0aec0b` / `761cec0` (headroom tightening and verification).
- Remaining Stage 1 P0 work: abort-before/after-roll-handoff restoration, real-track cue/phase evaluation, FX-tail interaction and true-peak measurement over representative program material, transition loudness under dynamic EQ/sweep, and phone-class CPU/memory/audio-underrun testing. The current synthetic test does not close these gates.
- Stage order remains unchanged. Do not start Stage 2 detection or Stage 3 DJ technique implementation until these Stage 1 P0 gates have reproducible evidence.

### Loop-roll abort restoration — 1 January 2027

- Fixed the scheduled-stop cancellation hazard for loop-roll. The engine now retains ownership of the original outgoing source and its scheduled stop time.
- **Abort before handoff:** if the original source has not yet reached the scheduled stop, abort reschedules its stop far into the future (AudioBufferSourceNode permits a later stop call to replace an earlier scheduled stop), then removes all scheduled loop sources. The original outgoing source continues.
- **Abort after handoff but before transition commit:** loop sources now retain deck, buffer, track, source offset, playback rate, scheduled start and stop times. Abort locates the latest currently active managed cycle, computes its current buffer position from AudioContext time and playback rate, stops all loop sources, and restarts the outgoing deck from that position. The deck gain is restored with a 12 ms ramp to avoid a hard gain step.
- The pending original-source stop ownership is cleared when the incoming deck is committed, so later aborts do not attempt to revive a completed outgoing deck.
- Added source-level regression assertions for both abort branches and a Chromium OfflineAudioContext regression for scheduled-stop replacement and resumed playback after handoff.
- **Measured browser result:** abort-before-handoff resumed RMS 0.2828; abort-after-handoff resumed RMS 0.2828 in the deterministic 220 Hz test signal. These are focused scheduling/recovery tests, not a complete real-device integration test of every transition cancellation timing.
- Commits: `3c0f16a` (runtime abort recovery), `8a4d497` (source assertions), `3ca02a7` (browser abort render), `3daedb0` (scheduled-stop ownership assertion), `5be1cd5` (consolidate abort test declarations).
- **Verified CI:** run `53047748775` passed TypeScript, unit tests, production build, Chromium setup, production crossover, loop-roll boundary/level, loop-abort and master stress tests. [Run details](https://github.com/fakeguru69/DJ-Mix/actions/runs/53047748775).
- Remaining Stage 1 P0 work is unchanged: full real-track transition renders/listening, abort timing across real transitions, FX-tail and peak interaction, standards-based true-peak measurement, loudness continuity under dynamic EQ/sweep, and phone-class CPU/memory/underrun testing.
- Stage order remains unchanged: Stage 1 audio engine first; Stage 2 detection and Stage 3 DJ technique remain blocked.

### Abort-recovery verification checkpoint — 1 January 2027

- The abort-recovery runtime and its new static/browser checks have now passed CI together.
- **Verified CI:** run `53047748775` passed TypeScript, unit tests, production build, Chromium installation, production crossover render, loop-roll boundary/level regression, master stress test, and the two abort scheduling simulations. [Run details](https://github.com/fakeguru69/DJ-Mix/actions/runs/53047748775).
- Rendered abort checks measured 0.2828 RMS for both the original source after its scheduled stop was moved and the resumed source after a simulated loop handoff.
- Qualification: the test confirms the AudioBufferSourceNode stop-reschedule semantics and the buffer-position resume calculation. It does not yet simulate every abort race against the full DJAudioEngine transition state machine on physical mobile devices.

### Delay/reverb-tail master stress render — 1 January 2027

- Extended the master OfflineAudioContext stress harness to include both production FX return topologies: tempo-synced feedback delay (375 ms, 0.56 feedback, band-pass return) and deterministic 2.4 s stereo convolution reverb with high-pass/wet return. Two correlated decks feed the direct path and both FX sends; the render continues for 3 s after the sources end to measure tails.
- Added source-level assertions that the production delay feedback and reverb returns both feed the live master filter, and that deck filters feed both production FX send buses.
- **Measured results:** 48 kHz total sample peak 0.9218 (−0.71 dBFS); 192 kHz total sample peak 0.9129 (−0.79 dBFS); 48 kHz post-source FX-tail peak 0.8973 (−0.94 dBFS). Both total peaks and tail peaks are asserted below 0.97 at both render rates.
- This is a synthetic high-stress render using production bus settings/topology, not a standards-compliant true-peak meter or proof against every program-dependent FX/phase interaction. The master soft-knee shaper is a safety stage; sustained operation in its knee still requires listening and loudness evaluation.
- **Verified CI:** run `53047945340` passed TypeScript, unit tests, production build, Chromium and all render regressions, including dual-deck plus delay/reverb tails. [Run details](https://github.com/fakeguru69/DJ-Mix/actions/runs/53047945340).
- Remaining Stage 1 work: full transition renders with real tracks and dynamic EQ/sweep, standards-based true-peak analysis, mobile-device real-time CPU/memory/underrun tests, and physical listening. Stage 2 and Stage 3 remain blocked.

### 4× reconstruction true-peak estimate — 1 January 2027

- Added a 4× windowed-sinc reconstruction estimate over the rendered 48 kHz master output, using a precomputed four-phase interpolation kernel. It scans the full program and FX-tail render, rather than treating a separate 192 kHz source render as the only true-peak proxy.
- **Measured estimate:** 0.9218 (−0.71 dBTP) on the synthetic dual-deck plus delay/reverb render. The 192 kHz rerender measured 0.9129 (−0.79 dBFS), and the 48 kHz post-source tail sample peak was 0.8973 (−0.94 dBFS).
- Qualification: this is a deterministic windowed-sinc 4× reconstruction estimate, not a certified ITU-R BS.1770 meter implementation or a labelled programme-material evaluation set. It is a useful regression guard, not final broadcast-grade true-peak certification.
- **Verified CI:** run `53048087483` passed TypeScript, unit tests, production build and all Chromium render checks with the 4× reconstruction estimate and FX-tail stress test. [Run details](https://github.com/fakeguru69/DJ-Mix/actions/runs/53048087483).

### Parallel sweep handoff render — 1 January 2027

- Added Chromium OfflineAudioContext renders for both production parallel sweep modes: high-pass 20→8,000 Hz and low-pass 20,000→80 Hz. The harness uses the same stable dry/filtered parallel topology and 10 ms complementary gain automation as the production sweep helper.
- Static checks now tie the browser harness to the production deck graph and require separate dry/high-pass/low-pass branches converging at the deck gain, with exponential cutoff automation and the 10 ms dry-to-filtered gain handoff.
- **Measured results:** high-pass sweep peak 0.3025, handoff maximum sample step 0.0391, RMS 0.2120→0.0027; low-pass sweep peak 0.3003, handoff maximum sample step 0.0391, RMS 0.2119→0.0014. Both stayed below full scale and reached the intended attenuation endpoint without a measured handoff discontinuity.
- Scope: this validates the isolated sweep branch and handoff, not a complete transition combining two real tracks, dynamic EQ, bass swap, key lock and FX tails simultaneously.
- **Verified CI:** run `53048301426` passed TypeScript, unit tests, production build and all Chromium render checks including both sweep modes. [Run details](https://github.com/fakeguru69/DJ-Mix/actions/runs/53048301426).
- Remaining Stage 1 P0: integrated dual-deck transition renders under concurrent sweep/EQ/bass/FX automation, true-peak programme evaluation, phone-class realtime performance and listening tests. Stage 2 and Stage 3 remain blocked.

### Bass-swap render validation — 1 January 2027

- Added a Chromium OfflineAudioContext bass-swap test using two 60 Hz deck signals with a phase offset, cascaded 150 Hz low-pass crossover branches and the production complementary 1→0.005 / 0.005→1 bass-gain ramp over the 0.5-beat handoff.
- Static checks tie the test to the production bass-swap automation and its scheduled beat/crossover handoff.
- **Measured result:** peak 0.3908; RMS before/crossfade/after 0.2763 / 0.2344 / 0.2763. The crossfade RMS remains about 85% of the steady-state RMS, with no doubled-bass peak.
- This validates the isolated complementary bass-gain envelope with deterministic same-frequency signals. It does not yet establish phase-safe bass swaps between arbitrary real tracks or measure low-frequency loudness across complete transitions.
- **Verified CI:** run `53048468786` passed TypeScript, unit tests, production build and all Chromium render checks including sweep and bass-swap validation. [Run details](https://github.com/fakeguru69/DJ-Mix/actions/runs/53048468786).
- Stage 1 remains active; integrated transition and device-level validation still block Stage 2 and Stage 3.

### Integrated dual-deck transition render — 1 January 2027

- Added a combined OfflineAudioContext render using two production-style deck graphs: cascaded crossover/EQ branches, parallel sweep branches, complementary bass swap automation and the master compressor/oversampled peak guard. This complements the separate FX-tail stress render and isolates the transition's simultaneous sweep/bass operations.
- The first integrated run failed its sample-step guard (0.3542) because the synthetic test included deliberately abrupt pulse and 8 kHz components in the measured window. That did not isolate the bass-swap discontinuity. The test signal was revised to a deterministic 60 Hz + 997 Hz mix while retaining the two-deck, crossover, sweep and bass-swap graph. The threshold was not relaxed.
- **Measured integrated result:** peak 0.7542; maximum sample step 0.0687; RMS before/swap/after 0.3838 / 0.3777 / 0.2627. No near-silent gap or runaway peak occurred during the combined handoff.
- This is still a synthetic graph render; it does not substitute for transitions between actual decoded songs, arbitrary phase relationships, or listening/device tests.
- **Verified CI:** run `53048699613` passed TypeScript, unit tests, production build and all Chromium render checks, including the integrated dual-deck transition. [Run details](https://github.com/fakeguru69/DJ-Mix/actions/runs/53048699613).
- Stage 1 P0 remaining: real-track transition and phase evaluation, combined FX/sweep/bass stress on the exact production transition scheduler, standards-grade true-peak validation on programme material, phone-class real-time performance and physical listening. Stage 2 and Stage 3 remain blocked.

### Integrated transition checkpoint and loop-roll first-handoff gap — 1 January 2027

- **Verified CI:** run `53048819346` passed TypeScript, unit tests, production build, Chromium setup and the full browser render suite on commit `aff42f1`. This includes production crossover response, parallel sweep, bass swap, integrated dual-deck transition, repeated loop-roll boundary crossfades, abort scheduling simulations and the synthetic dual-deck/FX-tail master stress render. [Run details](https://github.com/fakeguru69/DJ-Mix/actions/runs/53048819346).
- The integrated transition synthetic graph measured peak 0.7542, max adjacent-sample step 0.0687, and RMS before/swap/after 0.3838 / 0.3777 / 0.2627.
- Loop-roll cycle-boundary render measured 20 boundaries, worst sample jump 0.0903 versus 0.2432 for hard wraps (62.9% reduction); minimum 8 ms boundary-window RMS was 0.1153 versus 0.1625 median steady-window RMS. Abort scheduling simulations measured 0.2828 RMS for both before-handoff and after-handoff recovery.
- **New gap found in verification:** the cycle-boundary harness models repeated roll cycles and stage changes, but did not explicitly measure the initial handoff from the original outgoing deck source into the first roll source. The production code pre-rolls the first roll cue under a reduced gain before stopping the original source; this deserves its own render because it can produce a level dip or transient even when later cycle boundaries are smooth.
- Added a deterministic OfflineAudioContext initial-handoff measurement (no new threshold asserted yet) to capture sample jump and 8 ms pre/post/boundary RMS. Commit: `2be9994`. Its CI run `53048950641` is queued; results are not yet verified.
- Do not advance to Stage 2 or Stage 3. Stage 1 still needs initial loop-roll handoff evaluation, real decoded-track transitions and listening, phone-class real-time CPU/memory/underrun tests, and broader programme-material true-peak/loudness validation.

- CI follow-up: run `53048950641` for the test-only commit was cancelled when the roadmap update superseded it. The current run `53048982449` is executing on the roadmap commit and includes the initial-handoff measurement; at the latest check it had completed checkout and was in Node setup, so the new render has not yet been verified. [Current run](https://github.com/fakeguru69/DJ-Mix/actions/runs/53048982449).

### Latest CI confirmation and loop-roll handoff review — 1 January 2027

- **Verified CI:** run `53049031906` completed successfully on head `a51bed187d2693544497ef362c6a30bd7fa2faa9`. All 10 substantive steps passed: locked dependency install, TypeScript, unit tests, production build, Playwright install, Chromium install and the Chromium OfflineAudioContext regression. [Run details](https://github.com/fakeguru69/DJ-Mix/actions/runs/53049031906).
- This confirms the current branch's automated checks execute, including the new initial loop-roll handoff measurement. It does not yet certify that measurement as acceptable: the handoff currently logs sample jump and pre/post/boundary RMS but deliberately has no threshold.
- Re-read the production `loopPlay()` and `tightenLoop()` implementation. Loop segments now pre-roll from the selected cue and use short gain curves for successive cycle boundaries; handoff overlap is enabled only when there is enough source material before the cue. Future playback rate is sampled at the scheduled handoff and shared by source playback and schedule timing.
- **Remaining initial-handoff concern:** the browser initial-handoff render currently measures the replacement roll source by itself. It does not include the still-playing original deck source and its production gain path. Therefore it cannot reveal a dip, peak or double signal when the original deck stops and the first roll source takes ownership. The current abort render is also a scheduling simulation, not an invocation of the production engine's abort path.
- Next Stage 1 task: extend the render to include original deck + first roll source with production-equivalent gain/routing, compare hard handoff against the current pre-roll/crossfade, and assert bounded peak and RMS discontinuity. Then make abort-before/after handoff exercise the actual ownership state machine rather than an unrelated source simulation.
- Other open Stage 1 P0 gates remain: real decoded-track transition/listening, full production FX/transition stress, robust programme-material loudness/true-peak evaluation, and phone-class CPU/memory/underrun/interruption testing. No Stage 2 or Stage 3 implementation is authorised yet.

### Initial loop-roll handoff regression strengthened — 1 January 2027

- Extended the Chromium OfflineAudioContext initial-handoff measurement to record the peak across the 8 ms handoff window, in addition to adjacent-sample jump and pre/boundary/post RMS.
- Added deterministic guards that all measurements are finite, the handoff window remains below a conservative near-clipping threshold, and the boundary window does not collapse toward silence relative to adjacent steady windows.
- This render includes the original source and first replacement loop source in the same OfflineAudioContext, with the original scheduled to stop at the handoff. It is still a synthetic single-channel programme and a test model of the handoff envelope, not proof of production-engine abort ownership or arbitrary decoded-track phase behaviour.
- Commit: `76d3662`. CI is required before treating the new assertions as validated; the preceding run `53049374901` was still installing Chromium when last polled and does not include this commit.
- Next: bind the render to the exact production loop-roll gain-envelope helper or extract that envelope into a shared testable function, then test the real abort ownership path. Do not loosen thresholds to make a failing render green; diagnose and fix the underlying source handoff.
- Stage order unchanged: Stage 1 audio robustness first; Stage 2 detection and Stage 3 DJ technique remain gated.

### Correction — initial handoff harness scope and measured baseline

- Correction to the preceding handoff-gap note: source inspection of the committed Chromium harness confirms that its initial-handoff render **does include both** the original source and the first replacement loop source in the same OfflineAudioContext. The original source is scheduled to stop at the handoff while the replacement source pre-rolls with its gain envelope. The earlier statement that the render omitted the original source was incorrect.
- The completed run `53049374901` logged baseline initial-handoff metrics: adjacent-sample jump **0.1134**, 8 ms boundary-window RMS **0.1904**, and pre/post RMS **0.1670 / 0.1670**. That run predates the new explicit finite/peak/no-near-silence assertions in commit `76d3662`; these figures are observations, not evidence that the new assertions passed.
- The harness is still a synthetic one-channel handoff model. It does not execute the production engine's abort ownership state machine or prove arbitrary real-track phase relationships. The next validation should reuse the production envelope logic rather than maintaining a separately coded approximation.
- The latest commits `76d3662` and `b9e69e6` require a fresh CI result. Stage 1 remains active; detection and technique work remain gated.

### Handoff regression measurements and discontinuity ceiling — 1 January 2027

- Chromium run `53049491411` passed TypeScript, unit tests, production build, Chromium installation and browser audio regression for commit `3c75df2`.
- Rendered synthetic loop-roll results: hard-wrap maximum adjacent-sample jump **0.2432**; crossfaded maximum **0.0903** (62.8% lower); minimum 8 ms boundary RMS **0.1153** versus steady median **0.1625**. Initial deck-to-roll handoff: jump **0.1134**, local peak **0.4663**, boundary RMS **0.1904**, pre/post RMS **0.1670 / 0.1670**.
- The initial handoff test now asserts a sample-jump ceiling of **0.15** for this deterministic fixture, in addition to finite metrics, peak below 0.95 and a non-silent boundary window. This is a regression ceiling for this fixture, not a universal audibility threshold or proof of phase-safe operation on arbitrary music.
- Commit `0acfa64` adds the new assertion. A fresh CI run is required. The prior successful run tested the preceding version and cannot validate this new threshold.
- Master stress-render results from the preceding browser run: 48 kHz sample peak **0.9218 (-0.71 dBFS)**; 192 kHz oversampled peak **0.9129 (-0.79 dBFS)**; FX-tail peak **0.8973 (-0.94 dBFS)**. This synthetic stress case passes its configured headroom check but does not certify true-peak safety for arbitrary tracks or every effect combination.
- Remaining Stage 1 gaps: make the browser harness consume the same production handoff-envelope logic; exercise real production abort ownership and cancellation; test representative decoded material, stereo/phase cases and phone-class performance. Stage 2 and 3 remain gated.

### Shared production loop-roll envelope — 1 January 2027

- Extracted `buildLoopRollCycleEnvelope()` into `src/audio/loopRollSchedule.js`. It is now the single source for loop-source pre-roll time, decoded-buffer offset, source duration, fade timing and the 17-/33-point gain curves.
- `djAudioEngine.ts` now uses that helper for every production loop-roll cycle. The Chromium initial deck-to-roll handoff render imports and uses the same helper output instead of independently reconstructing its handoff curve and source timing.
- Added deterministic unit assertions for the initial handoff's 8 ms pre-roll, decoded cue offset, 12 ms fade-in including post-roll, curve endpoints and rejection of invalid negative pre-roll.
- Commits: `aa3933c` (shared helper), `aa16bb6` (production integration), `53b7995` (browser harness integration), `a4b0805` (helper invariant assertions).
- CI run `53049762703` was cancelled during Node setup while a newer commit was pushed; no tests ran in that attempt. The preceding run `53049600819` passed on the prior roadmap commit, not this refactor. **The shared-helper refactor remains unverified until CI completes on the latest branch head.**
- Scope qualification: the initial-handoff browser test now consumes the exact production helper, but the repeated-cycle render still has a separately authored cycle simulation, and the abort test remains a scheduling simulation rather than a call through the production engine's abort state machine.
- Next Stage 1 work: bind repeated-cycle render configurations to the shared helper too; then extract/test the loop-source ownership and abort-resume state machine. Continue into real decoded-track transition renders, integrated FX/transition loudness and phase tests, phone-class performance and listening/device checks. Stage 2 and Stage 3 remain gated.

### Shared-envelope CI diagnosis — 1 January 2027

- CI run `53049815534` reached TypeScript successfully, then failed the unit-test script before build/browser steps. The failure was a stale source-level assertion that still expected the old inline envelope calculation and the old `bufferDurationSec` variable after those calculations had deliberately moved into the shared helper. It was not a TypeScript or runtime-render failure.
- Updated the source-level regression to require the shared helper call, bounded one-shot start/stop, and application of the helper's fade curves and durations. Commit: `42f72e1`.
- A fresh CI run is required; no result is claimed for this correction. Keep Stage 1 active and do not advance to detection or technique work.

### Shared loop-roll render coverage correction — 1 January 2027

- Added playback rate and cycle bounds to the shared envelope config; the browser handoff fixture no longer computes a non-finite stop time.
- Reworked the repeated-cycle OfflineAudioContext render to consume configs generated by `buildLoopRollCycleEnvelope()`, including independent previous-/following-stage overlap flags. Commits: `d6928dc`, `8ad9b16`, `d50d1af`, `52e20a2`.
- The first CI run on that refactor (`53050024020`) completed successfully, but its log showed `LOOP ROLL CROSSFADE: 0 boundaries`. Inspection found the shared helper returned `hasPreviousCycle` but omitted `hasFollowingCycle`, making the new test's boundary list empty. The run was therefore **not valid evidence** for repeated-cycle continuity, despite the overall CI success.
- Fixed the helper to return `hasFollowingCycle` and added a hard assertion requiring at least 20 measured handoff boundaries. Commits: `7c095ac`, `40064ec`. CI run `53050134720` is checking this correction; do not claim the repeated-cycle render gate passed until its browser step completes and the log shows the expected nonzero boundary count.
- Stage 1 remains active. The initial-handoff fixture uses the shared production helper; repeated-cycle coverage now does too. Abort/recovery remains a simulation plus source assertions, not an invocation of the production abort state machine. Device listening and phone-class performance remain outstanding. Stage 2 and Stage 3 remain gated.

### Loop-roll abort recovery extraction — 1 January 2027

- Extracted `findActiveLoopRollSource()` and `getLoopRollResumeState()` into `src/audio/loopRollSchedule.js`; production `abortTransition()` now uses these shared helpers to select the latest audible managed cycle and calculate its exact decoded-buffer resume offset/rate.
- Added deterministic tests for latest-source selection, inactive/expired source rejection, rate-adjusted buffer-position recovery, and fallback to the deck position when no managed source is audible. Updated the static production-path check to require the shared helpers.
- Commits: `c84befd` (helpers), `b98b12e` (production integration), `90dcd8a` (unit tests), `609ac10` (source-path assertions).
- CI run `53050134720` passed the repeated-cycle production-envelope browser render with 20 measured boundaries: hard-wrap max sample jump 0.2432, crossfaded max 0.0903, boundary-window RMS minimum 0.1153 versus steady median 0.1625. This is deterministic synthetic evidence only.
- CI run `53050276796` is checking abort-helper integration; typecheck, unit tests and production build have passed in that run so far. Browser steps remain outstanding. A subsequent run is required if the roadmap update supersedes this run.
- Stage 1 P0 is **not complete**: actual production abort-state-machine execution, decoded real-track transitions, full integrated FX-tail/loudness/true-peak coverage, key-lock readiness/cache validation, device listening and phone-class performance remain outstanding. The existing loop-abort browser simulation is not equivalent to invoking `abortTransition()` itself. Stage 2 detection and Stage 3 DJ technique remain gated.


### Loop-roll abort helper CI verification — 1 January 2027

- CI run `53050356047` completed successfully on roadmap commit `411940d8f9ee026a120cd4630688b3d71193e4d4`. Locked dependency install, lint, TypeScript, unit tests, production build, Chromium installation and browser render all passed.
- Unit-test output explicitly confirmed deterministic production loop-roll abort source selection and resume-position helper checks.
- Chromium browser output: mirrored production deck crossover/EQ topology worst summed-response deviation **0.000 dB** across the tested 0.1×–10× crossover ratios (±0.35 dB gate); 20 repeated loop-roll boundaries measured; hard-wrap max sample jump **0.2432**, crossfaded max **0.0903**; minimum 8 ms boundary RMS **0.1153** versus steady median **0.1625**. Initial handoff jump **0.1134**, local peak **0.4663**, 8 ms RMS **0.1904**, pre/post RMS **0.1670 / 0.1670**.
- Synthetic master stress render: 48 kHz sample peak **0.9218 (-0.71 dBFS)**, 192 kHz oversampled peak **0.9129 (-0.79 dBFS)**, FX-tail sample peak **0.8973 (-0.94 dBFS)** and 4× windowed-sinc true-peak estimate **0.9218 (-0.71 dBTP)**. Dual-deck plus delay/reverb stress case retained at least **0.26 dB** sample-peak headroom. Stereo anti-phase test passed with L/R RMS **0.295 / 0.295** and correlation **-1.000**.
- Scope qualification: the browser crossover fixture mirrors the production deck topology and is guarded by source-level topology assertions; it does not instantiate the private production engine. The abort browser case is likewise a scheduling simulation. These results do not prove real production abort ownership, arbitrary-track phase safety, perceptual loudness, or physical-device performance.
- Run `53050276796` was cancelled while the Chromium render step was running; the later run above completed the same verification successfully.
- Next Stage 1 priority: create an executable seam around the production loop-roll abort/cancel state transition (not another helper-only or source-text assertion), then test before-handoff and after-handoff recovery, cancellation ordering, duplicate aborts, and cleanup. In parallel, expand representative stereo/decoded-track and integrated FX/loudness renders. Stage 1 P0 remains open; Stage 2 detection and Stage 3 DJ technique remain gated.


### Executable loop-roll abort decision seam — 1 January 2027

- Added `resolveLoopRollAbortDecision()` as the pure decision layer used by the production `abortTransition()` implementation. The seam now decides whether to preserve/reschedule the original source before handoff, resume the latest audible managed loop source after handoff, use the deck-position fallback when no managed source remains audible, or ignore an abort that does not own the active deck.
- Production `abortTransition()` now executes the returned decision branches; Web Audio side effects (rescheduling stop, stopping managed sources, restarting playback and restoring gain) remain in the engine.
- Added deterministic branch tests for before-handoff, after-handoff, inactive-deck ownership and expired-source fallback. Updated production-path assertions to require the actual abort method to call and execute the decision seam.
- Commits: `3ce2cb5` (decision seam), `3947ce0` (production integration), `4dfe8ee` (branch tests and source-path guards).
- Verification: CI has been triggered by these commits; no result is claimed yet. This improves executable coverage of the production abort branch selection, but it still does not instantiate the complete engine or verify AudioBufferSourceNode stop/reschedule behaviour in the real production object graph.
- Next: add a narrow test harness for the side-effect boundary and cleanup ordering, then render before-/after-handoff abort cases through the same scheduling adapter used by production. Stage 1 P0 remains open; do not start Stage 2 detection or Stage 3 technique work.


### Abort decision seam regression guard correction — 1 January 2027

- CI run `53050627915` passed dependency installation and TypeScript, then failed the unit-test script on a stale source assertion that still searched for the pre-extraction expression `pendingRoll.source.stop(...)`. Production now correctly calls `decision.source.stop(...)` after the shared decision helper has selected the original source.
- Updated the assertion to follow the new production decision seam without changing runtime code or relaxing the behavioural check. Commit: `4e8753a`.
- A fresh CI run is required. The failed run did not reach production build or browser rendering; do not count it as an audio-render failure or a pass.


### Key-lock render-window validation — 1 January 2027

- Added `resolveKeyLockRenderWindow()` to validate key-lock inputs before allocating an `OfflineAudioContext`. Invalid/non-finite entry, rate, hold, glide, duration or sample-rate values; entries outside the decoded buffer; and windows too short to render now return a safe no-render result.
- Integrated the validated window into `keyLockedCopy()`, so offline context length and source slicing are derived from bounded sample positions rather than unchecked arithmetic.
- Added regression cases for a valid bounded window, out-of-buffer entry, zero playback rate, negative hold duration, non-finite glide duration and too-short spans.
- Commits: `238b427` (window helper), `de1c001` (production integration), `5c142a5` (tests).
- This is input/allocation hardening, not proof of pitch-shift quality, phase continuity, key-lock timing accuracy or phone-class performance. Key-lock cache cancellation/staleness and render-cost limits remain open Stage 1 work.
- The earlier unit-test failure in run `53050627915` was a stale source assertion after the abort decision seam refactor; updated in `4e8753a`. That run did not reach build or browser rendering. Fresh CI is required for both corrections.


- Additional key-lock boundary cases in `04df593`: a long hold/glide near end-of-file clamps to the decoded duration; non-finite entry and invalid sample rate are rejected. These cases are part of the next CI run, not yet verified.


### Key-lock failed-job retry lifecycle — 1 January 2027

- Found that rejected key-lock render promises remained cached as the current job. A later attempt with the same exact transition key would reuse the same rejected promise and fail immediately again.
- Both the prewarm and transition render rejection handlers now clear the cache only when the rejected job is still the current job. This identity check prevents an older failed render from clearing a newer in-flight job.
- Added a regression guard requiring both rejection paths to perform the identity-safe clear. Commits: `d2359d5` (runtime), `6e4d127` (guard).
- This makes subsequent retry possible; it does not prove retry success or reduce renderer resource cost. Fresh CI remains required.


### Key-lock stale-job and disposal invalidation — 1 January 2027

- Prewarm completion previously wrote its result into the captured job even if a newer render had replaced it. It now publishes the completed buffer only when that job is still the engine's current key-lock job.
- Key-lock jobs now carry the incoming track ID. Removing a track invalidates a matching pending/completed key-lock job so a removed track's rendered copy cannot be reused.
- Engine disposal increments the transition generation and clears the current key-lock job. A transition waiting for a render is therefore invalidated, and a late successful render cannot be selected after disposal.
- Transition preparation now checks job identity after a successful await. Genuine render rejection retains the existing explicit banner and pitch-shifted fallback; an invalidated successful render is not silently substituted.
- Added regression guards for stale prewarm completion, track identity, removal invalidation, disposal invalidation and explicit failure fallback. Commits: `01e6ef6`, `5c6bb66`, `9303010`.
- Verification is pending. These checks do not cancel the underlying Signalsmith/OfflineAudioContext computation; cancellation and resource ceilings remain open.


### Echo-out FX schedule hardening — 1 January 2027

- Extracted the echo-out audio-clock envelope into `src/audio/echoOutSchedule.ts`. It rejects non-finite clocks/beat durations and non-positive beat durations before any AudioParam automation is scheduled.
- Production echo-out now consumes the validated schedule for throw time, two-incoming-bar feedback hold, eight-incoming-beat tail, feedback decay, send peak and send ramp-down. Feedback is bounded to 0.62 and decays to 0.05; the send peak remains 1.3 as the existing effect design.
- Invalid timing now calls `abortTransition()` before returning, rather than leaving `isTransitioning` set with a partially prepared transition.
- Added deterministic helper boundary tests and source-level integration guards for the production schedule, feedback envelope and safe abort path. Commits: `8616ebd` (helper), `9ff1e00` (production integration), `4d62297` (safe abort), `a674af5` (helper tests), `cf6b647` (integration guards).
- This validates scheduling arithmetic and production wiring only. It does not yet render the delay feedback graph in OfflineAudioContext, measure audible echo-tail decay/peaks, or prove the FX bus cannot clip on device. Those remain Stage 1 P0 items.
- CI for this batch has not yet completed; do not count the helper assertions as CI-verified. Stage 1 remains active; Stage 2 and Stage 3 remain gated.


### Echo-out test module packaging correction — 1 January 2027

- CI run `53051268342` failed in the unit-test step after TypeScript passed. The exact failure was Node ESM `ERR_MODULE_NOT_FOUND`: the test imports `src/audio/echoOutSchedule.js`, but the first helper commit had created only a `.ts` file. The production TypeScript import itself typechecked; the failure was the standalone Node test's module-resolution contract.
- Corrected the helper to be a real JavaScript module at the imported `.js` path and removed the redundant `.ts` copy. Commits: `ef97025` (create JS module), `5705926` (remove TS duplicate).
- This is a test harness packaging correction, not a passing test result. A fresh CI run must confirm the unit test, build and browser render stages.


### Echo-out JavaScript/TypeScript boundary correction — 1 January 2027

- Fresh run `53051457953` confirmed the Node module-resolution fix but failed at TypeScript checking: the new `.js` helper still contained TypeScript `interface` declarations and parameter/return annotations. TypeScript correctly rejected those constructs in a JavaScript file.
- Removed TypeScript-only syntax from `src/audio/echoOutSchedule.js` while retaining the runtime validation and exported function. Commit: `2370520`.
- The previous CI failure was a real source-format issue, not a test failure. The next full CI run must pass typecheck before the echo-out unit assertions can run. Do not treat either correction as verified until then.


### Key-lock EOF fixture correction — 1 January 2027

- The next CI run (`53051525268`) passed TypeScript checking and executed the echo-out schedule assertions successfully, then failed an existing key-lock end-of-file test. The fixture started at 179.8s in a 180s buffer, leaving only 0.7s after the 0.5s pre-roll. The production helper intentionally rejects windows of one second or less, so the test's optional `toSec` was undefined.
- Corrected the fixture entry to 178s, preserving the intended end-of-file clamp assertion while satisfying the helper's documented minimum render-span guard. Commit: `269288c`.
- This is a test-fixture correction; it does not relax the production minimum-span guard. Fresh CI is still required.


### Echo-out integration assertion alignment — 1 January 2027

- CI run `53051594797` passed typecheck and the echo-out schedule helper tests, plus the key-lock window tests after the EOF fixture correction. It then failed three older source guards that still expected hard-coded echo feedback literals (`0.62`, `0.05`, and `now + tail`) after production had been refactored to use the validated schedule's `feedbackStart`, `feedbackEnd`, and `tail` fields.
- Updated those source guards to assert the schedule-driven production values instead of obsolete literals. Commit: `cf3c9c4`.
- This is test alignment, not a production code change. Fresh CI is needed to verify all guards and the full build/browser render.


### Loop-roll abort test fixture handoff correction — 1 January 2027

- CI run `53051666909` passed TypeScript, the echo-out schedule assertions, key-lock render-window assertions, and the initial crossover/loop-roll invariants. It then failed the after-handoff abort test because the fixture set `pendingRoll.stopAt = 2` but tested `now = 1.75`; by the helper's documented contract, that is still before handoff and must restore the original source.
- Corrected the fixture handoff boundary to 1.7s, so 1.5s remains pre-handoff and 1.75s is genuinely post-handoff. The production helper was not changed. Commit: `99455e2`.
- Fresh CI remains required; this change corrects the test's clock semantics rather than weakening the abort decision.


### Loop-roll abort source-stop preservation (2027-01-01; commits `a482355`, `1e55b5d`, `856f018`, `bbfdf08`, `9404693`)
- Extracted the original `AudioBufferSourceNode.stop()` rescheduling boundary into `preserveLoopRollOriginalSource()`. It rejects missing sources and invalid audio-clock values, moves a still-live source's pending stop to `now + 86400`, and treats an already-ended source as a safe no-op.
- Production `abortTransition()` now calls this guarded seam before `stopLoopSources()`; the decision helper still determines whether abort restores the original source or resumes the currently audible managed roll cycle.
- Added executable assertions for the exact stop time, invalid clock, missing source and already-ended source, plus production wiring and cleanup ordering. Updated the older source guard to follow the extracted helper rather than require the inline `.stop()` call.
- CI run `53052319158` on head `9404693015a6fb69d499986fd7965a6ca0f7d463` completed **success**: locked dependency install, TypeScript, unit tests, production build, browser runner, Chromium install and production crossover render all passed.
- Scope limitation: the new stop-boundary tests use a deterministic fake source. They validate the call contract and ordering, not the browser's real AudioBufferSourceNode rescheduling semantics or the complete production abort lifecycle on a physical device. Those remain Stage 1 P0 validation items.
- Stage 1 remains active. Do not begin Stage 2 or Stage 3 until the remaining audio-engine P0 gates are evidenced.


### Canonical key-lock cache identity (2027-01-01; commits `1d763d7`, `b3a1c50`, `7cb560b`, `f88efe2`)
- Centralised key-lock cache identity construction in `buildKeyLockCacheKey()` and changed both prewarm and transition execution to call the same helper. This removes duplicated key serialization logic that could drift and cause a prepared render to miss or, worse, be reused for a different transition.
- The identity includes incoming and outgoing track IDs, rate, entry position, bars, outgoing BPM, derived hold/glide timing, sample rate and decoded-buffer length. Numeric timing inputs are finite/positive as appropriate; invalid identities return `null`.
- Transition execution now explicitly discloses pitch-shifted fallback if key-lock is required but a valid cache identity cannot be constructed; it does not create a null-key job.
- Added deterministic tests proving identical prewarm/execution inputs produce the same identity and changes to outgoing track, outgoing BPM, entry position or sample rate invalidate it. Invalid rate and non-finite buffer length are rejected.
- CI run `53052490255` on head `f88efe2e05044ff40a5bfd8625b8e61a3640f949` completed **success**: dependency install, TypeScript, unit tests, production build and Chromium production crossover render all passed.
- Scope limitation: this verifies cache-key consistency and source wiring, not actual key-lock audio quality, cancellation under device interruption, render latency, or memory pressure. Those remain Stage 1 P0 items.
- Stage 1 remains active; Stage 2 and Stage 3 are still gated on audio-engine P0 evidence.


### Loop-roll abort source-boundary regression verification — 1 January 2027

- The first CI run for the extracted stop-preservation seam exposed duplicate top-level test identifiers in the regression script. Renamed the new test-local identifiers; no production behavior or assertions were weakened.
- CI run `53052603262` on commit `a87a9f8d1766ab2f3c9a4f1aae4d5ceeaf7a31e0` completed **success**: locked dependency installation, TypeScript, unit tests, production build, browser test runner, Chromium installation and production crossover render all passed.
- The executable fake-source tests confirm the requested future stop time, invalid-clock and missing-source rejection, already-ended-source handling, and production cleanup ordering. They are still not a substitute for a real browser source-node abort lifecycle test or physical-device listening/performance validation.
- Stage 1 remains active. Stage 2 detection and Stage 3 technique work remain gated until all Stage 1 P0 acceptance evidence is complete.


### Key-lock stale-copy release — 1 January 2027

- A changed prewarm plan that no longer needs pitch correction now clears the previous key-lock job instead of retaining a potentially large full-track duplicate. An invalid replacement cache identity also clears the stale job.
- At transition time, if the current mix does not need key-lock, the engine drops an unrelated prewarmed key-lock copy and its local job reference. The active deck's own buffer reference is unaffected.
- Added regression guards for all three release paths. This is a memory-lifetime correction; it does not cancel an already-running Signalsmith render, so stale computation may still consume CPU until it settles.
- CI run `53053071196` on commit `7693a26ce5d3604d02740f40c0b78875a571e075` completed **success**: locked dependency installation, TypeScript, unit tests, production build, browser runner, Chromium install and production crossover render all passed.
- Stage 1 remains active. Full key-lock render-quality, cancellation/resource ceilings, real abort lifecycle, FX-tail/true-peak, phone-class performance and listening gates remain open. Stage 2 and Stage 3 remain gated.


### Rendered echo-out FX-tail regression — 1 January 2027

- Added a Chromium OfflineAudioContext render that consumes timing and feedback values from the same resolveEchoOutSchedule() helper used by production. The fixture models the production delay, band-pass feedback loop and send automation, then measures early, late and final tail RMS/peak values.
- The render asserts that the echo remains measurable after the source/send window, that the tail decays after the two-bar feedback hold, and that feedback does not produce an unbounded peak. Added unit-test source guards so the browser regression cannot silently disappear or stop using the validated production schedule.
- Commits: 1322a3e (rendered echo-tail regression), 45c755d (unit-test guard).
- Verification pending: these commits have not yet produced a CI run. The latest successful run remains 53053177607 on the prior roadmap-only commit; do not treat the new render as passed until it runs in Chromium.
- Scope limitation: this is a deterministic render of the production schedule and a graph matching the production delay/feedback topology, not an instantiated private DJAudioEngine graph. It does not replace device listening, full-mix loudness/true-peak verification, or phone-class performance tests.
- Stage 1 remains active. Do not begin Stage 2 detection or Stage 3 technique work until the remaining audio-engine P0 acceptance evidence is complete.


### Echo-out rendered-tail measurement correction — 1 January 2027

- Fixed the browser regression's final-tail window: the previous range began exactly at tailEnd and therefore measured zero samples. The late window now ends at 4.1s and the final window measures 4.1s through the scheduled tail end. The test rejects a zero-length/silent final window and requires continued decay.
- Corrected the missing browser-script import for resolveEchoOutSchedule(). The first CI attempt failed at browser execution with ReferenceError; TypeScript, unit tests and build had passed. The import fix passed the full workflow in run 53053828591.
- Final-window correction and its unit-test guard passed full CI run 53053937178 on commit 698310f5e7a38d8e9fab395e4e3943346ed94920: dependency install, TypeScript, unit tests, production build, Chromium install and browser render all succeeded.
- Rendered echo-tail RMS/peak: early 0.05948 / 0.1772; late 0.00053 / 0.0016; final 0.00004 / 0.0002. This confirms the fixture contains a non-empty, decaying tail, but the final tail is very quiet. These are synthetic OfflineAudioContext measurements, not perceptual loudness or a physical-device result.
- Existing synthetic master stress fixture measured 48 kHz sample peak 0.9218 (-0.71 dBFS), 192 kHz sample peak 0.9129 (-0.79 dBFS), 48 kHz FX-tail peak 0.8973 (-0.94 dBFS), and a 4x windowed-sinc estimate 0.9218 (-0.71 dBTP). The fixture uses a modeled graph and does not yet prove true-peak safety of the instantiated production master chain. LUFS and device validation remain open.
- Stage 1 remains active; Stage 2 detection and Stage 3 technique remain gated. Next audio priorities: production-graph fidelity for FX-tail and master tests, LUFS/true-peak validation against actual production routing, key-lock CPU/memory/cancellation policy, and device/listening evidence.


### Key-lock worklet input-buffer release — 1 January 2027

- Key-lock rendering now runs cleanup in a finally block. After the OfflineAudioContext render (or a render failure), it best-effort calls the Signalsmith Stretch dropBuffers() API to release the worklet's internal input-sample copies and disconnects the worklet node. The release call is guarded because the published TypeScript interface omits this documented runtime method; node disconnection remains unconditional/best-effort.
- Added a regression guard requiring buffer-release and disconnect cleanup to remain in the finally path.
- The first CI attempt correctly caught an API typing mismatch and a variable-scope regression. Both were fixed; no test was weakened. Full CI run 53054183649 on commit d7ddddec2d3b3f7f6801db4ec1afca4b82b66058 completed **success**: locked install, TypeScript, unit tests, production build, Chromium install and browser render all passed.
- Signalsmith's official Web Audio release documents dropBuffers() as the API for dropping retained input samples; this is memory-lifecycle cleanup, not cancellation of an already-running stretch computation. See the library's release README.
- Stage 1 remains active. Key-lock memory release is improved, but actual cancellation/concurrency limits and phone-class CPU/memory measurements remain open. Stage 2 and Stage 3 remain gated.


### K-weighted transition loudness regression — 1 January 2027

- Extended the Chromium offline transition fixture with the two BS.1770 K-weighting stages using the published 48 kHz coefficients. It reports three ungated 400 ms LKFS windows: pre-swap, bass-swap and later-in-transition. This is a short-window comparison, not an integrated gated programme LUFS meter.
- Added an explicit acceptance assertion that the bass-swap 400 ms K-weighted window stays within ±3 LU of the pre-swap window. Rendered values: -8.90 LKFS before and -9.17 LKFS during the swap (0.27 LU difference); later window -17.24 LKFS occurs while the deliberately sweeping filter branches are still changing and is reported but not part of the bass-swap acceptance comparison.
- Full CI run 53054457171 on commit 411e323acfa6b44ff700a94d6462e41efb4711e5 completed **success**: locked dependencies, TypeScript, unit tests, production build, browser runner, Chromium and all browser renders passed.
- Scope limitation: this is a mono synthetic transition fixture with ungated 400 ms windows, not an integrated BS.1770-6 loudness meter or a real production mix recording. Stereo programme loudness, absolute LUFS targets, gated integration, real tracks and physical-device validation remain open.
- Stage 1 remains active. Do not begin Stage 2 or Stage 3 until the remaining audio P0 gates are closed.


### Shared production master peak-guard curve — 1 January 2027

- Extracted the production waveshaper transfer curve into src/audio/masterOutput.js. DJAudioEngine now constructs its live peak guard from buildMasterPeakGuardCurve(); the Chromium dual-deck/FX stress render imports that exact function and receives the generated Float32 curve rather than rebuilding a lookalike. Unit-test guards require both production and browser verification to use the shared helper and preserve the intended knee/ceiling values.
- Full CI run 53054645543 on commit 4588f1a18d0a219e0fc6858360eebe37084c3592 completed **success**: locked install, TypeScript, unit tests, production build, Chromium install and browser render passed.
- Stress render remained unchanged after sharing the production curve: 48 kHz sample peak 0.9218 (-0.71 dBFS), 192 kHz sample peak 0.9129 (-0.79 dBFS), FX-tail sample peak 0.8973 (-0.94 dBFS), 4x windowed-sinc true-peak estimate 0.9218 (-0.71 dBTP). The ±3 LU bass-swap comparison also passed in the synthetic K-weighted fixture (0.27 LU difference).
- This improves test fidelity for the nonlinear peak guard, but the rest of the offline stress graph still mirrors production routing and values; it is not yet a direct instantiation of DJAudioEngine's private graph. True-peak algorithm conformance, integrated stereo/gated LUFS, real track material, device listening and phone performance remain open.
- Stage 1 remains active. Stage 2 detection and Stage 3 technique remain gated until all audio P0 acceptance evidence is complete.


### DJ-adjustable timing controls — 1 January 2027

- Product requirement clarified: performance controls should expose DJ-adjustable musical time/length rather than bake every loop, echo, reverb or fade duration into one fixed value. Prefer beat/bar-synchronised choices for rhythmic effects and explicit seconds only where the effect is naturally time-based. Controls should support immediate selection, clear active-state feedback, safe bounds, and deterministic scheduling against the AudioContext clock. Presets remain useful defaults, not hard limits.
- Implemented the first slice: a shared supported loop-length set now offers ½ beat, 1 beat, 2 beats, 1 bar, 2 bars, 4 bars and 8 bars in the Performance Panel. The engine validates the same list before restarting a deck, reports the selected length, and the panel reflects the active deck's actual loop length. Re-tapping the active length releases the loop; choosing another length replaces it.
- Added deterministic tests for the option set, human-readable labels, invalid values, shared UI/engine source, and active-state binding.
- Follow-on timing controls to design and implement: echo subdivision and tail/feedback duration; reverb decay/size and wet envelope; transition/fade duration and curve; loop-roll stage speed/total window; and FX throw/hold/release. Preserve musical synchronisation and guard CPU/memory/peak levels. Do not make arbitrary time sliders the only control: offer musically meaningful beat/bar values plus advanced fine adjustment where appropriate.
- This is a usability/product capability addition inside Stage 1 audio robustness, not permission to start detection or technique work. Stage 1 remains active until audio P0 acceptance gates are closed.


### Loop-window boundary safety — 1 January 2027

- Tightened adjustable loop behavior: a requested loop is now checked against the remaining decoded track duration at the current playhead. If the complete selected beat/bar window does not fit, the engine leaves playback untouched and reports that there is not enough track remaining. It no longer silently shortens an 8-bar request into a tiny loop at the file boundary.
- Added pure loop-window resolution and deterministic checks for BPM-to-bar timing, exact duration, track-end rejection and invalid inputs. UI and engine continue to share one supported loop-length catalogue.
- CI for the latest loop-control changes is pending/retrying; do not treat this feature slice as CI-verified until a full run completes. Stage 1 remains active; the remaining echo/reverb/fade controls are still fixed defaults and are now explicitly in the adjustable-timing backlog.


### Timing-control semantics clarified — 1 January 2027

- Distinguish three different DJ controls in the product model: (1) loop length, measured in beats/bars; (2) loop-roll rate or rhythmic subdivision, which changes the repeated slice density; and (3) deck playback tempo/speed, which changes the source transport rate and may affect pitch unless key-lock is enabled. Do not label these interchangeably as “loop speed”.
- For time-based FX, expose musically synchronised presets first (e.g. echo 1/2, 1/4, 1/8, dotted/triplet where supported; fade measured in beats/bars) and an advanced continuous duration control where useful. Reverb decay/size is a physical/acoustic parameter, while its wet/dry envelope can be timed; keep those separate. Feedback, decay, wet level and output peaks must have safe ranges.
- Each control must update the actual audio-clock automation, display its current value, and be tested at minimum/maximum and while a transition is already active. Changing a control must not rebuild or abruptly mutate a live graph in a way that clicks. Store per-deck or per-effect state intentionally and define whether changes affect the current action or only the next activation.
- Current delivered slice only exposes selectable loop length (½ beat through 8 bars). Loop-roll rate, deck tempo, echo timing, reverb decay/wet envelope and fade duration controls remain unimplemented backlog; do not imply they are already adjustable.


### CI failure triage — 1 January 2027

- Run `53055403802` (commit `43add64`) completed with Typecheck, unit tests and production build passing; Chromium failed during the integrated transition render with `ReferenceError: masterConfig is not defined`.
- Root cause: when master-chain settings were centralized, the integrated transition fixture was updated to read `masterConfig.peakGuardOversample` but its `page.evaluate` callback still accepted no argument. This was a test-fixture wiring defect, not an observed production-audio failure. The standalone master stress fixture already passed its parameter object.
- Fixed by explicitly passing `MASTER_OUTPUT_CONFIG` into the integrated transition render and sourcing its compressor and oversampling settings from that shared config. New commit records the correction; awaiting a fresh full CI run before marking the render verified.


### Conservative master peak guard follow-up — 1 January 2027

- The successful dual-deck + delay/reverb stress render on commit `59457b5` measured 0.9218 sample peak at 48 kHz and 0.9129 at 192 kHz. Although below the existing 0.97 test ceiling, this exceeded the nominal 0.90 transfer-curve ceiling and did not justify describing the chain as a 0.90 true-peak limiter. This discrepancy is now treated as a real P0 follow-up, not hidden by the pass threshold.
- Tightened the shared production curve: knee begins at 0.72 and nominal curve ceiling is 0.86; the OfflineAudioContext master stress test and integrated transition fixture now use the exact same shared curve and compressor/oversampling settings. The stress gate now requires sample peaks, FX-tail peaks and the 4x windowed-sinc reconstruction estimate to remain below 0.90. This is a test-specific margin, not a claim of standards-certified limiting or a guarantee across all programme material/devices.
- Awaiting full CI on the updated shared-curve implementation. If the rendered peaks fail, adjust the curve/oversampling design based on measured results; do not relax the acceptance threshold to obtain a green run.


### Conservative peak-guard test update — 1 January 2027

- The first CI run for the tighter curve stopped in unit tests before browser rendering because the source guard still asserted the former default knee/ceiling literals (`0.75` / `0.90`). The production module had moved these values into `MASTER_OUTPUT_CONFIG` (`0.72` / `0.86`), so this was a stale test expectation.
- Updated the source guards to assert the shared configuration fields. Fresh CI is required; the stricter OfflineAudioContext peak gate has not yet been exercised against the revised curve.


### Conservative master peak guard verified — 1 January 2027

- Full CI run `53055916440` passed on commit `8e150a9833efe5dc04c4fbb9a2952783428cd7b5`: TypeScript, unit tests, production build and Chromium OfflineAudioContext render all succeeded.
- The revised dual-deck + delay/reverb stress render measured 48 kHz sample peak 0.8791 (-1.12 dBFS), 192 kHz sample peak 0.8706 (-1.20 dBFS), FX-tail peak 0.8584 (-1.33 dBFS), and 4x windowed-sinc reconstruction estimate 0.8791 (-1.12 dBTP). All are below the test's 0.90 ceiling. Integrated transition render peak measured 0.7407; max sample step 0.0687.
- The test now renders the shared production curve and shared compressor/oversampling settings. This closes the specific regression observed in the previous 0.9218 peak render, but is not certification as a standards-compliant limiter or proof for every programme signal, browser or device. Phone-class listening/performance and broader full-programme loudness/true-peak evidence remain outstanding.
- Stage 1 remains active. Do not begin detection or technique work until all audio P0 gates (including device validation, key-lock lifecycle, FX timing/peak safety, loop/abort recovery and transition quality) have reproducible evidence.


### Key-lock render integrity gate — 1 January 2027

- Added a production-side post-render integrity check for the Signalsmith/OfflineAudioContext result before it is copied into the full-track playback buffer. It verifies exact channel count, sample count, sample rate, readable channel data and finite values across every rendered sample.
- A malformed, truncated, mismatched-rate or NaN/Infinity render now fails explicitly and follows the existing transition fallback banner instead of silently injecting corrupt samples into playback.
- Added deterministic positive and negative tests for valid stereo output, channel/length/sample-rate mismatches, non-finite samples and unreadable channels, plus a source guard that confirms production calls the validator before copying.
- This validates render integrity, not audio quality: key-lock transient preservation, phase coherence, CPU/memory cost and cancellation of stale in-flight WASM renders remain open Stage 1 P0 work. Detection and DJ-technique stages remain blocked.


### Key-lock render integrity verification status — 1 January 2027

- Implementation commit `ec544adab39b140af6707e316020c30767ef1812` adds the production output validator and deterministic regression cases. The last full green workflow (`53056090677`) is on the parent commit and does not include this validator; a fresh CI run is required before this slice is marked verified.


### Key-lock render integrity gate verified — 1 January 2027

- Full CI run `53056280842` passed on commit `3d2a02a0728a4898f36205dd4e31ad7e353503bc`, including TypeScript, unit tests, production build and Chromium OfflineAudioContext verification. This run includes implementation commit `ec544adab39b140af6707e316020c30767ef1812`.
- The production validator rejects key-lock render output unless channel count, exact sample length and sample rate match the requested offline render and every sample in every channel is finite/readable. Unit tests cover valid stereo output, channel/length/rate mismatch, NaN and inaccessible channel data.
- Chromium master/transition/echo measurements remain consistent with the prior green run: integrated transition peak 0.7407 and max step 0.0687; master stress 48 kHz peak 0.8791, 192 kHz peak 0.8706, FX-tail peak 0.8584, reconstructed 4x true-peak estimate 0.8791. This is still a bounded synthetic test, not device or standards certification.
- PR #5 remains open, draft and unmerged. Stage 1 remains active; detection and technique work are still gated on outstanding device/listening, key-lock lifecycle/quality, FX and transition acceptance evidence.


### Key-lock cache lifecycle cleanup — 1 January 2027

- The key-lock cache previously retained its completed full-track duplicate after the incoming deck had already been scheduled, and an aborted transition could leave a stale in-flight prewarm eligible to repopulate the cache when its WASM render eventually settled.
- Normal transition completion now drops the engine's cache reference once the scheduled AudioBufferSourceNode owns the buffer. Aborting a transition invalidates and releases the cache entry immediately; the asynchronous render may still consume CPU until Signalsmith/OfflineAudioContext finishes, but its completion cannot repopulate the engine cache.
- Added source-level regression guards for both normal-completion release and abort invalidation. This is a reference-lifecycle fix, not true cancellation of an already-running offline render; cancellation/CPU limits remain open.


### Key-lock cache cleanup verification status — 1 January 2027

- Implementation commit `ba9be0144e746efe5cb70e208b154326b82a49e2` releases the cache reference on normal transition completion and invalidates it on abort. Fresh full CI is required before marking this lifecycle change verified.


### Key-lock cache lifecycle CI correction — 1 January 2027

- The first full CI run after the cache-lifecycle source guards (`53056647306`) failed in the unit-test script before the remaining build/browser steps. The assertion referenced `keyLockAbortStart` / `keyLockAbortEnd` before those identifiers were declared; the same block had just declared `keyLockCacheAbortStart` / `keyLockCacheAbortEnd`.
- Corrected the assertion to use the local cache-abort method range. Production TypeScript had passed in the failed run; the source-guard fix now needs a fresh complete CI run. The cache lifecycle change remains unverified until then.


### Key-lock cache lifecycle verified — 1 January 2027

- Full CI run `53056829804` passed on commit `f68eb5099147588adb3722e694b5b0ff4da14716`: TypeScript, unit tests, production build and Chromium OfflineAudioContext render all succeeded.
- This includes the cache lifecycle change: completed transitions release the engine's duplicate full-track key-lock reference; abort invalidates the cache reference and prevents a late render from repopulating it. This is reference invalidation, not cancellation of Signalsmith/WASM CPU work. Earlier source-guard failures were test-script naming/regex issues and are corrected.
- PR #5 remains draft/open/unmerged.

### DJ-adjustable echo timing — 1 January 2027

- Added a shared six-choice musical delay catalogue: half-note, quarter-note, eighth-note, dotted eighth, eighth-note triplet and sixteenth-note. The default dotted-eighth division preserves the previous 0.75-beat delay.
- Added a Performance Panel selector and engine snapshot state. Echo Freeze and Echo Out both read the same selected division, so the displayed value reflects the delay actually used by either effect.
- Delay-node range increased to four seconds to support the half-note division at slower tempos. Unsupported/out-of-range values are rejected rather than silently clamped; live changes glide over 25 ms on the audio clock to reduce abrupt delay-time discontinuity.
- Added unit coverage for catalogue values, default compatibility, division arithmetic, slow-tempo bounds and invalid inputs, plus source guards for both production effect paths and UI binding. Full CI pending.
- Feedback amount, echo-tail length and reverb decay/wet controls remain separate future controls; this change only makes delay time selectable.


### Echo timing typecheck correction — 1 January 2027

- The first CI run after the echo selector (53057153226) passed dependency installation but stopped at TypeScript because the app's initial/empty EngineSnapshot fixture had not been given the new echoDivision field. The production engine and selector wiring were otherwise included in the compile attempt.
- Added the same default dotted-eighth division (1/8D) to the initial snapshot so the UI has a valid selected state before audio initialization. Fresh full CI is required; the echo control remains unverified until it passes.


### Echo division unit-test guard correction — 1 January 2027

- CI run 53057248473 passed TypeScript but stopped in the unit suite because an existing echo-out source guard still expected the old `if (!echoSchedule)` condition. Production now correctly rejects either an invalid echo schedule or an out-of-range selected delay (`echoDelaySec === null || !echoSchedule`); the guard had not been updated to reflect the additional validation.
- Updated the regression guard to assert the combined condition and preserve the abort/banner/return recovery contract. A fresh full CI run is required before accepting the echo-time selector.


### Echo delay guard test correction — 1 January 2027

- CI run 53057335831 passed TypeScript and the new musical-division unit cases, but one legacy source guard failed because its regex literal had over-escaped parentheses and alternation. The actual production condition was correct; the assertion was matching literal backslashes rather than JavaScript syntax.
- Replaced that brittle regex with a direct source-contract assertion for the combined invalid-delay/invalid-schedule condition. The remaining abort/banner/return behavior continues to be exercised by the existing test. Fresh full CI required.


### Selectable slip-roll speed — 1 January 2027

- Added a three-choice starting subdivision for the live Slip Roll: quarter-note, eighth-note (default, preserving the previous initial slice duration), and sixteenth-note. The roll continues to accelerate by halving the selected subdivision twice, retaining the effect's two-beat performance window.
- Added the rate to engine snapshot state and the Performance Panel. Changes explicitly apply to the next roll because the current roll is scheduled as a finite set of audio-buffer one-shots; the active roll is not retimed mid-flight.
- Production now derives slice duration from the selected rate and track BPM. Invalid/non-finite beat durations or unsupported choices are rejected. The pad label reports the actual selected start rate rather than the former inaccurate fixed-rate text.
- Added deterministic subdivision arithmetic tests and source guards for production scheduling and UI state. Full CI pending.
- Echo timing full CI run 53057431651 passed before this follow-up. The last green baseline includes echo division UI + engine wiring; this new loop-roll rate control still needs full CI.


### Slip-roll selector test syntax correction — 1 January 2027

- The first full CI attempt for selectable Slip Roll start rates (`53057622569`, commit `a4311cbd`) stopped at TypeScript parsing the JavaScript regression script. A single-quoted assertion message contained the apostrophe in `engine's`, terminating the string. Production source typecheck had not yet been reached because the script is included in the TypeScript check.
- Corrected the message to a double-quoted string in commit `4a30b7396fd91dc733401c835414906c6aa34deb`. This is a test-only syntax fix; the rate control remains pending a fresh full CI run.


### Selectable echo and Slip Roll controls — full CI verified — 1 January 2027

- Full CI run `53057724737` passed on commit `c975327c5f707c0a3ba00f385629f25c18a9b94e`: TypeScript, unit tests, production build and Chromium OfflineAudioContext crossover render all succeeded.
- Verified in that run: echo divisions (½, ¼, ⅛, dotted ⅛, triplet ⅛ and 1/16) are shared between UI and production Echo Freeze/Echo Out; Slip Roll starting subdivision (¼, ⅛, 1/16) is used by the production one-shot schedule and applies to the next activation.
- The first CI attempt on the Slip Roll selector failed only because of an apostrophe in a single-quoted test assertion; fixed in commit `4a30b739`. The corrected run above is green.
- Follow-up browser regression: added real OfflineAudioContext impulse renders for every echo division, measuring the first delay-node output peak against the expected sample (±2 samples), and aligned the echo-out fixture's maximum delay range with production's four-second delay node. This new browser coverage requires its own fresh CI run.


### Selectable echo division browser render verified — 1 January 2027

- Full CI run `53057862651` passed on commit `5f98bb9a55c85aaa128e958d33df5e5821dc17c7`: TypeScript, unit tests, production build and Chromium OfflineAudioContext render all succeeded.
- Added real OfflineAudioContext impulse renders for all six supported echo divisions. Each measured delay-node peak landed within two samples of its requested 48 kHz delay. The browser fixture now uses the production four-second delay range.
- New Echo Out feedback control: adjustable 20–78% in one-percent steps, default 62% to preserve the existing transition, with validation below unity and explicit next-Echo-Out activation semantics. Echo Freeze remains on its established 72% feedback gesture; this slider is deliberately scoped to Echo Out rather than silently changing that live pad's sound.
- Feedback range/rounding tests and production/UI wiring guards added. Fresh full CI required; this control is not yet verified.


## Pre-merge comparison policy (2027-01-01)

- Keep `main`, `console-tools` and the Stage 1 repair branch separate until the candidate passes Stage 1 acceptance. No direct merge or wholesale branch replacement.
- Before proposing a merge, compare the exact final candidate SHA against the then-current `main` and `console-tools` SHAs. Also review relevant existing repair branches where they contain competing implementations.
- Compare behaviour, not just diff size: run identical deterministic unit, browser-render and audio fixtures; measure crossover magnitude/phase, transition peaks and loudness, FX tails, loop-boundary continuity, transport-position accuracy, key-lock readiness/cancellation, and device performance. Record cases that require listening on a phone; do not claim those are validated by CI.
- Select implementation per capability. Preserve the candidate only where evidence supports it; port stronger existing behaviour selectively. A hybrid is acceptable. PR stays draft/unmerged until the user reviews the comparison and explicitly approves the merge.

## Continuation log — 2027-01-01

- Repository state checked before work: `main` = `3b2a3175`; `console-tools` = `3545201a`; `repair/audio-engine-stage-1` initially = `65c16ace`. Main was not modified. PR #5 remains draft/open/unmerged.
- Branch comparison metadata: `console-tools` is 2 commits ahead and 28 behind `main`; Stage 1 repair branch is 336 commits ahead of `main`. These are history counts, not quality scores. The final capability-by-capability comparison remains a release gate.
- CI run `53058069693` on `65c16ace` failed at TypeScript: `INITIAL_SNAPSHOT` lacked required `echoFeedback`. Added the engine's default value `0.62` to the initial snapshot in commit `d22893a`; subsequent run `53058523507` passed TypeScript and failed unit tests on an outdated source assertion expecting `feedbackStart` rather than the new configurable `this.echoFeedback` value.
- Updated that assertion to check the actual configurable feedback hold in commit `bcad281`. Also corrected the Echo Freeze helper label to display the selected echo division rather than always claiming a 3/4-beat wash in commit `1f59a66`.
- Verification status at this log update: no CI run has yet been observed for `bcad281` or `1f59a66`; therefore the latest code is **not verified**. Do not mark the feedback control, UI label or full Stage 1 as accepted until a full CI run passes. The Vercel status separately reported a deployment rate limit; this is an external deployment constraint, not a substitute for GitHub CI.
- Next: obtain a full CI run on the current head; then continue Stage 1 P0 audit (full production graph, loop-roll rendered continuity/abort, transition peak/loudness, key-lock cancellation/latency, source lifecycle and phone performance). Do not start Stage 2 or Stage 3 until Stage 1 acceptance evidence is complete.


### CI and branch comparison update — 1 January 2027

- Current candidate / PR #5 head: `9e7006808a39c4d0f52443db3d517490021517c7`; target `main` remains `3b2a3175ed2c73969bb083c9700ed04278aa222b`. PR #5 remains draft/open/unmerged. No change has been made to `main`.
- Full CI run `53059912834` passed on the candidate: TypeScript, unit/regression suite, production build and Chromium OfflineAudioContext verification. Earlier failures were stale source assertions that still expected the pre-control Echo Out feedback constant; assertions now check `this.echoFeedback`. This is a test correction, not a relaxation of the production contract.
- Chromium measurements from that run:
  - Production deck crossover: 12–1500 Hz test sweep, worst summed-response deviation 0.000 dB (acceptance limit ±0.35 dB).
  - Sweep handoff: HP and LP handoff step 0.0391; BASS SWAP RMS before/cross/after 0.2763/0.2344/0.2763.
  - Integrated transition: peak 0.7407; maximum sample step 0.0687; RMS before/swap/after 0.3836/0.3777/0.2627. Ungated K-weighted windows were -8.91/-9.17/-17.24 LKFS. Investigate this post-transition level difference against a properly level-matched fixture before claiming the ±3 dB transition target is met; this fixture does not yet establish that it is a level-matched transition.
  - Loop-roll: 20-boundary hard-wrap baseline max sample jump 0.2432; crossfaded max 0.0903 (62.9% lower); minimum 8 ms boundary RMS 0.1153 vs steady median 0.1625. Initial handoff jump 0.1134, peak 0.4663, pre/post RMS 0.1670/0.1670. Abort-before and abort-after recovery renders each measured RMS 0.2828.
  - Dual-deck plus delay/reverb stress: 48 kHz sample peak 0.8791 (-1.12 dBFS); 192 kHz sample peak 0.8706 (-1.20 dBFS); FX-tail peak 0.8584 (-1.33 dBFS); 4x reconstructed true-peak estimate 0.8791 (-1.12 dBTP). All below the test ceiling 0.90 (approximately -0.92 dBFS/dBTP).
  - Echo division impulse renders landed at 1.000000, 0.500000, 0.250000, 0.375000, 0.166667 and 0.125000 seconds for the six supported divisions. Echo Out tail RMS fell from 0.05948 early to 0.00053 late and 0.00004 final. Stereo anti-phase bass remained intact (L/R RMS 0.295, correlation -1.000).
- Preliminary competing-branch inspection (not the final merge comparison):
  - `console-tools` remains a useful alternative for DJ sound design and planner work; it is 2 commits ahead / 28 behind `main` in the earlier comparison snapshot. Its inspected engine does not contain this candidate's `masterOutput.js` peak-guard chain or the current explicit key-lock readiness helper. The prior user-supplied side-by-side listening report remains relevant for effect voicing and technique behaviour.
  - `fix/audio-engine-stage-1-crossover` and `fix/audio-engine-staged-repair` contain earlier crossover/browser verification work, but their inspected snapshots do not contain this candidate's master-output guard or key-lock scheduling module.
  - `fix/audio-engine-stage-2-verification` and `fix/audio-engine-detection-technique-staged` contain useful verification/roadmap work and are worth a deeper comparison; the inspected snapshots likewise lack the current master-output guard and key-lock scheduling module. Do not infer overall inferiority from those two missing files alone.
  - `spike/native-audio-core` is a materially different native-engine experiment; do not merge it into the web engine without separate architecture, latency, platform and maintenance evaluation.
- Current assessment: the Stage 1 candidate has stronger verified browser evidence for crossover response, loop-roll handoff/recovery and master peak stress than the inspected alternatives. It is **not yet proven globally better**: phone-device listening/performance, real-song transition loudness, complete source/effect routing, key-lock cancellation/latency and branch-specific DJ behaviour still require validation.
- Next Stage 1 work: investigate the integrated-transition loudness result; audit every source/effect path and automation owner; exercise key-lock timeout, pause/remove-track/abort and immediate retry; verify audio-context suspend/resume and phone-class memory/CPU. Keep Stage 2 and Stage 3 blocked until these P0 gates are evidenced. Final pre-merge report must compare exact then-current SHAs for `main`, `console-tools`, this candidate and the strongest relevant competing branches using identical fixtures.


### Latest Stage 1 verification — 1 January 2027

- Candidate commit `8361e959d5b38261e7b0a3dc20bcccd27afc26ba` passed full CI run [53061273454](https://github.com/fakeguru69/DJ-Mix/actions/runs/53061273454): TypeScript, unit/regression tests, production build, Chromium install and OfflineAudioContext browser rendering all passed.
- The run exposed two brittle source-shape assertions in the regression suite (one-line cache invalidation/completion callbacks). They were corrected to assert the actual identity-guarded block behaviour; production engine code was not changed for those test failures.
- Render evidence:
  - Production deck crossover sweep: worst summed-response deviation 0.000 dB, inside ±0.35 dB.
  - Synthetic integrated bass-swap render: peak 0.7407; maximum sample step 0.0687; pre-swap/swap RMS 0.3836/0.3777; K-weighted 400 ms pre-swap/swap windows -8.91/-9.17 LKFS (0.26 LU difference, inside ±3 LU). The later -17.24 LKFS window occurs during the intentionally active incoming low-pass sweep and is not the bass-swap acceptance window.
  - Loop-roll repeated-boundary render: 20 boundaries; max sample jump reduced from 0.2432 hard-wrap to 0.0903 crossfaded (62.9% reduction); minimum 8 ms boundary RMS 0.1153 vs steady median 0.1625 (71.0%).
  - Initial original-to-loop handoff: sample jump 0.1134; peak 0.4663; 8 ms boundary RMS 0.1904 vs pre/post windows 0.1670/0.1670. Abort-before and abort-after simulations both resumed at RMS 0.2828.
  - Dual-deck + delay/reverb stress passed sample-peak and reconstructed true-peak ceilings at 48 kHz and 192 kHz. Echo division render timing and echo-tail decay passed; stereo anti-phase bass was preserved (L/R RMS 0.295, correlation -1.000).
- Important limitation: these are synthetic OfflineAudioContext renders and deterministic checks. They do not prove real-song mix quality, device speaker/headphone sound, mobile CPU/memory behaviour, or every source/effect path under a long session.
- The complete production deck graph still needs deeper verification beyond the crossover response. Phone-class device tests/listening and key-lock cancellation/latency under pause, track removal, timeout and immediate retry remain open.
- Current next action remains Stage 1: audit all production source/effect routes and state recovery; improve real transition fixture coverage and device/performance evidence. Do not begin Stage 2 detection until Stage 1 P0 acceptance is demonstrated. Do not merge to `main`.



### Playback wake-lock lifecycle race closed — 1 January 2027

- Production audit found an asynchronous lifecycle race in `requestWakeLock()`: if the user stopped playback while `navigator.wakeLock.request('screen')` was pending, `stopLoopTicker()` could release only an already-assigned lock. The pending promise could then resolve and retain a screen wake lock after playback had stopped. A stop/restart overlap could also allow an old request to overwrite the newer session's lock.
- Added a monotonically increasing playback-generation token. Every ticker stop invalidates outstanding requests; a request may be retained only if its captured generation is still current. A stale result is explicitly released.
- Added deterministic tests for current/stale/invalid generations and production wiring guards for invalidation and stale-lock release.
- This is a concrete resource-lifecycle fix, not evidence of complete mobile lifecycle correctness. Browser visibility changes, OS-level lock revocation, device-specific wake-lock behaviour and audio-context suspend/resume remain to be tested.
- Code commits: `18bff2e7` (pure generation guard), `cf5f127d` (engine integration), `5287e829` (regression tests). Full CI has been triggered by the final commit and must pass before this fix is marked verified.
- Stage 1 remains open; Stage 2 detection and Stage 3 technique work remain blocked. PR #5 stays draft/unmerged and `main` is untouched.


- CI on the first integration attempt exposed an over-escaped whitespace matcher in the new source-wiring assertion (the production code typechecked). Corrected the matcher in commit `a1381da`; rerunning the full suite is required. This is recorded as a test-harness defect, not a production audio failure.


### Stereo-aware transition level matching (2027-01-01; commits `eaedef7`, `ac52091`, `520a7e9`)
- Audit finding: the transition loudness heuristic read only channel 0 and sampled every fourth frame. A stereo file with a quiet/empty left channel and active right channel could therefore be treated as nearly silent; anti-phase stereo could also be mischaracterised by any future mono-fold-down implementation.
- Correction: introduced `measureChannelLoudness()`, which calculates short-window RMS from all channels independently and averages channel energy (not waveforms). It retains the existing 75th-percentile half-second-window heuristic and does not claim to be BS.1770 LUFS.
- Production transition gain matching now delegates to this channel-aware helper. No deck signal is folded to mono.
- Regression cases cover right-channel-only content, anti-phase stereo, mono compatibility, incomplete windows and invalid bounds; a source guard verifies production wiring.
- CI run `53062813961` completed **success** on head `290add0`: TypeScript, unit tests, production build, Playwright/Chromium installation and the rendered Chromium audio regression all passed. The regression output explicitly reports `PASS: transition level matching measures every channel, including anti-phase stereo.` The browser run also retained the existing 0.000 dB worst crossover deviation, synthetic bass-swap, loop-roll and peak-stress checks. This validates the committed code/test set; it does not constitute real-track, device or listening validation.
- Remaining: rendered gain-match tests with real stereo fixtures, channel-layout policy for multichannel files, true-peak/loudness validation, and the broader Stage 1 production graph/device gates. Stage 1 remains active; Stage 2 and Stage 3 remain gated.


### Natural deck-source lifecycle cleanup (2027-01-01; commits `1ea81c0`, `5c2ecb3`)
- Audit finding: the main deck playback source had no `onended` cleanup. A track that naturally reached its end could leave the ended source connected and retained through the deck state until another explicit stop/replacement/disposal.
- Correction: the deck source now disconnects on natural completion and clears `deck.source` only if it is still the current source. This identity guard prevents a late old-source callback from clearing a newer source after restart.
- The callback marks the deck not playing only when no transition is active, so a scheduled outgoing-source handoff does not prematurely alter transition state.
- Added a source-level regression guard for disconnection, identity-safe reference clearing and transition-aware playback-state handling.
- CI run `53063076266` completed **success** on the current lifecycle code head: TypeScript, unit tests, production build, Playwright/Chromium installation and rendered Chromium audio regressions all passed. The new source-lifecycle source guard passed. This does not replace an actual playback-end/restart device test or long-session profiling.
- Remaining: real browser tests for natural end, explicit stop, immediate restart and scheduled transition handoff; complete production source/effect graph validation; mobile and long-session profiling. Stage 1 remains active.


### Key-lock invalidation and stale-render memory guard — 2027-01-01

- Added an owner-scoped `AbortController` to every prewarm/transition key-lock job. Replacing, clearing, removing or disposing the job aborts its signal; stale completion handlers cannot repopulate the cache.
- `keyLockedCopy` checks invalidation before setup, after Signalsmith input preparation, before rendering, immediately after rendering, and before allocating/copying the full-track output buffer.
- Important Web Audio limitation: `OfflineAudioContext.startRendering()` is not cancellable once started. Aborting prevents stale output from being copied into an additional full-track buffer and lets Signalsmith buffers be released in `finally`, but the browser may continue consuming CPU/memory until the offline render completes. This is mitigation, not true render cancellation.
- Added deterministic cancellation-state and production-wiring regression assertions. A fresh CI run is required; do not mark this work verified until it passes.
- Still open: timeout/pause/remove/retry browser lifecycle tests, render latency and peak-memory measurements, and real-device behaviour. Stage 1 remains active; Stage 2 and Stage 3 remain gated.


### Production audio-route inventory — 2027-01-01

- Static source audit enumerated 71 Web Audio `.connect()` sites in `djAudioEngine.ts`.
- Normal deck playback and managed loop/drop-tease sources feed both the full-band EQ path and the dedicated bass crossover path. The deck paths converge at the deck gain/chopper gate, then enter the live master filter.
- Procedural one-shots and scratch/roll sources feed the live master filter; delay and convolution-reverb returns also rejoin there. The master path is live filter → headroom → compressor → oversampled peak guard → master gain → destination; the recorder taps master gain.
- This is a source-level route inventory, not a rendered proof of every effect/source combination. The full production-graph OfflineAudioContext harness and measured source-by-source routing/phase/peak assertions remain open.
- Code implementation head is `a924c5c2008399f12e8829fb295d48ed030a132e`; follow-up regression-test commits are `41184af2332dde4f60d4515fd309f46daa0716e6`. Full CI run `53065380177` passed on `41184af`: TypeScript, unit tests, production build, Playwright/Chromium setup and rendered OfflineAudioContext verification all succeeded. Earlier failures were brittle new test assertions; they were corrected without relaxing production checks. This verifies the committed cancellation/invalidation wiring and existing render suite, not real device behaviour or cancellation of an in-flight OfflineAudioContext render.


### Key-lock invalidation regression CI passed — 2027-01-01

- Run [53065380177](https://github.com/fakeguru69/DJ-Mix/actions/runs/53065380177) passed on code/test commit `41184af2332dde4f60d4515fd309f46daa0716e6`: TypeScript, unit tests, production build, Chromium install and rendered audio verification all succeeded.
- The key-lock tests now cover the owner-aborted state and verify prewarm/transition jobs receive the owner signal; invalidation helper is wired into replacement, no-key-lock paths, track removal, timeout, transition abort/completion and engine disposal.
- This is CI verification of the guard and existing synthetic render suite. It does not show that `OfflineAudioContext.startRendering()` can be interrupted (it cannot), nor does it provide mobile peak-memory, latency or listening evidence. Stage 1 remains open.


### Key-lock sample-clock boundary correction — 2027-01-01

- Code commit `8b1a395293ffde8d41bb3c29455ad8c40c61bda8`: corrected `resolveKeyLockRenderWindow()` to snap the render origin down to the exact decoded-buffer sample boundary and compute the render length from the aligned first sample through the ceiling of the requested end boundary.
- Reason: the previous implementation computed `firstSample = floor(fromSec * sampleRate)` but retained the unsnapped `fromSec` as the Signalsmith scheduling origin, while calculating length only from the unsnapped duration. For fractional-sample origins this mixed two clocks and could shorten the rendered window by a fraction of a sample. The corrected origin now matches the copied input slice and schedule timeline; the end sample is included.
- Regression tests added in commit `66c0faf7668f0899821cf7a4b44c678fc629bcc6`: exact origin/sample-index alignment, exact end-boundary coverage, and a deliberately fractional-sample entry case.
- Verification status: implementation and regression test commits are on `repair/audio-engine-stage-1`; no GitHub Actions run has yet been returned for these commits. Do not mark this correction verified until the full CI and Chromium render workflow runs on the updated candidate.
- Next Stage 1 tasks remain: complete production-graph rendered coverage; key-lock pause/remove/timeout/retry lifecycle, latency and peak-memory tests; source lifecycle integration; transition loudness/true-peak and phone-class CPU/memory checks. Stage 2 detection and Stage 3 technique remain blocked until Stage 1 acceptance.


### Audio-clock transition completion guard — 2027-01-01

- Commits: `e520b92` (new `audioClockSchedule.js` helper), `4597a78` (production transition callback guard), `618457d` (unit checks), `7cd0d89` (production integration assertions).
- Root cause: the transition's audible gain/source automation is scheduled against `AudioContext.currentTime`, but the code used a wall-clock timeout to stop the outgoing deck and transfer deck ownership. If the audio context is suspended or its clock stalls during an OS/device interruption, the timeout can fire while the audio handover has not occurred. That can stop the outgoing source and reset deck state too early.
- Correction: the completion callback now checks the scheduled `finishAtCtx` against `ctx.currentTime`. If the audio clock has not reached the target, it schedules a bounded recheck; deck cleanup and ownership transfer occur only once the audio clock reaches the target.
- Regression coverage: pure scheduling tests cover remaining wait, due/late callbacks, minimum polling and invalid intervals. Production source assertions verify the transition callback re-checks the AudioContext clock and defers cleanup.
- Verification: source and regression updates are committed to `repair/audio-engine-stage-1`. No CI result has yet been observed for the latest commits; do not mark this correction validated until the full CI and Chromium workflow pass.
- Residual risk: this protects against early cleanup, but does not prove uninterrupted audible playback through OS audio-session interruptions, background throttling, or device route changes. Those still require browser/device tests.


- Follow-up hardening (commits `139aa12`, `26e7c5c`): invalid/non-finite audio-clock readings now fail closed and defer cleanup using a safe polling interval; invalid poll configuration falls back to the default rather than allowing early deck cleanup. Added regression assertions for both cases.


### Transition timer abort/disposal lifecycle guard — 2027-01-01

- Follow-up audit checked the new AudioContext-clock completion recheck against transition abort and engine disposal. The recheck uses the existing single `transitionTimer` handle; `clearScheduledTimers()` clears that handle and nulls it, and both `abortTransition()` and `dispose()` call the cleanup helper. This prevents a deferred wall-clock poll from continuing after ownership has been cancelled or the engine has been torn down.
- Added source-regression assertions for timer-handle cancellation, handle reset, abort wiring and disposal wiring in `scripts/check-crossover-response.mjs`.
- Test commit: `00d8fdf7e114c26576790f9e1b749fdbd8239b3e`. This is a test-coverage addition only; it does not claim runtime browser/device validation. A current-head test/build run is still required, and the previous Vercel build-rate-limit status must not be treated as a code-test result.
- Next Stage 1 focus: add rendered/integration coverage for AudioContext suspend/resume and scheduled transition completion; exercise natural end/stop/restart/handoff; then complete the shared production-graph render and key-lock latency/memory/device gates. Stage 2 and Stage 3 remain blocked.


### Stage 1 CI trigger coverage corrected — 1 January 2027

- Audit finding: the branch-specific CI workflow did not include `repair/audio-engine-stage-1` in its `push.branches` filter. It only ran on `main` and the older `fix/audio-engine-staged-repair` branch (plus pull requests targeting main and manual dispatch). This explains why pushing the current stage-one branch did not create a push-triggered workflow run; absence of a run was a workflow configuration gap, not evidence that the tests passed or failed.
- Correction: added `repair/audio-engine-stage-1` to the push branch filter in `.github/workflows/ci.yml`. Commit: `2e0b18821353be129afc1e2a8a7263b17e8f4c5a`.
- The existing CI job runs TypeScript, `npm test`, production build, and the Chromium crossover render harness when present. This commit should allow subsequent pushes on the working branch to trigger those checks. The workflow run for this commit must still be inspected; no pass is claimed here.
- Gap remains: the current Chromium harness is focused on crossover and synthetic audio checks. It does not yet exercise a live `djAudioEngine` transition through AudioContext suspend/resume, abort, natural end and restart. Add that integration harness as a distinct Stage 1 acceptance item; do not treat source-text assertions as a substitute.
- Stage order unchanged: complete Stage 1 audio-engine gates before beginning Stage 2 detection, then Stage 3 DJ technique. No merge to `main` until validation and branch comparison are complete.


### Audio-clock scheduler extracted and deterministically exercised — 1 January 2027

- Refactored transition completion to use `scheduleAudioClockTask()`, an injectable scheduler that repeatedly checks `AudioContext.currentTime`. The engine now retains a cancellable task handle; abort and disposal clear it through the existing timer-cleanup path.
- Added deterministic fake-timer coverage for a stalled/suspended clock, partial resume, reaching the target, exactly-once completion, and cancellation. This tests the scheduler used by production rather than relying only on source-text assertions.
- Validation scope: scheduler-level deterministic regression only. This is not a live `DjAudioEngine` browser integration test or physical-device evidence. Full CI/typecheck/build and Chromium workflow status must still be checked on the resulting head.
- Remaining Stage 1 priority: instrument a real engine transition in browser context, then verify the production deck graph, source lifecycle, interruption recovery, gain/true-peak and phone resource limits. Stage 2/3 remain blocked.


### Latest Stage 1 verification status — 1 January 2027

- Latest working-branch head: `ef47170ef85340454fb65fbe4a876f971dc64a14`.
- GitHub Actions lookup for a push run on this exact SHA returned no workflow runs; the commit-status lookup returned no checks. The only status previously observed on the preceding scheduler commit was a Vercel build-rate-limit failure, which is infrastructure feedback and not a test result.
- The scheduler regression has been added but has **not yet been executed in CI**. No TypeScript, unit-test, production-build or Chromium pass is claimed for this head.
- Next action remains obtaining a reproducible test run and building a real-engine browser lifecycle harness. Do not advance to Stage 2 or merge on the strength of source inspection alone.


### Pull-request CI picked up the scheduler changes — 1 January 2027

- Clarification to the preceding push-trigger note: the default-branch workflow on `main` still does not include this working branch in its push filter, so a push-triggered run is not expected from the default-branch workflow definition. The branch-local workflow edit alone does not alter `main`, and `main` remains untouched.
- The open draft PR #5 targets `main`; its `pull_request` trigger has picked up the latest head `61aab798c2b14f7cab7e841fa1c20e7edfc73e25`. GitHub Actions run `53086366979` was observed in progress. At the last inspection, checkout had passed and Node setup was running; dependency installation, TypeScript, unit tests, production build and Chromium render were still pending.
- This is the appropriate validation path without changing `main`. Await the PR run's final conclusion before treating the new scheduler tests or production integration as validated.


### CI failure triage — audio-clock scheduler integration — 1 January 2027

- PR CI run `53086366979` reached TypeScript and failed before unit tests/build. Exact errors:
  - `scripts/check-crossover-response.mjs`: duplicate block-scoped `disposeStart` declarations (one pre-existing source assertion name collided with the later timer-disposal assertion).
  - `src/audio/djAudioEngine.ts`: implicit-any callback, delay and timer-id parameters in the injected browser timer adapters.
- Corrective changes on the working branch: renamed the first assertion's local variables; added explicit TypeScript parameter types; updated the lifecycle assertion to expect the new cancellable task's `.cancel()` method rather than direct `clearTimeout` on the old numeric handle.
- This is a genuine CI failure, not a Vercel quota issue. The fix is not validated until a subsequent PR run passes TypeScript, unit tests, production build and Chromium render.


### Stage 1 scheduler validation — CI green — 1 January 2027

- Verified PR head: `e4d2e6e519f16bd02456a09c765b481125970e08`.
- GitHub Actions run `53086437148` completed with conclusion **success**.
- All workflow steps passed: locked dependency install, TypeScript typecheck, unit tests, production build, Playwright installation, Chromium installation, and the production crossover render in Chromium.
- This closes the earlier uncertainty recorded above for the scheduler change. It also confirms the TypeScript/test corrections after failed run `53086366979`.
- Scope boundary: the Chromium harness is still a crossover / synthetic-audio verification. It does **not** exercise a live `DjAudioEngine` transition through suspend/resume, abort, natural end and restart. A green workflow is therefore not full Stage 1 acceptance.
- Next engineering task: build a browser-level engine lifecycle harness that instantiates the real `DjAudioEngine` and verifies transition ownership and source cleanup against a controllable AudioContext clock. Keep the test separate from the existing crossover harness if that makes failure diagnosis clearer.
- Continue to hold Stage 2 detection and Stage 3 DJ technique until the real-engine lifecycle, production graph, interruption, output safety and resource gates are evidenced. Do not merge to `main`; compare candidate branches before requesting merge approval.


### Real-engine browser harness design audit — 1 January 2027

- Inspected the production `DjAudioEngine` entry points and lifecycle paths after the scheduler CI passed.
- A browser harness can instantiate the real engine using its public constructor and `playTrack()`; demo tracks are synthesised in-browser by `renderDemoTrack()`, avoiding user audio files and IndexedDB fixtures. Callbacks must be fully supplied, and the harness must dispose the engine in a `finally` path.
- The transition path is reachable through public `executeTransition()`, but a credible fixture must provide a complete `TransitionPlan` and valid pair of demo tracks. Do not fake private deck state or assert only source text: observe snapshots, track-advanced callbacks, deck roles and actual AudioContext clock behaviour.
- Proposed browser scenarios:
  1. Play demo A and assert a live source / playing snapshot; pause and resume; seek and restart; verify no stale source remains.
  2. Start a short phrase-cut transition to demo B; suspend the real AudioContext before the completion boundary; allow wall timers to elapse and assert the outgoing deck is not released and the handoff callback has not fired.
  3. Resume the context; assert exactly one handoff after audio time reaches the scheduled boundary, active deck ownership changes once, and the old source is disconnected.
  4. Start a second transition and abort via pause/restart/dispose; assert no late handoff callback and no retained transition timer.
  5. Exercise natural source end and repeated play/stop cycles; verify `onended` cannot clear a newer source.
- Harness acceptance needs bounded wall-clock timeouts, diagnostic snapshots on failure, and cleanup even on assertion failure. The existing Chromium crossover test remains a separate DSP check; do not conflate its green result with these lifecycle scenarios.
- Historical status at the time of this audit: design-only. Superseded by the later section “Real-engine Chromium lifecycle harness — initial implementation” and the CI result recorded below.


### Real-engine lifecycle harness implementation audit — 1 January 2027

- Re-opened the production engine and type definitions before writing the browser harness. Confirmed the real public surface is `playTrack(track)`, `pause()`, `togglePlay(fallbackTrack)`, `seekActiveDeck(sec)`, `executeTransition(toTrack, plan, mixAtSec?)`, and `dispose()`. The required callback contract is `EngineCallbacks`; the harness must provide all five callbacks and retain snapshots / track-advanced events as observations.
- Confirmed `Track` requires the complete metadata shape (including stable IDs, duration/BPM/key, cue/drop/breakdown/outro positions, waveform peaks and createdAt). Demo audio is generated by `renderDemoTrack(ctx, demoKey)`, but `DjAudioEngine` currently owns its own context and buffer resolution. A harness therefore needs to use the supported demo-track buffer path rather than silently substituting an unrelated AudioBuffer or reaching into private deck state.
- Confirmed `executeTransition()` computes its own future start position from the active deck and beat alignment. A test cannot assume that a short wall-clock wait is equivalent to reaching the handoff boundary. It must derive the expected scheduled window from public snapshots / controlled track position, and use a bounded test timeout.
- Important test-design correction: the first harness proposal was too loose about observing “source disconnected”. Deck snapshots expose track/role/play state, not the underlying source node. The first integration gate will assert externally observable ownership and callback timing. Any assertion about physical node disconnection must be added through a narrow, explicit test diagnostic seam (or a test-only instrumentation hook), not by reading private fields or relying on brittle source-text matching.
- Historical status at the time of this audit: harness not yet committed. Superseded by the later implementation and CI evidence recorded below.
- Next implementation sequence:
  1. Inspect `ensureBuffer()` and the app's demo-track creation path to establish the exact supported fixture contract.
  2. Add a dedicated browser entry that bundles the actual engine and uses its normal demo-track path; provide complete callbacks and bounded diagnostic capture.
  3. First prove basic real-engine play/pause/resume/seek/restart and disposal in Chromium.
  4. Add transition suspend/resume and abort cases only after the basic fixture is stable; verify exactly-once handoff and no post-abort callback.
  5. Add natural-end/restart coverage, then extend to production graph rendering, output safety and resource budgets.
- Current validation boundary remains unchanged: PR CI run `53086437148` passed on code head `e4d2e6e`; the later documentation-only head is not thereby covered by that run. No full Stage 1 acceptance is claimed.
- Branch inventory refreshed: the repository currently has multiple independent candidates, including `console-tools`, `fix/audio-engine-detection-technique-staged`, `fix/audio-engine-stage-1-crossover`, `fix/audio-engine-stage-2-verification`, `chatgpt/audio-engine-stage-1-20270101`, and `repair/audio-engine-stage-1`. Do not treat these as equivalent or merge any candidate by branch name alone. The required all-candidate comparison remains a pre-merge gate.
- Stage order remains strict: finish and validate audio engine first; only then detection engine; only then DJ technique. Keep `main` untouched pending measured comparison and explicit approval.


### Real-engine Chromium lifecycle harness — initial implementation — 1 January 2027

- Added `scripts/verification/audio-engine-browser.html` and `audio-engine-browser-entry.ts`. The browser entry instantiates the production `DjAudioEngine` class, uses the engine's supported `source: 'demo'` / `demoKey: 'deephouse'` buffer path, and supplies the complete public callback contract.
- Added `scripts/verification/run-audio-engine-browser.mjs`: starts a local Vite server, launches headless Chromium with an explicit autoplay policy for CI, waits for a bounded result, prints individual assertions, and closes both browser and server in `finally`.
- Added CI step to run this real-engine harness after the existing production crossover render. This means the same PR workflow now has separate DSP-render and production-engine lifecycle gates.
- Initial assertions cover: demo track starts and appears in the real engine snapshot; pause updates playback state; togglePlay resumes the retained buffer; seek restarts near the requested position; pause/disposal leave the engine stopped. The test uses public methods and snapshots; it does not inspect private deck/source fields.
- Validation status: **implementation committed, CI execution pending**. Do not count this as passed until the PR workflow completes and the harness output is inspected. A green basic lifecycle smoke test will still not prove transition suspend/resume, transition abort, natural-end races, physical source disconnection, phone resource limits, or real-song quality.
- Next step after CI: fix any test/engine defects exposed by Chromium; then extend the harness to capture the actual AudioContext instance and test a controlled suspend/resume transition. Keep that test isolated and bounded. Add natural-end/restart coverage after transition ownership is reliable.
- Stage 1 remains active. Stage 2 detection and Stage 3 DJ technique remain blocked. PR #5 remains draft/unmerged; no merge or branch comparison has been performed.


### Delivery estimate and merge decision gates — 1 January 2027

#### Latest verified result

- PR #5 CI run **53087466876** completed successfully on the current branch head at the time of this check.
- Passed in that run: TypeScript typecheck, unit tests, production build, Chromium production crossover render, and the new real-`DjAudioEngine` browser lifecycle smoke test.
- The real-engine test emitted six individual PASS assertions: demo playback starts; the active demo track is visible in the snapshot; pause updates the snapshot; togglePlay resumes the retained buffer; seek restarts near eight seconds; pause/dispose leave playback stopped.
- This validates the first public-API lifecycle path in headless Chromium. It does **not** validate transition suspension/resumption, abort races, natural-end races, mobile/browser diversity, physical source disconnection, or subjective mix quality.
- Vercel's separate status is still a build-rate-limit failure; it is not evidence of a code/test failure. Recheck deployment status when an actual app-preview build is needed.

#### Remaining work estimate (scope-based, not a calendar promise)

The project is not close to a safe production merge yet. The first integration smoke test is green, but the critical DJ transition lifecycle remains untested.

| Workstream | Remaining gates | Rough effort estimate |
|---|---|---:|
| Stage 1 — Audio engine | Real transition suspend/resume; abort/restart/dispose race coverage; natural-end/repeated-start race coverage; audio graph/output safety and resource tests; representative real-track listening and regression checks | 3–6 focused engineering passes |
| Stage 2 — Detection engine | Audit existing detector and competing branches; establish labelled evaluation corpus; benchmark beat/downbeat, phrase/section, vocal, energy and key detection as applicable; calibrate confidence/fallbacks; regression and browser/app integration | 4–8 focused engineering passes |
| Stage 3 — DJ technique | Audit technique planner and competing branches; define transition-quality rubric; validate timing/phrase alignment, harmonic/energy/vocal clash, FX and fallback choices; compare generated transitions on representative tracks; regression and app integration | 4–8 focused engineering passes |
| Final comparison and integration | Rebase/resolve candidate, compare every viable branch against `main` and each other on identical fixtures; review diffs and test evidence; run full CI and app smoke tests; prepare staged merge/rollback plan | 2–4 focused engineering passes |

These ranges are planning estimates only. Stage 2 and Stage 3 have not yet had a full implementation audit, so their estimates have lower confidence and may change when their test corpora and acceptance criteria are established. “Focused engineering pass” means a bounded implementation/verification cycle, not a guaranteed day or calendar duration.

#### Explicit decision points

1. **Finish Stage 1 before starting Stage 2.** Stage 1 is accepted only when the transition suspend/resume, abort/restart/dispose, natural-end/restart and resource/output gates pass, plus representative listening/regression evidence. A green typecheck/build alone is insufficient.
2. **Finish Stage 2 before starting Stage 3.** Detection is accepted only against a documented labelled corpus and measurable error/confidence thresholds, with regressions checked on the same fixtures.
3. **Finish Stage 3 before deciding on the production candidate.** Technique is accepted only after repeatable transition-quality comparisons and failure/fallback checks, not because a few demo mixes sound good.
4. **Then run the all-branch comparison.** Compare this candidate with `main` and every relevant unmerged branch (including `console-tools`, `fix/audio-engine-detection-technique-staged`, `fix/audio-engine-stage-1-crossover`, `fix/audio-engine-stage-2-verification`, `chatgpt/audio-engine-stage-1-20270101`, and any additional active candidates found at that time). Use identical commits/fixtures where possible, report ahead/behind and file-level diffs, CI results, quality metrics and known regressions. Do not choose a branch by its name or commit count.
5. **Only after the comparison report** recommend one of: merge the candidate, cherry-pick selected improvements, combine/hybridise, or reject it in favour of another branch. Obtain the user's explicit approval before merging to `main` or changing the live app.
6. **After approval**, merge in a controlled way, run main-branch CI, verify the deployed app/preview, and keep a rollback path. No automatic merge is authorised by this roadmap.

#### Current distance to production decision

- Stage 1: first browser smoke gate passed; **four major validation groups remain** (transition lifecycle; abort/natural-end lifecycle; graph/output/resource safety; representative track quality and regression).
- Stage 2: not started; full audit and corpus/threshold definition remain.
- Stage 3: not started; full audit and repeatable technique-quality validation remain.
- Final all-branch comparison: not started; deliberately scheduled after Stages 1–3 have passed.
- Production merge: not authorised and not scheduled. `main` remains the live baseline.

#### Immediate next actions

1. Extend the browser harness to observe a real transition and a real AudioContext suspend/resume boundary without reading private deck state.
2. Add an abort/restart/dispose transition test and verify exactly-once / zero-late-callback behaviour.
3. Add natural-end/restart and repeated-play coverage.
4. Build a repeatable audio-output/resource test matrix and representative listening set.
5. Update this estimate after Stage 1 acceptance, then begin Stage 2.


### Real transition AudioContext suspend/resume integration — 1 January 2027

- Added an optional AudioContext factory to `DjAudioEngine`. The default remains the browser's native AudioContext; the injected factory is a narrow construction seam so browser verification can suspend and resume the exact context owned by the production engine without reaching into private deck state.
- Extended the Playwright real-engine harness to play two synthetic demo tracks, schedule a one-bar `phrase_cut` through the public `executeTransition()` API, suspend the captured engine context, wait 2.3 seconds of wall time, and assert that neither the handoff callback nor transition completion occurs while audio time is stopped. It then resumes the context and checks exactly one track-advanced callback and incoming-deck ownership in the public snapshot.
- Implementation commits: `6ba8305672a1b8b6dd1d019776b70f1b715525b6` (factory seam) and `12d8dc9f4751a3c9f7daef612f256a1f661b3a52` (integration scenario).
- **Validation status: pending.** The PR workflow lookup for the latest commit did not yet return a run. No pass is claimed. The transition fixture's timing and assertions must be confirmed by actual Chromium CI logs; if the scheduled start is not reached as expected, adjust the test based on observed public state rather than private engine fields.
- This scenario tests one real transition under a suspended/resumed AudioContext. It does not yet cover abort/restart/dispose during transition, natural-end/restart races, physical source disconnection, graph/output safety, mobile devices, or subjective track quality.
- Stage 1 remains active; Stage 2 and Stage 3 remain blocked. Keep PR #5 draft and do not merge or compare branches yet. The production comparison/merge gate remains after all three stages, followed by explicit user approval.


### Real transition suspend/resume CI result and race-test expansion — 1 January 2027

- The real-engine AudioContext suspend/resume integration added in commits `6ba8305` and `12d8dc9` passed PR CI run [53088478781](https://github.com/fakeguru69/DJ-Mix/actions/runs/53088478781). The run completed successfully: TypeScript, unit tests, production build, Chromium crossover render, and the production `DjAudioEngine` browser harness.
- Inspected the actual Chromium job log. It emitted PASS for: real transition scheduled through `executeTransition()`; the test factory captured the engine-owned AudioContext; suspended context did not complete the transition on wall-clock time; transition remained active while suspended; resumed audio clock completed exactly once; and public snapshot ownership moved to the incoming deck. This is the first verified real-engine suspend/resume handoff, not merely the scheduler unit test.
- Expanded the real-engine browser harness to cover three cancellation races using public methods/snapshots: (1) seek aborts an in-flight transition and no delayed handoff fires; (2) `playTrack()` replaces playback during a scheduled transition and no stale handoff fires; (3) disposal cancels a scheduled transition and no callback arrives after disposal.
- The new race scenarios are committed in `cad06766bd048545a7076b78be87f58772bf3400`. Their CI status is **pending** until the corresponding Chromium job completes and its log is inspected. Do not count them as passed yet.
- Test boundary: these checks verify callback timing and public state. They do not directly prove every Web Audio source node is disconnected, do not test natural-end/restart races, and do not establish mobile-device stability or real-song quality.
- Stage 1 remains active. Next: validate the new race tests in CI; fix any real failures; then add natural-end/restart coverage and production graph/output/resource checks. Stage 2 and Stage 3 remain blocked. PR #5 remains draft and unmerged; `main` is untouched.


### Natural-end and immediate-restart race coverage — 1 January 2027

- Added a real Web Audio source-end scenario to the Chromium harness. It starts the generated deephouse demo buffer near its actual rendered tail (40 bars at 118 BPM, approximately 81.36 seconds), then checks that the deck's public snapshot reports playback stopped after the native buffer source ends.
- Added the corresponding race: start another near-end source, replace it with a fresh playback before the old source ends, and verify the old source's eventual `onended` callback does not clear or stop the replacement source. This exercises the source-identity guard in production `startDeckPlayback()` against a real browser AudioBufferSourceNode.
- Test implementation committed as `a7ff626761e739d83c1d532326466c78d6633271`. It is not yet validated by CI; no pass is claimed.
- CI for the prior abort/restart/dispose scenarios remains unresolved at last inspection: run [53089169292](https://github.com/fakeguru69/DJ-Mix/actions/runs/53089169292) was still reported in progress and its job logs were not yet available. The code commit is `cad0676`; the subsequent roadmap-only commit is `fbdce36`. A cancelled duplicate PR run is not evidence of test failure or success.
- **Next validation action:** inspect the Chromium job output for the new head and correct any timing/fixture assumptions revealed by the actual browser. The natural-end test uses the known demo render length, but the browser run must confirm that the source reaches its tail and that snapshots reflect the callback as expected.
- Stage 1 still requires: green real-engine cancellation and natural-end race tests; explicit output graph/resource checks; repeated start/stop/seek stress; representative listening and regression. Do not mark Stage 1 accepted based on the scheduler or a single transition integration test.
- Stage 2 and Stage 3 remain blocked. Do not start branch comparison or merge; PR #5 remains draft and `main` remains untouched.


- Follow-up refinement: tightened the restart-race fixture to start only about 0.14 seconds before the generated buffer's natural end, then issue replacement playback after 0.10 seconds. This narrows the race window so the old source is close to completion when replacement occurs. Commit: `61f4dfafe94d4ca55313528ae5a2a9c2f68bf4bc`. This remains a browser-timing test, not a deterministic unit test; its actual Chromium outcome must be inspected.


### CI isolation and real natural-end diagnosis — 1 January 2027

- Found why the previous CI attempts were repeatedly cancelling each other: the workflow concurrency group used the same branch-derived key for both `push` and `pull_request` events. Changed the key to include `github.event_name` so a push run and its PR run no longer cancel one another. Commit: `d4339f1c925d3d90318df75264dbafbb290215f3`.
- The first uncancelled full run on that workflow commit passed TypeScript, unit tests, production build and the production Chromium crossover render, but the real-engine harness failed at its natural-end assertion. The earlier lifecycle assertions all passed, including real AudioContext suspend/resume handoff, seek-abort, and replacement-playback cancellation. This is a genuine integration-test failure and is not counted as a pass.
- Diagnosis from the Chromium snapshot: the actual deephouse decoded buffer duration was 81.356 seconds, but the natural-end scenario did not observe the expected tail position; after the wait the active deck was still playing at approximately 0.601 seconds. This showed the fixture's assumed start-position path was not reliably placing the production source near the buffer tail. It did not demonstrate that the production `onended` cleanup was broken.
- Revised the harness to obtain the actual decoded duration from the public engine snapshot, then use the public `seekActiveDeck()` path to position the live source near its tail. Added an explicit assertion that the snapshot confirms the near-end position before waiting for natural completion, and retained the immediate-restart race check. Commits: `ce3fd532c110c864fed1c26ff80e6780f5cf1453` (snapshot-derived duration/diagnostics) and `f4b4e42b41cde83101afb80588a3ff7298e775df` (seek-based tail positioning).
- Validation of `f4b4e42` is pending at the time of this update. Do not mark natural-end or restart-race coverage passed until the Chromium job logs show the corresponding assertions.
- Immediate next steps: inspect the new Chromium result; if natural end passes, verify the replacement-source race and disposal case; if it fails, use the expanded public snapshot diagnostics to isolate whether the source position, AudioContext clock, or `onended` state transition is responsible. Then add graph/output/resource safety checks and repeat-start/stop/seek stress.
- Stage 1 remains active. Stage 2 detection and Stage 3 DJ technique remain blocked. Keep PR #5 draft/unmerged; do not compare candidate branches or merge until all three stages are accepted and the required all-branch comparison report is complete. `main` remains untouched.


### Real-engine lifecycle verification and CI timeout correction — 1 January 2027

- Corrected the natural-end expectation after inspecting production `checkAutoTransition()`: when there is no queued next track, the engine deliberately calls `restartActive(0)` as the playhead reaches the final 0.2 seconds. The real-engine browser test now verifies that this end-of-track fallback returns the playhead near zero and keeps playback active; it also retains the near-end replacement-source race assertion. Commit: `3d2efcf123bd8e8f242c26be3ea16e52072247b1`.
- The PR validation run for `3d2efcf` passed the complete real-engine Chromium lifecycle test, including playback/pause/resume/seek, transition suspend/resume and exactly-once handoff, seek-abort, replacement-play cancellation, end-of-track auto-restart, replacement-source protection and disposal without a late handoff. The paired push run failed intermittently at the transition handoff assertion, so the first result was not treated as stable.
- Added a bounded wait on the public `isTransitioning` snapshot rather than relying on one fixed 6.5-second timer delay. Commit: `d0ac07f0fabb2ca916677ee608ed78af52cfb993`. Its PR CI run passed all steps, including the real-engine lifecycle suite. The paired push run timed out in the runner's outer 20-second `page.waitForFunction` before it could collect a result; no engine assertion failure was emitted. This is a test-runner budget issue, not evidence of a production engine defect.
- Increased the outer browser harness completion timeout from 20 to 45 seconds, while keeping the transition completion wait bounded at 12 seconds and preserving all assertions. Commit: `f64ea692ee69ead6492fffb544381f3343e56e44`. This gives the multi-scenario lifecycle suite enough wall-clock headroom on slower CI workers; it does not loosen the actual state assertions.
- The scheduler/transition work is now supported by repeatable passing PR evidence, but Stage 1 is **not accepted yet**. Remaining acceptance work: instrument and verify source-node cleanup under repeated start/seek/stop/dispose; check persistent graph/output safety and bounded resource use; add repeat-operation stress; and complete representative listening/regression. Existing static source assertions and rendered crossover/peak tests are useful but do not replace live resource-lifecycle checks.
- Current immediate action: validate the 45-second runner budget on the latest branch head, then add live source/node instrumentation and stress checks. Keep Stage 2 detection and Stage 3 DJ technique blocked until Stage 1 acceptance.
- PR #5 remains draft and unmerged. Do not merge or begin the final all-branch comparison until all three stages pass; main remains untouched.


### Live source-node resource instrumentation and five-cycle stress — 1 January 2027

- Latest baseline validation for `fd0950a5d8f9c43ca423b6a967bf30721327b6fe` completed successfully on both push and PR events (runs `53090304283` and `53090308148`). This confirms the 45-second browser-runner budget change and the prior lifecycle suite.
- Added a browser-only instrumentation layer around the real engine-owned `AudioContext.createBufferSource()` method. It tracks each started `AudioBufferSourceNode` until the production engine disconnects it; the engine itself is not mocked and its public playback/transition APIs remain under test. Commit: `dc37a1776598486aeed30ac2eefb2dc72540f4c0`.
- Added five repeated play → pause → resume cycles. In Chromium, each pause returned the tracked active-source count to zero; each restart stayed bounded at one active source in this fixture. Across the lifecycle run, 27 source nodes were started and all 27 were disconnected exactly once after disposal (0 active). This is direct evidence for source-node cleanup in the tested paths, not a universal proof for every effect/loop/device combination.
- Both CI runs for `dc37a1776598486aeed30ac2eefb2dc72540f4c0` completed successfully: push run `53090457543` and PR run `53090462297`. Both passed typecheck, unit tests, production build, production Chromium crossover render, and the instrumented real-engine lifecycle suite. The PR log explicitly reports `started=27`, `disconnected=27`, `active=0`; the push log reports the same.
- Stage 1 progress: transition clock suspension/resumption, abort/replacement/disposal races, natural-end fallback, replacement-source protection, and repeated source cleanup now have passing real-Chromium evidence. Remaining Stage 1 acceptance items: exercise additional effect/loop/scrub node classes and oscillator/constant-source cleanup; check closed-context and post-dispose behaviour; test longer repeated-operation stress and memory/resource stability; run representative listening/regression across supported browsers/devices. The current five-cycle source test is intentionally narrow and must not be treated as complete graph/resource certification.
- Next: extend instrumentation beyond `AudioBufferSourceNode` to `OscillatorNode` and `ConstantSourceNode`, and cover loop-roll/scrub/FX start-abort-stop cleanup. Then inspect context lifecycle after dispose and run longer stress. Keep detection and DJ technique stages blocked until Stage 1 acceptance.
- PR #5 remains draft/unmerged; no merge is authorised. Main remains untouched.


### Persistent deck-graph and auxiliary-source disposal fix — 1 January 2027

- Extended the live browser instrumentation to cover both `OscillatorNode` and `ConstantSourceNode`, in addition to `AudioBufferSourceNode`. Commit: `be79284bac4866dffe2c0b0566a6def800c837c7`.
- The first instrumented run found two started auxiliary sources still connected after `dispose()` (`started=2`, `disconnected=0`). Inspection identified the two persistent per-deck `lowCut` ConstantSourceNodes. `AudioContext.close()` does not substitute for explicit source and graph disconnection while the engine still retains deck references. The test failure was valid; it was not waived.
- Updated chopper teardown to support immediate synchronous stop/disconnect when disposing, including the case where normal asynchronous chopper release was already in progress. Added explicit stop/disconnect of each deck's persistent `lowCut` source and disconnection of every node in both deck graphs before closing the context. Commits: `1248cd0efe85308bd2acddc4f115a32c41551312`, `f3851095b3d2596924287790c741c910debea3e2`, and `ec61c51f2fb7452ef4a72561380f86ca0a19c940`.
- Updated the static disposal assertion to require the immediate chopper cleanup path. Commit: `4b94874eb328d024849850a96197ca6516d054eb`.
- Latest candidate validation completed successfully on both push and PR runs: `53090948809` and `53090944971`, commit `ec61c51f2fb7452ef4a72561380f86ca0a19c940`. Both passed typecheck, unit tests, production build, Chromium crossover render and the real-engine lifecycle test. Live cleanup evidence in both logs: AudioBufferSourceNodes `27 started / 27 disconnected / 0 active`; oscillator and constant sources `2 started / 2 disconnected / 0 active`; exactly-once disconnection assertions passed.
- This closes a real disposal leak in the two persistent deck crossover-control sources and covers the instrumented chopper/auxiliary-source cleanup path. It does not yet certify every transient FX, loop-roll, scrub, recorder, browser suspension, or device-specific lifecycle. Stage 1 is still not accepted.
- Next work: extend real-engine instrumentation to effect/loop/scrub scenarios and test abort/stop while each is active; check global output graph teardown and recorder/wake-lock release; add longer repeated-operation stress and context lifecycle tests; then perform representative listening/regression. Only after these gates pass should Stage 1 be signed off and Stage 2 detection begin.
- Keep Stage 2 detection and Stage 3 DJ technique blocked. PR #5 remains draft/unmerged; main remains untouched. No branch comparison or merge until all three stages are accepted, followed by the required all-branch comparison and explicit user approval.



### Full graph, scrub and post-disposal resource audit — 1 January 2027

- Expanded the browser instrumentation beyond started playback sources. The harness now wraps engine-created buffer sources, oscillators, constant sources, gains, biquad filters, compressors, waveshapers, delays, convolvers and analysers; it records created nodes and explicit disconnect calls.
- Added a disposal scenario with an active scrub source, an in-flight transition, and engine-owned graph nodes. The intended assertions are: all created graph nodes disconnected; all started scheduled sources disconnected; AudioContext reaches `closed`; no stale transition callback after disposal.
- The first attempt on commit `362d9a8` failed at TypeScript compilation in the generic instrumentation wrapper (`TS2556`, spread argument was not a tuple). This was a test-harness typing error, not an engine runtime result. The wrapper was simplified to instrument the full-node `disconnect()` overload used by production teardown.
- Latest branch head: `220dda498d445fa50bf5f5fe81caee3a2010b3a1`. Both push run `53091389576` and PR run `53091392940` have passed dependency install, typecheck, unit tests, production build, Chromium install and production crossover render. At the time of this update, both real-engine lifecycle jobs were still running; graph/scrub/disposal assertions are **pending**, not passed.
- Disposal code now explicitly stops and disconnects the scrub source and gain, clears scrub buffers and pending loop/transition state, clears banner timeout, stops and disconnects both deck graphs (including persistent low-cut ConstantSourceNodes), disconnects the shared output/FX graph, clears retained track buffers/level cache, nulls deck and graph references, then closes the context. This code change needs the live browser test to prove it works as intended.
- Inventory clarification: the production `DjAudioEngine` currently exposes **24 public API methods** (loading/import/analysis, playback, transport, loop/FX controls, transition execution, snapshot and disposal). This is not a claim that 24 independent tools have each passed acceptance. The audio engine uses **10 Web Audio node factory types** in its graph/source paths: BiquadFilter, DynamicsCompressor, WaveShaper, Gain, Delay, Convolver, Analyser, BufferSource, Oscillator and ConstantSource. The real-browser harness instruments these node classes; complete graph coverage is still being verified.
- Previously verified live scenarios remain: real playback/pause/resume/seek; AudioContext suspend/resume transition with exactly-once handoff; seek abort; replacement-play cancellation; natural-end auto-restart; stale-source protection; five repeated play/pause/resume cycles; and source disconnection (27/27 buffer sources, 2/2 auxiliary sources) on the earlier narrower harness. Those earlier source-cleanup results do not prove the newly expanded graph audit.
- Stage 1 remains active. Stage 2 detection and Stage 3 DJ technique remain blocked. PR #5 remains draft/unmerged; no branch comparison or merge has been performed. `main` remains untouched.
- Next gate: inspect both current Chromium logs, fix any real leak or harness defect, then repeat CI on the final resource-audit head. Follow with longer start/stop/seek/FX/loop stress, recorder and wake-lock teardown audit, and representative track listening before Stage 1 sign-off.



### Full graph disposal audit — Chromium CI passed — 1 January 2027

- PR run [53091392940](https://github.com/fakeguru69/DJ-Mix/actions/runs/53091392940) completed successfully on commit `220dda498d445fa50bf5f5fe81caee3a2010b3a1`. It passed TypeScript, unit tests, production build, production crossover render and the expanded production-engine Chromium lifecycle suite.
- The live browser log confirms:
  - 5 repeated play/pause/resume cycles; each pause returns active playback source count to zero and each resume stays bounded at one active playback source.
  - 28/28 started AudioBufferSourceNodes disconnected exactly once; zero active.
  - 2/2 started oscillator/constant sources disconnected exactly once; zero active.
  - 84/84 created Web Audio graph nodes disconnected on disposal.
  - Engine-owned AudioContext reaches `closed`.
  - Disposal during active scrub and an in-flight transition leaves no delayed handoff callback.
  - Prior real transition suspend/resume, seek-abort, replacement-play, natural-end auto-restart and stale-source protection assertions still pass in the same run.
- The paired push run `53091389576` was cancelled after its browser job had completed successfully; treat the PR run as the authoritative completed validation, not the cancelled push event.
- The earlier compile failure on commit `362d9a8` was the harness wrapper typing error (TS2556); fixed on `220dda4`. It is not an outstanding code failure.
- This is a significant Stage 1 resource-safety gate now passed. It validates instrumented node classes and this Chromium fixture, not every browser/device or all possible FX/loop/recording workflows.
- Next: add explicit effect-pad, loop-roll and echo/delay stress while active, then audit recorder and wake-lock lifecycle; add longer multi-operation stress and representative listening/regression. Stage 1 remains open until these checks and cross-browser/device checks are complete. Stage 2 detection and Stage 3 DJ technique remain blocked. PR #5 remains draft/unmerged; `main` is untouched.


### Live FX, loop and echo stress added — 1 January 2027

- Added a real-Chromium integration sequence using the production `DjAudioEngine` public API: set echo division/feedback and slip-roll subdivision; activate Echo Freeze; activate and allow Slip Roll to complete; engage and release a one-bar loop; activate Chopper; pause and verify its oscillator/constant-source modulation is released; resume playback.
- The harness retains its existing instrumentation for buffer sources, auxiliary scheduled sources and all ten Web Audio node factory types. The new sequence is intended to detect transient FX/loop source leaks and verify teardown after an effect is interrupted by pause.
- Implementation commit: `e6a759efd5b5e7dd0b78972d987725e14416cd7d`.
- Verification status at this entry: **pending CI**. No FX/loop/echo result is being claimed until the real Chromium job completes. If the test fails, classify whether the failure is a production defect, an invalid assumption in the harness, or a timing-sensitive test before changing the acceptance criteria.
- Recorder and wake-lock lifecycle remain separate audit items. Longer-duration stress, representative listening, and supported-browser/device checks also remain open.
- Stage 1 remains active; Stage 2 detection and Stage 3 DJ technique remain blocked. PR #5 remains draft/unmerged; `main` is untouched.


## Parallel AI development and common bake-off plan — 1 January 2027

The authoritative workflow is now documented in `docs/PARALLEL_ENGINE_BAKEOFF_PLAN.md`.

- Develop our audio engine and its verification engine on the isolated branch `repair/audio-engine-stage-1`; competing AI implementations remain on separate branches. Do not push into or overwrite another workstream's branch.
- Build a common verification suite and use the same fixtures, runtime, measurements and acceptance criteria to test each candidate. Compare raw results and capability-level scorecards rather than selecting by author, code size or a single overall score.
- At the end of the audio stage, compare all viable candidates, identify the best parts of each, and assemble a separate integration candidate. Re-run the common suite against the combined result before recommending adoption.
- Repeat the same parallel development, test-engine and bake-off process for detection, then DJ techniques.
- No merge to `main` without the user's explicit approval.

**Current progress:** Audio is the only active stage. This branch has real production-engine Chromium lifecycle/resource tests and the new FX/loop/echo sequence is awaiting CI. Recorder/wake-lock runtime stress, longer-duration tests, representative listening and cross-browser/device checks remain open. The common cross-candidate bake-off has not yet run and no winner has been selected. Detection and DJ technique are queued behind the audio decision.

**Branch isolation observed:** `repair/audio-engine-stage-1`, `chatgpt/audio-engine-stage-1-20270101`, `fix/audio-engine-detection-technique-staged`, `fix/audio-engine-stage-1-crossover`, `fix/audio-engine-staged-repair`, and `fix/audio-engine-stage-2-verification` exist as separate refs at the time of this update. Refresh exact heads and inspect ownership/diffs before treating any as a candidate. `main` remains the protected baseline.


### Parallel bake-off update — FX lifecycle defect found and fixed pending re-test — 1 January 2027

- Common workflow and branch-isolation plan: see `docs/PARALLEL_ENGINE_BAKEOFF_PLAN.md`.
- The first real-browser run of the new FX/loop/echo sequence [53092009146](https://github.com/fakeguru69/DJ-Mix/actions/runs/53092009146) passed typecheck, unit tests, production build and crossover rendering. Existing transition, natural-end, source-bounds, Echo Freeze, Slip Roll and loop assertions passed.
- It then exposed a Chopper teardown defect: after public `pause()`, 2 auxiliary modulation sources remained active (oscillator and ConstantSourceNode). The assertion was retained; it was not weakened.
- Fix commit `05f962867ebccfb18f989cc489ababefd00142f3` makes pause immediately stop/disconnect Chopper sources. CI must re-run to establish whether the defect is fixed.
- The bake-off is not yet underway. Candidate branch heads still need to be refreshed and compared with the same harness once the audio-stage acceptance gates are complete. No winner or integration candidate selected.
- Our isolated workstream remains `repair/audio-engine-stage-1`; competing work remains on separate branches. Audio stage active; detection and DJ technique queued. PR #5 draft/unmerged; `main` untouched.

## Parallel AI implementation and verification programme — clarified 1 January 2027

The production engine and its verification engine are separate, simultaneous workstreams. Both are developed in parallel with the other AI's corresponding work, on isolated branches. The test engine is a first-class deliverable and must be usable by other developers/AI implementations through documented adapters; it must not depend on private ChatGPT-only modules.

At each stage gate:
- Freeze exact candidate commits and both test-suite commits.
- Run our suite and the competing AI's suite against every candidate (including the live baseline where possible).
- Publish raw measurements, failures, inconclusive adapter gaps, listening results and resource/performance evidence.
- Resolve disagreements transparently without silently weakening either suite.
- Combine the strongest verified components in a new integration branch and rerun both suites before recommending adoption.
- Obtain the user's approval before any merge to main.

Apply this lifecycle in order: audio engine, then detection engine, then DJ techniques. Keep each production and verification workstream branch-isolated; never push into or overwrite another AI's branch.

### Progress snapshot — 1 January 2027, 13:16 Singapore time

- Audio production work remains active on repair/audio-engine-stage-1.
- Shared verification work is isolated on verification/shared-audio-bakeoff-20270101. A reusable adapter/measurement foundation exists, but the complete portable harness, cross-candidate adapters, fixture pack and dual-suite runner are not yet finished.
- The latest known PR CI run 53092458117 on the audio branch passed dependency installation, typecheck, unit tests, production build, browser-runner setup and the production crossover render, but failed the real-engine lifecycle test. The Chopper pause assertion still observed 2 active auxiliary modulation sources (oscillator and ConstantSourceNode). Therefore the previously described pause fix is not verified as effective; this is the current open defect and must be diagnosed/fixed without weakening the assertion.
- The run failure is recorded at https://github.com/fakeguru69/DJ-Mix/actions/runs/53092458117. The earlier discovery run is https://github.com/fakeguru69/DJ-Mix/actions/runs/53092009146.
- The test engine has not yet been run against Claude's engine or all candidate branches. No comparative bake-off, listening verdict or winner exists.
- Recorder/wake-lock tests, long-session/phone tests, real-song listening and cross-browser validation remain open.
- Detection and DJ techniques remain queued; do not start their implementation before the audio gate.
- No integration candidate has been created and no merge is authorised. Keep main untouched.
## Test-engine comparison is a separate deliverable — 1 January 2027

At the end of each stage, compare both the production engines and the test engines. The test-engine bake-off must assess coverage, measurement validity, determinism/repeatability, portability, setup and adapter burden, runtime, diagnostics, false positives/negatives, raw evidence and ability to run against competing implementations without private-source dependencies. Use known-answer reference signals and seeded defects/fault injection where feasible. More reported failures do not automatically mean a better test suite.

Required audio cross-matrix: our engine × our suite; our engine × competing suite; competing engine × our suite; competing engine × competing suite; and live baseline × both suites where adapters permit. Publish separate production-engine and test-engine scorecards. Then combine the strongest tests from both suites into a versioned neutral suite and use it to retest the integration candidate, retaining test provenance.

### Progress correction — 1 January 2027

- Our verification branch currently contains an initial reusable adapter/measurement foundation, not a finished portable test engine.
- The other AI's test suite has not yet been cross-run against our engine, nor has our suite been cross-run against the competing engine. No test-engine winner has been determined.
- Latest known audio PR CI run 53092458117 failed the Chopper pause lifecycle assertion with two active auxiliary sources. The prior fix is not verified; audio work remains active.
- No engine winner or integration candidate exists. Detection and DJ techniques remain queued until the audio stage is completed and compared.

## Chopper lifecycle measurement correction — 1 January 2027

- The CI failure in run [53092458117](https://github.com/fakeguru69/DJ-Mix/actions/runs/53092458117) was re-investigated against the real browser harness.
- The harness's auxiliary-source tracker includes two intentionally persistent deck low-cut ConstantSourceNodes, in addition to the Chopper oscillator and Chopper ConstantSourceNode. Therefore the old assertion `activeAuxSources.size === 0` after pause was measuring the whole engine, not only Chopper-owned sources. The observed active count of 2 was the expected deck-control baseline; the previous claim that it proved a Chopper leak was incorrect.
- Production `pause()` already calls `stopChopper(true)`, which stops and disconnects both Chopper sources. No production code change is justified by that failure.
- Test correction commit: `7d3470e2836fd89a38fa71a4e3c2a4fde57bb5a3`. The test now snapshots the two persistent deck controls, asserts that Chopper adds exactly two sources, and verifies pause disconnects both new sources while preserving the baseline. This is a measurement-scope correction, not a weaker lifecycle requirement.
- CI run [53093607802](https://github.com/fakeguru69/DJ-Mix/actions/runs/53093607802) is the first validation of this corrected assertion; status must remain pending until the real-engine browser job completes.
- Stage 1 remains open. Recorder/wake-lock stress, long-session/device checks and representative listening remain outstanding. No Stage 2 implementation or merge is authorized.


## Chopper lifecycle correction — CI result

- Corrected the test to measure Chopper-owned auxiliary sources separately from the two persistent deck low-cut controls.
- Commit: `7d3470e2836fd89a38fa71a4e3c2a4fde57bb5a3`; roadmap record: `6e923ffcff1bfc79498b5cbd5caeeddee3903675`.
- Push CI run [53093694552](https://github.com/fakeguru69/DJ-Mix/actions/runs/53093694552) and PR CI run [53093700684](https://github.com/fakeguru69/DJ-Mix/actions/runs/53093700684) both completed successfully. The PR run confirms typecheck, unit tests, production build, crossover rendering and real-engine Chromium lifecycle all passed.
- This resolves the Chopper pause assertion. It does not close Stage 1. Remaining explicit work includes recorder start/stop/dispose races, wake-lock request resolution during pause/dispose, repeated long-duration transport/seek/FX stress, interruption/device testing and representative listening.
- Do not begin Stage 2 production work until remaining Stage 1 gates are either passed or explicitly classified as device-only limitations with evidence.


## Audio recorder suspended-clock guard — 1 January 2027

- **Finding:** `MixRecorder.sample()` is invoked by a 60 ms wall-clock interval but timestamps samples using `AudioContext.currentTime`. When the AudioContext is suspended, wall-clock callbacks can continue while audio time remains constant. The old code appended duplicate samples on every callback; because pruning is based on audio time, this could grow the sample array without bound during a prolonged suspension.
- **Correction:** added `src/audio/mixRecorderSchedule.js` with `shouldAppendMixSample()`; `MixRecorder.sample()` now appends only finite, strictly advancing audio-clock timestamps and returns immediately after disposal. `start()` is also inert after disposal.
- **Regression tests:** `src/audio/mixRecorderSchedule.test.mjs` covers initial sample, increasing time, repeated time, regressing time and non-finite time. `npm test` now runs this Node test after the existing crossover regression.
- **Commits:** helper `88b7122800809f585c1d25f4b4b682f39281c4de`; test `f85b30d032f9631f495cd986cc76bfa9c01f7294`; production guard `a74fb0fd0527adfedf09ef46aad6bcef56d6881f`; npm test wiring `b48088a85a331607bafb1eac1c9998745d64e228`.
- **CI:** run [53094475701](https://github.com/fakeguru69/DJ-Mix/actions/runs/53094475701) is queued for the latest commit at this checkpoint. No test result is claimed yet.
- **Scope:** this closes the duplicate-sample growth path by source-level reasoning and adds a pure regression test. It does not yet prove recorder graph lifecycle under browser disposal or storage failures. A browser-level recorder stress test remains open.


## Recorder and wake-lock race verification — 1 January 2027

- **Production change:** `MixRecorder.sample()` now appends only finite, strictly advancing `AudioContext.currentTime` values. This prevents repeated wall-clock callbacks during AudioContext suspension from accumulating duplicate samples. Sampling and starting a mix log are inert after recorder disposal.
- **Unit coverage:** `mixRecorderSchedule.test.mjs` covers initial, advancing, repeated, regressing and non-finite timestamps. `mixRecorder.test.ts` exercises 10,000 repeated samples at a fixed audio time, verifies the sample count stays at one, verifies sampling resumes when audio time advances, and verifies disposal disconnects its analysis graph exactly once.
- **Wake-lock race:** the Chromium lifecycle test now holds a real engine wake-lock request unresolved, pauses playback, then resolves the request. It verifies the stale lock is released exactly once and is not retained by the stopped engine. Playback is resumed before the subsequent disposal-race fixture.
- **CI:** [run 53094824735](https://github.com/fakeguru69/DJ-Mix/actions/runs/53094824735) passed typecheck, unit tests, production build, Chromium setup, production crossover render and real-engine Chromium lifecycle. This is the first successful end-to-end CI run containing both the recorder tests and deferred wake-lock race.
- **Test-debug history:** run 53094538358 first exposed an incomplete low-pass mock in the new recorder unit test. Run 53094692849 passed typecheck/unit/build/crossover but exposed that the wake-lock race fixture left playback paused before the next transition-disposal scenario. Both were test-fixture issues; mocks and playback restoration were corrected. The passing run above is the current evidence.
- **Current production branch head:** `f1668ef485f865bb93b016e20155af524d90471c`.
- **Remaining:** browser-level recorder storage/save/cancel stress, interruption/device tests, extended transport/seek/FX soak, representative listening and cross-browser/device checks remain open. Audio Stage 1 is not signed off.


## Recorder persistence and cancellation coverage — 1 January 2027

- Added two further direct `MixRecorder` tests in `src/audio/mixRecorder.test.ts`.
- Completed-mix path: feeds advancing audio-clock samples through the pre-roll, scheduled mix and post-roll; verifies one persisted `cueflow_mixlog` entry, source/destination/move metadata, start/end offsets, level-array lengths and one `cueflow-mixlog` event.
- Cancellation path: starts a pending mix, cancels it before its scheduled end, advances audio time beyond the save threshold and verifies no log entry or event is emitted.
- Commit: `0aba96741088107cc6de188cf57a25529f231145`.
- CI for this new test commit has not yet been observed as complete. Do not claim these two new cases passed until its typecheck, unit-test and browser jobs finish.
- Previously verified baseline: [run 53094824735](https://github.com/fakeguru69/DJ-Mix/actions/runs/53094824735) passed typecheck, unit tests, production build, production crossover render and real-engine Chromium lifecycle, including the recorder suspended-clock/disposal tests and deferred wake-lock resolution after pause.
- Remaining: recorder storage-denial and malformed-storage behaviour; recorder disposal while a mix is pending; repeated start/cancel/save cycles; device interruption and screen-off testing; extended transport/FX soak; listening; cross-browser/device checks.
- Current branch head at this checkpoint: `0aba96741088107cc6de188cf57a25529f231145`.


## Recorder persistence, cancellation and storage-failure CI — 1 January 2027

- Added direct recorder tests for successful completed-mix persistence, event dispatch, interrupted-mix cancellation and malformed/blocked storage.
- The completed-mix test verifies metadata, pre/post-roll offsets, level arrays and exactly one event. The cancellation test advances beyond the save threshold after cancellation and confirms no log is written. The storage-failure test confirms malformed prior JSON and a throwing `localStorage.setItem` do not interrupt sampling or leave a pending mix.
- Latest tested source commit: `62b31a23276dc5f452b5c1bab48ccf7bffc613b0`.
- CI [run 53095046818](https://github.com/fakeguru69/DJ-Mix/actions/runs/53095046818) passed TypeScript, unit tests, production build, Chromium setup, production crossover rendering and the real-engine Chromium lifecycle scenario. This run includes the new persistence/cancellation/storage-failure unit cases plus the previously verified deferred wake-lock race.
- The parallel crossover workflow run 53095050856 was also triggered for the same commit; the primary end-to-end evidence is 53095046818.
- This is not the audio-stage sign-off. Remaining gates: disposal while a mix is pending, repeated recorder start/cancel/save soak, physical device interruption/screen-off/audio-focus checks, extended transport/seek/FX soak, representative listening and cross-browser/device coverage.
- Current branch head when this checkpoint was written: `62b31a23276dc5f452b5c1bab48ccf7bffc613b0`; documentation commits that follow will advance the branch without changing the tested source code.


## Pending-recorder disposal and 45-mix retention soak — 1 January 2027

- Added a test that disposes the recorder while a mix is pending, advances audio time beyond the would-be save boundary, and verifies no log/event is emitted and every recorder-owned analysis node is disconnected exactly once.
- Added a 45-completed-mix soak test and verified the persistent log retains only the newest 40 entries (oldest retained entry `soak-5`, newest `soak-44`).
- Commit: `198668327c08d540f51a114c1ac69fecf19a7e9e`.
- CI [run 53095230675](https://github.com/fakeguru69/DJ-Mix/actions/runs/53095230675) passed typecheck, unit tests, production build, Chromium setup, production crossover render and real-engine Chromium lifecycle.
- Recorder-focused automated coverage now includes stalled audio clock, post-disposal inertness, analysis graph disconnection, completed-mix persistence, cancellation, malformed/blocked storage, disposal while pending and bounded history over 45 completed mixes.
- Remaining Stage 1 gaps: repeated transport/seek/FX soak beyond the current five play/pause/resume cycles, physical screen-off/call/audio-focus interruptions, cross-browser/device validation and representative listening. Audio Stage 1 remains open.
- Current production branch head at this checkpoint: `198668327c08d540f51a114c1ac69fecf19a7e9e`.


## Repeated seek stress and physical-device gate — 1 January 2027

- Added 25 consecutive public-API seek operations with bounded active BufferSourceNode assertions, balanced start/disconnect accounting after every seek, and pause/resume checkpoints every five seeks.
- Final stress pause must leave zero active playback sources.
- Added `docs/AUDIO_STAGE_1_DEVICE_VALIDATION.md` with a not-yet-executed manual matrix: 60-minute playback/FX soak, background/screen lock, call/audio-focus interruption, output-route changes and low-power/app lifecycle. It includes PASS/FAIL/INCONCLUSIVE evidence fields and explicit stage-gate rules.
- Tested code and checklist commit: `00eb832a036812e4bc60a01ac8dd9e4714449db8`.
- CI [run 53095451124](https://github.com/fakeguru69/DJ-Mix/actions/runs/53095451124) passed typecheck, unit tests, production build, Chromium setup, production crossover render and real-engine lifecycle. The browser log confirms all 25 seek cycles passed; at cycle 25 active source count was 1, started/disconnected accounting was 56/55, periodic pause reduced active sources to zero, and final pause left zero active sources. The complete lifecycle also passed Chopper, wake-lock race, disposal and graph cleanup assertions (81/81 BufferSourceNodes and 156/156 graph nodes disconnected on disposal).
- Remaining Stage 1 gates: physical-device matrix not yet run; extended 60-minute device soak and representative listening not yet evidenced; cross-browser/device checks remain open. Chromium CI is not a substitute for these.
- Current branch head at this checkpoint: `00eb832a036812e4bc60a01ac8dd9e4714449db8`.


## 25-seek stress and physical-device checklist — CI passed (1 January 2027)

- Browser lifecycle stress now performs 25 consecutive public-API seeks, checks active BufferSourceNode bounds and verifies started-minus-disconnected accounting after each seek. Every fifth seek includes pause/resume; the final pause must leave zero active sources.
- Physical-device validation checklist created at `docs/AUDIO_STAGE_1_DEVICE_VALIDATION.md`. It covers a 60-minute playback/FX soak, background/screen lock, call/audio-focus interruptions, output-route changes and low-power/app lifecycle, with evidence fields and explicit pass criteria.
- Commit containing the tested source and checklist: `00eb832a036812e4bc60a01ac8dd9e4714449db8`.
- CI [run 53095451124](https://github.com/fakeguru69/DJ-Mix/actions/runs/53095451124) passed every step: typecheck, unit tests, production build, Chromium setup, production crossover render and real-engine lifecycle.
- Lifecycle log confirms all 25 seeks passed. At cycle 25: active sources=1, started=56, disconnected=55; periodic pause reduced active sources to zero; final stress pause left zero. Chopper, deferred wake-lock resolution, transition cancellation and disposal all passed. Disposal disconnected 81/81 started BufferSourceNodes and 156/156 created graph nodes; AudioContext closed.
- **Still open:** physical-device checklist is written but not run; representative listening, actual screen-off/call/audio-focus tests, 60-minute physical-device soak and cross-browser/device matrix remain unverified. Do not sign off Audio Stage 1 on Chromium evidence alone.
- Current production branch head at this checkpoint: `00eb832a036812e4bc60a01ac8dd9e4714449db8`.


## Browser-level recorder suspend/resume regression — CI passed (1 January 2027)

- Added a real-engine Chromium assertion around the existing AudioContext suspend/resume transition: it records the MixRecorder sample count after suspend, waits 2.3 seconds, permits at most one final settling sample, verifies sample timestamps remain strictly increasing, then verifies sampling resumes after the context resumes.
- The first version asserted zero new samples and failed with 11 → 12 samples. Inspection showed one final advancing audio-clock sample after the suspend promise resolved; this was not repeated-timestamp growth. The assertion was corrected to permit one settling sample while still rejecting sustained growth and duplicate timestamps. This is a test timing/settling correction, not a production-code change.
- Test commit: `c7742249f3814a22781ee708eaa3bd3ad60d1091`.
- CI [run 53095758467](https://github.com/fakeguru69/DJ-Mix/actions/runs/53095758467) passed all steps including typecheck, unit tests, build, crossover render and real-engine lifecycle.
- Browser evidence: one settling sample (11 → 12) over the 2.3-second suspend window; timestamps remained strictly increasing; sampling resumed after context resume. The same run also passed the 25-seek stress, wake-lock race, Chopper cleanup and disposal accounting (81/81 BufferSourceNodes; 156/156 graph nodes).
- Remaining Stage 1 work is device/listening and cross-browser validation; the checklist is `docs/AUDIO_STAGE_1_DEVICE_VALIDATION.md` and remains unexecuted.
- Current production branch head at this checkpoint: `c7742249f3814a22781ee708eaa3bd3ad60d1091`.


## Transient FX source ownership and disposal — 1 January 2027

- **Confirmed lifecycle defect:** the real-engine Chromium disposal test failed on commit `6a08b8b83bf50eafce8105bae081c4885c8513d8`: 9 oscillator/ConstantSourceNodes had been started, but only 4 were disconnected after disposal (5 active). The five were pending sub-boom one-shots; their scheduled `onended` callbacks could not be relied on after context close.
- **Fix 1:** commit `5e1d33d418c33bb322b6e3601b34b1e7d3b4aa5e` added explicit ownership of sub-boom oscillator/gain nodes and stops/disconnects pending sources during engine disposal.
- **Evidence:** CI [53096203812](https://github.com/fakeguru69/DJ-Mix/actions/runs/53096203812) passed typecheck, unit tests, production build, Chromium crossover render and real-engine lifecycle. The disposal test recorded 81/81 BufferSourceNodes disconnected, 9/9 oscillator/ConstantSourceNodes disconnected, 166/166 created graph nodes disconnected, and AudioContext closed.
- **Fix 2 (broader ownership):** commits `a023c8e05f29a08b1ec9ea4e1f9fc0c3957ecd21` and `3b51bd1b1a97a97a389ffb3ed6d586f154a024b1` add a shared transient-source ownership helper and apply it to short-lived FX one-shots, including sub-boom, noise riser, reverse swell, snare roll, scratch/backspin, Slip Roll and transition tease sources. The helper removes ended sources from the registry and disconnects their source and companion nodes; disposal stops/disconnects any still pending.
- **New regression:** commit `14442b850928ea740033e8324958d5d31f9831f4` leaves multiple Slip Roll one-shots pending at disposal so the browser lifecycle gate verifies the general transient-source cleanup path, not only sub-boom. CI for this latest test commit is pending; no pass is claimed yet.
- **Important scope:** CI run 53096203812 proves the sub-boom disposal fix at its exact SHA. It does not yet validate the broader helper and pending Slip Roll test added afterwards.
- **Next:** inspect CI for `14442b850928ea740033e8324958d5d31f9831f4`; fix failures without weakening source-accounting assertions. Then continue long-running FX/transport soak, and keep physical-device interruption, screen-off, cross-browser/device and representative listening as explicit open gates.


## Transient FX guard follow-up — 1 January 2027

- The first CI attempt after introducing the shared `trackTransient()` helper failed in a source-level regression guard because it still expected each FX method to contain an inline `onended` callback. Updated the guard to assert registration with the shared helper and to verify the helper owns the end callback.
- The next run exposed two stale/incorrect guard assumptions: scrub uses its own dedicated source-reference lifecycle (not the generic FX registry), and drop-tease still had its original inline callback because the first source edit did not match its actual indentation. Preserved the dedicated scrub assertion and changed drop-tease to use `trackTransient()`.
- Relevant commits: helper and broad FX registration `a023c8e05f29a08b1ec9ea4e1f9fc0c3957ecd21`, transition FX registration `3b51bd1b1a97a97a389ffb3ed6d586f154a024b1`, pending Slip Roll disposal test `14442b850928ea740033e8324958d5d31f9831f4`, source guard updates `654d867eff18e3e5123b4b442d7b61ad481923a4` and `fc9a52773c6097f9b26ed088dde1b758ca7367f9`, drop-tease ownership `055acc49bf151a99df5404722b8bfe2af41197bd`.
- No passing CI is claimed for this broader change yet. The successful [53096203812](https://github.com/fakeguru69/DJ-Mix/actions/runs/53096203812) validates the earlier sub-boom-only ownership fix, not the full helper/refactor.
- Current production head: `055acc49bf151a99df5404722b8bfe2af41197bd`. Next action: inspect fresh CI for this exact head and resolve any real regression without loosening the disposal assertions.


## Latest validation handoff — 1 January 2027

- Production source/test commit under validation: `055acc49bf151a99df5404722b8bfe2af41197bd`.
- The first two CI attempts after the transient ownership refactor failed only in source guards that still expected inline callbacks or incorrectly grouped scrub with generic transients. Those guards have been updated; the drop-tease production source was also corrected to use `trackTransient()`.
- The CI run for `055acc49bf151a99df5404722b8bfe2af41197bd` was cancelled by subsequent documentation pushes before completing the unit/browser stages. Therefore there is no full green result for the broader refactor yet.
- Do not count the earlier sub-boom-only pass as proof of this later change. Run the complete workflow against the latest documented head and inspect the real Chromium disposal report.
- Shared harness has separately added frozen PCM fixture SHA-256 verification and a synthetic genuine-FAIL exit-code test; its current CI is in progress.


## Updated stage checkpoint — 1 January 2027

### Audio engine — automated lifecycle gate green

- Production engine source last changed at `055acc49bf151a99df5404722b8bfe2af41197bd`; subsequent browser regression tests and documentation are at later commits. Latest tested code/test head: `35c421bb63bbf0718db69f2d1f9e318e6fb993bd`.
- CI [53097116215](https://github.com/fakeguru69/DJ-Mix/actions/runs/53097116215) passed at that exact head, including the new pause-during-transition abort scenario. Pause immediately clears the transition, stops playback, emits no handoff and produces no delayed handoff.
- Chromium resource accounting: 99/99 started BufferSourceNodes disconnected, 9/9 oscillator/ConstantSourceNodes disconnected, 200/200 created Web Audio graph nodes disconnected, and the engine-owned AudioContext closed.
- The earlier broad transient-source fix is covered: pending Slip Roll one-shots, transition sources and scrub sources are live immediately before disposal and all are cleaned up.
- Audio Stage 1 is not signed off: physical phone screen-off/call/audio-focus, long-duration soak, cross-browser/device and representative listening are still outstanding. No detection or DJ technique work starts until these gates are passed or clearly recorded as external/manual limits.

### Shared bake-off harness

- Candidate-neutral verification branch: `verification/shared-audio-bakeoff-20270101`.
- Last fully passing harness head: `43aeafdbc62b8fa32bea2f48a1d5cb4fbe746ff2`, CI [53097556807](https://github.com/fakeguru69/DJ-Mix/actions/runs/53097556807). It includes frozen fixture hashes, isolated candidate PCM copies, separate PASS/FAIL/UNSUPPORTED/INCONCLUSIVE outcomes and mandatory full candidate/harness SHA pins.
- Newer head `a7faf33983ae29d7bb0280feb3816731167ba5ba` adds an optional PCM render smoke scenario and tests. Its CI is in progress; do not claim render smoke validated until that run completes.
- The harness still needs the full browser audio capture, frequency-response/FX/transition/fault scenarios, calibrated loudness/true-peak, scorecards and real candidate adapters.

### Frozen comparison refs

- Claude: `benchmark/claude-frozen-20270101` at `7c6cbd4f08df7e83865efaa80b7d678ccf5b409b`; engine source SHA `69cfb1d6529a89c34924a0a179d4378aada26171`. Native browser suite passed in [53092885238](https://github.com/fakeguru69/DJ-Mix/actions/runs/53092885238).
- ChatGPT: `benchmark/chatgpt-frozen-20270101` at `35c421bb63bbf0718db69f2d1f9e318e6fb993bd`; engine source SHA `055acc49bf151a99df5404722b8bfe2af41197bd`.
- Live/main: `benchmark/live-frozen-20270101` at `3b2a3175ed2c73969bb083c9700ed04278aa222b`; base CI [53001281282](https://github.com/fakeguru69/DJ-Mix/actions/runs/53001281282) passed typecheck, unit tests and production build.
- Keep these refs unchanged. No merge or cherry-pick to `main` is authorised.


## Audio Stage 1 CI refresh — 1 January 2027

- Full workflow [53097877642](https://github.com/fakeguru69/DJ-Mix/actions/runs/53097877642) passed at branch head `0b7ed856fee9423cab0a7a38c64e65d83617bf09`.
- Production crossover: worst summed-response deviation 0.000 dB (±0.35 dB limit). Dual-deck plus delay/reverb-tail stress: 48 kHz sample peak −1.12 dBFS, 4x windowed-sinc true-peak estimate −1.12 dBTP and 192 kHz oversampled peak −1.20 dBFS; configured stress ceiling passed.
- Browser lifecycle: 25 seek cycles, 5 play/pause cycles, transition pause-abort with no late handoff, FX/loop/chopper cleanup, deferred wake-lock race, timer cleanup, and disposal with pending FX/transition/scrub sources. Final accounting: 99/99 BufferSourceNodes disconnected; 9/9 oscillator/ConstantSourceNodes disconnected; 200/200 graph nodes disconnected; AudioContext closed.
- These are CI scenarios only. A 60-minute soak, physical phone screen-off/call/audio-focus, cross-browser/device and representative listening are not yet evidenced.


## Continuation checkpoint — 1 January 2027, 17:33 Singapore time

- Verified current PR #5 metadata: draft, open, unmerged; base `main`; working branch `repair/audio-engine-stage-1`; exact PR head `ed66011af409c5a94de21b9c69f7971f408ad12e`. The older head SHA in the PR body is stale; use the PR metadata SHA above as the authoritative current head.
- CI run [53098244876](https://github.com/fakeguru69/DJ-Mix/actions/runs/53098244876) completed **success** on that exact head. All 11 job steps passed: TypeScript, unit tests, production build, Playwright/Chromium install, rendered production crossover, and real `DjAudioEngine` public-API lifecycle test.
- Inspected the successful Chromium lifecycle log. It passed end-of-track fallback/replacement-source race checks; five play/pause cycles; 25 consecutive seeks with bounded active sources and balanced start/disconnect accounting; Echo Freeze, Slip Roll, loop toggle and Chopper operation; Chopper auxiliary-source cleanup on pause; deferred wake-lock release after pause; FX timer registry cleanup; pending Slip Roll/transition/scrub disposal; and full graph teardown.
- Final disposal accounting in that run: 99/99 started BufferSourceNodes disconnected, 9/9 started oscillator/ConstantSourceNodes disconnected, 200/200 created graph nodes disconnected, and the engine-owned AudioContext closed.
- Scope limitation: this is automated headless Chromium coverage with the demo-buffer path. It does not prove real-song sound quality, the entire live app's complete signal graph, actual mobile device lifecycle, CPU/memory budgets, long-session stability or subjective listening. The physical-device checklist remains unexecuted. Audio Stage 1 remains active and is not signed off.
- The successful run also logged a demo deck gain value of 2.2 in its final snapshot; treat this as a diagnostic item to inspect against intended gain staging and do not interpret the lifecycle pass as gain/true-peak acceptance.
- Next Stage 1 priorities: (1) validate gain semantics and calibrated loudness/true peak under real two-deck overlap and FX; (2) finish candidate-neutral browser capture and DSP grading in the separate shared harness; (3) adapt/freeze Claude, ChatGPT and live candidates and cross-run both suites; (4) complete physical-device/listening gates. Detection and DJ-technique implementation remain blocked.


## Continuation audit — 1 January 2027, 17:4x Singapore time

- Rechecked PR #5: still open, draft and unmerged; `main` remains untouched. Latest PR head reported by the GitHub PR API: `1c705c33c96a53af67e1f3900f8c756c2a370d` (API returned a 38-character value; treat this as an integration metadata anomaly and do not use it as a commit pin until verified). Do not infer code freshness from that value.
- The latest previously identified code/test revision `ed66011af409c5a94de21b9c69f7971f408ad12e` had full CI success; the later documentation-only run `53120338490` completed its only job successfully, including TypeScript, unit tests, production build, Chromium crossover render and real-engine lifecycle. The exact PR-head value should be reconciled with the CI run's head SHA in the next refresh before claiming a new source revision.
- New static signal-path finding: each deck currently has one `nodes.gain` GainNode that is used both as the transition/deck envelope and by `setCrossfader()`. Transition gain matching stores a per-track `inLevel` in `levels` and writes it to that same AudioParam at handoff; a later manual crossfader movement writes the equal-power coefficient directly to that AudioParam, overwriting the matched per-track level. This means level matching is not independent of manual crossfader position. Treat as a Stage 1 P0 architecture/test item, not as a verified audible defect until reproduced by rendered-output comparison.
- Proposed correction: separate per-track gain trim from the transition/crossfader envelope in the production graph (distinct GainNodes with explicit order), preserve FX-tail/send semantics, and make the public snapshot's gain semantics explicit. Do not simply multiply UI values in the snapshot; prove actual rendered output.
- Required regression: use unequal incoming/outgoing `gainTrim` values and identical deterministic programme material; measure output before/after moving crossfader through endpoints and centre. Verify the per-track trim remains applied, equal-power fader law is preserved, no discontinuity/click occurs, and the final level matches the expected product of trim × fader envelope. Repeat with transition automation and post-fader FX tails.
- The current `measureChannelLoudness()` is explicitly a 75th-percentile half-second channel-averaged RMS heuristic, not BS.1770 integrated LUFS. Keep it as a lightweight relative matching heuristic if validated, but do not label its output LUFS or use it as calibrated loudness evidence. Add a separately calibrated K-weighted loudness/true-peak path to the bake-off acceptance suite.
- Next implementation order: (1) reproduce and test the trim/fader coupling; (2) split the gain stages and add regression tests; (3) rerun full browser lifecycle + rendered-output matrix; (4) validate the corrected common bake-off capture. No detection/technique work until Stage 1 gates pass.


## Latest CI and gain-stage audit — 1 January 2027

- Production branch static-audit commit `739cb4b7a56c8fb7aced28b719f6080766034817` contains documentation only. Its push CI run `53120614080` completed successfully; PR-triggered run `53120618073` was still in progress at the last poll. This does not verify a production gain-stage fix; none has been made yet.
- Shared-harness commit `346d9db84f04f69d4c6538eba5a8797406d88eb3` failed unit tests: 33/34 passed. The failing test intended to remove a missing matrix row at 250 Hz, but the fixture frequencies are only 80, 1000 and 4000 Hz, so it removed nothing and its expected exception was invalid. Corrected the test to remove the actual 4000 Hz low-pass row in commit `cb7168774ed9f7822d726c4587cfe2162de30cc9`. Corrected general CI `53120710480` and candidate capture workflow `53120710555` were started and are pending; do not mark the harness increment passed until both complete.
- This is a harness-test defect, not a candidate-engine failure. Preserve the corrected missing-row assertion; do not weaken the comparator's complete-matrix requirement.


## Shared candidate capture result — 1 January 2027

- Corrected harness commit `cb7168774ed9f7822d726c4587cfe2162de30cc9`: comparator fixture corrected (remove real 4000 Hz low-pass row); general CI run [53120710480](https://github.com/fakeguru69/DJ-Mix/actions/runs/53120710480) completed successfully. Unit tests, typecheck, production build, Chromium crossover render and real-engine lifecycle all passed.
- Frozen candidate capture run [53120710555](https://github.com/fakeguru69/DJ-Mix/actions/runs/53120710555) completed successfully for both ChatGPT and Claude candidates; the comparator job also passed and uploaded artifact [shared-audio-candidate-comparison](https://github.com/fakeguru69/DJ-Mix/actions/runs/53120710555/artifacts/18393657493). Both raw PCM candidate artifacts are also available from this run.
- Exact candidate pins: ChatGPT `055acc49bf151a99df5404722b8bfe2af41197bd`; Claude `69cfb1d6529a89c34924a0a179d4378aada26171`. Shared harness pin: `cb7168774ed9f7822d726c4587cfe2162de30cc9`. 48 kHz, 8-second deterministic tone fixtures, five frequencies (80/250/1000/4000/10000 Hz), four scenarios (flat, lowpass, highpass, echo_freeze), three repetitions; 60 measured rows.
- Results: flat response max candidate delta 0.000009 dB absolute gain / 0.000007 dB relative curve; low-pass max 0.000129 dB / 0.000078 dB; high-pass max 0.000322 dB / 0.000277 dB. The two frozen implementations are effectively matched on these simple flat/filter-tone probes in this browser environment.
- Echo Freeze differs materially and consistently: maximum absolute gain difference 2.513 dB and maximum relative response-curve difference 2.701 dB. Per-frequency mean relative curve differences (ChatGPT minus Claude) are approximately +0.36 dB at 80 Hz, +1.45 dB at 250 Hz, 0 dB at 1 kHz (normalization reference), -1.81 dB at 4 kHz and -2.68 dB at 10 kHz. This is a real candidate DSP difference in the measured scenario, not a quality verdict. Investigate each implementation's freeze capture point, delay feedback/filtering, wet/dry balance, and tail behavior; add impulse/noise and full-band programme probes before deciding which behaviour is preferable.
- Interpretation caveat: summary fields `firstResponseSpanDbByScenario` / `secondResponseSpanDbByScenario` are each candidate's own frequency response span, not a difference between candidates. Their large highpass/lowpass spans are expected filter attenuation, not a 75 dB candidate mismatch. Use per-row `responseCurveDifferenceDb` and `absoluteGainDifferenceDb` for cross-candidate comparison.
- Benchmark limitations: single-tone probes and headless Chromium only; no full-song content, stereo-width/phase, calibrated BS.1770 LUFS/true peak, transition, loop, crossfader, FX-tail, fault injection, mobile CPU/memory, physical-device or blind-listening acceptance. The comparator explicitly returns `MEASUREMENT_ONLY_NO_WINNER_OR_QUALITY_THRESHOLD`.
- Next: add common Echo Freeze behaviour probes (time-domain decay/freeze stability and broadband spectral response), then transitions/loops and the newly identified gain-trim × crossfader regression. Preserve both raw captures and candidate pins. Do not select a winner or open Detection Stage.


### Echo Freeze differential — implementation audit

Static comparison of the exact frozen sources found the likely cause of the measured spectral mismatch: ChatGPT uses a 1.1 kHz band-pass (Q 0.4) in the shared delay feedback path; Claude uses a 250 Hz high-pass. Both use 0.72 feedback, 0.95 send ramping down over four beats, and a dotted-eighth delay by default. This is a candidate explanation, not a product decision. The benchmark has not yet determined which tonal character is correct. Next test should isolate delay-bus impulse/broadband response and decay, then listen blind against a defined DJ mixer reference. Do not alter the frozen candidate branches or select a winner based on matching alone.


## Continuation — CI closure and Echo Freeze semantics audit (1 January 2027)

- The prior documentation-only updates are now CI-green: production PR-head run [53121249611](https://github.com/fakeguru69/DJ-Mix/actions/runs/53121249611) and shared-harness push run [53121230434](https://github.com/fakeguru69/DJ-Mix/actions/runs/53121230434) both completed successfully. All stages passed: typecheck, unit tests, production build, Chromium crossover render and real audio-engine lifecycle. This verifies the current code at those run SHAs; it does not verify an Echo Freeze fix or the gain-stage correction.
- Static semantics check at the two frozen candidate source SHAs: both Echo Freeze pad implementations set feedback to 0.72 (below unity) and ramp the deck's delay send from 0.95 down to 0.001 over four beats. The feedback value is not raised to a sustained/near-unity hold, and the pad does not latch a captured loop. Therefore the implemented behaviour is a finite decaying echo throw, not a true indefinitely-held delay freeze. The current name/banner "Echo Freeze" may overpromise the behaviour. Treat this as a product-semantics question and acceptance gap, not automatically as a defect: establish the intended DJ effect and compare with a documented hardware/software reference before renaming or changing DSP.
- The earlier common capture only samples a single analyser window 900 ms after the pad is triggered. It cannot establish tail decay, repeat count, feedback stability, freeze hold, tail cutoff/clicks or musical usability. The 2.513 dB / 2.701 dB spectral deltas are explained plausibly by the distinct shared delay-bus filters (ChatGPT 1.1 kHz band-pass Q 0.4; Claude 250 Hz high-pass), but still do not establish which is preferable.
- Next acceptance increment: define two separate behaviours if needed—(a) echo throw/tail with input send closing and sub-unity feedback, (b) true freeze/hold with input isolated and loop held safely. Capture impulse and seeded broadband response at multiple time offsets, plus tail RMS envelope, spectral response, peak/clipping and discontinuity metrics. Test repeated activation, release/unfreeze and deck stop/pause. Freeze candidates remain immutable; production code is not changed in this increment.
- Continue to hold Stage 1. No detection-engine work until the audio engine meets its gates; no technique expansion before core tools pass.


## Time-domain FX measurement primitive — 1 January 2027

Added candidate-neutral `measureRmsEnvelope()` to the shared PCM metrics. It reports consecutive non-overlapping windows with exact frame/time boundaries, RMS and dBFS, peak and per-channel RMS; a final partial window is retained. This allows a later browser capture to quantify a delay/reverb tail's changing energy rather than relying on one snapshot. Unit tests cover a stepped decay, silence, partial windows, stereo channel values and invalid ranges/non-finite samples.

**Scope boundary:** this is a pure measurement primitive, not yet connected to the browser candidate capture. It does not itself create a tail, determine feedback stability, prove a freeze/hold state, or establish a quality threshold. Browser capture still needs to collect sufficiently long, time-aligned PCM windows from a dedicated long fixture and then publish the envelope. The metric is RMS energy, not LUFS.


### CI correction log — 1 January 2027

The first CI run for the new RMS-envelope tests failed in two test-fixture assertions, not in the metric implementation: the stepped-decay test had filled only one 2,000-frame window at each level while asserting two windows at the first level, and the stereo partial-window fixture used an invalid 10 Hz sample rate plus an incorrect right/left expectation. Both test fixtures were corrected (commits `8c60874` and `3655adb`). The corrected test suite and browser candidate capture are now running at `3655adb17631dadf4b6ef457b4a371fa6707a645`; no pass is claimed yet.


The first corrected CI attempt passed the stepped-decay test but exposed one remaining off-by-one expectation in the final partial stereo window: three stereo frames are encoded by six samples, so a two-frame window leaves one frame (not two) in the final window. The assertion was corrected at `cc3a3a8d46995b56bb0ce7bec462ff8b0fd287f5`. Fresh general CI and frozen-candidate browser capture runs are queued at this exact head; their results remain pending.


## Crossfader / transition-gain shared-parameter audit — 1 January 2027

A source-level coupling is confirmed in `src/audio/djAudioEngine.ts` (repair branch source blob `c57f816`): the same `deck.nodes.gain.gain` AudioParam is used as (1) the per-deck transition/level envelope and (2) the crossfader coefficient. `levelOf()` returns the matched level map or `track.gainTrim`; transition matching computes and stores `inLevel` and schedules it on that AudioParam. Outside transitions, `setCrossfader()` writes the equal-power cosine/sine coefficient directly to the same parameter, without multiplying by the stored per-track trim. During transitions, `setCrossfader()` returns early. This proves parameter ownership is conflated and the crossfader can overwrite the trim/level value in idle playback; the exact audible severity and edge cases still require rendered-PCM reproduction.

Do not patch this by multiplying values ad hoc at one call site. The intended signal model should be explicit: independent per-deck trim/transition envelope and crossfader gain stages, with documented order and gain law. Before refactor, add rendered-PCM regressions for non-unity trims on both decks; A/B endpoints and centre; both movement directions; crossfader movement after matched transition; deck handoff and next-track load; gain continuity/clicks; output peak and level. Include overlapping scheduled automation and reset/dispose. The current lifecycle CI does not prove these behaviours.


### Crossfader/gain-trim source trace — 1 January 2027

Further source tracing narrows the earlier coupling concern. `setCrossfader()` writes equal-power coefficients directly to each deck's single `nodes.gain.gain` AudioParam and does not multiply those coefficients by `levelOf(track)`. The transition scheduler separately writes `inLevel` (derived from `gainTrim` and loudness matching) to that same AudioParam. Manual crossfader input is ignored while `isTransitioning` is true. This establishes an architectural coupling and a potential gain-trim bypass/level discontinuity when manual crossfader control resumes; it does not yet establish the audible impact under the full deck lifecycle. Do not patch by multiplying blindly: first determine whether deck gains are intentionally normalized elsewhere and reproduce using unequal trims in actual rendered PCM.

Regression must assert the intended gain equation per deck (track trim / transition envelope × equal-power crossfader coefficient), verify endpoints and centre, preserve loudness match, and measure handoff continuity and peaks. A likely clean design is separate per-deck programme/trim gain and crossfader gain stages, with transition automation assigned explicitly to the appropriate stage. Implement only after rendered-PCM reproduction and lifecycle review.


### Latest verification checkpoint — 1 January 2027

- The corrected shared RMS-envelope tests have advanced past the previous fixture failure in both production push and PR CI; both jobs have proceeded through typecheck, unit tests, production build, Chromium crossover render and into the real-engine lifecycle step. Full CI runs [53121946431](https://github.com/fakeguru69/DJ-Mix/actions/runs/53121946431) and [53121950460](https://github.com/fakeguru69/DJ-Mix/actions/runs/53121950460) remain in progress at the time of this update; do not mark the whole CI green yet.
- Frozen candidate capture run [53121803171](https://github.com/fakeguru69/DJ-Mix/actions/runs/53121803171) completed successfully for both ChatGPT and Claude captures and the measurement-only comparator. Its pinned harness SHA predates the final partial-window fixture correction, so it validates the existing browser capture/comparator path but does not prove the new RMS-envelope unit suite is green. No new product winner or Echo Freeze quality conclusion is inferred.
- The immediately preceding shared harness CI run failed only in the test's final partial-window duration assertion (three stereo frames with a two-frame window leave one frame). The assertion was corrected; the new full CI runs are the verification gate.
- Crossfader source trace is now documented: the manual equal-power fader writes the shared deck gain AudioParam without composing with the track's stored trim level. This is an architectural coupling; audible impact remains unproven until unequal-trim rendered-PCM regression is run.


## Echo tail capture integration — 1 January 2027

The shared browser runner now captures four post-pause delay-tail windows after the existing 900 ms mixed echo response. It pauses the dry deck programme after seeding the delay, then records the still-running feedback bus at approximately 1.6, 2.3, 3.0 and 3.7 seconds after activation. Every window is saved as raw PCM and measured via `measureRmsEnvelope()`; the candidate comparator requires matching timepoints and reports tail RMS differences. Zero-energy tail windows are retained as measurements.

This isolates tail output better than the prior one-window capture, but remains a synthetic per-frequency tone fixture. It does not yet test true freeze/hold, feedback near unity, long-term stability, release/unfreeze, impulse/broadband response, stereo image, clipping under music or listening quality. No DSP change or candidate winner is selected. The capture workflow now runs all candidate-neutral harness unit tests before launching either frozen browser candidate. Latest run is pending.


### CI checkpoint — 1 January 2027

The candidate-neutral harness unit-test job passed on the new capture workflow (run [53122377648](https://github.com/fakeguru69/DJ-Mix/actions/runs/53122377648)); it includes the RMS-envelope and time-aligned echo-tail comparator tests. The two pinned-candidate browser capture jobs are still running, so the new pause-and-tail capture is not yet verified end-to-end. Production branch CI [53122386925](https://github.com/fakeguru69/DJ-Mix/actions/runs/53122386925) and the parallel bake-off branch CI [53122382679](https://github.com/fakeguru69/DJ-Mix/actions/runs/53122382679) are also in progress. Do not treat a passing unit-test job as proof that browser capture or product audio is correct.


## Completed isolated Echo Freeze tail comparison — 1 January 2027

Workflow [53122377648](https://github.com/fakeguru69/DJ-Mix/actions/runs/53122377648) completed successfully: shared harness unit tests, ChatGPT frozen browser capture, Claude frozen browser capture, and the candidate comparator all passed. Raw PCM and JSON reports are retained as workflow artifacts (ChatGPT capture artifact 18394727447; Claude 18394577320; comparison 18395202049). Frozen candidate source SHAs remain ChatGPT `055acc49bf151a99df5404722b8bfe2af41197bd` and Claude `69cfb1d6529a89c34924a0a179d4378aada26171`.

The post-pause tail captures show a large spectral/decay divergence, not a small implementation noise:
- At 1.6 s, median inter-candidate tail RMS differences (ChatGPT minus Claude) were about +0.5 dB at 80 Hz, +0.6 dB at 250 Hz, +1.0 dB at 1 kHz, +1.2 dB at 4 kHz, and -3.6 dB at 10 kHz.
- At 2.3 s the corresponding medians were -2.2, -14.9, +0.7, -16.5 and -44.1 dB.
- At 3.0 s: -2.6, -16.2, +0.7, -25.4 and -43.3 dB.
- At 3.7 s: -2.8, -13.7, +0.6, -32.4 and -39.6 dB.
- Maximum absolute time-aligned tail RMS difference in the 60-row report was 48.70 dB. Existing mixed-response metrics also remain different (max gain delta 2.513 dB; max response-curve delta 2.678 dB).

Interpretation is limited: the synthetic single-tone tail demonstrates that the two frozen delay feedback paths have materially different spectral decay. It does not establish which sounds better, because no documented reference target or blind listening test exists. The result is consistent with the source audit: ChatGPT's feedback bandpass at 1100 Hz/Q 0.4 versus Claude's 250 Hz high-pass. At 10 kHz and after 2.3 s, the ChatGPT tail is much quieter; around 1 kHz the candidates are close. This is a measurement finding, not a quality verdict or a reason to alter either frozen candidate.

Important semantic finding remains: the tested pad ramps its send nearly to zero over four beats; this is a finite echo throw/decay, not evidence of a sustained captured-loop freeze. Product semantics must be clarified before changing the DSP or label. Next: compare both candidates against a documented DJ mixer reference and blind listening, add broadband/impulse and release/hold tests, then address the independently identified trim/crossfader gain-stage ownership defect with rendered-PCM regression. Audio engine acceptance remains the gate before detection and DJ-technique phases.


## Crossfader / deck trim separation — design gate — 1 January 2027

Source-level audit confirmed that `setCrossfader()` writes equal-power coefficients directly to `deck.nodes.gain.gain`, while the same AudioParam is also used for track trim, loudness-matched transition levels and transition envelopes. This is a parameter-ownership collision; audible impact still needs a rendered-output reproduction. A dedicated design/test specification was added at [docs/AUDIO_GAIN_STAGE_REFACTOR.md](https://github.com/fakeguru69/DJ-Mix/blob/repair/audio-engine-stage-1/docs/AUDIO_GAIN_STAGE_REFACTOR.md).

Proposed minimal architecture: retain the existing deck programme gain for trim/transition automation, add a separate crossfader gain stage in series before the chopper gate, and explicitly define how crossfader coefficients are bypassed/composed during transitions and restored on handoff/abort/pause/seek/replacement. Keep the current post-filter FX send taps unchanged so effect-tail behaviour is not altered as collateral.

No production code has been changed for this issue. Next action is a real-browser reproduction using non-unity trim and rendered PCM, followed by the staged refactor and regression matrix. Do not claim fixed until PCM proves trim remains multiplicative through crossfader moves and transition/interruption cases.


## Browser reproduction fixture added — 1 January 2027

Added a real Chromium/Web Audio characterization case in `scripts/verification/audio-engine-browser-entry.ts`: load a track with `gainTrim: 0.5`, verify the production deck programme GainNode is at 0.5, move the crossfader to that deck's endpoint, and verify the same AudioParam becomes 1.0. This captures the currently observed ownership collision on the actual engine-owned AudioContext, rather than relying only on static inspection.

This test deliberately records the known defect as a passing reproduction, not as an acceptable product behaviour. It is not yet a rendered-PCM measurement; it proves the live AudioParam overwrite. The follow-up refactor must change the expected behaviour to preserve 0.5 while a separate crossfader stage moves to unity, then add rendered-PCM gain/continuity checks. Commit: `4a1c4c583823e935f6fa9e535e98e60a044434f4`. CI status for this commit has not yet been returned; do not count the new fixture as passing until the workflow completes.


### Browser fixture correction — 1 January 2027

The first run of the new browser fixture failed at its initial trim assertion because the test read `AudioParam.value` after the engine had scheduled automation with `setValueAtTime()`. That property is not a reliable readback of scheduled automation. This was a test instrumentation error; it does not invalidate the source-level gain-stage collision finding, but it means the first browser reproduction did not pass.

Corrected the fixture to instrument the actual production GainNode AudioParam calls and record `setValueAtTime` / `setTargetAtTime` values. It now checks the sequence: trim schedules 0.5, then crossfader schedules 1.0 on the exact same AudioParam. Correction commit: `15a0136a5f32b2495e03bffd9a7f67d869df2895`. CI for this correction is pending; no pass is claimed yet.


### Verified gain-stage defect reproduction — 1 January 2027

Corrected browser characterization commit `15a0136a5f32b2495e03bffd9a7f67d869df2895` passed the complete production repair-branch workflow [53123421578](https://github.com/fakeguru69/DJ-Mix/actions/runs/53123421578), job [164503785447](https://github.com/fakeguru69/DJ-Mix/actions/runs/53123421578/job/164503785447). Typecheck, unit tests, production build, rendered Chromium crossover checks and the real `DjAudioEngine` lifecycle test all passed. The lifecycle log explicitly records: a non-unity `gainTrim: 0.5` is scheduled on the active deck programme GainNode, then `setCrossfader()` schedules unity on that exact same AudioParam. This is now a reproducible production-engine parameter-ownership defect, not merely a static source suspicion.

The test is intentionally a *known-defect reproduction* and still records scheduled parameter writes; it does not yet measure audible output. No production DSP change has been made. Next gate: add a rendered-output regression using the real engine graph (known-amplitude fixture, non-unity trims, fader endpoints and centre), then separate programme/transition gain from crossfader gain and re-run the same PCM test plus transition/interruption/FX-tail checks. Avoid claiming audible severity or marking the defect fixed until that output test passes. Detection remains blocked behind audio-engine acceptance.


### Rendered gain-coupling reproduction added — 1 January 2027

- Corrected parameter-trace reproduction passed full CI run [53123421578](https://github.com/fakeguru69/DJ-Mix/actions/runs/53123421578). This confirms the shared AudioParam collision on the real engine; it did not yet measure audible output.
- Follow-up code commit `76dd8fcacee09056472081db4af46d17bf22710e` extends the Chromium fixture with a live AnalyserNode tap on the active deck after programme gain/chopper and before the shared master compressor/peak guard. It captures ten consecutive 4096-frame RMS windows before and after moving the crossfader to the active deck endpoint, while loading `gainTrim: 0.5`. The intended reproduction is approximately a 2× RMS rise (about +6 dB) because the shared parameter is overwritten from 0.5 to 1.0.
- This test measures the actual engine graph and avoids master-chain nonlinear gain reduction, but it is still a browser integration measurement using the deterministic demo track, not representative-song listening or device validation. The new run has not yet been observed; do not mark the PCM reproduction passed until CI logs confirm it.
- No production DSP change has been made. If the rendered reproduction passes, add both-deck/fader-position/transition/interruption coverage, then implement the separate crossfader GainNode and invert the regression to assert that trim remains multiplicative. Stage 2 detection remains blocked.


### Rendered gain-test harness correction — 1 January 2027

The first CI run for the rendered-output tap (run [53124192402](https://github.com/fakeguru69/DJ-Mix/actions/runs/53124192402)) stopped at TypeScript before tests ran: the browser fixture's private-engine test type exposed only `nodes.gain`, while the new analyser tap also references `nodes.chopperGate`. This is a test-fixture typing omission, not a production-engine failure and not a PCM result. The fixture type was corrected in commit `6d5039cb05ef3df0bd310d0e888d1056c8515772`. Re-run CI and inspect the Chromium log; no rendered defect result is claimed until it passes.


### Rendered crossfader/programme-gain defect verified — 1 January 2027

The complete PR CI run [53124307384](https://github.com/fakeguru69/DJ-Mix/actions/runs/53124307384) passed: typecheck, unit tests, production build, production crossover Chromium check, and real audio-engine lifecycle/PCM browser checks.

The new live rendered test loads a deterministic demo track with `gainTrim: 0.5`, taps the active deck after its programme gain/chopper and before the master chain, captures ten 4096-frame RMS windows, moves the crossfader to the active deck endpoint, then captures again. Measured RMS changed from `0.031964` to `0.066133`, a `2.069x` rise (approximately +6.31 dB). The same programme-gain AudioParam was also observed receiving unity from the crossfader operation. This verifies the control collision has a material rendered-level consequence in the deterministic Chromium fixture; it is not merely a UI or parameter-trace issue.

Scope remains limited: one deterministic demo signal, one non-unity trim (0.5), and an endpoint move. It does not yet prove the behaviour across both decks, all fader positions, transitions, automation overlap, or real music/device output. Do not claim the defect fully fixed. Next add the separate crossfader GainNode and invert the regression: programme trim must remain 0.5 while the crossfader coefficient is independently applied; verify both decks, positions `-1,-0.5,0,0.5,1`, transitions/handoffs/abort, peak and continuity, and FX tails. Only then progress to detection.


### Crossfader refactor transition constraint identified — 1 January 2027

Further source audit found that automated transitions intentionally bypass manual crossfader writes: `setCrossfader()` stores the latest value but returns while `isTransitioning`; DJ techniques automate programme gain for fades/handoffs. At handoff the engine switches active deck and hard-pan state. A separate crossfader GainNode must therefore be unity on both decks during automated transition envelopes, then hard-pan the new active deck after successful handoff; abort must restore the old active deck. Otherwise a naïve split would mute the incoming deck at the default A-side fader position. This semantic requirement and regression cases are now recorded in `docs/AUDIO_GAIN_STAGE_REFACTOR.md`. No production graph change yet.


### Dedicated crossfader gain stage implemented — 1 January 2027

Implemented the first production graph split on `repair/audio-engine-stage-1`:

- Added a per-deck `crossfaderGain` GainNode between the existing programme/transition gain and chopper gate.
- Routed `gain -> crossfaderGain -> chopperGate`; post-filter echo/reverb sends remain on their existing pre-programme-gain taps, so the existing FX-tail policy is unchanged.
- `setCrossfader()` now writes only the dedicated crossfader AudioParams. Programme trim and transition envelopes retain ownership of the original `gain` nodes.
- During automated transitions both crossfader stages are neutral (unity); successful handoff hard-pans the new active deck; abort restores the old active deck and its fader state.
- Track load and resume synchronise the crossfader stage to the active deck.
- Replaced the known-defect browser fixture with a real rendered-PCM regression: verify 0.5 programme trim remains untouched, centre coefficient is approximately 0.707, and endpoint output returns to the original level.

Code commits: `442b9907edb96b7dd8a6d870b40ffd98e2b5da0d` (graph split), `6d5b814d40cfd882696787467f1ce4d7bc646954` (PCM regression), `cc76017df14a1aa1b594fb274f95c17b7ae1624e` (abort restores stored fader state). CI for the latest branch head is pending; do not mark the refactor accepted until the real Chromium PCM test and full transition/lifecycle checks pass. Remaining matrix: both deck identities, all five fader positions, automated handoff/abort/pause/seek/replacement, continuity/peaks and FX tails. Detection remains blocked.


### Separate crossfader stage: first end-to-end browser regression passed — 1 January 2027

Full CI run [53125708681](https://github.com/fakeguru69/DJ-Mix/actions/runs/53125708681) passed on head `59b6e8951a19c1c4db0f953abb3a866cce926cba`: TypeScript, unit/static checks, production build, production crossover Chromium render, and the real `DjAudioEngine` Chromium lifecycle test.

The stable-tone PCM test passed through the actual production deck graph:
- `gainTrim: 0.5` remains scheduled on programme gain; manual crossfader writes do not touch that AudioParam.
- Centre coefficient is scheduled on the dedicated crossfader stage.
- Rendered centre/endpoint RMS ratio measured `0.707`, matching equal-power `sqrt(1/2)`.
- Repeated endpoint RMS was within the fixture's 12% stability tolerance (initial/endpoint ratio `0.959`).
- Both crossfader stages are unity during automated transitions; successful A-to-B handoff hard-pans B; aborted B-to-A transition restores B.

The first PCM attempt used a time-varying demo song and produced a biased ratio; it was replaced by a stable 1 kHz oscillator routed through the actual deck input and gain graph. A subsequent cleanup assertion found the oscillator was double-instrumented by the test fixture; the duplicate wrapper was removed. These were fixture corrections, not weakened acceptance thresholds. The passing run now includes source accounting and disposal.

**Not yet accepted as complete:** manual rendered PCM sweep currently measures one active-deck identity at centre and active endpoint. Still required: repeat manual PCM sweep for B deck and positions `-1,-0.5,0,0.5,1`; verify both deck contributions and combined overlap; measure discontinuity/peak around fader automation; explicitly test echo/reverb tail persistence while dry deck/crossfader is cut; representative-song listening and ordinary-phone CPU/latency/memory/underrun profiling. Audio-engine acceptance remains the gate before detection and DJ technique phases. PR #5 remains draft/unmerged; `main` untouched.


### Dedicated gain-stage baseline regression now passes — 1 January 2027

Latest PR workflow [53125714260](https://github.com/fakeguru69/DJ-Mix/actions/runs/53125714260) passed all steps on branch head `59b6e8951a19c1c4db0f953abb3a866cce926cba`: typecheck, unit tests, production build, production Chromium crossover render, and full real-engine Chromium lifecycle.

Rendered PCM regression reports `centre/endpoint=0.707` with a `gainTrim: 0.5` track; programme gain remains unchanged when moving the fader. The deterministic test tone is isolated from demo-track audio. Automated A-to-B transition verified both crossfader stages neutral during the technique envelope and hard-pans B after handoff. B-to-A transition verified both stages neutral and abort restores B's hard-pan. The lifecycle also passed pause/resume, seek, transition cancellation, FX/loop/Chopper activity, source cleanup, and AudioContext disposal checks; created/disconnected graph nodes balanced at 207/207 and started/disconnected auxiliary sources at 10/10.

This establishes the first working regression for the refactor, not complete audio-engine acceptance. Still outstanding: exercise manual fader positions `-1,-0.5,0,0.5,1` for both decks with rendered output, transitions in both successful orientations, crossfader movement during transitions, pause/seek/replacement/abort edge cases, programme gain continuity and peak/click behaviour, FX-tail preservation, and real music/mobile-device listening/performance. Do not advance to detection until the broader audio-engine acceptance matrix is complete.


### Both-deck five-position crossfader PCM matrix passed — 1 January 2027

Expanded the real Chromium regression to sweep both Deck A and Deck B independently through all canonical positions `-1, -0.5, 0, 0.5, 1`, using a stable 1 kHz tone routed through each production deck graph. CI passed on [push run 53126100177](https://github.com/fakeguru69/DJ-Mix/actions/runs/53126100177) and [PR run 53126103728](https://github.com/fakeguru69/DJ-Mix/actions/runs/53126103728), head `c28f656abe54acfd34980b43e461b006a04f722e`.

Measured/verified:
- Both decks receive the expected equal-power coefficients at every position: A `cos(theta)`, B `sin(theta)`.
- Deck A rendered PCM max coefficient error: `0.000`; endpoint repeat ratio `1.045`.
- Deck B rendered PCM max coefficient error: `0.001`.
- Both deck tests retain programme trim at `0.5`; fader automation does not write to programme-gain AudioParams.
- Transition-neutralisation, A-to-B hard-pan handoff and aborted B-to-A restoration continue to pass.

This materially strengthens the crossfader refactor evidence. It still does not complete all audio-engine acceptance: simultaneous two-deck rendered overlap/centre summation, sample discontinuity and true-peak measurements around moving faders, FX-tail persistence while dry gain/crossfader is cut, representative-song blind listening, and ordinary smartphone CPU/latency/memory/underrun profiling remain. Do not move to detection until these gates pass.


### Both-deck, five-position rendered crossfader matrix passes — 1 January 2027

PR workflow [53126103728](https://github.com/fakeguru69/DJ-Mix/actions/runs/53126103728) passed all checks on commit `c28f656abe54acfd34980b43e461b006a04f722e`: typecheck, unit tests, production build, production Chromium crossover render and real-engine Chromium lifecycle.

The browser fixture now tests both Deck A and Deck B with an isolated 1 kHz signal and `gainTrim: 0.5`. At each of `-1,-0.5,0,0.5,1`, both dedicated GainNodes receive the expected equal-power coefficients. Rendered RMS follows the expected cosine/sine coefficient law on each deck: Deck A maximum coefficient error `0.000`; Deck B maximum error `0.001`. The test also confirms fader movement across the full range does not write to either programme trim AudioParam. The lifecycle still verifies A-to-B handoff, B-to-A abort, pause/seek/replacement cancellation, FX/loop/Chopper, and complete Web Audio node cleanup.

Scope is improved but not complete. Remaining: successful B-to-A handoff (the current reverse-direction case is abort), manual fader input semantics during an automated transition, gain continuity/click/true-peak tests, FX-tail preservation across handoff, and representative music/device/mobile profiling. Detection remains gated.


### Two-deck blend, transition lock and reverse handoff pass — 1 January 2027

PR workflow [53126591182](https://github.com/fakeguru69/DJ-Mix/actions/runs/53126591182) passed all checks on `d935a541d944ef355ea190661b6ff60bc8192aee`: typecheck, unit tests, production build, rendered crossover and full real-engine Chromium lifecycle.

Additional browser evidence:
- Deck A and Deck B each pass rendered PCM sweeps at `-1,-0.5,0,0.5,1`; maximum equal-power coefficient errors are 0.000 (A) and 0.001 (B). Both programme trims remain 0.5 and are not touched by fader movement.
- Two independent 0.5-trim signals at centre blend measured RMS 0.01765 versus expected 0.01768; measured sample peak 0.03527 (test fixture only, not a true-peak acceptance test).
- Manual fader input is now explicitly ignored while automated transition envelopes own the blend. This prevents the internal fader state from changing while both crossfader stages are intentionally neutral. Handoff/abort restores the relevant active-deck hard-pan.
- Both A-to-B and B-to-A successful handoffs now pass, as does B-to-A seek-abort restoring B hard-pan. The lifecycle still passes cancellation, pause/resume, seek, FX/loop/Chopper and disposal/source accounting.

Remaining audio-engine acceptance gates: programme gain continuity and click detection through real transitions, reconstructed true-peak/clipping with concurrent decks and FX tails, echo/reverb tail preservation through crossfader/transition/handoff, and representative music listening plus phone-class browser performance. Do not start detection until these P0/P1 audio gates are resolved and documented.


### Two-deck overlap and both transition directions verified — 1 January 2027

Latest full CI [53126586076](https://github.com/fakeguru69/DJ-Mix/actions/runs/53126586076) passed on `d935a541d944ef355ea190661b6ff60bc8192aee`: typecheck, unit/static checks, production build, production crossover render and real Chromium engine lifecycle.

New rendered checks:
- Both deck paths swept through `-1,-0.5,0,0.5,1`; A max coefficient error `0.000`, B `0.001`.
- Simultaneous two-deck centre blend with both trims at 0.5: measured RMS `0.01765`, expected `0.01768`; peak `0.03527`.
- Manual crossfader input during an automated transition is ignored while technique envelopes own the blend.
- Both A-to-B and B-to-A transitions complete once and hard-pan the correct incoming deck; B-to-A abort restores B.
- Existing transition neutralisation and source/node lifecycle checks pass.

A previous CI attempt failed only because the newly added A-handoff assertion expected B's crossfader coefficient to be 1; the correct post-handoff pair is A=1, B=0. The assertion was corrected; no production DSP was changed for this test correction.

Remaining audio-engine acceptance: explicit echo/reverb tail persistence when dry deck/crossfader is cut; fader automation click/discontinuity and true-peak measurement; representative-song blind listening; real mobile browser/device profiling for CPU, memory, latency and underruns. Detection remains blocked until these checks are complete.


### Shared-bus overlap and reverse handoff verification passed — 1 January 2027

Full CI [53126586076](https://github.com/fakeguru69/DJ-Mix/actions/runs/53126586076) passed on `d935a541d944ef355ea190661b6ff60bc8192aee`, including typecheck, unit tests, production build, production Chromium crossover and real engine lifecycle.

Additional real-engine checks now pass:
- Both deck equal-power sweeps across `-1,-0.5,0,0.5,1`: max coefficient error A=0.000, B=0.001.
- Simultaneous centre blend with both trims 0.5: RMS 0.01765 vs expected 0.01768; peak 0.03527.
- Manual crossfader changes are ignored while automated transition envelopes own the blend.
- A-to-B and B-to-A successful handoffs both hard-pan the correct active deck; B-to-A abort restores B.
- Existing source disposal and lifecycle checks still pass.

Remaining engine gates: explicit echo/reverb tail persistence under dry/crossfader cuts, fader automation discontinuity/click and true-peak measurements, blind listening on representative songs, and ordinary smartphone CPU/memory/latency/underrun profiling. Detection remains blocked.


### Reverse handoff and transition fader-lock regression pass — 1 January 2027

PR workflow [53126591182](https://github.com/fakeguru69/DJ-Mix/actions/runs/53126591182) passed all CI steps on `d935a541d944ef355ea190661b6ff60bc8192aee`. In addition to the previously recorded both-deck five-position PCM sweep and two-deck centre-sum test, the real-engine lifecycle now verifies:

- Manual `setCrossfader()` input during an automated transition is ignored before mutating stored fader state or scheduling gain writes; both dedicated stages remain unity while technique envelopes own the blend.
- Successful A-to-B handoff hard-pans B; successful B-to-A handoff hard-pans A.
- B-to-A seek-abort restores B hard-pan and does not emit a delayed handoff.
- The complete pause/seek/replacement/abort, FX/loop/Chopper and disposal/source-accounting checks still pass.

The first reverse-handoff run failed only because the test expected the wrong B-deck coefficient after switching to A; the assertion was corrected to expect A=1/B=0. No production change was required for that test correction. Latest CI confirms the corrected expectation.

Remaining audio-engine gates: programme-gain continuity and click detection across transitions, reconstructed true-peak/clipping under concurrent decks and FX, explicit echo/reverb tail persistence through fader moves/handoffs, representative music listening, and phone-class browser performance. Detection remains blocked.


### Echo and convolution-reverb tails survive dry-path cut — 1 January 2027

PR workflow [53127308124](https://github.com/fakeguru69/DJ-Mix/actions/runs/53127308124) passed all CI steps on `bb6a46811509c0acd41a64abcb505111871b0a0e`: typecheck, unit tests, production build, rendered production crossover and real-engine Chromium lifecycle.

The browser fixture injects a deterministic 1 kHz signal into Deck B's production graph, observes the dry deck tap and shared pre-master bus, and hard-cuts Deck B with the crossfader. The dry tap measured `0.0000000` while the Echo Freeze shared-bus tail measured RMS `0.014450`. After stopping new delay feedback and allowing the delay line to flush, the same test drove the production convolution-reverb send then removed the send; dry remained `0.0000000` and the reverb tail measured RMS `0.002311`. This verifies both FX tails remain audible after the deck's dry output is cut by the crossfader, in the deterministic Chromium graph.

This does not yet validate tails through every automated handoff/abort, real music, mobile browsers or long-duration stability. Remaining audio-engine gates: gain continuity/click/true-peak under concurrent decks and FX, FX tails through automated transition/handoff and abort, and representative music listening plus phone-class performance. Detection remains blocked.


### Echo and reverb tails verified through crossfader/dry cuts — 1 January 2027

Full CI [53127308124](https://github.com/fakeguru69/DJ-Mix/actions/runs/53127308124) passed on `bb6a46811509c0acd41a64abcb505111871b0a0e`, including typecheck, unit tests, build, production Chromium render and real engine lifecycle.

The real Web Audio graph test now confirms:
- Echo Freeze: after Deck B's dry output is hard-cut, dry analyser RMS = `0.0000000`; shared-bus echo tail RMS = `0.014450`.
- Convolution reverb: after the same dry/crossfader cut, dry RMS = `0.0000000`; shared-bus reverb tail RMS = `0.002311`.
- Existing post-filter echo test also survives dry-gain mute, pause and crossfader movement: tail RMS `2.62e-4` before and `2.45e-4` after.
- The two-deck centre blend, both five-position fader sweeps and both handoff directions continue to pass.

The first echo-tail attempt sampled too soon after the crossfader's 20ms exponential target and saw a small residual dry level. The fixture now waits for the automation and analyser window to settle before measuring; the production fader law was not weakened.

Remaining audio-engine acceptance: fader automation click/discontinuity and true-peak measurements; representative-song blind listening; ordinary smartphone CPU, memory, latency and underrun profiling. Detection remains gated.


### Latest verification status — 1 January 2027 (do not mark accepted)

Workflow [53127124037](https://github.com/fakeguru69/DJ-Mix/actions/runs/53127124037) on the current branch passed typecheck, unit tests, production build, browser-runner/Chromium installation and production crossover render, but the full real-engine lifecycle job FAILED. The failure report contains a large set of assertions that did not observe expected engine state (including playback start, AudioParam instrumentation, pause/seek, transition, recorder clock suspension, and handoff) and then failed the new Echo Freeze tail assertion (`dry=0.0002097`, `wet=0.014064`). These failures must be diagnosed as a group before interpreting them as multiple independent product regressions; likely test ordering/instrumentation/fixture interactions must be ruled out. Do not call the current gain-stage matrix accepted and do not claim the unavailable-track browser test passed: it was not reached successfully. Unit tests and production build pass, but browser integration remains red.

The current active branch contains the unavailable-track registry/callback/queue filtering, failure-safe handoff, extracted queue selector and unit tests. Browser confirmation is still outstanding. Next action is to inspect the failing lifecycle test setup and exact run log around the first assertion, isolate instrumentation side effects, then rerun the complete browser suite. Only after a clean baseline should we add the Echo Freeze tail assertion and run the failed-track browser scenario independently. Keep detection phase gated.


### Rapid fader click and inter-sample peak regression passed — 1 January 2027

Full CI [53127620952](https://github.com/fakeguru69/DJ-Mix/actions/runs/53127620952) passed on `e74f1b4fa9191b7163a3fa07c63cf0eef4c11451`, including the complete real-engine Chromium lifecycle.

The new rapid-fader test uses a stable 1 kHz deck signal at 0.5 programme gain and moves the crossfader through nine positions at 20ms intervals. Measured:
- Stationary baseline max sample delta: `0.00356`.
- Rapid sweep max sample delta: `0.00356` (no increase in this deterministic fixture).
- Sample peak: `0.02499`.
- 4x cubic-interpolated inter-sample peak estimate: `0.02499`.

This is a bounded click/discontinuity regression and an interpolated peak estimate, not a standards-compliant BS.1770 true-peak measurement. The engine also continues to pass two-deck centre blend, both-deck five-position fader law, both transition directions, and echo/reverb tail preservation under dry/crossfader cuts.

Remaining before full audio-engine acceptance: full-band/representative-song listening and calibrated true-peak/oversampled analysis; smartphone/browser profiling for CPU, memory, output latency, and underruns on actual target devices. Do not advance to detection until those are completed.


### Claude audit follow-up — historical pending checkpoint, superseded by verified results below — 1 January 2027

The earlier red run [53127124037](https://github.com/fakeguru69/DJ-Mix/actions/runs/53127124037) was superseded by later clean verification; it must not be treated as the latest status. Full CI [53127624975](https://github.com/fakeguru69/DJ-Mix/actions/runs/53127624975) passed on implementation commit `e74f1b4fa9191b7163a3fa07c63cf0eef4c11451`, including the real Chromium engine lifecycle. Its evidence includes: both-deck five-position equal-power fader tests; transition/handoff in both directions; echo and convolution-reverb tails after dry/crossfader cuts; rapid-fader discontinuity bound; failed local track reported once and not retried; and no false handoff after failed decode. The 4x interpolated peak is an estimate, not standards-compliant true peak.

At this historical checkpoint, three remaining Claude comments were still being closed with targeted regressions; the later verified section below supersedes these pending statuses:

- **Mix Now while paused:** the App handler already resumes the selected active track before calling `mixNowWith`; a new real-engine browser scenario now exercises that exact resume-then-mix sequence. This is pending CI; do not mark verified until the browser assertion passes.
- **Manual brake position drift:** source audit confirmed a real model mismatch: the vinyl-brake pad changed the source playbackRate with exponential ramps while `getDeckPosition()` continued to integrate at constant 1x. The pad now uses matching piecewise-linear Web Audio ramps and a piecewise-linear playhead integration curve. A rendered-browser timing assertion checks expected media-time advancement. Implementation commit `a80292e139ace1f2c89eb0dc2161b17648e043a4`; browser verification pending.
- **Loop state on incoming deck:** `startDeckPlayback(..., loop=false)` already resets the reused deck's loop flag. A targeted browser assertion now seeds stale loop state on the inactive deck and verifies it is cleared when Mix Now installs the incoming track. Verification pending.

Test additions and integration wiring were in commit `d2de4e954f7314eeada05e008fe6a3a74ad4ecda`. This pending status was superseded by the later full CI pass and six-finding disposition documented in “Claude audit follow-up — browser fixes verified on desktop and mobile-emulated profile” below. Retain this paragraph as historical chronology only, not current status.

Audio-engine acceptance is still gated by representative-song blind listening, calibrated true-peak/oversampled measurement, and actual phone-class browser profiling (CPU, memory, latency and underruns). Detection and DJ-technique phases must not start before these gates are completed.


### 4x mobile-emulated CPU stress run passed — 1 January 2027

Full CI [53128402769](https://github.com/fakeguru69/DJ-Mix/actions/runs/53128402769) passed on `82f10d9fb0c3ab1bd81ec5050ff06d052b74ea2c`, including typecheck, unit tests, production build, Chromium crossover, desktop engine lifecycle, and the mobile-emulated lifecycle run.

Mobile-emulated profile: viewport 390×844, device scale factor 3, CDP CPU throttling 4×. The full public-API lifecycle suite completed, including trim/fader PCM sweeps, two-deck blend, both transition directions, Echo Freeze and reverb tails, rapid fader movement, repeated seeks, FX/loop stress and disposal.

Browser-reported AudioContext metadata in both desktop and mobile-emulated runs:
- Sample rate: `44,100 Hz`
- `baseLatency`: `0.0100 s`
- `outputLatency`: `0.0320 s`

The desktop lifecycle took about 39.5s; mobile-emulated 4× run took about 55.2s. The initial mobile attempt used a 12s wall-clock transition deadline and timed out before the throttled AudioContext reached the scheduled finish. The stress profile now uses a 60s transition deadline and 300s runner timeout; production transition scheduling is unchanged.

**Interpretation limit:** CDP CPU throttling and mobile viewport emulation are not a physical phone, do not guarantee mobile audio-thread behaviour, and browser-reported latency metadata is not measured end-to-end output latency. Still required: real iOS/Android device testing for CPU, memory, output latency and underruns; calibrated true-peak measurement; representative-song listening. Detection remains gated.


### Claude audit follow-up — browser fixes verified on desktop and mobile-emulated profile — 1 January 2027

Full CI [53128402769](https://github.com/fakeguru69/DJ-Mix/actions/runs/53128402769) passed on branch head `82f10d9fb0c3ab1bd81ec5050ff06d052b74ea2c`. This run passed typecheck, unit tests, production build, production crossover render, the full real-engine Chromium lifecycle, and the same lifecycle under a mobile-emulated 390×844 viewport at 3× device scale with 4× CPU throttling. The browser checks are synthetic/deterministic; 4× CPU throttling is not a substitute for profiling a physical phone.

Claude's six reported issues now have the following status:

1. **Premature fade/volume dip before transition:** current transition setup explicitly anchors the outgoing deck's starting level before technique automation; sweep and loop-tighten scheduling were source-reviewed. The earlier correction is retained. A dedicated technique-by-technique rendered gain-envelope matrix is still desirable before overall engine acceptance.
2. **Incorrect global playing state if outgoing source ends during a transition:** current source-end handler does not clear deck playing state while a transition owns the handoff; both-direction handoff and cancellation lifecycle tests pass. A dedicated forced-natural-end-during-overlap case remains a useful additional regression.
3. **Unreadable tracks retried indefinitely:** verified in real Chromium. An unreadable local track returns unavailable, is reported exactly once, is not retried, and does not replace the active song or emit a false handoff. Queue selector unit tests also pass for unavailable and exhausted queues.
4. **Mix Now while paused:** verified in desktop and 4× mobile-emulated Chromium. The selected track resumes, then Mix Now schedules a real transition.
5. **Manual brake position drift:** fixed by modelling the same piecewise-linear playback-rate curve in the engine playhead as in the source AudioParam. Browser measurements after the brake: media position advanced 0.672s (desktop) and 0.664s (4× CPU) against approximately 0.69s expected.
6. **Loop state leaking to incoming track:** verified in desktop and 4× mobile-emulated Chromium. The test seeds stale loop state on the inactive deck and confirms it is cleared when the incoming source is installed.

Additional existing checks remain green: both-deck five-position equal-power fader sweeps, centre blend with non-unity trims, A→B and B→A handoffs, pause/seek/abort/replacement/disposal, Echo Freeze and convolution-reverb tails after dry/crossfader cuts, rapid-fader discontinuity fixture, and exact started/disconnected source accounting.

**Status:** all six Claude findings are either corrected and browser-verified or source-corrected with existing broad lifecycle coverage; the forced natural-end-during-overlap and full technique fade-envelope matrix should still be added for stronger direct regression evidence. Do not call Stage 1 accepted yet. Remaining gates: standards-based oversampled true-peak/clipping analysis; blind listening on representative full-length music; and CPU, memory, output latency and underrun profiling on actual target phones. Detection and DJ-technique phases remain blocked.


### Claude audit regression correction — 1 January 2027

Clarification to the earlier audit summary: the latest browser fixture does include a forced outgoing AudioBufferSourceNode end during an active transition. It verifies that engine-level `isPlaying` and `isTransitioning` remain true. This closes the previously listed missing forced-source-end regression; a separate natural end at the exact media boundary remains a useful edge case. The same passing run [53128402769](https://github.com/fakeguru69/DJ-Mix/actions/runs/53128402769) also verifies the outgoing programme gain is anchored at its matched 0.5 value at Phrase Cut transition start, Mix Now after pause, manual-brake playhead integration, unreadable-track no-retry behaviour, and incoming loop-state reset.

Do not overstate coverage: the fade-anchor check is currently Phrase Cut, not a full technique-by-technique rendered envelope matrix. Real phone profiling, standards-based true-peak/clipping measurement and representative full-track listening remain open; Stage 1 is not accepted and later phases remain gated.


### Claude six-finding regression suite — full desktop and 4× mobile-emulated CI passed — 1 January 2027

Full CI [53129246761](https://github.com/fakeguru69/DJ-Mix/actions/runs/53129246761) passed on `351972e92de3302b78bdf2830233a1ba58834359`. All steps passed: typecheck, unit tests, production build, production crossover render, full real-engine Chromium lifecycle, and the same lifecycle at mobile-emulated 390×844 @3× with 4× CPU throttling.

All six Claude audit findings now have explicit passing regression evidence in both desktop and mobile-emulated Chromium:

1. **Premature fade before transition:** outgoing programme gain is explicitly anchored at its matched level (0.5 in the fixture) at transition start. The direct test is Phrase Cut; a complete per-technique fade-envelope matrix remains a wider quality gate.
2. **Outgoing source ends during overlap:** the test forces the outgoing AudioBufferSourceNode to end during an active transition, confirms global `isPlaying` and transition ownership remain active, and verifies the incoming deck completes handoff.
3. **Unreadable track retry/handoff:** an unreadable local track is returned as unavailable, reported once, not retried, and does not replace the active song or emit a false handoff.
4. **Mix Now while paused:** the selected track resumes and Mix Now schedules a real transition.
5. **Manual brake position drift:** the engine playhead now integrates the same piecewise-linear playback-rate curve as the source AudioParam. Measured media advancement after the brake: desktop 0.672s and 4× CPU 0.664s, against approximately 0.69s expected.
6. **Loop state on incoming deck:** stale loop state on the inactive deck is cleared when the incoming source is installed; both deck flag and AudioBufferSource loop property are checked.

Other existing passing checks include both-deck five-position equal-power fader sweeps, non-unity programme trims, centre overlap, both handoff directions and abort, echo/reverb tails after dry/crossfader cuts, rapid-fader discontinuity, pause/seek/replacement/disposal, and exact AudioBufferSource/auxiliary-source cleanup.

The 4× run is browser CPU emulation, not a physical-phone benchmark. The six Claude defects are now fixed/covered and this is ready for Claude's independent second audit. **Do not mark Stage 1 accepted or start detection yet:** remaining engineering gates are representative full-track blind listening, calibrated standards-based true-peak/clipping validation, and actual target-phone profiling for CPU, memory, output latency and underruns. PR #5 remains draft/unmerged; `main` untouched.


### Claude audit: forced outgoing-source end during overlap — desktop and 4× mobile-emulated verification passed — 1 January 2027

Full CI [53129246761](https://github.com/fakeguru69/DJ-Mix/actions/runs/53129246761) passed on `351972e92de3302b78bdf2830233a1ba58834359`: typecheck, unit tests, production build, rendered production crossover, desktop real-engine lifecycle, and mobile-emulated lifecycle (390×844, 3× device scale, 4× CDP CPU throttle).

The additional adversarial regression starts a real Phrase Cut transition, explicitly ends the outgoing `AudioBufferSourceNode` shortly after overlap begins, and verifies the player remains globally `isPlaying` and `isTransitioning`, the incoming deck still completes the handoff exactly once, and later pause-abort/replacement tests do not emit stale handoffs. It passed on desktop and 4× mobile emulation. This closes the missing forced-source-end-during-overlap regression; it does not simulate every exact natural media-boundary or OS audio interruption.

The same run revalidated Claude's other actionable comments: Mix Now after pause starts a real transition; vinyl-brake media position advanced 0.672s desktop / 0.664s under 4× CPU against approximately 0.69s expected; unreadable local tracks report once and are not retried; incoming deck state and its new AudioBufferSource loop flag are cleared.

The synthetic dual-deck + delay/reverb stress render reports sample peak and reconstructed true peak below `-0.92 dBFS` at 48 kHz and 192 kHz. Treat this as a bounded synthetic regression, not complete BS.1770 programme loudness/true-peak certification.

**Stage 1 remains open.** Still required: representative full-track blind listening, actual iOS/Android profiling (CPU, memory, end-to-end latency and underruns), and calibrated standards-based loudness/true-peak review. Detection and DJ-technique phases remain blocked.



### Continuation checkpoint — 1 January 2027 (Claude fixes and lifecycle-test hardening)

- Claude's six findings are now represented by direct browser regressions and recorded in the preceding section. The latest full pass is CI [53129246761](https://github.com/fakeguru69/DJ-Mix/actions/runs/53129246761), commit `351972e92de3302b78bdf2830233a1ba58834359`: typecheck, unit tests, production build, production crossover render, desktop real-engine lifecycle, and 4× CPU-throttled mobile-emulated lifecycle all passed.
- Additional test hardening commit `fde4bd1316900fcd60d7eabe7fbf672beabd07cc` replaces fixed global handoff-count expectations in pause-abort and replacement-race cases with scenario-local baselines. This avoids coupling later assertions to how many valid handoffs earlier tests have completed. It changes test assertions only; production DSP is unchanged.
- The subsequent PR-head documentation update is `132f0be4880f04794612e9b1a84efb3b4f45e109`. Its CI run [53129604855](https://github.com/fakeguru69/DJ-Mix/actions/runs/53129604855) was queued/pending at the time of this checkpoint; do not claim the relative-baseline test-only commit has passed until a run at or after that code is green.
- **Next implementation gate (still Stage 1):** add a rendered technique-envelope matrix for the implemented transition techniques. At minimum record outgoing/incoming programme gain, bass and mid-EQ automation at transition start, bass handoff, phrase midpoint and end; assert no unintended pre-transition dip, no simultaneous full-bass overlap at swap, monotonic intended fades, and clean abort/handoff. Keep each technique's intended envelope distinct; do not impose one generic curve on techniques that intentionally cut, scratch, loop or echo.
- Then complete calibrated oversampled true-peak/clipping validation (do not relabel the existing 4× cubic estimate as BS.1770 true peak), blind listening on representative full-length tracks, and physical iOS/Android profiling for CPU, memory, end-to-end output latency and underruns.
- Stage 1 remains **not accepted**. Detection remains gated; DJ-technique phase remains gated behind Detection. PR #5 remains draft/unmerged and `main` untouched.



### Technique-envelope matrix specified — implementation still outstanding

Added [`docs/TECHNIQUE_ENVELOPE_ACCEPTANCE_MATRIX.md`](./TECHNIQUE_ENVELOPE_ACCEPTANCE_MATRIX.md), enumerating all 24 declared transition techniques and defining synchronized AudioParam + rendered-PCM captures, musical checkpoints, abort/replacement checks, and technique-specific acceptance assertions. It deliberately marks Phrase Cut as partial only and does not imply the other techniques have passed direct envelope measurement. This is a test specification, not a test result or product-code change. Next implementation should add the real-engine rendered matrix incrementally, beginning with fade, bass/EQ and cut families, then loop/scratch/brake/FX families.


### Continuation — scenario-local lifecycle assertions and technique-envelope test plan (1 Jan 2027)

- Test-only commit `fde4bd1316900fcd60d7eabe7fbf672beabd07cc` replaces fixed handoff totals in pause-abort and replacement-race assertions with local baselines. This makes the assertions independent of earlier valid handoffs in the same browser run; production engine/DSP is unchanged.
- The prior full suite [53129246761](https://github.com/fakeguru69/DJ-Mix/actions/runs/53129246761) passed for the six Claude findings and forced outgoing-source end during overlap. The scenario-local-baseline change is newer and must receive a fresh full desktop + 4× CPU-emulated CI pass before it is counted as verified. A documentation-only CI run is not sufficient evidence for that code/test change.
- Claude audit disposition: all six findings have code corrections and/or direct browser regressions. Keep the independent second audit open until Claude reviews the current exact PR head; do not interpret our own passing suite as independent sign-off.
- Next implementation slice remains Stage 1: instrument the real production AudioParams and rendered PCM for each distinct transition family, rather than asserting one generic envelope. Cover at least `phrase_fade`/`harmonic_fade`/`filter_blend`/`long_eq_blend` (blend family), `bass_swap`/`drop_swap`/`breakdown_swap` (bass/phrase handoff), `phrase_cut`/`fakeout_drop`/`scratch_cut` (cut family), `loop_bridge`/`loop_build`/`loop_tighten`/`loop_roll` (loop family), and `echo_out`/`space_drop`/`dub_brake`/`vinyl_brake`/`backspin`/`slip_roll`/`spiral_riser`/`drop_tease`/`double_drop` (effect/gesture family). Test representative technique variants with deterministic buffers and fixed plan inputs.
- At each scheduled start, midpoint/swap, end and abort, record outgoing/incoming programme gain, independent crossfader gain, bass/mid/vocal gain, low-cut offset, filter-sweep branch gains, delay send and source lifecycle. Assert no pre-start change, intended monotonic fades, no accidental full-bass double-hit at bass swap, no stale automation after abort, correct final deck ownership, and no FX-tail truncation. For techniques whose intent is a deliberate cut, scratch or effect gesture, assert that technique-specific shape—not a generic fade.
- Render the captured graph to PCM and retain the raw fixture plus measurements. AudioParam call logs alone are diagnostic, not audible-output proof. Include both transition directions, non-unity trims, normal and constrained overlap duration, pause/seek/replacement aborts, and mobile-emulated browser execution.
- After that matrix: implement a documented oversampled true-peak method with test vectors and calibrated reference comparisons; then blind-listen representative full-length commercial-pop and dance tracks; then profile physical iOS/Android devices. Browser emulation does not satisfy the device gate. Detection and DJ-technique phases remain blocked.


## Continuation checkpoint — Claude audit fixes, CI status and next implementation (1 January 2027)

### Claude's six findings

The six findings from Claude's first audit remain the immediate regression checklist. Current code/test coverage recorded in this branch:

1. **Premature transition fade:** direct AudioParam instrumentation verifies Phrase Cut anchors the outgoing programme gain at the matched level at transition start. This is not yet proof for every technique.
2. **Outgoing source ends during overlap:** browser test forcibly ends the outgoing source during a live Phrase Cut and checks transition ownership/global playback plus incoming handoff.
3. **Unreadable local track:** reports once, is not retried, and does not replace the active track or emit a false handoff.
4. **Mix Now after pause:** selected track resumes and a real transition is scheduled.
5. **Manual brake playhead drift:** playhead integrates the same piecewise-linear playback-rate curve as the source; measured advance 0.672s desktop / 0.664s under 4× CPU emulation versus ~0.69s expected.
6. **Stale incoming loop:** inactive deck loop state and the newly installed AudioBufferSource loop flag are cleared.

The six items have regression coverage; this is not an independent Claude sign-off. Request Claude's second review against the exact current PR head before calling the audit independently closed.

### Test hardening and CI truth

- Test-only commit `fde4bd1316900fcd60d7eabe7fbf672beabd07cc` changed pause-abort and replacement-race handoff assertions to use scenario-local baseline counts rather than hard-coded cumulative totals.
- The CI attempts associated with the subsequent rapidly updated heads were reported as **cancelled**, not passed. The earlier full pass [53129246761](https://github.com/fakeguru69/DJ-Mix/actions/runs/53129246761) predates this test-only hardening. Therefore the new baseline assertions are **not yet CI-verified**; do not represent the latest test tree as green until a non-cancelled full run completes.
- Recent Vercel deployment comments report the free daily deployment limit. This is a preview-deployment quota issue, separate from GitHub Actions test status.

### Next execution order — Stage 1 only

1. Trigger and complete full CI on the exact current code/test head; first resolve any failure, and avoid a subsequent commit cancelling the run.
2. Implement the real-engine rendered technique-envelope matrix in `docs/TECHNIQUE_ENVELOPE_ACCEPTANCE_MATRIX.md`, incrementally by family. The 24-technique register remains a specification: Phrase Cut has a partial gain-anchor assertion; the other techniques are not directly measured by a complete envelope matrix. Capture actual AudioParams and rendered PCM at pre-start, start, first audible incoming sample, bass swap, midpoint, outgoing end, handoff and abort. Preserve per-technique intent; do not force unlike techniques into one generic fade assertion.
3. Validate the synthetic true-peak claim with a documented oversampling method, calibrated reference vectors and clipping/inter-sample tests. Do not label the existing cubic estimate or bounded synthetic 192 kHz result as full BS.1770 certification.
4. Blind-listen representative full-length tracks (including commercial pop with short/no intros and dance tracks), with a repeatable reference protocol and logged defects.
5. Run the documented physical iOS/Android device matrix for CPU, memory, end-to-end output latency, underruns, background/audio-focus interruptions and sustained playback. Browser CPU throttling is not a substitute.

**Gate:** Stage 1 is not accepted. Detection is not started; DJ-technique work remains gated behind Detection. PR #5 stays draft/unmerged and `main` untouched.


## CI poll — latest test hardening head (1 January 2027)

- Latest code/test head: `529d41b919069cd6f7521dbb317b6c3d1725a33c`.
- Added two explicit preconditions to the real-engine lifecycle test: pause-abort and track-replacement scenarios must have emitted no handoff before the cancellation/replacement action. The existing post-action checks still compare against scenario-local handoff baselines, including the delayed-callback window.
- Push CI [53130000501](https://github.com/fakeguru69/DJ-Mix/actions/runs/53130000501) and PR CI [53130003858](https://github.com/fakeguru69/DJ-Mix/actions/runs/53130003858) have both passed typecheck, unit tests, production build and production Chromium crossover rendering. At the latest poll, both remain in progress in the real-engine desktop lifecycle step; 4× mobile-emulated lifecycle has not started. **No full-CI pass is claimed yet.**
- The source now contains both scenario-local baseline checks and the new no-early-handoff assertions; source verification confirms they are present at the current branch head.
- At the time of this earlier CI poll, the technique matrix was specification-only apart from the Phrase Cut gain-anchor assertion. This status was superseded by the six-technique schedule-level test slice recorded below; do not treat that slice as rendered PCM acceptance.
- Next: wait for the desktop and 4× mobile lifecycle jobs to finish. If either fails, inspect its failure before editing; rerun after a minimal correction. Then start the first real-engine envelope slice with blend/fade and bass-swap families, keeping per-technique expected shape and PCM evidence distinct.
- Stage 1 remains open; true-peak calibration, representative full-track listening and physical iOS/Android profiling remain required. Detection and DJ-technique phases stay gated. PR #5 remains draft/unmerged; `main` untouched.


## Latest Stage 1 continuation — first six technique-envelope schedule tests passed (1 January 2027)

- Current implementation/test commit at this checkpoint: `f9cc31324cbc551faf9069d08fbd406942135300`.
- Full GitHub Actions CI [53131567002](https://github.com/fakeguru69/DJ-Mix/actions/runs/53131567002) passed: TypeScript, unit tests, production build, Chromium crossover render, real `DjAudioEngine` desktop lifecycle, and the same lifecycle in 390×844 @3× mobile emulation with 4× CPU throttling.
- Added production AudioParam instrumentation for GainNode and BiquadFilter gain controls, covering set, target, linear-ramp and exponential-ramp scheduling.
- Six technique families now have schedule-level checks through the real `executeTransition()` API: Phrase Fade, Bass Swap, Filter Blend, Long EQ Blend, Breakdown Swap and Harmonic Fade. Each checks the outgoing programme-gain anchor at transition start, required outgoing/incoming programme/bass/mid ramps, no pre-start handoff, and abort without stale handoff.
- Two test-harness issues were corrected without changing production DSP: (1) abort updates internal transition ownership without emitting a fresh public snapshot, so the assertion now checks engine ownership directly; (2) the six aborted probes advanced the track playhead and invalidated the subsequent clock-suspension fixture's original time horizon, so that fixture now restarts its track. Its handoff assertion now uses a scenario-local before-plus-one count. The final full CI pass includes these corrections.
- This is **not** full technique-envelope acceptance. These six are schedule-level only; per-technique rendered PCM, first-audible timing, filter-frequency trajectories and bass spectral handoff remain open. The remaining 18 techniques do not yet have direct schedule-matrix coverage.
- Updated `docs/TECHNIQUE_ENVELOPE_ACCEPTANCE_MATRIX.md` with the six schedule-level statuses and explicit limitations.

### Next work, still Stage 1 only

1. Extend the matrix to all 24 `TransitionTechnique` values with technique-specific expected control trajectories; do not mark schedule coverage as audible acceptance.
2. Add rendered PCM capture for the six current cases (both deck directions, non-unity trims, 44.1/48 kHz); measure programme RMS trajectory, bass-band energy handoff, discontinuity, peak and abort tails.
3. Add the hard-cut/loop/scratch/brake/echo/FX families, including source lifecycle, loop state, release and wet-tail contract.
4. Implement a documented, calibrated oversampled true-peak/clipping metric with reference vectors; current cubic interpolation estimate is not standards-compliant true peak.
5. Blind-listen representative full-length commercial-pop and dance tracks; then run physical iOS/Android CPU, memory, output latency and underrun tests.

**Gate unchanged:** Stage 1 remains open. Detection and DJ-technique phases remain blocked. PR #5 stays draft/unmerged; `main` untouched. Claude's six first-audit findings have regression coverage, but independent Claude second-audit sign-off is still outstanding.


## Technique-envelope test slice 1 — six transition families — 1 January 2027

Added a real-production-engine AudioParam instrumentation matrix in `scripts/verification/audio-engine-browser-entry.ts` for `phrase_fade`, `bass_swap`, `filter_blend`, `long_eq_blend`, `breakdown_swap` and `harmonic_fade`.

The browser fixture records set-value, target, linear-ramp and exponential-ramp calls on actual GainNode and BiquadFilterNode AudioParams. For each plan it verifies production `executeTransition()` scheduling, matched outgoing programme-gain anchor at transition start, expected gain/bass/mid ramp presence, no early handoff, and internal transition ownership cleared on abort without a handoff.

**Verification:** full CI [53131571830](https://github.com/fakeguru69/DJ-Mix/actions/runs/53131571830) passed on current head `f9cc31324cbc551faf9069d08fbd406942135300`: typecheck, unit tests, production build, production Chromium crossover render, full real-engine desktop lifecycle, and full lifecycle at 4× CPU mobile emulation.

**Scope limitation:** schedule-level AudioParam regression only, not rendered PCM envelope acceptance. It does not yet capture/compare the full audible gain/EQ/filter trajectory at musical milestones or prove sound quality. The remaining techniques still need direct evidence. Next: add synchronized PCM/event-trace measurements for these six families, then extend by technique family while preserving technique-specific expectations.

The first run exposed a stale-snapshot test assertion after abort. The corrected test checks internal transition ownership instead of the last emitted UI snapshot; the corrected desktop and 4× mobile-emulated suite now pass.

Stage 1 remains open: standards-based oversampled true-peak/clipping validation, full-track blind listening and physical iOS/Android profiling are outstanding. Claude's six original findings remain covered by regressions; independent second audit from Claude is still requested. Detection and DJ-technique phases remain gated. PR #5 remains draft/unmerged; `main` untouched.


## Technique inventory drift guard — 1 January 2027

- Added an explicit compile-time typed inventory of the 24 `TransitionTechnique` union members to the real-engine browser lifecycle test, with a uniqueness/count assertion. This catches accidental omissions or duplicate entries in the test's declared technique inventory when the type changes.
- This is an inventory consistency check only. It does not execute all 24 techniques; direct schedule-level AudioParam coverage remains at six (Phrase Fade, Bass Swap, Filter Blend, Long EQ Blend, Breakdown Swap and Harmonic Fade), with Phrase Cut's existing partial gain-anchor check separately documented. All 24 still require technique-specific expected envelopes and rendered PCM evidence before acceptance.
- Claude's six first-audit findings remain addressed by dedicated source fixes/regressions (brake playhead integration; transition gain anchoring; outgoing source-end overlap ownership; unavailable-track handling; Mix Now after pause; stale incoming loop reset). The independent second adversarial audit is still not recorded in GitHub and must not be represented as completed.
- Next: extend schedule tests across remaining technique families, then capture rendered PCM for the first six; follow with calibrated true-peak validation, full-track listening and physical iOS/Android profiling. Stage 2 Detection remains gated.


## Phrase Cut envelope regression extension — 1 January 2027

- Test commit `3af54d616683d87793c729443872937c2e6b23ed` adds a dedicated `phrase_cut` schedule assertion through the real `DjAudioEngine.executeTransition()` API.
- It checks the outgoing programme gain is anchored at the matched level, schedules the outgoing cut ramp, and schedules the incoming programme gain at the exact cut/hit time. The scenario then aborts before handoff and checks transition ownership clears without a stale callback.
- Full CI [53132614694](https://github.com/fakeguru69/DJ-Mix/actions/runs/53132614694) passed on code/test commit `e85e42fd2ea66485a27f7a47ce9ce1a4f3f0322c`: typecheck, unit tests, production build, Chromium crossover, real-engine desktop lifecycle and 4× CPU mobile-emulated lifecycle.
- The initial test expectation was corrected after checking source: incoming Phrase Cut gain uses a linear ramp ending at the scheduled cut, not an immediate set-value. The passing test now checks the actual production ramp method and endpoint.
- Direct schedule-level coverage is now seven techniques (Phrase Cut plus the six earlier families). This remains schedule-level evidence only: rendered PCM envelope, spectral bass handoff, first-audible sample and listening remain open.

Claude audit disposition remains unchanged: all six original findings have targeted regression/source coverage; independent second Claude review is not yet recorded. No Detection phase work starts until Stage 1 gates close.


## Claude adversarial audit follow-up — 1 January 2027

Source report: audit/AUDIT.md on branch claude/audit-audio-engine. Claude compared the ChatGPT snapshot, the then-current repair snapshot and the live main snapshot using shared test kit ac891062 in Chromium 159. Treat the reported results as findings against those exact SHAs, not as a fresh certification of today's repair head.

### Highest-priority findings

- **Old-song level dip before a scheduled transition:** the repair branch now anchors the outgoing programme gain at the transition start and has separate programme/transition and crossfader gain stages. The real-engine browser fixture asserts the matched outgoing gain anchor. Still required: repeat Claude's isolated-old-deck, three-second-lookahead measurement across every transition family and render PCM, not just AudioParam schedules.
- **Global playing state cleared when the outgoing source ends during a mix:** the source-end callback now avoids changing global playback state while a transition owns the handoff. The browser fixture forces the outgoing source to end during a transition and asserts that playback and transition state remain active.
- **Unreadable next track retried repeatedly:** the engine records unavailable track IDs, calls onTrackUnavailable, and the application excludes failed IDs from subsequent automatic selection. This is the intended skip path; add/retain a current-head repeated-failure regression proving bounded load attempts and successful selection of the following readable track.

### Additional Claude findings addressed in this continuation

- **Pause during first-track loading:** pause() now clears initializing and loadingLabel; generation invalidation prevents the late decode from starting playback. A real-engine browser regression was added.
- **Wake lock after returning to the foreground:** the engine now listens for visibilitychange and reacquires a screen wake lock when playback remains active; it also clears a released lock reference and retries. Physical iOS/Android verification remains outstanding.
- **Transition setup exception leaves the UI stuck mixing:** public executeTransition() now wraps the internal setup path, aborts/cleans transition ownership on exceptions and reports a recoverable message. A forced-exception browser regression was added.
- **Manual loop starts off-beat:** loop start is quantized to the locally fitted beat when reliable, otherwise to the track's analysed grid. A browser regression checks the selected loop start against the beat grid.
- **Mix Now while paused can strand preparation:** the engine now rejects the request before entering preparation while paused. The browser regression asserts that no preparation/transition lock is left behind; the app's resume-then-Mix-Now path remains separately tested.

### Repair-branch-only awkward cases

The existing real-engine browser fixture also covers the manual-brake playhead against slowed source time, Mix Now after resuming, and clearing stale loop state on the incoming deck. Keep these tests in the shared CI path; they are not grounds to skip physical-device or real-song tests.

### Current verification state

- Code commit: e5236f11d76e42c854d716741cac930de79bca00 (transport/lifecycle fixes); follow-up type correction: fafb956c3ee0fde5d95077e40f58e82c4153480b; browser regression commit: 9c4d2c1a4f6dff9cf781db9757fc4d5708e81182.
- GitHub Actions run [53133616587](https://github.com/fakeguru69/DJ-Mix/actions/runs/53133616587) is in progress for the browser-regression commit. Do not claim it passed until all jobs finish.
- Vercel reports its free daily deployment limit; this is separate from GitHub Actions CI.
- Claude's independent second audit has not yet been recorded. Stage 1 remains active; Detection and DJ-technique work remain gated. Keep PR #5 draft/unmerged and main untouched.


## Claude-fix CI correction — 1 January 2027

- The first CI run for browser-regression commit 9c4d2c1a4f6dff9cf781db9757fc4d5708e81182 passed TypeScript but failed the unit-test stage because a source assertion still expected the old manual-loop call resolveLoopWindow(pos, ...). The production change intentionally passes the beat-quantized loopStart.
- Updated scripts/check-crossover-response.mjs to assert the loopStart path, local beat fitting, and analysed-grid fallback. Test correction commit: f9280a0b20eeefcfb80b6110771cee2979f9d9f0.
- Fresh push CI [53133798877](https://github.com/fakeguru69/DJ-Mix/actions/runs/53133798877) is in progress; PR CI [53133803821](https://github.com/fakeguru69/DJ-Mix/actions/runs/53133803821) is queued. No pass is claimed yet.
- Typecheck passed on the first run; unit tests failed only at the stale loop source assertion. Production build and browser lifecycle steps were skipped by the workflow after that failure.


## Continuation checkpoint — 1 January 2027

See `docs/STAGE1_CHECKPOINT_2027-01-01_1815.md` for the current Claude audit reconciliation and Stage 1 execution sequence. Current browser-fixture inspection confirms targeted regressions for unreadable tracks, pause-during-load, setup exceptions, beat-aligned loops, Mix Now while paused, manual brake playhead, stale incoming loop state and natural outgoing-source end during overlap. Wake-lock stale-completion is tested; full visibility-cycle and physical-device verification remain open. Seven of 24 transition techniques have schedule-level assertions only. Stage 1 remains open; Detection and DJ technique remain gated; PR #5 stays draft/unmerged.


## Claude finding 5 — foreground wake-lock regression added

Added a real browser-fixture visibility lifecycle test in `scripts/verification/audio-engine-browser-entry.ts`: playback starts while hidden, the browser releases the screen lock while hidden, then a `visibilitychange` event on return to visible must trigger a second wake-lock request. Implementation/test commit `d36d22976161d396b2c282ea1b0b88f9d55e67d9`; progress checkpoint `0c407aef8d4113685e1707ff46a10048396bb909`. This is a new regression assertion, not yet a passing CI claim; await the workflow for the updated head. Earlier run 53133914018 had typecheck, unit tests, production build and Chromium crossover render pass, with real-engine lifecycle still running at last inspection. Stage 1 remains open; do not advance to Detection or DJ technique.



## Continuation update — 1 January 2027 (Claude audit and Stage 1)

### Confirmed latest state

- The six original Claude findings have direct regression coverage. Full CI [53129246761](https://github.com/fakeguru69/DJ-Mix/actions/runs/53129246761) passed on code/test commit `351972e92de3302b78bdf2830233a1ba58834359`, including TypeScript, unit tests, production build, Chromium crossover rendering, real-engine lifecycle and 4× CPU mobile-emulated lifecycle.
- The six findings cover: outgoing gain anchor before transition; outgoing source ending during overlap; unreadable-track bounded retry/skip; Mix Now after pause; manual-brake playhead integration; and stale loop state on incoming deck.
- A further foreground-return wake-lock test was added in commit `d36d22976161d396b2c282ea1b0b88f9d55e67d9`. It simulates playback hidden, wake-lock release while hidden, return to visible, and reacquisition on `visibilitychange`. Its direct push/PR runs [53134119713](https://github.com/fakeguru69/DJ-Mix/actions/runs/53134119713) and [53134124186](https://github.com/fakeguru69/DJ-Mix/actions/runs/53134124186) were cancelled. Do not describe this new visibility-cycle test as CI-passed until a non-cancelled run completes.
- The current technique envelope schedule matrix has seven directly tested techniques: Phrase Cut, Phrase Fade, Bass Swap, Filter Blend, Long EQ Blend, Breakdown Swap and Harmonic Fade. The other 17 techniques remain without their own direct envelope-matrix test. The 24-item inventory assertion is only a drift guard, not coverage.
- The gain-stage split has separate programme/trim and crossfader GainNodes. Existing browser tests cover fader law, non-unity trim and independence; complete per-technique rendered PCM envelopes and a shared production-graph PCM capture remain open.
- The current PR API snapshot reports PR #5 at an older documentation head; the working branch contains subsequent commits. Treat branch file contents and commit-specific CI as authoritative; do not assume the stale PR metadata proves the current branch head or its checks.

### Work performed in this continuation

- Reconciled the six Claude findings against the current repair branch and recorded the distinction between the full six-finding CI pass and the later cancelled foreground-return test run.
- Confirmed the 7/24 schedule-level technique coverage from the actual browser fixture and the acceptance matrix; no schedule-only result is promoted to rendered-audio acceptance.
- Kept the original implementation order: Stage 1 audio engine first; Stage 2 detection and Stage 3 DJ technique remain blocked.

### Next execution sequence

1. Re-run CI on the current repair-branch head so the foreground-return wake-lock test is included in a completed run; fix any failure and repeat until green.
2. Extend direct schedule-level tests from 7/24 to 24/24, using technique-specific expected control events, timing, abort and handoff assertions. Do not count the inventory list as coverage.
3. Add rendered PCM capture for the first seven techniques at both deck directions, unity/non-unity trim and 44.1/48 kHz; measure programme RMS, bass-band handoff, first audible incoming sample, peak/true-peak estimate, discontinuity and FX tails.
4. Finish Echo Freeze impulse/broadband multi-window capture and test actual hold/release semantics; do not select a candidate based on a single spectral snapshot.
5. Complete production-graph parity, calibrated true-peak/clipping reference tests, representative full-track listening, and physical target-phone CPU/memory/latency/underrun/long-session tests.

**Gate:** Stage 1 remains open. Do not start Detection or DJ-technique implementation and do not merge PR #5 without explicit user approval.


## Continuation checkpoint — 1 January 2027 (fresh CI retry and Claude closure)

### Current verified baseline
- The six original Claude findings have full CI evidence on commit `351972e92de3302b78bdf2830233a1ba58834359`, run [53129246761](https://github.com/fakeguru69/DJ-Mix/actions/runs/53129246761): TypeScript, unit, production build, Chromium rendered crossover, real-engine lifecycle and 4× CPU mobile-emulated lifecycle passed.
- The follow-on Claude foreground-return wake-lock regression is present in the browser fixture. Its previous push and PR runs [53134141214](https://github.com/fakeguru69/DJ-Mix/actions/runs/53134141214) and [53134146486](https://github.com/fakeguru69/DJ-Mix/actions/runs/53134146486) were cancelled. It is not yet CI-verified.
- Current direct transition schedule coverage is 7/24: Phrase Cut, Phrase Fade, Bass Swap, Filter Blend, Long EQ Blend, Breakdown Swap and Harmonic Fade. The 24-entry inventory is a type-drift guard, not test coverage.
- The independent second Claude adversarial review is still outstanding. Existing findings are not to be described as independently re-audited.

### Work in this continuation
- Rechecked the live browser fixture and confirmed the wake-lock visibility-cycle test is present: playback begins hidden, the lock is released while hidden, and visibility restoration must request a fresh lock.
- Reconciled the CI history: cancelled attempts are not passes. The six original findings retain their separate completed full-CI evidence.
- Updated this checkpoint to trigger a fresh GitHub Actions run against the current branch head; inspect the new run before claiming the additional wake-lock regression passed.

### Immediate sequence
1. Verify fresh CI includes and passes the visibility-cycle regression on the exact current code/test head. Fix any failure and rerun.
2. Add direct technique-specific schedule assertions for the remaining 17 techniques, grouped by drop/cut, loop, and FX/brake/scratch families. Each case must check the actual production AudioParams, timing/handoff and abort cleanup.
3. Build shared production-graph PCM capture rather than a parallel neutral topology. Start with the seven schedule-covered techniques and both deck directions, 44.1/48 kHz, unity/non-unity trim.
4. Measure loudness/RMS continuity, bass-band transfer, first audible incoming sample, sample discontinuity, peak/true-peak and FX tails against calibrated references.
5. Finish Echo Freeze impulse/broadband multi-window hold/release and decay capture; no candidate selection from the existing single-tone snapshot.
6. Run representative full-track blind listening and physical iOS/Android CPU, memory, latency, underrun, wake-lock, interruption and long-session tests.

**Gate remains unchanged:** Stage 1 audio engine first; Stage 2 detection only after Stage 1 acceptance; Stage 3 DJ-technique intelligence only after Stage 2. PR #5 stays draft/unmerged and `main` untouched without the user's explicit approval.


### CI diagnosis and fixture correction — 1 January 2027
- Fresh CI on the documentation checkpoint ran typecheck, unit tests, production build and Chromium crossover successfully, then failed in the later real-engine lifecycle fixture. The failure was at the final Slip Roll transient-disposal assertion: it observed zero active sources.
- The failure was a test setup defect, not evidence of a production-engine Slip Roll defect. The preceding foreground/wake-lock lifecycle probe intentionally paused playback; the later FX timer and Slip Roll disposal probes called `triggerLiveFxPad` without resuming. That API correctly refuses live FX while transport is paused, so the test's later assertions were not exercising the intended path.
- Corrected the fixture in `f132b189d45a1153b68d8f0d283ae15d977ff8cf`: explicitly resume playback and assert it is playing before the FX timer and transient-source disposal tests. This makes those checks exercise actual live FX rather than silently passing/no-op or failing on zero sources.
- Next: inspect the CI run triggered by this code commit. Do not close the foreground-return regression until the real-engine lifecycle and 4× CPU jobs pass on this commit.


### CI verification checkpoint — 1 January 2027 (commit `bc82e3b9648f7f61c918b8b4061dcd0e92d4d10b`)
- The corrected browser regression fixture now has a completed successful CI run: [53135061932](https://github.com/fakeguru69/DJ-Mix/actions/runs/53135061932). The job reports success for TypeScript, unit tests, production build, Chromium crossover rendering, real-engine lifecycle, and the 4× CPU mobile-emulation lifecycle step.
- This closes the CI-verification gap for the additional foreground-return wake-lock regression and confirms that the fixture now resumes playback before testing live FX/transient disposal.
- Scope limitation: 4× CPU emulation is not a physical iOS/Android device test. This run does not establish PCM quality, real-track listening, true-peak safety, full production-graph routing, physical-device latency/memory/underrun behaviour, or long-session stability.
- Stage 1 remains active. Do not begin Stage 2 detection or Stage 3 technique intelligence until the remaining audio-engine acceptance gates are met. The independent second Claude adversarial review remains outstanding.


### Expanded technique schedule coverage — 1 January 2027
- Added 17 direct production-engine schedule probes in commit `0ef1f91efd26c6cb126bb00b1030f2cd7b719b52`, completing direct schedule coverage for the 24 techniques in the current inventory. The Chromium real-engine lifecycle step passed all these new technique-specific assertions (control automation, source/loop state, handoff timing and abort cleanup).
- CI run [53137100874](https://github.com/fakeguru69/DJ-Mix/actions/runs/53137100874) is **not green**: typecheck, unit tests, production build, Chromium crossover render and real-engine lifecycle passed, but the later 4× CPU mobile-emulation step failed the rapid-fader click-bound assertion: baselineDelta=0.00520, rapidDelta=0.07326, samplePeak=0.08407, interpolatedPeak=0.08639.
- Next action: investigate whether this is a genuine crossfader transient, a scheduling defect or a fragile test measurement. Do not relax the threshold without a justified signal-quality basis. Re-run the full workflow after a fix or a demonstrated test correction.
- Schedule coverage is now exercised 24/24; rendered-PCM technique acceptance remains 0/24. Stage 1 remains active; detection and technique-intelligence stages remain blocked. Physical-device testing and the independent second Claude adversarial review remain outstanding.


### Rapid-fader diagnostic instrumentation — 1 January 2027
- Added per-position reporting to the existing 4× CPU rapid-fader assertion in commit `f4f9b62d038a32698ff723608fb9f52397f3f2e7`. On failure it now reports baseline peak and interpolated peak plus sample delta, sampled peak and 4× interpolated peak for each of the nine fader positions. This is diagnostic-only; no production DSP or acceptance threshold was changed.
- The workflow for this exact diagnostic commit is [53137654469](https://github.com/fakeguru69/DJ-Mix/actions/runs/53137654469). TypeScript, unit tests and production build have passed; browser runner installation is in progress at this checkpoint. Do not infer the Chromium or mobile-emulation outcome until the workflow completes.
- Once the per-position result is available, isolate whether the transient occurs at a particular coefficient/automation transition or is present in the baseline capture. Then reproduce using a deterministic rendered PCM fixture before modifying production crossfader code.
- The 24/24 technique schedule probes remain exercised in Chromium, but PCM acceptance is 0/24. Stage 1 remains active; detection and technique intelligence remain blocked.


## Current-source reconciliation — 1 January 2027, 21:05 Singapore

A fresh source read of the current repair branch confirms the earlier programme-gain/crossfader ownership defect has already been addressed in production code:

- Each deck has distinct `gain` (programme/trim/transition) and `crossfaderGain` nodes.
- Production routing is `gain → crossfaderGain → chopperGate → liveFilter`.
- `setCrossfaderStage()` writes only the dedicated crossfader AudioParams.
- Echo/reverb sends remain tapped before programme gain, preserving the existing independent FX-tail routing.

This is not a newly implemented change in this checkpoint. It is a reconciliation of the current source with older historical audit entries in this roadmap. The older entries correctly describe the defect before the gain-stage split; they must not be read as the current implementation state.

Current residual acceptance work is rendered-output verification of the separated stages: both decks, fader positions -1/-0.5/0/0.5/1, unequal trims, successful transition in both orientations, fader policy during transition, abort/replacement, peak/discontinuity, and FX-tail behaviour. Existing schedule/analyser assertions are not a complete raw-PCM acceptance matrix.

The shared PCM capture architecture remains undecided. The current harness has access to the real engine-owned AudioContext and production graph nodes; the master output has a clear pre-master/post-master observation point. A capture-only AudioWorklet tap is one candidate, but must be compared against other designs and proven not to alter the output. Browser sample-rate selection must be explicit and verified from the created AudioContext; recording the actual rate alone is not enough to prove the 44.1/48 kHz matrix.

No production DSP change was made in this source-reconciliation step. Stage 1 remains open; Detection and DJ-technique phases remain gated.


## Continuation checkpoint — 2 January 2027 (PR #7 research and PR #8 mixer controls)

### Repository state inspected
- Working branch for the current stacked Stage 1 work: `repair/audio-engine-stage-1-envelope-validation`. The original `repair/audio-engine-stage-1` branch also remains present. Do not assume the original branch is the newest implementation head.
- PR #7, **Research: DJ audio engine reference study and incremental architecture plan**, is draft/open and docs-only. It records the source-backed comparison of Mixxx, MochaMix, DJ Rusty, MixCN, DJKado and RIMVO, plus Traktor/rekordbox/Serato behaviour references. Conclusion: do not rewrite DJ-Mix from scratch; preserve the Web Audio baseline, finish Stage 1, and only prototype an AudioWorklet transport backend for frame-accurate transport/loop/slip/scratch after a measured comparison.
- PR #8, **Add per-deck 3-band EQ and reverb controls**, is draft/open and stacked on PR #6. Its reported full CI run [53244361250](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53244361250) passed typecheck, unit tests, build, browser crossover/EQ PCM, Phrase Fade capture, readiness A/B, lifecycle, 44.1/48 kHz and 4× CPU-throttled mobile viewport emulation on head `3b6d6fef8b0d22c2f27c1c5e339d95fdbe7a78d9`. This is CI/emulation evidence, not physical-device validation.
- PR #8 adds independent user-operable low/mid/high EQ and manual reverb-send controls per deck. Its measured EQ response is within the stated neutral/boost/cut tolerances. Manual reverb's direct rendered-PCM tail/isolation acceptance is explicitly still outstanding.
- The existing browser lifecycle fixture already proves that a reverb tail can remain on the shared bus after a deck's dry output is cut. That is useful routing evidence, but it does **not** yet prove the new manual send control's full range, ramp behaviour, deck isolation, persistence through transition cleanup, or useful tail envelope at the master output.

### Immediate Stage 1 work — do not skip
1. Add a direct rendered-PCM acceptance test for the new manual reverb send through the actual production deck/master graph. Compare send=0 against a controlled nonzero send using identical deterministic input and fixed render settings.
2. Measure dry-window RMS, post-source tail RMS in multiple time windows, tail decay slope, peak/true-peak estimate, stereo correlation/width, and residual output after the expected tail duration. Prove the delay path is disabled for the reverb-only case.
3. Test Deck A and Deck B independently; assert the inactive deck's send remains zero and changing one deck cannot change the other deck's send AudioParam. Include send ramp-up/ramp-down, abrupt deck stop, transition abort/cleanup and subsequent deck reuse.
4. Test at explicit 44.1 kHz and 48 kHz OfflineAudioContext/browser contexts and verify the created context's actual sampleRate. Do not label a requested rate as evidence unless the context confirms it.
5. Inspect the exact PR #8 head and rerun the full CI after the PCM test is added. Then run physical iPhone Safari and Android Chrome checks; Chromium 4× CPU emulation is not a substitute.
6. Continue remaining production-graph PCM acceptance: loop seams, combined EQ/filter/fader/echo/reverb operation, transition direction/trim matrix, clipping/true-peak, loudness and representative real-track listening. Keep evidence levels separate.

### Gate and merge policy
- Stage 1 remains **not passed**. PR #8's green CI does not close the outstanding manual-reverb PCM, production-graph combined-tool, representative listening or physical-device gates.
- Detection robustness remains next only after Stage 1 acceptance; DJ-technique intelligence remains after Detection. Do not start either stage now.
- Keep PRs #5–#8 draft/unmerged and `main` untouched until the branch comparison/report is complete and the user explicitly approves a merge.
- No production DSP change was made in this checkpoint; this is a source/CI reconciliation and a precise acceptance-test plan, not a claim that the remaining work has been implemented.
