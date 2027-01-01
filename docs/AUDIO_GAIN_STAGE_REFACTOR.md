# Audio gain-stage separation plan

Status: design/audit specification only. No production DSP changes are included in this document.

## Why this is required

The current deck signal path uses one `GainNode` (`deck.nodes.gain`) for multiple independent responsibilities:

- Track gain trim / loudness-matched level, via `levelOf(track)`, `resetDeckProcessing()`, and transition `inLevel` / `outLevel` automation.
- Transition envelopes and technique-specific cuts/rises.
- Crossfader equal-power coefficients, written by `setCrossfader()`.

The crossfader setter writes `cos(angle)` and `sin(angle)` directly to the same gain AudioParams used by trim and transition automation. For example, at the A endpoint it writes A=1, B=0; at centre it writes approximately 0.707 to both. This overwrites any non-unity track trim stored on that same parameter when the crossfader is moved outside a transition. The source-level collision is confirmed; exact audible impact across all states still needs a rendered-output regression.

## Target ownership

Keep independent gain controls in series on the dry programme path:

1. **Deck programme/transition gain** — existing `gain` node remains responsible for track trim, loudness matching, transition ramps, technique cuts and other deck envelope automation.
2. **Crossfader gain** — a new `crossfaderGain` node is solely controlled by the equal-power crossfader law.
3. **Chopper gate** — remains a separate modulation stage.

Target dry-path topology:

`EQ / filter / sweep sum -> deck programme gain -> crossfader gain -> chopper gate -> master path`

Do not move the existing post-filter echo/reverb send taps as part of this change. Their current placement intentionally allows effect tails to persist when the deck's dry gain is cut; any change to post-fader send semantics is a separate product/DSP decision.

## State and transition rules to implement

- Store one authoritative crossfader position and derive A/B coefficients from it; do not store crossfader coefficients in the deck programme-gain field.
- Initialise both programme gains to unity and initialise crossfader gains from the initial crossfader endpoint. A silent/idle deck must be silenced by its crossfader stage or explicit deck state, not by reusing the trim parameter.
- `playTrack()` must reset programme gain to `levelOf(track)` and synchronise crossfader stage to the active deck endpoint without altering the programme gain.
- At transition start, preserve the existing transition envelope semantics. The design must explicitly decide whether crossfader is bypassed (both crossfader stages unity) during an automated handoff or whether transition envelopes are composed with the current crossfader coefficients. Preserve current observable behaviour unless a reference test demonstrates otherwise.
- On transition completion, abort, seek, pause, replacement play, and disposal, restore or cancel crossfader automation deterministically. Do not leave stale automation on either gain stage.
- Keep `gainValue` semantics explicit: either rename it to `programmeGainValue` and add `crossfaderGainValue`, or remove redundant cached values if snapshots can be derived safely.
- Preserve FX send persistence and prevent crossfader movement from unintentionally changing FX tail gain.

## Required regression matrix (rendered PCM, not just UI/state)

Use deterministic stereo fixtures with known amplitude and non-unity trim values (e.g. A=0.5, B=0.25). Capture pre/post change PCM through the actual engine output.

1. **Single-deck trim:** A-only and B-only playback at trim 1.0, 0.5, 0.25; verify measured gain ratios against expected values.
2. **Crossfader law:** positions -1, -0.5, 0, +0.5, +1; verify equal-power coefficients and expected channel/deck contribution.
3. **Movement while playing:** move crossfader repeatedly after playback starts; trim must remain multiplicative and stable.
4. **Both decks:** load both decks, use distinct tones, and verify each deck's contribution independently at endpoints and centre.
5. **Transition interaction:** start from both active-deck orientations; matched loudness inLevel/outLevel must remain intact during and after handoff.
6. **Interruption:** pause, seek, replace track, abort transition, loop-roll, technique cut, and resume while crossfader automation is pending.
7. **Automation continuity:** no abrupt discontinuity/click beyond a documented threshold; verify sample peak, RMS window, and discontinuity around automation boundaries.
8. **FX:** confirm echo/reverb tails continue according to existing send policy when dry deck/crossfader gain is cut.
9. **Lifecycle:** repeated loads/transitions and dispose leave no stale AudioParam automation or extra graph nodes.

