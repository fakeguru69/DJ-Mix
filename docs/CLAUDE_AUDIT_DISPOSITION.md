# Claude adversarial audit disposition

**Source:** audit/AUDIT.md on branch claude/audit-audio-engine (1 January 2027). The report compared the ChatGPT snapshot bda1e2c, repair snapshot 30385b5, live app 3b2a317, and Claude benchmark 7c6cbd4, using shared test kit ac891062 in Chromium 159.

The audit is valuable adversarial evidence, but its findings are tied to those exact snapshots. The current repair branch has moved substantially since the tested repair snapshot. The following disposition is based on current source and the browser verification fixture; it is not a claim of full audio acceptance.

## Findings and disposition

| Claude finding | Current disposition | Remaining proof |
|---|---|---|
| 1. Old song drops before mix begins (Critical) | Gain anchoring at transition start and separate programme/crossfader gain stages are present. Real-engine fixture asserts the matched outgoing gain anchor. | Repeat isolated outgoing-deck PCM level probes from 3 seconds before every transition type through handoff. |
| 2. Playing state becomes false when outgoing song ends during a mix (High) | Source-end callback preserves global playback state while transition owns handoff. Browser fixture forces source end during a transition. | Full rendered and device lifecycle test. |
| 3. Unreadable next song is retried endlessly (High) | Engine marks unavailable IDs; app callback excludes them from automatic selection. | Add/retain a repeated-failure attempt-count test proving the next readable song is selected. |
| 4. Pause during first-track loading leaves loading stuck (Medium) | Fixed in e5236f1: pause clears initializing and loadingLabel; stale decode is invalidated by generation. Browser regression added. | CI pass and browser run. |
| 5. Wake lock not reacquired after returning to foreground (Medium) | Fixed in e5236f1: visibility listener reacquires while playing; release event clears stale reference. | Physical iOS/Android foreground/background test. |
| 6. Setup error leaves player stuck mixing (Medium) | Fixed in e5236f1: public transition wrapper aborts and restores state on exceptions. Forced-exception browser regression added. | CI pass plus failure injection at multiple setup stages. |
| 7. Manual loop starts off-beat (Medium) | Fixed in e5236f1: locally fitted beat is preferred; analysed grid is fallback. Browser regression added. | CI pass and real-track beat alignment measurement. |
| 8. Mix Now while paused blocks later mixes (High, repair-only) | Request is rejected before preparation while paused; regression checks no stuck preparation state. Resume-then-Mix-Now path is also covered. | CI pass and UI-level manual check. |
| 9. Manual brake leaves playhead inaccurate (Medium, repair-only) | Existing real-engine browser fixture measures playhead advance against slowed source time. | More rates, seek/pause combinations and device timing. |
| 10. Loop button during mix leaves incoming song looping (Medium, repair-only) | Existing browser fixture seeds stale incoming loop state and asserts that it is cleared on new source installation. | CI pass and interruption/restart variants. |

## Test interpretation

- A source guard is not an audible regression test.
- AudioParam scheduling coverage is not rendered-PCM acceptance.
- Synthetic browser audio is not representative commercial-track listening.
- Desktop/mobile-emulated CI is not physical iOS/Android CPU, memory, wake-lock, audio interruption or long-session validation.
- Claude's benchmark results are not a winner selection. In particular, Echo Freeze showed a material spectral difference between frozen candidates; compare impulse/broadband response, time-domain decay, release semantics and blind listening before choosing either design.

## Next work

1. Wait for full CI on browser regression commit 9c4d2c1a4f6dff9cf781db9757fc4d5708e81182.
2. Add the explicit repeated-bad-track bounded-attempt regression for finding 3.
3. Render isolated old-deck PCM for all transitions, then rendered full production deck/FX graph.
4. Run phone-class foreground/background, wake-lock, interruption, memory and long-session checks.
5. Continue Stage 1 technique-envelope and PCM matrix; only after the audio gate passes move to Detection, then DJ technique.

PR #5 remains draft/unmerged. Do not merge to main without the user's explicit approval.


## Verification refresh — 1 January 2027

The six original Claude findings are now covered by a full passing CI run [53129246761](https://github.com/fakeguru69/DJ-Mix/actions/runs/53129246761) on `351972e92de3302b78bdf2830233a1ba58834359`, including desktop Chromium and 4× CPU mobile-emulated lifecycle tests. This closes the earlier uncertainty about whether those six tests passed.

A subsequent, additional foreground-return wake-lock regression was added in `d36d22976161d396b2c282ea1b0b88f9d55e67d9`; its direct CI runs [53134119713](https://github.com/fakeguru69/DJ-Mix/actions/runs/53134119713) and [53134124186](https://github.com/fakeguru69/DJ-Mix/actions/runs/53134124186) were cancelled. It is present in the working branch but is **not yet CI-verified**. Re-run CI on the current branch head before marking this additional regression closed.

The seven-technique schedule matrix is separate from Claude's six defect findings. It remains 7/24, and all seven are schedule-level only. Full rendered PCM, calibrated true-peak, representative music and physical-device gates remain outstanding. Stage 1 remains active; Stage 2 and Stage 3 remain blocked.


## Fresh CI retry — 1 January 2027

The six original Claude findings remain backed by the full passing run [53129246761](https://github.com/fakeguru69/DJ-Mix/actions/runs/53129246761) on `351972e92de3302b78bdf2830233a1ba58834359`.

The additional foreground-return wake-lock test is present in the current real-browser fixture, but its previous push/PR runs [53134141214](https://github.com/fakeguru69/DJ-Mix/actions/runs/53134141214) and [53134146486](https://github.com/fakeguru69/DJ-Mix/actions/runs/53134146486) were cancelled. This continuation updates the roadmap to trigger a fresh CI attempt. Do not mark this additional regression closed until the new run completes with a passing real-engine lifecycle job.

The independent second Claude review remains outstanding. Schedule-level technique coverage is 7/24 and is distinct from the Claude defect fixes. Rendered PCM, full production graph, calibrated true peak, real-song listening and physical-device checks remain open.


### CI failure analysis and regression-fixture correction — 1 January 2027
The fresh CI retry correctly reached the new foreground-return test but failed later in the same browser lifecycle fixture, at the final Slip Roll disposal assertion (`active=0`). The preceding wake-lock visibility probe had deliberately paused playback. The subsequent live FX timer and Slip Roll calls were made while paused; production `triggerLiveFxPad` correctly returns without scheduling sources when playback is stopped. The fixture was therefore missing a resume step, rather than demonstrating an engine regression.

Commit `f132b189d45a1153b68d8f0d283ae15d977ff8cf` fixes the fixture by resuming playback and asserting the playing state before the live FX timer and transient-source disposal checks. This also prevents the timer test from being a vacuous pass while paused. CI on this correction is pending; the additional wake-lock finding is not closed until the lifecycle test passes. The six original findings retain their separate completed full-CI evidence [53129246761](https://github.com/fakeguru69/DJ-Mix/actions/runs/53129246761).


## Corrected regression-fixture CI result — 1 January 2027

Commit `bc82e3b9648f7f61c918b8b4061dcd0e92d4d10b` has a completed successful CI job [53135061932](https://github.com/fakeguru69/DJ-Mix/actions/runs/53135061932). The job's TypeScript, unit-test, production-build, Chromium crossover-render, real-engine lifecycle and 4× CPU mobile-emulation steps all passed. This verifies the corrected fixture path, including foreground-return wake-lock reacquisition and the resumed live-FX/transient-disposal checks. It closes the additional regression's CI-verification gap; physical-device wake-lock/interruption testing remains outstanding. This does not imply full audio-engine acceptance. The six original Claude findings remain independently documented, and the second adversarial Claude review is still outstanding.


## Expanded technique regression checkpoint — 1 January 2027

The 17 additional production-engine schedule probes in commit `0ef1f91efd26c6cb126bb00b1030f2cd7b719b52` executed successfully in the Chromium real-engine lifecycle step of CI run [53137100874](https://github.com/fakeguru69/DJ-Mix/actions/runs/53137100874). This brings direct schedule-level technique coverage to 24/24. It does not establish rendered PCM or audible technique quality.

The same workflow's 4× CPU mobile-emulation step reported a rapid-fader transient-bound failure: baseline sample delta 0.00520, rapid sample delta 0.07326, sampled peak 0.08407 and 4× interpolated peak 0.08639, against the fixture's 0.03 peak bound. Treat this as unresolved. Do not relax the bound or mark the run green without reproducing the signal and identifying whether the transient is in production output or the measurement fixture.

Initial source inspection shows the fixture injects a 1 kHz tone into the production deck graph and taps after the deck's crossfader/chopper stages. It pauses the engine before this probe, sets programme gain to 0.5, then steps the crossfader through nine positions with 20 ms waits. The large reported peak/delta is inconsistent with the nominal injected tone amplitude and requires investigation of source isolation, deck state, analyser capture window and automation timing before changing production code.

Next:
1. Reproduce the rapid-fader probe under both normal and 4× CPU profiles with per-position metrics and isolated source confirmation.
2. Verify AudioParam target scheduling and measured output envelope against a known analytic reference; distinguish a real click/transient from a contaminated or mis-windowed analyser capture.
3. If production output is responsible, fix the crossfader automation path and add a deterministic regression. If the fixture is responsible, correct the fixture while preserving a meaningful audible bound.
4. Re-run the complete CI workflow and record the final evidence.

The original Claude findings remain subject to the limitations in the table above. The independent second Claude adversarial review is still outstanding; the current 24/24 schedule probes are not a substitute for that review or for PCM/device acceptance.


## Rapid-fader diagnostic follow-up — 1 January 2027

The subsequent CI run [53137730603](https://github.com/fakeguru69/DJ-Mix/actions/runs/53137730603) passed TypeScript, unit tests, production build, Chromium crossover rendering and the real-engine lifecycle step, but failed the 4× CPU rapid-fader click-bound assertion. Logged values: baseline adjacent-sample delta 0.01961; rapid maximum delta 0.02614 (increase 0.00653); baseline peak 0.23065; rapid sampled peak 0.23065; 4× interpolated peak 0.23066. Per-position deltas were 0.01018, 0.01018, 0.02614, 0.02614, 0.02614, 0.02614, 0.00286, 0.00283 and 0.00329. The peak did not materially rise, but the rapid-versus-baseline delta predicate failed. This is unresolved evidence, not a confirmed production defect or a confirmed fixture artefact. Keep the threshold and production DSP unchanged while inspecting the exact predicate, analyser capture timing, source isolation and sample-window alignment.

The 24 technique-specific schedule probes were exercised in the real-engine lifecycle step, but this does not constitute rendered-PCM acceptance. No technique is accepted by the full Stage 1 envelope matrix. Detection and technique-intelligence phases remain blocked. The independent second Claude review and physical-device testing remain outstanding.


## Rapid-fader fixture isolation — full CI passed, 1 January 2027

Commit `48c10464072f3e2fca734e87a81c262e7695a58c` corrects the rapid-fader measurement fixture without changing production DSP or relaxing the acceptance thresholds. The fixture mutes normal deck programme input, injects a calibrated 1 kHz tone after the programme-gain stage into the actual production crossfader-gain node, and measures the signal through the production crossfader/chopper output path.

Full CI [53138741367](https://github.com/fakeguru69/DJ-Mix/actions/runs/53138741367) passed on this commit, including TypeScript, unit tests, production build, Chromium crossover render, real-engine lifecycle and 4× CPU mobile-emulation rapid-fader test.

**Correction to the interpretation in the previous “Rapid-fader diagnostic follow-up” entry:** the previous run's relative rapid-versus-baseline delta comparison actually passed (rapid maximum delta 0.02614 was below its baseline-relative limit of approximately 0.03148). The failing predicate was the separate absolute peak check: measured peak 0.23065 exceeded the 0.03 limit. The similar baseline and rapid peaks suggested programme-signal contamination; the isolated fixture now tests that hypothesis and passes. Treat the old failure as a fixture-isolation problem addressed by this correction, not as evidence that production crossfader DSP was defective. The old run remains a genuine historical CI failure; the corrected run is green.

Remaining limits: this is a calibrated synthetic-tone test, not a representative music listening test, complete crossfader/FX PCM certification or physical-phone measurement. The 24 technique probes are schedule-level only; rendered-PCM acceptance remains 0/24. The independent second Claude adversarial review remains outstanding and should audit the current tested commit `48c1046`, not the earlier snapshots. Stage 2 detection and Stage 3 technique intelligence remain blocked pending Stage 1 acceptance evidence.