Do not call the refactor accepted based only on `AudioParam.value`, mocked nodes, source inspection, or a passing typecheck. The decisive test is rendered PCM from the real Web Audio graph.

## Implementation sequence

1. Add a browser experiment that reproduces the current trim/crossfader overwrite with a non-unity trim and records the output/parameter trace as a known defect.
2. Implement the new crossfader stage and centralise crossfader synchronisation.
3. Add the full rendered-PCM regression matrix and test all transition/interruption paths.
4. Compare pre/post audio, listen blind to representative programme material, then profile CPU/latency on desktop and mobile browsers.
5. Only then mark gain-stage ownership fixed and continue remaining audio-engine acceptance. Detection and DJ-technique phases remain blocked until the audio engine is accepted.

## Non-goals

- Do not rewrite the entire engine or transition planner.
- Do not alter loudness matching, EQ, effect-send topology, or candidate DSP as collateral changes.
- Do not copy either frozen bake-off candidate implementation wholesale.
- Do not merge the draft PR or change `main` without explicit approval.


## Verification update — 1 January 2027

The first browser characterization gate is now passed. The real `DjAudioEngine` test records `gainTrim: 0.5` on the production programme-gain AudioParam and then records `setCrossfader()` scheduling 1.0 on that exact parameter. Full CI run [53123421578](https://github.com/fakeguru69/DJ-Mix/actions/runs/53123421578) passed. This establishes the parameter collision in the real engine; it does not quantify the audible level change because the fixture records AudioParam writes rather than output PCM.

**Next implementation gate is still rendered output.** Add an output tap to the real engine-owned AudioContext in the Chromium fixture (without altering production graph semantics), render/capture repeatable windows from a known-amplitude deck buffer at identical playhead positions, and compare trim 1.0/0.5/0.25 before and after fader movement. Include both deck identities and fader endpoints/centre. Account for the master compressor/peak guard: choose a fixture level that avoids nonlinear gain reduction, or separately measure pre-master deck output as well as final output. Preserve raw PCM and report RMS, peak, and sample discontinuity around the fader automation. Once this test proves the expected multiplicative gain law, implement the dedicated crossfader GainNode and change the test to assert separate AudioParams and correct rendered ratios. Then extend to both-deck overlap, transition handoff, abort/pause/seek/replacement and FX-tail persistence.

No production audio graph changes are included yet. Do not treat the parameter-trace test as an audible regression test or a fix.

## Rendered reproduction implementation — 1 January 2027

The initial live AudioParam trace passed CI [53123421578](https://github.com/fakeguru69/DJ-Mix/actions/runs/53123421578), confirming the shared parameter is overwritten. The next browser fixture (code commit `76dd8fcacee09056472081db4af46d17bf22710e`) now attaches an AnalyserNode to the active deck after the programme gain/chopper gate and before the master chain. It measures ten 4096-frame RMS windows before and after moving the crossfader to that deck's endpoint with `gainTrim: 0.5`. This tap avoids master compressor/peak-guard gain reduction obscuring the deck-level change.

Expected reproduction: approximately 2× RMS after the crossfader overwrites 0.5 with 1.0 (roughly +6 dB). This remains a deterministic demo-track browser test, not a representative-song or hardware listening test. The CI run for this new rendered measurement is pending; do not claim the audible effect verified until its log shows the measured ratio and the assertions pass.

If this reproduction passes, extend to both deck identities and multiple fader positions before implementing a dedicated crossfader GainNode. The post-refactor test must verify that programme trim remains unchanged and that rendered output follows the product of programme gain and crossfader coefficient. Do not change production DSP before this baseline is captured.


## Baseline defect now reproduced in rendered Chromium audio — 1 January 2027

CI run [53124307384](https://github.com/fakeguru69/DJ-Mix/actions/runs/53124307384) passed the full PR job. The live deck analyser tap measured RMS `0.031964` before crossfader movement and `0.066133` after; ratio `2.069x`, approximately +6.31 dB. The source trace confirms that the crossfader schedules unity on the same AudioParam previously set to the 0.5 programme trim. This is a measured rendered-level defect on the deterministic browser fixture, not just static source suspicion.

Still not a complete acceptance matrix: only one trim value, one deck/fader endpoint path and deterministic demo material were measured. Keep the refactor pending until both decks and all five normalized fader positions are tested, including transitions, interruption, gain automation continuity, peak behaviour and FX tails. Post-refactor regression must assert programme gain stays at 0.5 independently of crossfader changes and rendered RMS follows the intended composed gain law.


## Additional transition-semantics audit — 1 January 2027

A source trace found an important integration constraint for the proposed separate crossfader stage:

- The crossfader defaults to `-1` (Deck A). Initial deck gain values are currently A=1/B=0.
- During an automated transition, `setCrossfader()` updates the stored fader value but returns without scheduling gain writes because `isTransitioning` is true. The existing programme GainNodes are then deliberately automated by each DJ technique to perform fades, cuts and handoffs.
- On successful handoff, the engine changes `activeDeckId` and stores the new hard-pan value (`-1` for A or `+1` for B), then clears `isTransitioning`. It does not separately restore a fader coefficient; the existing programme gains already embody the outgoing/incoming transition result.
- Therefore a naïve new crossfader GainNode left at the pre-transition hard-pan value would mute the incoming deck throughout its transition. The new node must be made neutral (unity on both decks) while automated transition envelopes run, then be set to the completed active-deck hard-pan after handoff. On abort/interruption it must restore the pre-transition active deck's hard-pan. Manual fader movement outside transitions changes only this separate node.
- Track loading/resume must also synchronize the separate stage to the active deck hard-pan while programme gain is reset from `levelOf(track)`. Do not set programme gain to unity as a workaround; it owns trim and transition envelopes.

This is now a required part of the implementation and regression matrix. Test manual fader moves, transition start (both crossfader stages unity), manual crossfader input during transition (ignored while technique envelopes own the blend; active-deck hard-pan restored at handoff/abort), successful handoff (new active deck hard-panned), and abort (old active deck restored). Verify FX sends remain tapped before programme/crossfader/chopper gain as currently wired so existing tails are not inadvertently gated or attenuated. The refactor is still not implemented.


### First production implementation landed — 1 January 2027

The dedicated gain stage is now implemented on `repair/audio-engine-stage-1` (acceptance pending CI):

1. Each deck now has `programme gain -> crossfaderGain -> chopperGate`. The original programme GainNode remains the owner of `gainTrim`, loudness matching and technique envelopes.
2. `setCrossfader()` schedules equal-power coefficients only on `crossfaderGain`; it no longer writes to programme gain.
3. Automated transition start sets both crossfader stages to unity, allowing the existing technique-specific programme envelopes to perform the blend. Handoff hard-pans the incoming active deck. Abort restores the old active deck hard-pan and resets the stored fader position.
4. `playTrack()` and resume synchronise the independent stage to the active deck. FX sends remain attached to the pre-gain filter output, preserving the existing tail routing.
5. The browser regression now taps the real engine output after the crossfader and chopper stages. It checks 0.5 trim remains on programme gain, centre crossfader gain is `sqrt(1/2)`, programme AudioParam receives no fader writes, and the rendered centre/endpoint RMS ratio is approximately 0.707.

Commits: `442b9907edb96b7dd8a6d870b40ffd98e2b5da0d`, `6d5b814d40cfd882696787467f1ce4d7bc646954`, `cc76017df14a1aa1b594fb274f95c17b7ae1624e`. This is an initial implementation, not yet accepted. CI must pass, then extend rendered tests to B-deck ownership, all fader positions, both transition orientations, abort and FX-tail persistence. Keep `main` unchanged and PR #5 draft/unmerged.


### First end-to-end browser verification passed — 1 January 2027

CI [53125708681](https://github.com/fakeguru69/DJ-Mix/actions/runs/53125708681) passed all jobs on `59b6e8951a19c1c4db0f953abb3a866cce926cba`, including typecheck, unit/static checks, production build, production crossover render, and the real engine Chromium lifecycle.

Rendered PCM from a stable 1 kHz tone injected at the actual deck input confirmed:
- 0.5 programme trim remains independent and is not overwritten by manual fader moves.
- Equal-power centre-to-active-endpoint RMS ratio: `0.707`.
- Initial and repeated active-endpoint RMS ratio: `0.959` (inside the 12% repeatability tolerance).
- Both crossfader stages neutral during transition.
- Successful A-to-B handoff selects B hard-pan.
- Aborted B-to-A transition restores B hard-pan.
- Existing transition, pause/seek/replacement, source accounting and disposal lifecycle checks pass.

The first attempt using the musical demo track was not a valid stable-level reference; the fixture now uses a stable oscillator through the production deck input. The oscillator was initially wrapped twice by test instrumentation, causing one false source-accounting failure; removing the duplicate wrapper restored exact lifecycle accounting. No DSP threshold was loosened.

**Remaining acceptance work:** test manual PCM response on both deck identities at all five fader positions (`-1,-0.5,0,0.5,1`), simultaneous deck contributions, sample discontinuity and true peak around fader automation, FX-tail persistence with dry gain/crossfader cut, blind listening against a documented DJ mixer reference, and ordinary smartphone performance. Do not progress to detection until these engine gates pass.


### First rendered regression passes — 1 January 2027

PR workflow [53125714260](https://github.com/fakeguru69/DJ-Mix/actions/runs/53125714260) passed typecheck, unit tests, production build, Chromium crossover rendering and full real-engine lifecycle. The isolated-tone PCM regression measured centre/endpoint RMS ratio `0.707` with `gainTrim: 0.5`, and programme gain automation remained unchanged during crossfader movement. It also verified neutral crossfader stages during automated A-to-B and B-to-A transitions, successful A-to-B hard-pan handoff, and B-to-A abort restoring the previous B hard-pan. Lifecycle/source cleanup passed, including 207/207 graph nodes and 10/10 started auxiliary sources disconnected.

This is an initial passing regression, not final acceptance. Expand rendered coverage to both deck identities and all five manual positions `-1,-0.5,0,0.5,1`; test successful handoffs in both directions, fader input during transition, pause/seek/replacement/abort, programme gain continuity/click/peak, and FX-tail persistence. Real music listening and mobile-device performance remain mandatory before declaring Stage 1 complete.


### Both-deck five-position rendered regression passed — 1 January 2027

CI passed on [push run 53126100177](https://github.com/fakeguru69/DJ-Mix/actions/runs/53126100177) and [PR run 53126103728](https://github.com/fakeguru69/DJ-Mix/actions/runs/53126103728), head `c28f656abe54acfd34980b43e461b006a04f722e`.

The browser test injects a stable 1 kHz tone through each real deck input and captures the deck output after programme gain, dedicated crossfader gain and chopper gate. It sweeps `-1, -0.5, 0, 0.5, 1` for both active deck identities:
- Both AudioParams receive the expected equal-power coefficient pair at each position.
- Deck A PCM max coefficient error: `0.000`; repeated endpoint ratio: `1.045`.
- Deck B PCM max coefficient error: `0.001`.
- Both programme-gain parameters remain at the 0.5 trim with no crossfader writes.
- Transition unity-bypass, successful B handoff and aborted B-to-A restoration still pass.

This verifies the independent crossfader law for either deck at all five tested positions on deterministic Chromium audio. Remaining acceptance: overlapping two-deck output and centre headroom, fader movement discontinuity/click and true peak, echo/reverb tails during crossfader/dry cuts, blind listening on representative music, and smartphone performance/underrun profiling. Do not declare the engine accepted or begin detection until those checks pass.


### Both-deck, five-position rendered crossfader matrix passes — 1 January 2027

PR workflow [53126103728](https://github.com/fakeguru69/DJ-Mix/actions/runs/53126103728) passed all checks on commit `c28f656abe54acfd34980b43e461b006a04f722e`: typecheck, unit tests, production build, production Chromium crossover render and real-engine Chromium lifecycle.

The browser fixture now tests both Deck A and Deck B with an isolated 1 kHz signal and `gainTrim: 0.5`. At each of `-1,-0.5,0,0.5,1`, both dedicated GainNodes receive the expected equal-power coefficients. Rendered RMS follows the expected cosine/sine coefficient law on each deck: Deck A maximum coefficient error `0.000`; Deck B maximum error `0.001`. The test also confirms fader movement across the full range does not write to either programme trim AudioParam. The lifecycle still verifies A-to-B handoff, B-to-A abort, pause/seek/replacement cancellation, FX/loop/Chopper, and complete Web Audio node cleanup.

Scope is improved but not complete. Remaining: successful B-to-A handoff (the current reverse-direction case is abort), manual fader input semantics during an automated transition, gain continuity/click/true-peak tests, FX-tail preservation across handoff, and representative music/device/mobile profiling. Detection remains gated.


### Two-deck overlap and both handoff directions passed — 1 January 2027

Full CI [53126586076](https://github.com/fakeguru69/DJ-Mix/actions/runs/53126586076) passed on `d935a541d944ef355ea190661b6ff60bc8192aee`.

- Deck A and Deck B each follow the equal-power fader law at all five canonical positions; maximum rendered coefficient errors are `0.000` and `0.001`.
- Simultaneous two-deck centre blend with both programme trims at 0.5 measured RMS `0.01765` versus `0.01768` expected and peak `0.03527`.
- Manual fader input during automated transition is ignored; the transition envelopes retain control.
- A-to-B and B-to-A successful handoffs both hard-pan the newly active deck, and the B-to-A abort restores B.
- The prior A-handoff test failure was an inverted assertion (it expected B=1 rather than B=0); corrected test now passes. No product-code workaround or threshold weakening was involved.

The independent programme/crossfader stage is now verified for single-deck trim, both deck identities, five positions, simultaneous centre blend, both successful handoff directions and abort. Remaining acceptance is FX-tail persistence during dry/crossfader cuts, sample discontinuity/click and true peak under fader automation, blind reference listening, and mobile device performance/underrun profiling. Do not mark full audio engine accepted until these are complete.


### Two-deck blend, transition lock and reverse handoff pass — 1 January 2027

PR workflow [53126591182](https://github.com/fakeguru69/DJ-Mix/actions/runs/53126591182) passed all checks on `d935a541d944ef355ea190661b6ff60bc8192aee`: typecheck, unit tests, production build, rendered crossover and full real-engine Chromium lifecycle.

Deck A and Deck B each pass rendered PCM sweeps at `-1,-0.5,0,0.5,1`; maximum equal-power coefficient errors are 0.000 (A) and 0.001 (B). Both programme trims remain 0.5 and are not touched by fader movement. Two independent 0.5-trim signals at centre blend measured RMS 0.01765 versus expected 0.01768; measured sample peak 0.03527 (synthetic fixture only, not a true-peak acceptance test). Manual fader input is ignored while automated transition envelopes own the blend. Both A-to-B and B-to-A successful handoffs pass, as does B-to-A seek-abort restoring B hard-pan. Lifecycle cancellation, pause/resume, seek, FX/loop/Chopper and disposal/source accounting also pass.

Remaining audio-engine acceptance gates: programme gain continuity and click detection through real transitions, reconstructed true-peak/clipping with concurrent decks and FX tails, echo/reverb tail preservation through crossfader/transition/handoff, and representative music listening plus phone-class browser performance. Detection remains blocked.


### Shared-bus overlap and reverse handoff verification passed — 1 January 2027

Full CI [53126586076](https://github.com/fakeguru69/DJ-Mix/actions/runs/53126586076) passed.

- Both decks follow the five-position equal-power law (maximum PCM coefficient errors 0.000 A / 0.001 B).
- Simultaneous centre blend with both programme gains at 0.5: RMS 0.01765, expected 0.01768; peak 0.03527.
- Manual crossfader input is ignored during an automated transition.
- Both A-to-B and B-to-A successful handoffs set the correct hard-pan; abort of B-to-A restores B.
- The previous A-handoff test failure was a test expectation typo (expected B=1 rather than B=0); the corrected test passes without product changes or relaxed thresholds.

Still not accepted as complete: FX-tail persistence during crossfader/dry cuts, fader discontinuity/click and true-peak tests, reference listening, and mobile CPU/latency/memory/underrun profiling.


### Reverse handoff and transition fader-lock regression pass — 1 January 2027

PR workflow [53126591182](https://github.com/fakeguru69/DJ-Mix/actions/runs/53126591182) passed all CI steps on `d935a541d944ef355ea190661b6ff60bc8192aee`. In addition to the previously recorded both-deck five-position PCM sweep and two-deck centre-sum test, the real-engine lifecycle now verifies:

- Manual `setCrossfader()` input during an automated transition is ignored before mutating stored fader state or scheduling gain writes; both dedicated stages remain unity while technique envelopes own the blend.
- Successful A-to-B handoff hard-pans B; successful B-to-A handoff hard-pans A.
- B-to-A seek-abort restores B hard-pan and does not emit a delayed handoff.
- The complete pause/seek/replacement/abort, FX/loop/Chopper and disposal/source-accounting checks still pass.

The first reverse-handoff run failed only because the test expected the wrong B-deck coefficient after switching to A; the assertion was corrected to expect A=1/B=0. No production change was required for that test correction. Latest CI confirms the corrected expectation.

Remaining audio-engine gates: programme-gain continuity and click detection across transitions, reconstructed true-peak/clipping under concurrent decks and FX, explicit echo/reverb tail persistence through fader moves/handoffs, representative music listening, and phone-class browser performance. Detection remains blocked.


### Echo and convolution-reverb tail regression passes — 1 January 2027

PR workflow [53127308124](https://github.com/fakeguru69/DJ-Mix/actions/runs/53127308124) passed all CI steps on `bb6a46811509c0acd41a64abcb505111871b0a0e`. The real-engine Chromium test injects a deterministic 1 kHz source into Deck B, taps its dry output and the shared pre-master bus, and hard-cuts the deck with the crossfader. Dry RMS was `0.0000000`; Echo Freeze tail RMS on the shared bus was `0.014450`. After stopping delay feedback and flushing the delay line, the test sends signal to the production convolution reverb, removes the send, and measures dry RMS `0.0000000` with reverb tail RMS `0.002311`. This verifies both FX tails survive dry-path/crossfader cut in the browser graph.

The transition policy is now explicit: manual crossfader input is ignored during automated transition envelopes; the separate stages remain unity and the engine restores the new/previous active-deck hard-pan on handoff/abort. The earlier design note describing fader input as stored for post-transition use was corrected to match implementation.

Remaining: test FX tails through automated successful handoff and abort, programme gain continuity/click/true peak under concurrent decks/FX, representative music listening and phone-class browser performance. This is not complete audio-engine acceptance.


### Echo and reverb tails survive dry/crossfader cuts — 1 January 2027

Full CI [53127308124](https://github.com/fakeguru69/DJ-Mix/actions/runs/53127308124) passed on `bb6a46811509c0acd41a64abcb505111871b0a0e`.

Real engine rendered tail checks:
- Echo Freeze: dry deck RMS `0.0000000`, shared return RMS `0.014450` after the crossfader cut.
- Convolution reverb: dry deck RMS `0.0000000`, shared return RMS `0.002311`.
- Independent echo regression: after dry-gain mute, pause and crossfader movement, shared tail remained `2.62e-4` before and `2.45e-4` after.
- Existing both-deck fader sweep, centre overlap and A/B handoff/abort tests also pass.

The test waits for the fader's exponential automation and complete analyser window to settle before asserting dry silence. This is a fixture timing correction, not a product threshold relaxation.

Remaining: measure click/discontinuity and true peak during rapid fader movement and transitions; blind listen to representative full tracks; profile ordinary smartphones for CPU, memory, latency and underruns. Full audio engine acceptance and detection phase are still gated by those checks.


### Latest verification status — 1 January 2027 (do not mark accepted)

Workflow [53127124037](https://github.com/fakeguru69/DJ-Mix/actions/runs/53127124037) on the current branch passed typecheck, unit tests, production build, browser-runner/Chromium installation and production crossover render, but the full real-engine lifecycle job FAILED. The failure report contains a large set of assertions that did not observe expected engine state (including playback start, AudioParam instrumentation, pause/seek, transition, recorder clock suspension, and handoff) and then failed the new Echo Freeze tail assertion (`dry=0.0002097`, `wet=0.014064`). These failures must be diagnosed as a group before interpreting them as multiple independent product regressions; likely test ordering/instrumentation/fixture interactions must be ruled out. Do not call the current gain-stage matrix accepted and do not claim the unavailable-track browser test passed: it was not reached successfully. Unit tests and production build pass, but browser integration remains red.

The current active branch contains the unavailable-track registry/callback/queue filtering, failure-safe handoff, extracted queue selector and unit tests. Browser confirmation is still outstanding. Next action is to inspect the failing lifecycle test setup and exact run log around the first assertion, isolate instrumentation side effects, then rerun the complete browser suite. Only after a clean baseline should we add the Echo Freeze tail assertion and run the failed-track browser scenario independently. Keep detection phase gated.


### Rapid fader movement remains click-bounded — 1 January 2027

Full CI [53127620952](https://github.com/fakeguru69/DJ-Mix/actions/runs/53127620952) passed.

With a stable 1 kHz tone at 0.5 programme gain and nine fader positions changed every 20ms:
- Baseline max adjacent-sample delta: `0.00356`.
- Rapid-sweep max adjacent-sample delta: `0.00356`.
- Sample peak: `0.02499`.
- 4x cubic-interpolated inter-sample peak estimate: `0.02499`.

This demonstrates no additional click-sized sample discontinuity in the deterministic Chromium fixture. The interpolated figure is an engineering estimate, not an official BS.1770 true-peak result. All previous trim/fader/overlap/handoff/FX-tail tests still pass.

Remaining: calibrated true-peak analysis and representative-track listening; actual smartphone profiling for CPU, memory, output latency and underruns. Full engine acceptance remains gated on those real-device checks.


### Mobile-emulated 4x CPU lifecycle passed — 1 January 2027

Full CI [53128402769](https://github.com/fakeguru69/DJ-Mix/actions/runs/53128402769) passed on `82f10d9fb0c3ab1bd81ec5050ff06d052b74ea2c`, including the complete desktop and mobile-emulated browser lifecycle suites.

Mobile-emulated run: 390×844 viewport, 3× device scale factor, 4× CDP CPU throttle. All lifecycle and rendered-audio checks completed. Browser-reported AudioContext values in desktop and mobile-emulated Chromium were sampleRate `44100 Hz`, baseLatency `10 ms`, outputLatency `32 ms`.

The first 4× attempt timed out because the test expected the scheduled audio-clock transition to finish within 12 wall-clock seconds. The mobile test now allows 60s for transition completion and 300s overall; production audio-clock scheduling was not changed. The successful mobile-emulated full suite completed in about 55s versus about 39.5s desktop.

This is a synthetic CPU/viewport stress check, not a real phone benchmark or a measured end-to-end latency/underrun result. Full engine acceptance still requires actual iOS/Android device CPU, memory, latency and underrun profiling, calibrated true-peak measurement, and listening to representative music.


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
