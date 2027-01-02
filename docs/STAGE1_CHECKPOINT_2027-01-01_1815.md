# Stage 1 continuation checkpoint — 1 January 2027

## Order and gate

1. Audio engine robustness — active.
2. Detection engine robustness — blocked until Stage 1 acceptance.
3. DJ technique robustness — blocked until Stage 2 acceptance.

PR #5 remains draft and unmerged. Do not merge or change `main` without the user's explicit approval.

## Claude audit comments — current repair-branch reconciliation

Audited `audit/AUDIT.md` from `claude/audit-audio-engine` against the current repair-branch source and `scripts/verification/audio-engine-browser-entry.ts`.

The original Claude report compared historical snapshots. Findings 1 and 2 were present on the separate ChatGPT branch, not the repair branch at the time of that audit. They remain valuable regression targets, not proof of current repair-branch defects.

Current browser fixture contains explicit assertions for:
- Unreadable local file: two buffer requests return unavailable, callback fires once, and failed transition does not hand off.
- Pause during first-track load: stale decode resolution does not restore loading/playing state.
- Transition setup exception: public wrapper clears preparation/mixing state.
- Manual loop: loop start is checked against the local beat grid and release is checked.
- Mix Now while paused: no stale preparation lock; resumed Mix Now schedules a real transition.
- Manual brake: playhead advance follows the slowed source-time curve.
- Stale incoming loop: incoming deck metadata and source loop flag are reset.
- Outgoing source natural end during overlap: global playback remains active and incoming handoff completes.
- Transition gain anchoring: seven techniques assert matched outgoing programme gain at transition start; separate rendered PCM assertions cover programme trim and independent crossfader gain.

Finding 5 has a deterministic stale wake-lock completion-after-pause test and a source-level visibility listener. The current fixture does not simulate a complete foreground/background visibility cycle; physical iOS/Android verification remains open.

These assertions are present in source. Do not call them CI-passed until the exact current branch-head workflow run is checked. A source test existing is not evidence that it passed.

## Current Stage 1 progress

- Seven techniques have direct production `executeTransition()` AudioParam schedule checks: Phrase Cut, Phrase Fade, Bass Swap, Filter Blend, Long EQ Blend, Breakdown Swap and Harmonic Fade.
- Schedule-level checks are not rendered-PCM acceptance. Remaining techniques need technique-specific control expectations.
- Programme-trim and crossfader gain are separate stages; current browser fixture checks equal-power fader response and that fader movement does not rewrite programme trim.
- Echo Freeze candidate comparison found material spectral divergence. No winner selected; impulse/broadband capture, time-domain decay, hold/release semantics and blind listening remain required.
- Vercel deployment quota errors are infrastructure rate limits, not build failures. Use CI/build evidence rather than repeated deployment attempts.

## Next execution steps

1. Retrieve the exact current repair-branch head and inspect its GitHub Actions runs. Record pass/fail per workflow; do not infer green from older commits.
2. Close Claude regression proof: add a real visibilitychange foreground/return test for finding 5, and link current-head tests/CI to all ten findings.
3. Extend the production technique schedule matrix from 7 to all 24 techniques with per-technique expected envelopes and abort/handoff assertions.
4. Capture synchronized rendered PCM and event traces for the first seven techniques: both deck directions, non-unity trims, 44.1/48 kHz, pre-start level, first audible sample, programme RMS, bass-band handoff, peaks, discontinuity and abort tails.
5. Finish Echo Freeze impulse/broadband multi-window capture and measure decay, freeze/hold, release, pause/stop and tail termination.
6. Complete the full production signal graph, calibrated oversampled true-peak/clipping reference tests, representative full-track blind listening, and physical iOS/Android CPU, memory, latency, underrun and long-session tests.

**Stage 1 remains open. No Detection or DJ-technique phase implementation starts until its acceptance gate passes.**


## Latest continuation — wake-lock foreground regression

- Added a deterministic browser lifecycle case in `scripts/verification/audio-engine-browser-entry.ts`: start playback while hidden, simulate the browser releasing the screen wake lock while hidden, restore visible state, dispatch `visibilitychange`, and assert a fresh lock request is made.
- This directly targets Claude finding 5's foreground-return path, which previously had only a stale-request-after-pause test and source-level listener inspection.
- Test commit: `d36d22976161d396b2c282ea1b0b88f9d55e67d9`.
- The previous CI run `53133914018` had TypeScript, unit tests, production build and Chromium crossover render pass; real-engine lifecycle was still in progress at the last observed status. The new test commit requires its own CI run; no result is claimed yet.
- Next: inspect the new run, fix any failing assertion or type issue, then continue the all-24 technique schedule matrix and rendered-PCM work. Stage 1 remains open.


## CI status correction — latest observed

- Previous run `53133914018` completed with the Chromium real-engine lifecycle step **passed**. The subsequent 4× mobile CPU-emulation step was **cancelled**, so that run is not a full green acceptance run.
- Wake-lock foreground-return regression commit: `d36d22976161d396b2c282ea1b0b88f9d55e67d9`.
- CI run for that test commit: PR run `53134159042` (run 1707) was in progress at the latest check; setup was still running and no test result is yet available.
- Earlier TypeScript, unit tests, production build and Chromium crossover render passed on run `53133914018`; its real-engine lifecycle also passed. Do not count the cancelled mobile-emulation step as passed.


## PCM harness architecture inspection — 1 January 2027, 20:45 Singapore

Inspected the current production engine and browser harness. Confirmed the engine already exposes an AudioContext factory seam; the production master path is liveFilter → headroom → compressor → peakGuard → masterGain → destination, with delay/reverb returns entering the shared liveFilter bus. Existing analyser probes observe real graph output, but they do not save raw PCM. Their 4096-frame windows span about 85–93 ms, which is too coarse to establish 20 ms fader timing. The runner records the browser-selected sample rate but does not request or guarantee 44.1/48 kHz.

Decision: do not change production DSP. Compare a passive real-time capture tap with a shared production graph/offline adapter before coding. A test-only AudioWorklet tap remains a candidate, not a settled design. Instrumentation transparency and sample-rate control must be proven. The seven-technique raw-PCM acceptance count remains 0/24.

The existing context factory is a live AudioContext seam, not proof that OfflineAudioContext can run the engine unchanged: resume, lifecycle, audio-clock scheduling and asynchronous preparation still need explicit treatment.


## Current-source reconciliation — 1 January 2027, 21:05 Singapore

A fresh read of `src/audio/djAudioEngine.ts` confirms the programme/transition gain and equal-power crossfader are already separate production GainNodes, routed `gain → crossfaderGain → chopperGate`. The old shared-parameter finding in the historical roadmap describes the pre-refactor defect; it is not the current graph. The remaining task is broader rendered-output validation of both decks, five fader positions, unequal trims, both transition orientations, abort/replacement and FX-tail behaviour.

The production master output has a clear observation point, and the browser harness retains the engine-owned AudioContext. Raw PCM capture is still not implemented. A capture-only AudioWorklet is a candidate, not an approved design; its transparency and 44.1/48 kHz sample-rate control need proof. No production DSP changed in this step. Seven technique schedule probes remain schedule-level only; raw-PCM technique acceptance remains 0/24.


## Harness sample-rate control — 1 January 2027, 21:20 Singapore

Added explicit sample-rate request support to the real-engine browser runner: `DJ_ENGINE_SAMPLE_RATE=44100` or `48000`. The browser creates the engine-owned AudioContext with the requested rate and asserts exact equality, failing on unsupported/mismatched rates. Browser default behaviour is unchanged when unset.

This enables deliberate 44.1/48 kHz test runs but does not itself execute or pass either rate. Raw PCM capture and the seven-technique acceptance matrix remain outstanding. The two code commits are not yet backed by a returned CI run; treat this feature as implemented but unverified pending CI.


## Sample-rate harness CI result — 1 January 2027, 21:35 Singapore

- CI run [53140666421](https://github.com/fakeguru69/DJ-Mix/actions/runs/53140666421) completed successfully after the runner and browser-entry sample-rate support commits. Typecheck, unit tests, production build, Chromium crossover render, real-engine lifecycle, and 4× CPU mobile-emulation lifecycle all passed.
- This run used the workflow's default browser-selected sample rate. It validates that the harness changes did not regress the existing suite; it does **not** yet prove the explicit 44.1 kHz and 48 kHz paths.
- Next change: add dedicated CI invocations for each explicit rate. These run the existing real-engine browser suite with `DJ_ENGINE_SAMPLE_RATE=44100` and `48000`; they prove requested-rate creation and exact-rate assertion, not raw-PCM technique acceptance.
- Raw PCM capture remains unimplemented; first-seven technique PCM acceptance remains 0/7 (and full-inventory PCM acceptance 0/24). Stage 1 remains open.



## Explicit sample-rate CI result — 1 January 2027, 21:45 Singapore

- CI run [53144627838](https://github.com/fakeguru69/DJ-Mix/actions/runs/53144627838) (run 1770, commit `7ee0c03f624a283d0511cdd4f41d167395ad2874`) completed with overall conclusion **success**.
- Confirmed passed steps: TypeScript typecheck, unit tests, production build, Chromium crossover render, real-engine lifecycle at browser default, explicit real-engine AudioContext creation/assertion at **44.1 kHz**, explicit creation/assertion at **48 kHz**, and 4× CPU mobile-emulation lifecycle.
- This closes the explicit sample-rate harness verification task. It establishes that Chromium in CI can create the engine-owned context at both requested rates and that the suite passes at those rates.
- It does **not** establish rendered-PCM technique correctness, true-peak/clipping performance, audible quality, physical-device capability, or real phone-chip performance. CPU emulation is not a physical phone.
- No production DSP was changed in this CI step. Raw PCM capture remains unimplemented; first-seven technique PCM acceptance remains **0/7** (full inventory **0/24**). Stage 1 remains open.
- Next: use the committed Claude PCM-harness review prompt to obtain an adversarial architecture decision between a passive real-time capture tap and a shared production graph/offline adapter. Then implement only after production-path parity, clock/scheduling, source lifecycle, and instrumentation-transparency risks are resolved. Follow with synchronized PCM plus event traces for the seven initial techniques, both deck directions, trims, and both sample rates.
- Existing `MixRecorder` is not a substitute: it stores coarse analyser-derived level summaries, not raw waveform PCM.


## Claude review handoff refreshed — 1 January 2027, 21:55 Singapore

- Refreshed `docs/CLAUDE_PCM_HARNESS_REVIEW_PROMPT.md` in commit `5d4879e9812f2be3fca183f1a5c3afe16c511110` so the reviewer starts from the current harness state, not the older pre-sample-rate baseline.
- The addendum records successful CI run `53144627838`: default-rate lifecycle, explicit 44.1 kHz and 48 kHz real-engine runs, and 4× CPU-emulation lifecycle all passed alongside typecheck, unit tests, build and crossover render.
- The review now specifically challenges a parallel, test-only AudioWorklet capture tap against a shared production graph/offline adapter. It asks for proof of graph parity, sample-index/event alignment, bounded capture/overflow reporting, no double summing, tap transparency and browser support.
- PR #5 currently has no submitted independent review or review threads. No Claude architecture verdict has been received in this check; the prompt is ready for the next available Claude session.
- This is documentation/review preparation only. No production audio graph or DSP was changed. Raw PCM technique acceptance remains 0/7 first-tranche and 0/24 overall. Stage 1 remains open; detection remains blocked.


## PCM capture architecture assessment — 1 January 2027, continuation

- Re-inspected the current browser harness and production graph. The seven fade/EQ/bass probes call production `executeTransition()`, assert AudioParam schedules, then abort before the future transition start. The 17 other technique probes similarly test scheduled controls/source creation and abort. These remain useful regression tests, but none is a complete rendered-transition PCM test.
- Confirmed the production master route is `liveFilter → headroom → compressor → peakGuard → masterGain → destination`. `MixRecorder` taps `masterGain` into analyser nodes only; it neither records PCM nor sits in series with the destination.
- Added provisional architecture decision `docs/STAGE1_PCM_CAPTURE_ARCHITECTURE_DECISION.md` in commit `e3703309d3827a2af00fbc6fd296a9bb672b465a`.
- Recommendation for the first experiment: a separate, test-only real-time AudioWorklet capture branch attached in parallel to the real engine's post-master `masterGain`, leaving the direct `masterGain → destination` edge untouched. Use bounded transferable-buffer pooling, explicit frame indices and overflow failure. This is a provisional recommendation, not an implemented or transparency-verified design.
- Rejected as first increment: inline worklet pass-through (changes the audible serial path), analyser polling/MediaRecorder (not continuous raw PCM), and a copied OfflineAudioContext graph (does not prove actual `DjAudioEngine` transition rendering and is not compatible with the current live clock/lifecycle without a larger adapter).
- The decision document requires a matched tap-enabled/tap-disabled transparency test, channel/sample-count continuity, deliberate overflow/error failure, teardown proof and capture of a complete production transition before technique acceptance.
- This is documentation and architecture assessment only. No production DSP, signal routing or UI code changed. Raw PCM capture is still unimplemented; PCM acceptance remains 0/7 first tranche and 0/24 overall. Claude's independent challenge remains outstanding. Stage 1 remains open; detection remains blocked.


## First complete production-transition PCM probe — 1 January 2027, 21:48 Singapore

- Implemented a browser verification probe that creates the real `DjAudioEngine`, invokes its production `executeTransition()` for a phrase fade, allows the transition to finish naturally, and captures stereo PCM from a test-only parallel tap at the production post-master node.
- Probe commit: `721752a3e7dbd86e380559f4ca0125ad52b1d681` — [view commit](https://github.com/FakeGuru69/DJ-Mix/commit/721752a3e7dbd86e380559f4ca0125ad52b1d681).
- CI run [53146844696](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53146844696) completed with overall conclusion **success**. Confirmed passed: TypeScript, unit tests, production build, Chromium crossover render, bounded PCM capture calibration, complete production phrase-fade PCM probe, real-engine lifecycle, explicit 44.1 kHz, explicit 48 kHz, and 4× CPU-emulation lifecycle.
- The probe asserts natural transition completion and one incoming-deck handoff, non-empty contiguous capture without dropped frames, finite/non-silent bounded samples, stereo output, and pre-roll/post-roll. This is the first verified capture of a complete transition rendered by the real production engine, rather than a schedule-only assertion or reconstructed graph.
- Important limits: this is a **capture-path proof for one phrase-fade scenario**, not a musical-quality acceptance result. It does not yet save reusable WAV/PCM and synchronized event-trace artifacts; it does not prove tap transparency; and it does not validate fade-envelope accuracy, bass handoff, clipping/true peak, FX tails, both deck directions, unequal trims, all techniques, or physical-device behaviour.
- The tap is parallel and leaves the existing direct master-to-destination connection unchanged, but that topology alone does not prove that instrumentation has zero audible or timing impact. A matched tap-on/tap-off comparison is a mandatory next gate.
- No production DSP or audible signal routing was changed. The probe accesses private engine graph state through a verification-only structural cast; do not treat those private fields as a supported production API.
- Technique status: 24 technique schedule/control probes remain separate from rendered-PCM validation. One complete production transition capture has passed; **0 techniques have yet passed the full technique-specific PCM acceptance matrix**. Stage 1 remains open; detection remains blocked.
- Next sequence: (1) add downloadable CI PCM/WAV plus compact synchronized event-trace artifacts; (2) run matched tap-enabled/tap-disabled transparency captures and quantify differences; (3) define objective per-technique PCM metrics and validate phrase fade in both deck directions, at both sample rates and multiple trim levels; (4) extend the first tranche to the remaining six techniques; (5) proceed to FX-tail and full-track/device gates. Do not advance to detection until Stage 1 acceptance is met.


## Production PCM export CI result — 1 January 2027, 22:05 Singapore

- Added test-runner export of the captured production stereo Float32 PCM as a WAV file and a compact JSON trace, plus a GitHub Actions artifact-upload step. Commits: `fcaf44bb45616fa3fc1c92727e9c282549fbe7fa`, `24eec3e4420eef089a56b27d580ac622279234db`, and `27f19212d14ba78e9a1f12622f2d985941623e12`.
- CI run [53147397620](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53147397620) failed on its first attempt during the earlier generic PCM calibration: the worklet reported 1,024 missing frames. A rerun of the same commit passed calibration (22,144 contiguous frames, zero dropped), but then failed the **production phrase-fade capture** with 512 dropped frames. All preceding typecheck, unit tests, build and crossover render steps passed. The artifact upload and later lifecycle/sample-rate/mobile-emulation steps were skipped because the production capture step failed.
- This is not a WAV serialization failure: the capture-integrity assertion stops the runner before WAV/trace writing. No artifact from this run can be claimed as uploaded or inspected.
- The production probe still confirmed the real engine was running, scheduled `phrase_fade`, completed the transition without abort, handed off exactly once to the incoming track, and captured over five seconds at the production context's sample rate. It failed specifically because the AudioWorklet's observed `currentFrame` timeline jumped by 512 frames. The calibration rerun and production capture therefore show two separate non-zero-gap observations (1,024 and 512 frames) across attempts.
- Do **not** waive the zero-gap condition, fill missing frames with silence, or label the capture continuous. The worklet detects frame-index gaps; whether these represent browser/runner render-thread deadline misses, worklet scheduling starvation, or another harness interaction is not yet established. A passing calibration rerun does not clear the production-capture failure.
- Next: instrument bounded gap-range diagnostics (first/last missing frame and each gap length, with a strict cap) and compare capture timing against AudioContext time and a parallel analyser/reference. Run repeated production captures to determine whether gaps are repeatable and whether the tap/runner causes them. Preserve fail-closed behaviour. Only after a zero-gap capture can the WAV and JSON artifact be emitted and verified. Then perform the required matched tap-on/tap-off transparency experiment.
- Status correction: complete production phrase-fade capture was proven in earlier run [53146844696](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53146844696), but the new attempt to export reusable PCM artifacts is currently blocked by a reproducible-in-this-run frame-continuity failure. **No WAV/trace artifact is yet verified.** Full technique-specific PCM acceptance remains 0/24; Stage 1 remains open and detection remains blocked.


## PCM gap diagnostics added — 1 January 2027, 22:10 Singapore

- Added bounded frame-gap range reporting to the test-only capture worklet. It records each observed missing interval as an absolute `[startFrame, endFrame)` pair, caps retained ranges at 64, and exposes whether the diagnostic list was truncated. Total dropped-frame counting and fail-closed continuity checks are unchanged.
- Updated the TypeScript capture result and production phrase-fade failure report to include the ranges. This should distinguish one long discontinuity from multiple short render-quantum gaps without allocating an unbounded diagnostic list.
- Commits: `cc060e05f1a364694e9734e30a31066119ce303e`, `452d3d8b779526cd14b6db856a9e75d6d154e7cf`, `3d45dd81e762a60a0e9d75c635a1b41411c29bf9`.
- These are diagnostics only; they do not repair, interpolate, or conceal missing PCM. No production audio graph/DSP changed. The new diagnostics still require CI execution before their behaviour is considered verified.
- Next: run the updated branch-head CI, inspect the absolute gap ranges, then isolate whether the gap is correlated with transition scheduling, capture tap attachment, or browser render scheduling. Do not attempt the WAV export until a full zero-gap capture passes.


## PCM export and CI closure — 1 January 2027, 22:20 Singapore

- Fixed the TypeScript metrics serialization for gap diagnostics by storing gapRanges as JSON text in the scalar-only metrics record. Fix commit: eae1ffdb405955e72ff030ee3e9c127e2483f619.
- Push CI run [53148317546](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53148317546) (run 1839, exact branch head eae1ffdb405955e72ff030ee3e9c127e2483f619) completed with overall conclusion **success**.
- Passed on that run: TypeScript typecheck, unit tests, production build, Chromium production crossover render, generic bounded PCM calibration, complete production phrase-fade PCM capture, artifact upload, real-engine lifecycle, explicit 44.1 kHz, explicit 48 kHz, and 4× CPU-emulation lifecycle.
- Downloaded and inspected artifact production-phrase-fade-pcm-and-trace. The WAV is valid stereo IEEE Float32 little-endian at 44.1 kHz, 238,976 frames (about 5.42 seconds). Both channels contain finite signal; measured absolute sample peak is about 0.747. The trace reports zero dropped frames and zero gap ranges. This establishes a clean saved capture for this one phrase-fade run, not audible/musical quality or full technique acceptance.
- Important intermittent failure remains: separate PR-triggered run [53148319779](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53148319779), on the same commit, failed generic PCM calibration with 1,536 dropped frames. Its phrase-fade and later steps were skipped. The push run's clean capture therefore does not establish deterministic capture continuity across CI invocations. Keep the zero-gap gate; do not suppress or fill gaps.
- 44.1 kHz and 48 kHz checks passed on the push run. The 4× CPU-emulation lifecycle check also passed. CPU emulation is not physical-device validation.
- The WAV/trace is only one phrase-fade capture. The trace maps capture and scheduled transition boundaries; it is not a dense sample-accurate engine event log. The samples have not been used to prove envelope accuracy, perceptual quality, true peak, FX tails, or tap transparency.
- Next: (1) rerun/diagnose the PR-triggered intermittent calibration gap and preserve exact gap-range evidence; (2) implement a matched tap-on/tap-off transparency test with deterministic source material, identical production graph/engine setup and aligned sample windows; (3) validate that test's repeatability before using capture samples for technique acceptance; (4) then expand production PCM capture to phrase fade in both deck directions, multiple trims and both sample rates, followed by the other six first-tranche techniques.
- No production DSP or audible signal routing changed in this step. No Detection or DJ-technique phase work starts. Full technique-specific PCM acceptance remains **0/24**; Stage 1 remains open. PR #5 remains draft/unmerged; main remains untouched.


## PCM calibration retry result and investigation reset — 1 January 2027, 22:35 Singapore

- Retried failed CI run [53148926906](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53148926906) on the same commit `680b7fcbb7fa05f528ccf9b602ffcb85bedbcb0f`. Retry attempt 2 also failed at generic PCM calibration. TypeScript, unit tests, production build and Chromium production crossover render passed; production transition capture and later lifecycle/sample-rate/mobile-emulation steps were skipped.
- The retry recorded **2,432 missing frames**, one absolute interval **[128, 2560)** at 48 kHz (about 50.7 ms). It captured 22,144 frames, with first frame 0 and last frame exclusive 24,576. This differs from the earlier attempt's single 512-frame interval [1152, 1664), so the discontinuity is not a fixed-size or fixed-position loss.
- The calibration runner starts a real-time `AudioContext`, attaches the test-only AudioWorklet to a known 997 Hz tone, starts capture, waits 450 ms, and checks the worklet's `currentFrame` continuity. The production master tap uses the same worklet and strict continuity gate. This evidence narrows the problem to the real-time browser capture/render timeline, but does **not** identify whether the gap is an actual output underrun, AudioWorklet scheduling starvation, headless Chromium virtual-device behaviour, or instrumentation-induced scheduling pressure.
- Do not infer that the production DJ engine has an audio glitch from this calibration-only failure. Conversely, do not call the capture path reliable or use a non-contiguous recording for technique acceptance. The earlier clean production phrase-fade artifact remains a single-run result and is not a repeatability proof.
- Next engineering experiment: separate **capture continuity** from **capture fidelity**. Add a minimal worklet timeline probe with no sample-buffer copy, then compare it against the current bounded-copy worklet under the same deterministic calibration source and runner. Record callback count, first/last `currentFrame`, context time/output timestamp where supported, and wall-clock duration. Repeat each condition several times. If both worklets show gaps, investigate Chromium/headless audio-clock scheduling and CI environment before changing production graph or capture code. If only the copying worklet gaps, investigate memory bandwidth/allocation/transfer pressure and reduce real-time work without weakening the gap gate.
- Keep the production master-to-destination edge unchanged. Do not add retries that silently accept a later clean run, interpolate missing samples, insert silence, or suppress failed attempts. Report each attempt and preserve the zero-gap acceptance requirement.
- No production DSP or signal routing changed. Technique-specific PCM acceptance remains **0/24**; Stage 1 remains open; Detection and DJ-technique intelligence remain blocked. PR #5 remains draft/unmerged and `main` remains untouched.


## No-copy AudioWorklet timeline isolation probe added — 1 January 2027, 22:11 Singapore

- Added a second test-only AudioWorklet processor, `dj-pcm-timeline-probe`, that observes `currentFrame`, callback count, rendered-frame count and the first detected discontinuity. It does not allocate a sample buffer, copy PCM samples, or transfer a large buffer.
- Updated the 48 kHz calibration browser entry to run this no-copy probe first on the same known-tone source graph, then run the existing bounded PCM-copy capture in the same AudioContext. The report records both outcomes so a failure can distinguish a timeline gap present before PCM copying from a gap that appears only in the copying path.
- Implementation commit: `d2ffcad4018f5d8d30a8430b7e886dc859e522cb` (`test: isolate AudioWorklet timeline from PCM copy overhead`).
- This is a diagnostic experiment, not a fix. It does not alter production DSP, production routing, or the zero-gap acceptance rule. The timeline probe itself still runs in a real-time headless Chromium AudioContext and therefore cannot by itself prove audible output continuity on physical hardware.
- The prior retry on run [53148926906](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53148926906), attempt 2, failed calibration with 2,432 missing frames in `[128, 2560)`; the previous attempt recorded 512 missing frames in `[1152, 1664)`. Typecheck, unit tests, production build and Chromium production crossover render passed before the calibration failure. Phrase-fade PCM capture and later steps were skipped.
- Next: execute the updated browser test repeatedly. If the no-copy probe also detects gaps, investigate the Chromium real-time audio clock/runner and test with an alternate supported output backend or a deterministic offline capture path. If the no-copy probe is contiguous but the copy path gaps, profile and simplify the capture worklet. Do not infer actual production underruns solely from a headless probe, and do not waive any detected discontinuity.
- Stage 1 remains open. Technique-specific PCM acceptance remains **0/24**. Detection and DJ-technique intelligence remain blocked. PR #5 remains draft/unmerged; `main` remains untouched.


## Warmed-up calibration passes; production timeline still gaps — 1 January 2027, 22:45 Singapore

- CI run [53150301505](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53150301505) passed TypeScript, unit tests, production build, Chromium production crossover rendering, and the 48 kHz PCM calibration after a 150 ms live-clock warm-up.
- Calibration evidence: no-copy probe **169 callbacks / 21,632 frames / 0 dropped frames**, first frame 8,704, last exclusive frame 30,336. PCM-copy capture **21,632 frames / 0 dropped frames**, finite samples, peak 0.0990, PCM RMS 0.0700 versus analyser RMS 0.0700. This supports calibration-path correctness for this run only.
- The same run then exercised the real production `phrase_fade`. All engine lifecycle checks passed: running AudioContext, outgoing track playback, transition scheduling and completion, and exactly one handoff to the incoming track. The capture was about 5.40 seconds.
- However, the **production no-copy timeline probe itself failed** with **512 missing frames** in `[34560, 35072)` (1,864 callbacks, 238,592 observed callback frames). The PCM copy capture was running in parallel, so this does not yet prove whether the second worklet's load contributed to the timeline discontinuity. The workflow correctly rejected the capture and skipped later gates. No production phrase-fade PCM artifact was accepted.
- Diagnostic commits:
  - `408ad461263f55a1b7f5cd21b1f5b5c5c06ccb45`: added a timeline-only mode to the production transition harness, allowing the same production transition to run with the no-copy probe but without attaching the PCM-copy worklet.
  - `68bbe529412d47de1db1529605fa285b381f2f88`: corrected the timeline-only test type declaration.
  - `b19e98cb932311429208dbc408a8360d6cc414e0`: added a CI step to run the production timeline-only diagnostic before the paired PCM capture.
- Next: compare the timeline-only production run with the paired run. If timeline-only is contiguous but paired capture gaps, the second worklet/copy path is implicated. If timeline-only also gaps, investigate production graph scheduling, transition CPU load, and the CI real-time backend. The zero-gap gate remains unchanged.
- This is diagnostic progress, not a production DSP fix. Technique-specific PCM acceptance remains **0/24**. Stage 1 remains open; detection and DJ-technique intelligence remain blocked. PR #5 remains draft/unmerged and `main` remains untouched.

## 1 January 2027 — production timeline-only result

The workflow for branch head `8027fe813b3bd5a9dc433ba78f9c8779dc5a77c8` completed with the following evidence:

- Typecheck, unit tests, production build and Chromium production crossover render passed.
- Bounded PCM calibration passed at 48 kHz. Its no-copy probe observed 169 callbacks / 21,632 frames with zero gaps; the PCM tap also captured 21,632 frames with zero dropped frames, finite samples, peak 0.0990 and RMS 0.0700 matching the analyser reference.
- The production `phrase_fade` timeline-only run failed despite having no PCM-copy tap attached: 1,857 callbacks / 237,696 observed frames, with 896 missing frames in `[35072, 35968)`.
- Production transition scheduling, completion and the single incoming-track handoff passed before the timeline assertion failed.

Interpretation: the PCM-copy tap is not the sole cause of the production timeline discontinuity. This does not yet prove that the audible production output itself dropped those samples: the current diagnostic observes the AudioWorklet callback frame clock on a parallel silent-output branch. It does prove that the production-only probe cannot currently satisfy its continuity gate. Do not accept the phrase-fade PCM capture or mark any technique PCM-accepted on this evidence.

The timeline-only path is now actually wired through both the browser entry and Node runner in commit `8027fe813b3bd5a9dc433ba78f9c8779dc5a77c8`. The earlier paired capture step is skipped when this isolated test fails, as intended.

### Next diagnostic

Instrument the timeline probe to retain gap count, last gap and largest gap (not just the first gap), and record callback quantum sizes. Then compare repeated production timeline-only runs with the generic calibration in the same Chromium job. Do not change production audio scheduling or relax the zero-gap gate until the measurement establishes whether the jump is a real render discontinuity, a graph-pull/clock behaviour, or a harness observation error.



## 1 January 2027 — dynamic completion wait and repeat production timeline failure

- Branch head under test: `9529eab0ee4f7502a1301f2a640d064a4226d7ba` (`test: wait for scheduled phrase transition completion`).
- CI run [53151359199](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53151359199) completed **failure**. Typecheck, unit tests, production build, Chromium production crossover render and bounded 48 kHz PCM calibration all passed.
- The previous fixed 15-second wall-clock completion deadline was no longer the blocker. The updated production harness waited from the scheduled transition end, and the production engine passed its running-context, outgoing-track, phrase-fade scheduling, scheduled completion and exactly-one-handoff checks. The completion check reported context time 13.883 s against scheduled end 13.875 s.
- The isolated production timeline-only probe still failed: **4,517 callbacks / 578,176 observed frames / 384 dropped frames / one gap**, with largest gap 384 frames, callback quantum fixed at 128 frames, and gap **[46,976, 47,360)**. At 48 kHz this is an 8 ms discontinuity. No PCM-copy tap was attached in this mode.
- The generic 48 kHz calibration in the same CI job passed: 169 callbacks / 21,632 frames / zero dropped frames for both the no-copy timeline and PCM capture. Therefore the current evidence is not a universal failure of the calibration harness, but one clean calibration run is not enough to identify the production-path cause.
- Interpretation: the dynamic deadline corrected a test-harness timeout and allowed lifecycle assertions to complete; it did **not** fix the timeline discontinuity. The repeated single 384-frame gap in the production-only observer keeps the production timeline gate red. Because the observer is a parallel silent-output AudioWorklet branch, the gap is not yet proof of an audible master-output dropout. Do not accept phrase-fade PCM or any technique on this evidence.
- Next investigation: compare production graph and observer timing with a minimal source-to-destination baseline in the **same AudioContext**, then isolate graph topology/load (master tap branch versus direct destination, with and without the production deck/FX graph). Record exact frame intervals and context/wall-clock timing for each condition. Keep the strict zero-gap gate; do not interpolate, suppress or retry away gaps. Only change production routing if a controlled comparison ties the discontinuity to that routing.
- No production DSP or routing changed in this commit. Technique-specific PCM acceptance remains **0/24**; Stage 1 remains open; detection and DJ-technique work remain blocked. PR #5 remains draft/unmerged and `main` remains untouched.


## Repeat CI confirmation — 1 January 2027

- Follow-up push run [53151580997](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53151580997), on the documentation-only checkpoint commit `c60f9c33326fe5dfb35149a2cd93df415a6b1f9a`, again passed typecheck, unit tests, production build, Chromium crossover rendering and generic 48 kHz calibration.
- The production timeline-only step again failed after the production transition completed and handed off exactly once. It observed **1,860 callbacks / 238,080 frames / 512 dropped frames / one gap**, largest gap 512 frames, fixed 128-frame callback quantum, at **[37,632, 38,144)**. At 48 kHz this is about 10.67 ms.
- Across the two latest consecutive production-only runs, the gap is a single discontinuity but its location and length vary (first: 384 frames at [46,976, 47,360); second: 512 frames at [37,632, 38,144)). This variability argues against treating it as a deterministic fixed-offset arithmetic bug. It still does not distinguish an actual render starvation from the observer branch or headless Chromium's real-time output scheduling.
- The second run also confirms that the previous dynamic completion wait is working: the scheduled transition ended at context time 5.921 s and the engine was observed completed at 5.962 s; the incoming track became active and the advancement callback fired exactly once.
- Next controlled experiment remains: measure a minimal source-to-destination AudioWorklet baseline and the production graph in the same AudioContext, then compare an observer branch with a pass-through inline probe. Capture context time and wall-clock timing around each gap. No production graph edits until this isolates the cause. No gap suppression/retry/interpolation.


## Follow-up diagnostic result — CI run 53151693611

- The documentation-only follow-up run [53151693611](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53151693611) completed with failure at the production timeline-only gate. Typecheck, unit tests, production build, Chromium crossover render and generic 48 kHz capture calibration all passed.
- Production phrase_fade completed and handed off exactly once. The no-copy observer reported **6,781 callbacks / 867,968 observed frames / 384 dropped frames / one gap**, with 128-frame callback quanta and gap **[43,008, 43,392)**. At 48 kHz this spans 8 ms.
- The observed gap occurred while the production phrase-fade test was active, but the observer is still a separate silent-output AudioWorklet branch attached to the master node. Current evidence cannot distinguish a shared render-thread/context scheduling discontinuity from branch-specific observation/topology behaviour. It is not yet proof of a heard dropout.
- A diagnostic design constraint is now explicit: do not add a second observer to the same run and interpret that run as an unperturbed baseline. Instead, compare one probe at a time in the same live production AudioContext, using separate sequential windows: (A) minimal oscillator/constant-source → probe → destination; (B) production master → probe → destination. Record callback frame intervals, callback count, currentTime, and wall-clock elapsed time for each window. Preserve the same 128-frame/zero-gap acceptance rule.
- No production routing or DSP changed. The transition lifecycle is green, the timeline gate remains red, and PCM/technique acceptance remains 0/24.


## Same-context baseline result — CI run 53152576906

- Branch head under test: `cbf4bb1984461393fec87ef62f731d31c909ef60` (`test: add same-context timeline baseline`).
- CI run [53152576906](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53152576906) completed **failure**. Typecheck, unit tests, production build, Chromium crossover rendering and generic bounded 48 kHz PCM calibration passed. The production phrase-fade capture and later lifecycle/sample-rate/CPU-emulation steps were skipped because the timeline-only gate failed first.
- The new sequential same-context baseline did **not** pass. While the production engine was playing its outgoing demo track in a running 48 kHz AudioContext, a minimal constant-source → timeline-probe → destination branch reported **417 callbacks / 53,376 observed frames / 512 dropped frames / one gap**, at **[33,664, 34,176)** (about 10.67 ms). Callback quantum remained 128 frames.
- The generic calibration earlier in the same job still passed (169 callbacks / 21,632 frames / zero dropped frames for its no-copy probe; its PCM stream was also contiguous and matched the analyser RMS). The minimal same-context baseline therefore shows that the gap is not exclusive to tapping the production master branch. It does not establish whether the cause is the active production graph's shared render load, Chromium/headless output scheduling, or another AudioContext-level effect.
- This result invalidates the previous experiment's hoped-for clean baseline-vs-production comparison: the baseline condition itself is red. The baseline currently runs while the production engine graph is active, so it is not a graph-free context baseline. It is only a minimal diagnostic branch within the live engine context.
- Next experiment: separate context-level scheduling from production-graph load. Run a minimal probe in a fresh AudioContext before starting the engine, then run a minimal probe in the engine context while idle/paused, then while the production track is playing, each in its own non-overlapping window. Capture the full gap list and elapsed context/wall-clock durations, not just the first gap. Keep the zero-gap criterion and do not infer audible dropout from the observer timeline alone.
- No production DSP or routing changed. Technique-specific PCM acceptance remains **0/24**; Stage 1 remains open. Detection and DJ-technique work remain blocked behind audio-engine verification. PR #5 remains draft/unmerged; `main` remains untouched.


## Fresh-context timeline and PCM capacity diagnosis — CI run 53153799518

- Branch head under test: `db099286fbae357a4b6986ec7bd4477698e241fd` (`test: compare fresh and live audio context timelines`). CI run [53153799518](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53153799518) completed **failure**.
- Typecheck, unit tests, production build, Chromium crossover render and generic 48 kHz PCM calibration passed. The timeline-only production test also passed its same-context minimal baseline and production-master probe:
  - Fresh 44.1 kHz context: 417 callbacks / 53,376 frames, but **896 dropped frames** in [128, 1,024) during startup. This is an environment-sensitive startup observation, not a clean baseline.
  - Live production context minimal branch: 417 callbacks / 53,376 frames / **zero dropped frames**.
  - Production master timeline branch: 6,363 callbacks / 814,464 frames / **zero dropped frames**, fixed 128-frame quantum. Phrase-fade scheduling, completion and exactly-one handoff also passed.
- The subsequent paired PCM-copy capture failed with **339,152 dropped frames**, reporting one 384-frame discontinuity at [44,288, 44,672). Inspection identified a separate deterministic harness defect: the phrase-aligned transition was scheduled to start at context time ~16.445 s and end ~20.316 s; the capture ran from ~2.278 s to ~20.651 s (about 18.37 s), but the preallocated capture buffer was capped at only 12 seconds. The reported dropped-frame total therefore includes capacity overflow and cannot be interpreted as 339,152 missing render frames. The single 384-frame gap remains a real observation to investigate; do not discard it.
- Corrective harness change: increase the bounded production PCM allocation from 12 to 30 seconds and increase the tap's wall-clock timeout from 20 to 30 seconds. At stereo Float32 this remains bounded (about 10.6 MiB at 44.1 kHz or 11.5 MiB at 48 kHz), while covering the current phrase-aligned wait plus transition and post-roll. The strict zero-gap and no-overflow assertions remain unchanged.
- This fixes the known buffer-capacity mismatch only; it does **not** claim the 384-frame discontinuity is solved. Re-run the production capture and inspect actual gap ranges after the capacity fix. The no-copy timeline result is currently green in this run; PCM-copy capture repeatability remains unresolved.
- No production DSP or routing changed. Technique-specific PCM acceptance remains **0/24**. Stage 1 remains open; detection and DJ-technique intelligence remain blocked. PR #5 remains draft/unmerged; `main` remains untouched.


## Latest production PCM capture failure — CI run 53154396510

- Tested commit: `0e5b4e836ed0c0bf47171ee9265eb71d69ef3455` (`test: size PCM capture for phrase-aligned transition`). Push run [53154396510](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53154396510) completed **failure**; PR workflow run [53154401083](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53154401083) on the same commit also completed failure.
- Passed before the failure: TypeScript, unit tests, production build, Chromium crossover render, generic 48 kHz PCM calibration, and the separate production timeline-only diagnostic. Later artifact upload, lifecycle, explicit sample-rate and CPU-emulation steps were skipped.
- The timeline-only production diagnostic completed the phrase fade and exactly-one handoff, then reported **6,367 callbacks / 814,976 frames / zero dropped frames / zero gaps**, with fixed 128-frame quanta. Its capture window was context time 2.0811–20.4626 s; scheduled transition was 16.2443–20.1153 s.
- The paired PCM-copy capture also completed the phrase fade and exactly-one handoff, and confirmed the captured sample rate and >4 s programme window. It failed the strict continuity assertion with **512 dropped frames**, one gap **[34,560, 35,072)**, and no buffer overflow. At 44.1 kHz this is approximately 11.61 ms. This is not the previous 12-second capacity-overflow condition: the buffer was increased to 30 seconds, and `limitExceeded` was not the reported cause.
- This paired result is important: a no-copy timeline observer in a separate run was clean, while the sample-copying worklet in the PCM run recorded a discontinuity. It raises (but does not prove) the possibility that the PCM tap's real-time copy workload, large preallocation, silent-output branch topology, or its gap-accounting logic contributes to the observation. It does **not** establish an audible dropout in the direct production destination path.
- Current PCM worklet implementation uses one preallocated stereo Float32Array and a per-frame JavaScript loop copying left/right samples in `process()`; the tap is a parallel branch from the production master, with a silent output connected to destination. It detects a gap by comparing `currentFrame` with `lastProcessedFrameExclusive`. Inspect whether this detector is measuring missed render quanta, a branch-specific scheduling effect, or another condition. Do not assume the copying loop is the cause without a controlled test.
- Exact failure from the job log: `production PCM capture has no gaps or overflow (dropped=512, ranges=[{"startFrame":34560,"endFrame":35072}], truncated=false)`. The failure is at `scripts/verification/production-transition-pcm-browser-entry.ts` continuity assertion (current branch line must be checked).
- Immediate next experiment: isolate tap workload/topology from production rendering using matched conditions and one observer at a time. Compare (1) no tap, (2) timeline-only worklet, (3) PCM tap with copy disabled but identical node topology, and (4) PCM tap with copy enabled. Keep identical deterministic fixture, context rate, capture interval and transition schedule. Record worklet callback/currentFrame intervals, wall-clock elapsed time, AudioContext.currentTime, CPU/long-task observations and PCM integrity. Do not add a second observer concurrently and treat it as an unperturbed baseline.
- Consider a lower-overhead capture implementation only after the experiment: fixed-size transferable chunk pool or SharedArrayBuffer ring buffer if cross-origin isolation is available; typed-array bulk copies rather than per-sample JS assignments; no render-thread logging/FFT/await; explicit overflow accounting. Any implementation change must retain strict continuity and bounded-memory checks.
- No production DSP or production routing changed. The 30-second capacity correction remains useful but did not solve the observed gap. PCM technique acceptance remains **0/7 first tranche and 0/24 overall**. Stage 1 remains open; detection and technique intelligence remain blocked. PR #5 remains draft/unmerged; `main` remains untouched.


## Successful repeat capture and artifact inspection — CI run 53155390042

- Documentation-only commit under test: c4e314668dfece5336afd0f1dac48dff25492e87. Push run [53155390042](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53155390042) completed **success**. All workflow steps passed: typecheck, unit tests, production build, Chromium crossover render, generic PCM calibration, production timeline-only probe, complete production phrase-fade PCM capture, artifact upload, real-engine lifecycle, explicit 44.1 kHz and 48 kHz runs, and 4× CPU-emulation lifecycle.
- The phrase-fade PCM step passed with a zero-gap capture. Uploaded artifact: production-phrase-fade-pcm-and-trace (artifact ID 18407199222, SHA-256 d1b0b47784377271520acacbcdd635076dc61ae2dce32a908df2d1b69a4bc2cb). It contains production-phrase-fade-f32.wav and production-phrase-fade-trace.json.
- Independently inspected the downloaded artifact. WAV is stereo IEEE Float32 little-endian, **44,100 Hz**, **868,736 frames**, **19.6992 s**. Every sample is finite. Peak = **0.8095443**; whole-capture RMS = **0.1060199**; L/R RMS = **0.1058914 / 0.1061481**. Trace reports **zero dropped frames**, no gap ranges, no truncation and no buffer-limit overflow; first/last sample frames are **45,952 / 914,688**.
- Trace event times: capture start **1.15229 s**; scheduled transition start **16.52587 s**; scheduled end **20.39683 s**; capture stop **20.74122 s**. This yields about **15.484 s pre-roll** and **344 ms post-roll**. The long pre-roll is expected from phrase-boundary scheduling, not an overrun.
- This is genuine raw PCM from the real production DjAudioEngine.executeTransition() phrase-fade path, captured at the post-master node. It establishes that the current capture implementation can produce a complete contiguous artifact in this CI environment.
- However, the same 30-second capture implementation failed in the immediately preceding run 53154396510 with one 512-frame gap at [34,560, 35,072). A subsequent clean run does not explain that intermittent observation or prove repeatability. The harness must not be declared robust based on one green capture. The exact gap may reflect capture-branch load/topology, AudioWorklet scheduling, or a real rendering issue; current evidence does not distinguish them.
- This capture is **not** technique-specific fade-envelope acceptance: no independent incoming/outgoing reference channels are recorded, and this run does not establish fade law, audible smoothness, musical quality, or tap transparency. Technique PCM acceptance remains **0/7 first tranche and 0/24 overall**.
- Next: obtain Claude's adversarial assessment of the intermittent gap and capture architecture. Then run controlled one-observer-at-a-time instrumentation tests and repeated phrase-fade capture at both rates. Keep production DSP/routing unchanged until evidence identifies a production defect. Stage 1 remains open; detection and technique intelligence remain blocked.


## Follow-up: repeated intermittent PCM gap — CI run 53156122883

- Latest head under test: `460005021b2aca7a88fe4c18d228a0443df49f42`. Push CI run [53156122883](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53156122883) completed **failure**. Typecheck, unit tests, production build, Chromium crossover render and generic bounded PCM calibration passed. The failure remains isolated to the complete production phrase-fade PCM capture; artifact upload and later lifecycle/sample-rate/mobile-emulation steps were skipped.
- The production phrase-fade lifecycle still completed, including exactly one handoff to the incoming track. The PCM capture reported **384 dropped frames** in one range **[31,104, 31,488)**, with `truncated=false`. At 44.1 kHz this is **8.71 ms**. This is a distinct observation from the earlier 512-frame gap and the intervening zero-gap capture.
- Important new diagnostic detail: in the same run's `DJ_TRANSITION_TIMELINE_ONLY=1` invocation, the fresh-context minimal timeline baseline reported **896 dropped frames** in one gap, and the same-context minimal baseline reported **512 dropped frames** in one gap. The production-master timeline-only probe later reported **zero gaps** across 6,367 callbacks / 814,976 frames, fixed 128-frame quanta. These probes were sequential, not simultaneous.
- The minimal baseline gaps are currently only written into diagnostic details; the harness does not assert on them. Therefore the log lines prefixed `PASS: fresh-context minimal baseline` and `PASS: same-context minimal baseline` mean the probe completed and returned metrics, **not** that the baseline was contiguous. Do not describe those baseline observations as passes for continuity.
- The current PCM worklet infers missing frames from `currentFrame > lastProcessedFrameExclusive`. The timeline probe uses the same general inference. The 896/512-frame minimal-baseline gaps, zero-gap production timeline-only result, and 384-frame PCM gap demonstrate inconsistent observations across topology/run windows. They do **not** establish that the direct master-to-destination signal audibly dropped out; equally, they do not justify waiving the PCM capture failure.
- No production audio/DSP/routing change is justified by this evidence. The next experiment must isolate observer topology and capture-copy cost, one observer at a time, with repeated runs and matched event windows: (1) direct destination baseline with no observer, (2) minimal timeline observer, (3) identical PCM-worklet topology with copying disabled, (4) PCM copying enabled. Record each probe's callback/currentFrame sequence and context state, plus independent output evidence if feasible. Keep baseline gap counts visible and classify probe completion separately from continuity.
- The prior zero-gap artifact from run 53155390042 remains valid evidence that a contiguous PCM capture is possible, but the new failure means repeatability is still unproven. Technique-specific PCM acceptance remains **0/7 first tranche and 0/24 overall**. Stage 1 remains open; detection and technique intelligence remain blocked. PR #5 remains draft/unmerged; `main` remains untouched.


## Repeat successful production PCM capture — CI run 53156361479

- Documentation/audit commit under test: `2a3027bcbcd6b841f565456f8b2aeab4861e7626`. Full CI [53156361479](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53156361479) completed **success**: typecheck, unit tests, production build, Chromium crossover render, generic PCM calibration, timeline-only probe, production phrase-fade capture, artifact upload, real-engine lifecycle, explicit 44.1 kHz, explicit 48 kHz, and 4× CPU-emulated lifecycle all passed.
- Downloaded and independently inspected artifact `production-phrase-fade-pcm-and-trace` (artifact ID `18408607384`). GitHub SHA-256 digest and local ZIP SHA-256 both equal `15cdc0be1c508cf0b6df30a12048aef9721d106638148925a91fdc855a0498b7`.
- WAV: stereo IEEE Float32, 44,100 Hz, 238,592 frames, 5.410249 s, all samples finite; peak 0.74702382; whole-file RMS 0.08421218; left RMS 0.08426626; right RMS 0.08415805.
- Trace: capture frames [34,432, 273,024), 0 dropped frames, no gap ranges, `truncated=false`, `contiguous=true`, `limitExceeded=false`. Capture context interval 0.891066–6.191020 s; transition scheduled 1.980771–5.851739 s; pre-roll 1,200 ms; post-roll 339.282 ms. Transition completed and the capture artifact was successfully uploaded.
- This is a second independently inspected zero-gap production phrase-fade artifact, following the earlier 19.699 s capture. It proves the capture path can again produce a finite, stereo, contiguous WAV and synchronized event trace. It does **not** resolve intermittent failures: prior CI runs reported 512-frame and 384-frame PCM gaps, and minimal timeline baselines reported 896/512-frame gaps. Repeatability and cause remain open.
- The new WAV's capture duration is 5.41 s, not the earlier 19.70 s; these are different capture windows/fixtures and their aggregate RMS/peak values are not directly comparable as a quality trend. Neither artifact alone establishes fade-law accuracy, tap transparency, bass transfer, true peak, FX behaviour, or audible quality.
- Acceptance unchanged: 24/24 technique schedule probes executed; **0/7** first-tranche and **0/24** overall technique-specific rendered-PCM acceptance. Stage 1 remains open. Detection and technique-intelligence phases remain blocked. PR #5 remains draft/unmerged; `main` untouched.
- Next: run the matched no-observer / timeline-only / copy-disabled PCM topology / copy-enabled PCM topology experiment repeatedly with the same deterministic event window. Preserve each observer's callback timeline and output evidence; do not suppress gaps or treat a green full CI run as proof of capture repeatability.


## Latest PCM capture failure and diagnostic-label correction — 1 January 2027

- Latest head before this follow-up: `f3a396e0912d8dc40265ff9b9c06f0583be3badf`. Both push CI [53157509014](https://github.com/fakeguru69/DJ-Mix/actions/runs/53157509014) and PR CI [53157514624](https://github.com/fakeguru69/DJ-Mix/actions/runs/53157514624) completed **failure** at the production phrase-fade PCM continuity gate. Typecheck, unit tests, production build, Chromium production crossover render, bounded PCM calibration and production timeline-only diagnostic all passed. PCM artifact upload and subsequent lifecycle / sample-rate / 4× CPU checks were skipped.
- The production transition itself completed and handed off exactly once. The PCM artifact was rejected because the post-master capture worklet reported **384 missing frames** in `[49,152, 49,536)`, equivalent to **8.71 ms at 44.1 kHz**. The capture contained 19.68 s, but no artifact was accepted or uploaded for this run.
- The timeline-only run in the same CI job reported a fresh-context minimal baseline gap of **896 frames** in `[128, 1,024)`, a same-context minimal baseline with zero gaps, and a production-master timeline-only observation with zero gaps over **6,367 callbacks / 814,976 frames**. These are sequential windows, not simultaneous comparisons. The 384-frame PCM gap therefore remains a strict capture failure; the zero-gap timeline observation does not disprove it or establish destination audibility.
- Harness reporting correction: minimal-baseline observations are diagnostic metrics, not acceptance checks. The browser runner previously prefixed every detail with `PASS:`, making a baseline with nonzero dropped frames look like a continuity pass. The follow-up changes mark these lines `DIAGNOSTIC:` and explicitly print `continuity=PASS/FAIL`; actual assertions retain the `PASS:` prefix. This is a reporting correction only: it does not change production DSP, routing, observer topology, gap detection, or acceptance thresholds.
- No production audio change is justified. Next experiment remains the matched, repeated observer-topology matrix: no observer; timeline-only; PCM topology with copying disabled; PCM topology with copying enabled. Keep capture duration, fixture, transition schedule and sample rate matched; retain raw callback/frame evidence and independent destination evidence. Do not suppress, interpolate or waive any gap.
- Stage 1 remains open. Schedule/control coverage remains 24/24 exercised, but technique-specific rendered-PCM acceptance remains **0/24**. Detection and technique-intelligence phases remain blocked. PR #5 remains draft/unmerged; `main` untouched.


## Repeated PCM capture failures and matched no-copy PCM topology experiment — 1 January 2027

- Commit under test: `04373daa90175576c2fec757dc228b74f18a5725`. Push CI [53159104967](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53159104967) and PR CI [53159115527](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53159115527) both completed **failure** at the strict production phrase-fade PCM continuity assertion. Typecheck, unit tests, production build, Chromium crossover render, bounded PCM calibration, and the separate production timeline-only probe passed in both workflows. Later artifact upload, lifecycle, explicit sample-rate and 4× CPU steps were skipped.
- Push PCM capture reported **512 dropped frames** in `[46,464, 46,976)`; PR PCM capture reported **512 dropped frames** in `[35,456, 35,968)`. Each is about **11.61 ms at 44.1 kHz**, with no reported capture-buffer overflow. Both production transitions completed, scheduled fade completion and exactly-one deck handoff passed, and captures spanned the full transition plus programme context.
- The two separate timeline-only production probes reported zero gaps: push **6,263 callbacks / 801,664 frames**, PR **6,364 callbacks / 814,592 frames**, fixed 128-frame quanta. The fresh-context minimal baseline was non-contiguous in both: push **1,792 dropped frames**; PR **1,792 dropped frames**. The same-context minimal baseline was clean in the PR run (53,376 frames / zero gaps). The different sequential windows and context topologies prevent causal conclusions. These observations do not establish audible destination dropouts, but the PCM capture failures remain valid and strict.
- The diagnostic-label correction is verified in logs: baseline lines now show `DIAGNOSTIC:` and explicitly state `continuity=PASS/FAIL`, rather than being prefixed `PASS:` merely because the probe returned.
- Implemented the next controlled experiment without changing production DSP or routing: the test-only PCM worklet now accepts `copySamples=false`. It retains the same AudioWorklet node topology, silent output, preallocated stereo buffer, frame counters and gap detector, but skips reading/copying the input samples. The buffer allocation remains deliberately identical, so this first comparison isolates the per-frame sample-copy loop rather than allocation cost. The browser entry validates rate, duration, continuity and overflow without claiming waveform validity in no-copy mode. CI runs this mode as its own sequential invocation before the ordinary copy-enabled capture.
- This experiment is diagnostic only. A green no-copy run would support (not prove) a copy-loop contribution; a red run would show that copying is not required to reproduce the gap under this topology. Neither result alone establishes destination audibility or tap transparency. Preserve strict zero-gap acceptance for both modes; do not weaken the existing copy-enabled gate.
- Next: compare the no-copy PCM-topology and copy-enabled results from the same commit, repeat if they disagree, then consider preallocation/transfer cost as a separate experiment. Keep 44.1 kHz and 48 kHz matched runs; do not alter production DSP without evidence.
- Stage 1 remains open. Schedule/control coverage is 24/24 exercised; technique-specific rendered-PCM acceptance remains **0/24**. Detection and technique-intelligence phases remain blocked. PR #5 remains draft/unmerged; `main` untouched.


## No-copy PCM topology result — copy loop is not required to reproduce the gap — 1 January 2027

- On commit `ea73174f1ce9f19b981378d8365d80c103ecfb64`, the new copy-disabled PCM-topology diagnostic completed in both CI workflows but its initial continuity assertion failed. Push run [53159530504](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53159530504) reported **512 dropped frames** in `[34,560, 35,072)`; PR run [53159535490](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53159535490) reported **384 dropped frames** in `[48,256, 48,640)`. Neither reported capture-buffer overflow.
- Crucially, the copy-disabled mode retained the same PCM AudioWorklet node topology, silent output, preallocated stereo buffer, counters and gap detector, but did not read/copy the input samples. A gap still occurred. Therefore the per-frame sample-copy loop is **not necessary** to reproduce this observation. This does not rule out allocation, branch topology, AudioWorklet scheduling, currentFrame accounting, production graph load, or a destination issue; it only narrows one hypothesis.
- The timeline-only production observer remained contiguous in the push run (6,356 callbacks / 813,568 frames / zero gaps), while the fresh-context and same-context minimal baselines reported 896 and 384 dropped frames respectively. The PR run's no-copy production PCM diagnostic also recorded a 384-frame gap. All windows were sequential; no single run establishes which subsystem caused the discontinuity.
- Harness adjustment: copy-disabled mode is now explicitly **diagnostic, not gating**. It reports continuity, dropped-frame ranges and overflow status but does not fail the workflow solely for a no-copy gap. This allows the following copy-enabled production capture to run in the same workflow and provide a matched comparison. The ordinary copy-enabled capture retains the strict zero-gap/no-overflow assertion. This does not relax Stage 1 acceptance.
- Next: run copy-disabled and copy-enabled PCM-topology captures consecutively on the same commit and compare exact ranges, frame windows and callback evidence. If copy-enabled is worse, quantify the delta across repeats; if both fail similarly, prioritize topology / scheduler / frame-accounting diagnosis. Do not change production DSP or routing.


## Matched PCM topology result and 4x CPU echo-tail regression — 1 January 2027

- Tested head: `8606a6a14d5d9ebefc95ae9a8a257e0af2b7231a`. Push CI [53159850717](https://github.com/fakeguru69/DJ-Mix/actions/runs/53159850717) and PR CI [53159856575](https://github.com/fakeguru69/DJ-Mix/actions/runs/53159856575) both completed **failure**, for different reasons. Typecheck, unit tests, production build, Chromium crossover render, bounded PCM calibration, production timeline-only diagnostic, no-copy PCM diagnostic, and the regular Chromium engine lifecycle passed in both workflows. Explicit 44.1/48 kHz lifecycle checks passed in the push workflow.
- Matched production phrase-fade result in the PR workflow: timeline-only production observer was contiguous (6,364 callbacks / 814,592 frames); copy-disabled PCM topology was contiguous for **238,976 frames / 5.419 s** at 44.1 kHz (zero gaps, no overflow); subsequent copy-enabled PCM capture failed strict continuity with **384 missing frames** in `[36,352, 36,736)` (**8.71 ms**). The production transition completed and handed off exactly once. This one matched run shows the copy-enabled observer can fail while the immediately preceding no-copy topology is clean; it does not establish causation or audible destination dropout. Earlier commits had copy-disabled gaps too, so copying is not a sufficient general explanation.
- Push workflow on the same commit produced a clean copy-enabled capture and uploaded artifact [18409681969](https://github.com/fakeguru69/DJ-Mix/actions/runs/53159850717). The WAV is stereo Float32, 44.1 kHz, **579,840 frames / 13.1483 s**, all finite, **zero dropped frames**, no gap ranges, no overflow, peak **0.8095443**, RMS **0.0992019**. The scheduled phrase fade began at context time **9.84461 s** and ended at **13.71558 s**. This proves a second valid contiguous production capture, but not repeatability: the same commit's PR run failed the copy-enabled continuity gate. The WAV's programme RMS profile was inspected in 0.5 s windows; it shows programme-level variation through the fade and handoff, but no technique-specific acceptance thresholds or independent reference fixture have yet been applied.
- The push workflow then failed its 4× CPU-emulated real-engine lifecycle at the post-filter Echo-tail assertion: both the pre-mute and post-mute measured tail values were **0.00e+0**. The same lifecycle assertion passed in the ordinary Chromium run on this commit (tail before **2.65e-4**, after **2.56e-4**). The failure is therefore a 4× CPU/emulation-specific reproduction in this run, not a general failure of the normal browser lifecycle. Other preceding 4× checks in that run—including transition inventory/schedule probes, crossfader PCM, echo/reverb tail tests, source disposal, and rapid-fader bound—passed before the later Echo-tail assertion. Do not assume CPU load is the cause until the measurement window, graph state, delay feedback and analyser timing are checked.
- No production DSP/routing change was made. Do not weaken the strict PCM gate or convert the 4× Echo assertion to a warning. Next actions: (1) make the Echo-tail test log its exact scheduled delay time, capture window, analyser peak/RMS and context state under normal and 4× runs; (2) establish whether the test measures a genuine post-filter delay return or samples before the delayed signal can arrive; (3) repeat the same 4× fixture before considering any production change; (4) repeat matched no-copy/copy-enabled PCM captures to quantify intermittency. Preserve raw artifacts and explicit failure ranges.
- Stage 1 remains open. Schedule/control probes: **24/24 exercised**. Technique-specific rendered-PCM acceptance: **0/24**. The phrase-fade capture path has additional contiguous observations but is not yet repeatability-accepted or technique-accepted. Detection and technique-intelligence phases remain blocked. PR #5 remains draft/unmerged; `main` untouched.


## Repeated matched capture result on documentation-updated head — 1 January 2027

- Commit under test: `5fde6d7ad08e701239a3cc64046360b3205741b3`. Both push CI [53160507311](https://github.com/fakeguru69/DJ-Mix/actions/runs/53160507311) and PR CI [53160510559](https://github.com/fakeguru69/DJ-Mix/actions/runs/53160510559) completed **failure** at the strict copy-enabled phrase-fade PCM gate. Typecheck, unit tests, production build, Chromium crossover render, bounded PCM calibration and production timeline-only diagnostics passed in both. In both workflows the production timeline-only observer was contiguous (push: 6,360 callbacks / 814,080 frames; PR: 6,360 callbacks / 814,080 frames).
- PR sequence: no-copy topology captured **238,592 frames / 5.410 s**, zero dropped frames; following copy-enabled capture failed with **384 dropped frames** in `[27,136, 27,520)` (8.71 ms). This repeats the prior PR pattern on the same code revision family.
- Push sequence: no-copy topology captured **866,944 frames / 19.659 s**, with **512 dropped frames** in `[43,392, 43,904)` (11.61 ms); following copy-enabled capture failed with **256 dropped frames** in `[42,752, 43,008)` (5.80 ms). Neither reported capture-buffer overflow. Both transitions completed and handed off exactly once.
- Interpretation: current evidence does **not** isolate the sample-copy loop as the cause. In some matched sequences no-copy is clean and copy-enabled fails; in this push sequence both fail, and the no-copy gap is larger. The common detector is based on AudioWorklet `currentFrame` versus the previous processed end frame, so it records a render-timeline discontinuity observed by that processor. It does not by itself prove a corresponding missing programme segment at the physical/browser destination. The production timeline-only observer can be clean in the same workflow while the PCM-topology processor sees gaps, reinforcing that observer topology and run variability matter.
- This run also shows why the capture modes must not be compared only by a single pass/fail: record exact capture duration, pre-roll, transition schedule, first/last frame, gap ranges, callback counts, browser context state and sample rate for every repetition. The current no-copy and copy-enabled captures are sequential and use separate test invocations; they are not simultaneous or sample-identical destination references.
- No code or DSP changes were made in this follow-up. Next experiment should be a repeated, balanced A/B/A/B matrix with the same deterministic fixture, exact transition start/duration, sample rate and capture duration; run at least three repetitions per mode and preserve every trace. Add an independent output/reference observation if possible. Keep the strict copy-enabled zero-gap gate. Do not switch to transferable buffers, SharedArrayBuffer, or change the production graph until the A/B result identifies a bottleneck.
- The 4× CPU Echo-tail failure from the previous checkpoint remains an independent open harness/FX question; it was not reached in these workflows because the earlier PCM gate failed. Do not conflate the two.


## Echo-tail lifecycle probe correction — 1 January 2027

- Commit: `f4b149668588795cb8934c4743d96ef3ad704cb7` — `test: trigger fresh echo before tail persistence measurement`.
- Source inspection confirmed the prior 4× Echo-tail test was reusing an Echo Freeze activation from before Slip Roll and loop lifecycle checks. Production `echo_freeze` ramps its deck delay-send from 0.95 to 0.001 over **four beats**. The intervening waits (Slip Roll, loop and pause setup) could consume that four-beat send window before the tail was sampled. This is a concrete test-timing flaw that can explain a zero-tail observation; it is not evidence that production Echo is broken.
- The lifecycle probe now triggers a **fresh Echo Freeze immediately before measurement**, derives the dotted-eighth delay interval from the fixture BPM, waits for two delay returns plus 50 ms, then pauses and measures the live post-filter FX bus. It records AudioContext state/time, trigger time, expected delay interval, and per-window RMS/peak before and after crossfader movement. The strict non-zero RMS assertion remains; it was not weakened.
- The test also retains the independent dry-gain mute and crossfader displacement checks. The probe still needs CI execution under ordinary and 4× CPU emulation before the correction can be accepted. The last known 4× failure on commit `8606a6a` remains unresolved until a fresh run passes with diagnostic measurements.
- This change only adjusts the verification harness, not production DSP/routing. The capture continuity issue remains independent and unresolved. Latest branch head after this change: `f4b149668588795cb8934c4743d96ef3ad704cb7`.


## CI isolation of independent engine tests — 1 January 2027

- Echo-tail timing correction was tested on commit `7a26d637aaa17ad9b443267f5f7de488266a687a` by push CI [53161153966](https://github.com/fakeguru69/DJ-Mix/actions/runs/53161153966) and PR CI [53161158712](https://github.com/fakeguru69/DJ-Mix/actions/runs/53161158712). Both passed typecheck, unit tests, production build, crossover render, bounded PCM calibration and production timeline-only probe, then failed at the strict copy-enabled phrase-fade PCM gate. Consequently neither reached the engine lifecycle or 4× CPU Echo-tail test; the Echo correction remains unverified.
- Push: no-copy topology contiguous for 238,080 frames / 5.399 s; copy-enabled failed with 512 dropped frames in `[36,736, 37,248)` (11.61 ms). PR: no-copy mode itself failed with 512 dropped frames in `[34,560, 35,072)`; copy-enabled then failed with the same 512-frame range. Both production timeline-only observers were contiguous (push: 6,349 callbacks / 812,672 frames; PR: 6,360 callbacks / 814,080 frames). Neither capture overflowed.
- Workflow change in commit `40bfdb625d2ca0a95821a1d03047fcec1c2eb3b9`: named the strict capture step `production_pcm_capture` and changed the four independent real-engine lifecycle/sample-rate/4× CPU steps to run whenever the PCM step was reached, even if that capture assertion failed. A skipped capture (e.g. due to earlier setup/build failure) still prevents dependent browser checks from running; cancellation still stops them. The job remains failed if strict PCM capture fails. This prevents one harness gate from masking independent DSP/lifecycle regressions and lets the corrected Echo test collect evidence.
- No PCM gate was relaxed and no production DSP/routing changed. The 4× Echo-tail test correction from `f4b1496` is still awaiting execution. The new workflow logic itself awaits CI validation.


## Independent engine checks now run after strict PCM capture failure — 2 January 2027

- Tested branch head: `f30031d0403622434cd3ec643f638a57d9e0212c`.
- Push workflow [53161437146](https://github.com/fakeguru69/DJ-Mix/actions/runs/53161437146) and PR workflow [53161445062](https://github.com/fakeguru69/DJ-Mix/actions/runs/53161445062) both completed with overall **failure**, because the strict complete phrase-fade PCM capture failed. This is expected under the unchanged zero-gap acceptance rule.
- The CI isolation change is verified: in **both** workflows, TypeScript, unit tests, production build, Chromium crossover render, PCM calibration, timeline-only diagnostic, no-copy diagnostic, and all four downstream engine checks actually executed. The four downstream checks passed: ordinary lifecycle, explicit 44.1 kHz, explicit 48 kHz, and 4× CPU-emulated lifecycle. The strict capture failure no longer masks those independent checks.
- Echo-tail correction is now verified. The ordinary and 4× lifecycle logs repeatedly report a non-zero post-filter Echo tail after dry-gain mute, pause and crossfader movement. Representative 4× measurements: before RMS (4.08e-2), after RMS (1.11e-3), before peak (3.07e-1), after peak (1.15e-2), dotted-eighth delay interval (0.363 s), AudioContext running. Other repeated windows show after RMS around (1.06e-3)–(1.17e-3). The strict non-zero assertion passed; no threshold was weakened. This closes the earlier false-negative test-timing issue, not the complete Echo feature acceptance.
- Strict PCM result, push: timeline-only production observer **6,360 callbacks / 814,080 frames / zero gaps**; no-copy PCM topology **238,208 frames / 5.402 s**, with **384 dropped frames** in ([34,176,34,560)), no overflow; copy-enabled phrase-fade capture **238,208 frames / 5.402 s**, with **384 dropped frames** in ([34,176,34,560)), no overflow. The transition completed and handed off exactly once before the continuity assertion failed.
- Strict PCM result, PR: timeline-only production observer **6,357 callbacks / 813,696 frames / zero gaps**; no-copy PCM topology **867,456 frames / 19.670 s**, with **384 dropped frames** in ([45,184,45,568)), no overflow; copy-enabled phrase-fade capture **867,456 frames / 19.670 s**, with **512 dropped frames** in ([45,568,46,080)), no overflow. The transition completed and handed off exactly once before the continuity assertion failed.
- Both no-copy and copy-enabled capture modes can reproduce a discontinuity. The push run records the same range in both; the PR run records nearby but distinct ranges. This makes the sample-copy loop an insufficient explanation. The independent timeline-only processor remains contiguous, but it is a different observer topology and does not invalidate the PCM worklet's measured currentFrame gaps. The gaps are observer/render-timeline evidence; they do **not** prove a corresponding missing programme segment at the browser/device destination.
- Additional independent DSP evidence from both workflows: fader rapid-automation click bounds passed; the centre blend matched the expected two-deck sum (RMS about 0.01765 vs 0.01768 expected); 48 kHz/192 kHz oversampled master/FX stress render stayed below the configured ceiling; Echo output render showed decaying early/late/final windows. These are harness-level fixtures, not the first-seven production technique acceptance suite.
- **Next investigation:** stop treating different-length sequential captures as a matched A/B test. Build a controlled repeated matrix with identical deterministic fixture, sample rate, capture duration, transition clock window and browser context, alternating capture modes (A/B/B/A or A/B/A/B) with at least three repetitions per mode. Record per-callback `currentFrame`, callback quantum, AudioContext state/time, main-thread long tasks/CPU, exact capture start/stop frame and gap intervals. Add a separate destination/output reference if feasible without adding another real-time observer to the same graph. First inspect why the current PCM observer and timeline-only observer disagree; do not switch to SharedArrayBuffer, transferable-buffer pools, interpolate missing frames, suppress gaps, or alter production DSP until the experiment isolates a cause.
- No production DSP or signal routing changed. The strict zero-gap/no-overflow gate remains. Full technique-specific rendered-PCM acceptance remains **0/24**; schedule/control probes remain **24/24 exercised**. Stage 1 remains open; detection and technique-intelligence phases remain blocked. PR #5 remains draft/unmerged; `main` untouched.


## Full CI pass with successful copy-enabled capture; observer discrepancy persists — 2 January 2027

- Tested commit: `8f156a25fa919c98f2b26e873067c29ba366a94e`; push CI [53162987929](https://github.com/fakeguru69/DJ-Mix/actions/runs/53162987929) completed **success**. All 19 substantive steps passed: typecheck, unit tests, production build, Chromium crossover, bounded PCM calibration, timeline/no-copy diagnostics, complete phrase-fade PCM capture and artifact upload, ordinary engine lifecycle, explicit 44.1 kHz and 48 kHz engine lifecycle, and 4× CPU-throttled mobile-profile lifecycle.
- Fresh-context minimal timeline baseline: 417 callbacks / 53,376 frames, with **896 dropped frames** in one interval `[128, 1,024)`. Same-context minimal baseline: 417 callbacks / 53,376 frames, zero gaps. Production-master timeline-only observer: **6,356 callbacks / 813,568 frames / zero gaps**, fixed 128-frame quanta.
- No-copy PCM topology in this run: **512 dropped frames** in `[39,424, 39,936)`, no capture-buffer overflow. Copy-enabled complete production phrase-fade capture then passed its strict continuity gate with zero dropped frames, no gap ranges and no overflow. The run therefore contains both a no-copy discontinuity and a successful copy-enabled capture; it is not evidence that copying fixes continuity. The captures are separate invocations and not sample-identical output references.
- Successful artifact: [production-phrase-fade-pcm-and-trace, artifact 18411003518](https://github.com/fakeguru69/DJ-Mix/actions/runs/53162987929). WAV is 44.1 kHz, stereo Float32, **579,456 frames / 13.1396 s**, contiguous, zero dropped frames, no gap ranges, no overflow; peak **0.8095443**, RMS **0.0992347**, L/R RMS **0.0992387 / 0.0992306**. Transition was scheduled and completed, with exactly one handoff. The trace identifies this as a parallel post-master PCM tap, not a device/DAC capture or technique-quality verdict.
- Ordinary lifecycle Echo-tail assertion passed: before RMS **4.08e-2**, after RMS **1.09e-3**; 44.1 kHz: **4.14e-2 / 1.21e-3**; 48 kHz: **4.19e-2 / 1.08e-3**; 4× CPU/mobile-emulated: **4.11e-2 / 1.06e-3**. All used dotted-eighth delay **0.363 s**, context running. The prior false-negative test-timing correction is now verified across all four profiles. This is lifecycle evidence for a live post-filter delay tail, not full Echo Freeze musical/decay/hold/release acceptance.
- Contradictory PR workflow [53162992473](https://github.com/fakeguru69/DJ-Mix/actions/runs/53162992473) completed **failure** at the strict production timeline-only gate, before downstream engine checks. Its fresh-context minimal baseline reported **1,408 dropped frames**; same-context baseline **384**; production timeline observer **128 dropped frames in one 128-frame interval**. Its failure message was `dropped=128, gaps=1, largestGap=128, quantum=128-128`. The production observer is therefore not consistently clean across workflow invocations. This is distinct from the push run's clean production timeline observer and successful copy-enabled capture.
- Interpretation remains conservative: the AudioWorklet `currentFrame` gap counter measures a discontinuity in the callback timeline observed by that processor. It does not independently prove missing samples at the physical output or browser destination. The test tap is connected in parallel to the master and its own output is silence; the original master-to-destination edge is not replaced. However, this topology is not yet proven transparent by an independent matched destination reference.
- The new evidence strengthens neither a copy-loop-only explanation nor a claim that audible output is dropping. It shows intermittency across the minimal probe, production timeline observer and PCM tap, including no-copy failure plus copy-enabled pass in one push run. Preserve the strict gate and classify the observer result separately from destination-output continuity.
- Next work: implement a deterministic repeated single-observer experiment. Keep identical fixture, context sample rate, exact capture frame count, transition start/duration and event schedule. Run one condition per fresh browser context in balanced order: no extra observer/reference, timeline-only, PCM topology with copying disabled, PCM topology with copying enabled; at least 5 repetitions per condition. Emit compact per-callback records (callback index, `currentFrame`, quantum, AudioContext state/time) or bounded gap summaries, plus exact start/stop frames and main-thread long-task observations. Add a separately calibrated destination reference only if it does not add another competing AudioWorklet observer to the same render graph. Report all repetitions, not only pass/fail aggregates.
- Before interpreting any gap as an audible dropout, compare against an independent reference path (e.g. offline deterministic rendering of the same fixture and/or an explicitly calibrated output loopback where supported). A zero-output tap cannot be its own transparency proof. Do not alter production DSP, suppress/interpolate gaps, or introduce SharedArrayBuffer/transfer pools before the experiment isolates a cause.
- No production DSP/routing change in this commit. Schedule/control probes remain **24/24 exercised**; technique-specific rendered-PCM acceptance remains **0/24**. Stage 1 remains open. Detection and technique-intelligence work remain blocked. PR #5 remains draft/unmerged; `main` untouched.


## Repeated PCM capture failure after documentation commit — 2 January 2027

- Tested source: `4718b4ebe6330cfb2398f9b1d64172e6a7ed7e2e`; push CI [53163866861](https://github.com/fakeguru69/DJ-Mix/actions/runs/53163866861) completed **failure**. Typecheck, unit tests, build, Chromium crossover, bounded PCM calibration, production timeline-only diagnostic, no-copy diagnostic, ordinary lifecycle, explicit 44.1 kHz, explicit 48 kHz and 4× CPU/mobile-emulated lifecycle all passed. The strict copy-enabled phrase-fade capture failed, so artifact upload was skipped.
- Fresh-context minimal baseline: 417 callbacks / 53,376 frames; 896 dropped frames in `[128, 1,024)`. Same-context minimal baseline: 417 callbacks / 53,376 frames; 384 dropped frames in `[34,176, 34,560)`.
- Production timeline-only observer: 6,356 callbacks / 813,568 frames, 0 dropped frames, 0 gaps, 128-frame quanta. This observer starts later in the test sequence than the initial minimal baselines and is not a matched sample-for-sample reference.
- No-copy PCM capture: 237,696 frames / 5.3899 s, 512 dropped frames in `[34,560, 35,072)`, no overflow. Capture first frame was 34,432; capture-start context time 0.902676 s; transition scheduled at 1.980771 s and ended at 5.851739 s. Thus the reported no-copy gap occurred during pre-roll, before the scheduled fade.
- Copy-enabled capture: strict gate failed with 384 dropped frames in `[35,072, 35,456)`; the error was raised after the transition completed and exactly one handoff had occurred. No WAV/trace artifact was uploaded. The failing gap is also in the pre-transition region, not evidence of a gap during the audible fade itself.
- The no-copy and copy-enabled gap intervals are from separate browser processes/contexts; their adjacent frame ranges must not be combined into one continuous dropout. They do, however, cluster around 0.78–0.805 seconds of the respective 44.1 kHz context timelines. This is a useful lead for a capture-node attachment/startup hypothesis, not proof of its cause.
- Ordinary lifecycle Echo-tail probe passed (before RMS 4.01e-2, after RMS 1.11e-3). The 44.1 kHz, 48 kHz and 4× mobile-emulated lifecycle jobs also passed. The 48 kHz master stress render reported sample peak 0.8791 and 192 kHz oversampled peak 0.8706 (-1.20 dBTP estimate); this is a separate stress fixture, not the phrase-fade capture.
- Updated interpretation: because the PCM continuity gaps occur in pre-roll before transition start, they do not demonstrate that the phrase-fade automation itself has a discontinuity. They still invalidate that capture as a contiguous sample record. The clean later timeline-only run does not clear the PCM gate because it is a different observer and later observation window.
- Immediate next experiment should isolate attachment/startup from steady-state capture before building the full repeated A/B/C/D matrix: record the worklet callback timeline from its first invocation, including before capture is armed; then compare (1) capture armed immediately after attachment with (2) attachment followed by a fixed 250 ms warm-up and capture armed only after a processor-ready handshake. Run each condition at least five times in fresh contexts, fixed 44.1 kHz, identical engine fixture and transition schedule. Do not discard or hide pre-arm gaps: report startup and armed-window gaps separately. Preserve per-callback frame/quantum records and main-thread `currentTime`, `getOutputTimestamp()` (when supported), `performance.now()`, context state, exact start/stop commands and long-task observations.
- If warm-up removes armed-window gaps but startup gaps remain, treat it as a capture-instrumentation readiness issue only if an independent reference confirms that production output remains continuous. Do not simply move the capture start later and declare the engine healthy. Keep the original strict zero-gap gate on the declared capture interval and report the excluded warm-up interval explicitly.
- Stage 1 remains open. Schedule/control probes 24/24; technique-specific rendered-PCM acceptance 0/24. Detection and DJ technique intelligence remain blocked. No production DSP/routing change; `main` untouched; PR #5 remains draft/unmerged.

## Transition-window extraction separates pre-roll capture gap from fade window — CI 53166331548 / 53166339193 (2 January 2027)

Tested commit: 42c78f737d8e6250d9422549108c6a611e853a00. This commit extends the phrase-fade test capture to an 8-second pre-roll, retains PCM and metrics on strict-gate failure, exports a packed (non-playable-as-continuous-audio) Float32 payload when full capture contains gaps, and extracts a separately frame-aligned transition-only WAV when that interval is contiguous. It also records attach/start/transition/stop timestamps and output-latency telemetry.

### CI outcomes

- Push [53166331548](https://github.com/fakeguru69/DJ-Mix/actions/runs/53166331548): **failure** at strict complete phrase-fade PCM capture. All other 18 substantive steps passed, including typecheck, unit tests, build, Chromium crossover, PCM calibration, timeline-only/no-copy diagnostics, ordinary lifecycle, 44.1 kHz, 48 kHz and 4× mobile-emulated lifecycle. Artifact upload succeeded despite the capture failure.
- PR [53166339193](https://github.com/fakeguru69/DJ-Mix/actions/runs/53166339193): **success**; all 19 substantive steps passed, including strict complete phrase-fade capture, ordinary lifecycle, 44.1 kHz, 48 kHz and 4× mobile-emulated lifecycle.

### Push run — full capture failed, transition-only window passed

Artifact [18412333394](https://github.com/fakeguru69/DJ-Mix/actions/runs/53166331548):
- 44.1 kHz stereo Float32; packed captured samples: **537,984 frames**, 12.1992 s.
- Full-capture continuity failed: **512 dropped frames** in one range [35,456, 35,968); no overflow; gap-range list complete.
- Observer attach/start command at context time **0.812698 s** (estimated frame 35,840); first captured sample at frame **35,328**; the reported gap is in pre-roll.
- Transition scheduled at **8.801088 s** (frame 388,128), ends at **12.672056 s** (frame 558,838). Thus the full-capture gap is about eight seconds before the transition, not inside the scheduled phrase fade.
- The runner successfully extracted a contiguous transition-only WAV: **170,710 frames / 3.870975 s**, peak **0.7058392**, RMS **0.0792671**, L/R RMS **0.0792630 / 0.0792712**.
- Full packed PCM file is production-phrase-fade-packed-f32.bin; do not interpret or play it as a continuous WAV because the 512 missing absolute-frame samples are omitted. The transition-only file is production-phrase-fade-transition-window-f32.wav.

### PR run — full capture passed

Artifact [18411798598](https://github.com/fakeguru69/DJ-Mix/actions/runs/53166339193):
- 44.1 kHz stereo Float32; **537,600 frames / 12.190476 s**.
- Full capture contiguous: **0 dropped frames**, no gaps, no overflow.
- Observer attach/start context time **0.780771 s**; first sample frame **34,432**.
- Transition scheduled at **8.780771 s** (frame 387,232), ends at **12.651739 s** (frame 557,942).
- Transition-only WAV: **170,710 frames / 3.870975 s**, peak **0.7058392**, RMS **0.0792671**, L/R RMS **0.0792630 / 0.0792712**.

### Cross-run comparison and interpretation

- The transition-only windows have exactly the same frame count, duration, peak and RMS to the reported precision. Direct sample comparison gives maximum absolute difference **4.56e-8** and mean absolute difference **1.17e-11**; the files are not byte-identical, but their decoded Float32 samples are extremely close. This supports stable transition-window rendering across these two Chromium CI invocations.
- One full capture passed and one failed in the same source commit. The failure is explicitly outside the transition interval; this strengthens the hypothesis that the intermittent issue is associated with early observer/capture startup or pre-roll rather than the phrase-fade interval. It does not prove this cause and does not prove physical output continuity.
- getOutputTimestamp() was available and baseLatency/outputLatency were reported (0.010/0.032 s), but Chromium did not expose playbackStats; underrun counters were unavailable. These timestamps are timing telemetry, not an independent DAC/loopback capture.
- The push and PR full-capture outcomes are not a five-repetition controlled matrix. Do not claim capture reliability based on one pass. Keep strict full-capture gate unchanged.

### Lifecycle evidence from both jobs

Both push and PR jobs passed the ordinary, 44.1 kHz, 48 kHz and 4× CPU/mobile-emulated lifecycle suites. Echo-tail probe passed in all four profiles in both runs. Representative 4× results:
- Push: before RMS **4.00e-2**, after RMS **1.08e-3**, before peak **0.307**, after peak **0.0115**.
- PR: before RMS **3.24e-2**, after RMS **1.22e-3**, before peak **0.252**, after peak **0.0119**.
All used dotted-eighth delay **0.363 s**, AudioContext running. This remains a lifecycle assertion, not full Echo Freeze decay/hold/release or musical acceptance.

### Next engineering action

Implement the previously specified test-only startup telemetry and readiness experiment:
1. Track every AudioWorklet callback from the first invocation, even before capture is armed; preallocate bounded callback telemetry (index, currentFrame, actual quantum length, previous exclusive end, forward gap, overlap/regression, capture-armed flag).
2. Compare immediate arm with attach + fixed 250 ms warm-up + processor-ready handshake requiring at least 32 consecutive contiguous callbacks.
3. Preserve startup-window findings separately from strict armed-window capture integrity; never erase pre-arm gaps or relax the strict gate.
4. Run at least five fresh-context repetitions per condition at verified 44.1 kHz, with identical fixture and transition schedule. Keep per-run JSON and exact start/stop/output timestamps.
5. If the warm-up condition reduces armed-window failures, treat that as an instrumentation-readiness result only; verify destination output independently before attributing audible continuity to the engine.

No production DSP/routing changes. Technique-specific rendered-PCM acceptance remains **0/24**; this phrase-fade transition-only file is continuity evidence, not a musical-envelope verdict. Detection and DJ technique intelligence remain blocked. main untouched; PR #5 remains draft/unmerged.


## CI 53167157847 — strict capture still intermittent; transition window clean (2 January 2027)

Tested documentation commit: a58d50b000b5abca67142c0abcfe16b6353f1b1f. Push CI [53167157847](https://github.com/fakeguru69/DJ-Mix/actions/runs/53167157847) completed with overall conclusion **failure** solely at the strict complete production phrase-fade PCM capture. Typecheck, unit tests, production build, Chromium crossover, bounded PCM calibration, timeline-only diagnostic, no-copy diagnostic, ordinary lifecycle, explicit 44.1 kHz, explicit 48 kHz and 4× CPU/mobile-emulated lifecycle all passed. The failure artifact was uploaded as [18413370616](https://github.com/fakeguru69/DJ-Mix/actions/runs/53167157847).

### Captured trace (artifact 18413370616)

- 44.1 kHz stereo Float32; packed samples: **538,112 frames / 12.2021 s**.
- Strict full-capture integrity failed: **384 dropped frames** in absolute range **[34,176, 34,560)**; no overflow; gap list complete.
- Observer attach and start-command snapshots both read context time **0.780771 s**, estimated frame **34,432**. First captured sample frame was **34,048**. The gap interval straddles the main-thread start-command frame estimate; this is correlation, not proof of the exact worklet message-processing frame.
- Transition command at **0.891066 s**; phrase fade scheduled at **8.772063 s** and ends at **12.643031 s**. The gap is therefore in pre-roll, not the scheduled transition.
- Transition-only extraction passed its independent frame-alignment check: **170,710 frames / 3.870975 s**, zero overlapping gap ranges, peak **0.7058392**, RMS **0.0792671**, L/R RMS **0.0792630 / 0.0792712**.
- Output telemetry: AudioContext running; base latency 10 ms, output latency 32 ms; getOutputTimestamp() available. playbackStats unavailable, so no underrun counters. These values do not independently measure DAC/physical output continuity.

### Interpretation and next action

This is a second captured case where the full pre-roll record fails while the absolute-frame-aligned transition window is contiguous. It strengthens the priority of instrumenting worklet startup and the arm boundary, but it does not prove an audible dropout or establish that the cause is processor activation. Preserve strict full-capture failure; do not treat transition-only continuity as a substitute for a contiguous full capture.

Next test-only change: record callback index, currentFrame, actual quantum length, previous exclusive end, forward gap, overlap/regression and armed state from the first process() invocation using bounded preallocated telemetry. Record the exact callback/frame that processes the start message. Compare immediate arm with attach + fixed 250 ms warm-up + readiness handshake requiring 32 consecutive contiguous callbacks. Keep all startup telemetry; do not reset the previous-frame tracker. Run at least five fresh-context repetitions per condition at 44.1 kHz with identical fixture and schedule. Do not change production DSP/routing.

Stage 1 remains open; technique-specific rendered-PCM acceptance remains **0/24**. Detection and DJ technique intelligence remain blocked. main untouched; PR #5 remains draft/unmerged.


## Paired CI completion — commit 1050d8e (2 January 2027)

Both workflow runs for the same branch head completed. Push run [53167886609](https://github.com/fakeguru69/DJ-Mix/actions/runs/53167886609) concluded **failure** solely at strict full phrase-fade PCM capture; PR run [53167891420](https://github.com/fakeguru69/DJ-Mix/actions/runs/53167891420) concluded **success**. Both jobs passed typecheck, unit tests, production build, Chromium crossover, bounded PCM calibration, timeline-only diagnostic, no-copy topology diagnostic, ordinary lifecycle, explicit 44.1 kHz, explicit 48 kHz and 4× CPU/mobile-emulated lifecycle.

### Push failure — artifact 18413212411

- 44.1 kHz stereo; 537,216 packed frames / 12.181769 s.
- Strict full capture: **384 dropped frames** in absolute range **[45,184, 45,568)**; no overflow; complete gap list.
- First packed frame 45,056; last exclusive frame 582,656.
- Main-thread observer attach/start snapshot 1.030385 s (frame estimate approximately 45,440); the gap straddles that estimate. Transition command 1.140680 s; scheduled phrase fade 9.021678–12.892646 s.
- Transition-only extraction remained contiguous: 170,710 frames / 3.870975 s, peak 0.7058392, RMS 0.0792671. The strict full-capture job correctly remains failed.

### PR success — artifact from run 53167891420

- 44.1 kHz stereo; 538,368 frames / 12.207891 s.
- Full capture contiguous: **0 dropped frames**, no gaps, no overflow; first frame 26,112, last exclusive frame 564,480.
- Main-thread observer attach/start snapshot 0.592109 s; transition command 0.702404 s; phrase fade scheduled 8.592109–12.463077 s.
- Separate timeline-only probe: 3,776 callbacks, 483,328 rendered frames, zero detected gaps; observed quantum sizes 128 frames throughout this Chromium run. This probe is separate from the capture worklet and does not identify the capture worklet's exact start-message callback.
- Capture output latency telemetry: base 10 ms, output 32 ms; getOutputTimestamp available; playbackStats/underrun counters unavailable.

### Interpretation

This pair is a full-capture pass/fail disagreement across two CI invocations of the same code. It confirms intermittency; it does not prove the cause. The PR's separate timeline-only probe had no gap, but it was a different AudioWorklet node and cannot be used to infer that the capture processor had no startup discontinuity in the failed push invocation. The 384-frame push gap again overlaps the main-thread arm-time estimate, strengthening the case for recording the capture worklet's own callback and message-processing boundary. It remains a hypothesis, not evidence of audible output loss. The transition-only WAV is a separate subrange and cannot override the full-capture failure.

The 4× lifecycle and all other lifecycle profiles passed in both jobs. This is desktop Chromium CPU emulation, not physical phone verification. No production DSP/routing change is justified. Technique-specific rendered-PCM acceptance remains **0/24**; detection and DJ technique intelligence remain blocked. main unchanged; PR #5 remains draft/unmerged.

### Next action

Implement test-only callback telemetry from the capture processor's first process() invocation, including callback index, currentFrame, actual quantum length, previous exclusive end, signed frame delta, armed state and the exact callback/frame boundary at which the start message is applied. Use bounded preallocated storage and a single telemetry transfer at stop. Do not reset continuity history when arming. Compare immediate arm with fixed 250 ms warm-up plus readiness after 32 consecutive contiguous callbacks; at least five fresh-context repetitions per condition, fixed 44.1 kHz fixture/schedule and balanced order. Preserve strict full-capture acceptance unchanged.


## Paired CI result — startup-gap pattern reproduced (2 January 2027)

Tested branch head: `892b4e32f22fcaf9a7e8a15d75a5d77da590641a`.

Both workflow invocations completed with overall **failure** at the strict full production phrase-fade PCM capture:
- Push [53168688433](https://github.com/fakeguru69/DJ-Mix/actions/runs/53168688433), artifact [18414135262](https://github.com/fakeguru69/DJ-Mix/actions/runs/53168688433).
- PR [53168693272](https://github.com/fakeguru69/DJ-Mix/actions/runs/53168693272), artifact [18413052688](https://github.com/fakeguru69/DJ-Mix/actions/runs/53168693272).

Both passed typecheck, unit tests, production build, Chromium crossover, bounded PCM calibration, timeline-only diagnostics, no-copy topology diagnostics, ordinary lifecycle, explicit 44.1 kHz, explicit 48 kHz and 4× CPU/mobile-emulated lifecycle. The capture failure did not prevent those independent lifecycle/sample-rate checks from completing.

### Artifact facts

- Push: 44.1 kHz stereo Float32; 537,472 packed frames; **512 dropped frames** in [43,392, 43,904); no overflow; complete gap list. Main-thread attach/start snapshot estimated frame 43,776; first captured frame 43,264. Transition scheduled 8.981043–12.852011 s.
- PR: 44.1 kHz stereo Float32; 538,880 packed frames; **384 dropped frames** in [35,968, 36,352); no overflow; complete gap list. Main-thread attach/start snapshot estimated frame 36,224; first captured frame 35,840. Transition scheduled 8.812698–12.683666 s.
- Both transition-only windows were contiguous and exactly 170,710 frames / 3.870975 s. Both report peak 0.7058392 and RMS 0.0792671 (channel RMS also matches to reported precision).
- Both contexts remained running. Base/output latency telemetry was 10/32 ms and getOutputTimestamp was available; playbackStats/underrun counters were unavailable.

### Interpretation

The same startup-adjacent pattern is reproduced in both paired invocations. In each, the reported gap straddles the main-thread arm-time frame estimate. This increases the priority of observing the worklet's own message-processing boundary, but it still does not identify the callback that applied `start`, establish a cause, or demonstrate an audible/output-device dropout. The nearly identical contiguous transition subranges support repeatability of this particular scheduled transition window; they do not clear the strict full-capture gate or establish fade quality. The strict jobs correctly remain failed.

### Next code increment

Add bounded, preallocated callback telemetry to the test-only capture worklet from its first `process()` invocation, including pre-arm callbacks: callback index, `currentFrame`, actual quantum length, previous exclusive end, signed frame delta (forward gap / overlap / regression), and armed flag. Record the exact callback index/frame where the pending start message is applied. Do not reset the previous-frame tracker at arm. Track actual buffer lengths; do not assume a 128-frame quantum. Transfer one compact telemetry buffer at completion, not per-callback messages. Then implement immediate-arm versus 250 ms warm-up plus readiness after 32 consecutive contiguous callbacks, at least five fresh-context repetitions per condition, balanced order, fixed 44.1 kHz fixture/schedule. Preserve startup and armed-window integrity separately; keep the existing strict full-capture gate unchanged. No production DSP/routing change is justified. Stage 1 remains open; technique-specific rendered-PCM acceptance 0/24; detection and technique intelligence remain blocked.


## CI rerun on documentation checkpoint — 2 January 2027

Commit `7f8b3c82aec15440c9d2869adebc91d2c8ad5e71` triggered two further full CI runs. Both completed **failure** at the strict full phrase-fade PCM capture; all other independent checks, including ordinary lifecycle, explicit 44.1 kHz, explicit 48 kHz and 4× CPU-emulated lifecycle, passed.

- Push [53169878783](https://github.com/fakeguru69/DJ-Mix/actions/runs/53169878783), artifact 18413218473: 44.1 kHz; 537,984 packed frames; 512 dropped frames in [46,464, 46,976); arm-time main-thread estimate frame 46,848; no overflow. Transition-only window contiguous: 170,710 frames / 3.870975 s, peak 0.7058392, RMS 0.0792671.
- PR [53169872932](https://github.com/fakeguru69/DJ-Mix/actions/runs/53169872932), artifact 18414376068: 44.1 kHz; 537,216 packed frames; 1,664 dropped frames in [35,968, 37,632); arm-time estimate frame 37,504; no overflow. Transition-only window contiguous: 170,710 frames / 3.870975 s, peak 0.7058391, RMS 0.0792671.

Both reported gaps overlap the main-thread arm estimate. The PR gap is larger than prior examples; do not characterize this as a fixed one-quantum transient. This strengthens the case for exact processor-side callback/message telemetry, but does not establish causation or audible output loss. Transition-only continuity does not override full-capture failure. The next implementation increment remains bounded preallocated callback telemetry from the first process callback, preserving startup history and exact arm callback/frame, then a 250 ms + 32 contiguous callback readiness A/B with at least five fresh contexts per condition. Strict capture gate unchanged; no production DSP/routing change. Stage 1 open; technique PCM acceptance 0/24.


## Callback telemetry results and CI rerun — 2 January 2027

Commit `d0a324014226758160817d757d3685f62c225ab0` added bounded per-callback telemetry; commit `9bfe173062280aea1d6a1d13c35e21fc0c9a4ac5` corrected a deterministic variable-quantum test expectation. The corrected unit test suite, typecheck and production build passed in both paired runs. Both runs still failed only at the strict complete phrase-fade PCM capture; lifecycle checks at ordinary, 44.1 kHz, 48 kHz and 4× CPU emulation passed.

- Push [53172332026](https://github.com/fakeguru69/DJ-Mix/actions/runs/53172332026), artifact 18414038062: 44.1 kHz, 4,200 callback records, no telemetry overflow. Strict capture reports 640 missing frames in two ranges: [35,456, 35,968) (512 frames) and [72,320, 72,448) (128 frames). The exact worklet arm boundary is callback 0 at frame 35,328. Callback 1 begins at frame 35,968, so the first observed callback-to-callback delta is +512 frames relative to the previous exclusive end 35,456. The second gap is recorded later in the run. Transition window remains contiguous (170,710 frames / 3.870975 s).
- PR [53172336630](https://github.com/fakeguru69/DJ-Mix/actions/runs/53172336630), artifact 18415370949: 44.1 kHz, 4,204 callback records, no telemetry overflow. Strict capture reports 512 missing frames [36,736, 37,248). Exact arm boundary is callback 0 at frame 36,608; callback 1 begins at 37,248, again a +512-frame delta from previous exclusive end 36,736. Transition window remains contiguous.

Important correction to the earlier hypothesis: these traces do **not** show a gap before arming. In both, capture is armed on the first observed processor callback (callback index 0); the first discontinuity is between callback 0 and callback 1. The telemetry now identifies the exact processor-side discontinuity and disproves any claim that the observed gap simply straddles a main-thread arm-time estimate. It still cannot determine whether the cause is render-thread scheduling, browser test load, graph startup, or another mechanism, and does not prove audible output-device dropout. The first experiment should now be readiness A/B: attach the node and observe callbacks before arming; arm only after a fixed 250 ms warm-up and 32 consecutive contiguous callbacks, compared against immediate arm, at least five fresh contexts per condition, balanced order, same fixture and transition schedule. Preserve pre-arm history, report startup and armed-window integrity separately, and keep strict full-capture gate unchanged. No production DSP/routing changes. Stage 1 remains open; technique PCM acceptance 0/24.


## First clean full-capture run after callback telemetry — 2 January 2027

Push CI [53173009722](https://github.com/fakeguru69/DJ-Mix/actions/runs/53173009722) on commit `1c8fbbb156c2087b94ab3b99c4b4d7ca8f39ccae` completed **success** across the entire workflow. This includes typecheck, unit tests, production build, Chromium crossover, PCM calibration, timeline/no-copy diagnostics, strict complete phrase-fade capture, ordinary lifecycle, 44.1 kHz, 48 kHz and 4× CPU-emulated lifecycle. Artifact 18414647256 reports 4,201 callbacks, arm callback 0 at frame 44,160, no telemetry overflow, zero dropped frames, no gap ranges and a contiguous transition window. Transition PCM: 170,710 frames / 3.870975 s, peak 0.7058391, RMS 0.0792671.

This is the first observed clean full capture in this telemetry series, but it does not erase the two immediately preceding failed captures (512 and 640 dropped frames). The result demonstrates intermittent capture continuity, not a proven fix or stable reliability. Keep the strict gate and proceed to the planned readiness A/B; do not change production DSP/routing or advance to detection/technique work.


## Repeated paired failure confirms intermittent startup callback gap — 2 January 2027

Both CI runs on commit `96fff64c34fc9f45fd8f9c74858ba6d3a70b267b` completed failure at strict full-capture continuity. Push [53173725860](https://github.com/fakeguru69/DJ-Mix/actions/runs/53173725860), artifact 18416010053, and PR [53173730624](https://github.com/fakeguru69/DJ-Mix/actions/runs/53173730624), artifact 18415252066, each report a single 512-frame gap [34,560, 35,072). Both arm at callback 0 / frame 34,432; callback 1 begins at 35,072 vs callback 0 exclusive end 34,560 (+512). No telemetry overflow; transition-only window contiguous. This is a repeated identical failure signature across push/PR runs, while a prior push run on the same telemetry code had zero gaps and its paired PR had a 384-frame gap. The evidence strongly supports intermittent first-callback-to-second-callback discontinuity in the browser capture path, but still does not identify its cause or prove physical output dropout. Full capture gate remains unchanged. Next implement the controlled readiness A/B, ensuring the readiness condition observes 32 contiguous callbacks after node attachment and 250 ms warm-up **before** sending start; retain the pre-arm callback trace. At least five fresh contexts per condition, balanced order and identical fixture/schedule. No production DSP/routing changes.

## Readiness A/B: startup gap is isolated, not repaired — 2 January 2027

The paired readiness A/B harness was added in commit c394cbfc3ab7917391b88d7dde87267d5caaee9b. Each push/PR CI run executes ten fresh Chromium production phrase-fade captures in balanced order: five immediate-arm and five readiness-gated (arm only after the worklet reports at least 250 ms warm-up and 32 consecutive contiguous callbacks). The two independent CI event runs yielded:

| Run | Immediate arm | Readiness-gated arm |
|---|---:|---:|
| Push [53175570315](https://github.com/fakeguru69/DJ-Mix/actions/runs/53175570315), artifact 18416706258 | 1/5 armed windows contiguous; 4/5 failed; 1,792 dropped frames total | 5/5 armed windows contiguous; 0 armed-window dropped frames |
| PR [53175574143](https://github.com/fakeguru69/DJ-Mix/actions/runs/53175574143), artifact 18415949145 | 0/5 armed windows contiguous; 5/5 failed; 2,048 dropped frames total | 5/5 armed windows contiguous; 0 armed-window dropped frames |

Across all 20 trials, immediate arm passed the armed capture window 1/10, while readiness-gated arm passed that window 10/10. This is not a fix to the underlying callback discontinuity. Every one of the ten readiness-gated traces still contains a pre-arm callback gap between callback 0 and callback 1 (384–896 frames); those gaps occur before the arm frame. The gated harness therefore shifts the first discontinuity outside the armed PCM window and starts capture only after the worklet has demonstrated a stable run. It does not establish uninterrupted output from node attachment, and cannot establish a DAC/device dropout. The first immediate-arm trial in the push run was clean; all other nine immediate-arm trials had an armed-window gap. The PR immediate-arm trials all failed.

The A/B is useful as an instrumentation-readiness guard, not as evidence of production audio continuity. Keep both integrity measures visible: startup callback continuity from first observed callback through arm, and armed-window PCM continuity. Do not label readiness-gated runs as globally continuous when the pre-arm trace contains a gap. The existing immediate-arm strict production capture step remains unchanged and failing intermittently; do not replace it with readiness-gated capture or use gating to waive the startup gap. Next investigate why the worklet's first callback interval is discontinuous in Chromium, using a separate minimal observer / graph-startup study. No production DSP/routing changes. Stage 1 remains open; technique PCM acceptance remains 0/24.

## Additional paired A/B evidence and correction — commit 7de0501, 2 January 2027

The first paired run pair above (commit c394cbf) had a pre-arm callback gap in all ten gated trials. A further independent pair on commit 7de0501 shows that this is not universal: some gated traces are continuous from first observed callback through the end of the armed capture. The A/B script was also corrected to report pre-arm startup gaps separately from gaps inside the armed window.

| CI event | Immediate arm: armed-window passes | Gated: armed-window passes | Gated: full observed-timeline passes |
|---|---:|---:|---:|
| Push [53176902558](https://github.com/fakeguru69/DJ-Mix/actions/runs/53176902558) | 0/5 | 5/5 | 3/5 |
| PR [53176906418](https://github.com/fakeguru69/DJ-Mix/actions/runs/53176906418) | 1/5 | 5/5 | 0/5 |
| Combined | 1/10 | 10/10 | 3/10 |

For the push run, the gated traces had 896 total pre-arm gap frames across two callbacks; three had no observed startup or armed-window gaps. For the PR run, the gated traces had 1,920 total pre-arm gap frames across five callbacks; none were continuous across the full observed timeline. Both gated groups had zero armed-window gap frames. The immediate-arm groups had no pre-arm gaps (arming occurs on callback 0), but 2,048 and 1,664 dropped frames respectively inside the armed capture windows; only one of ten immediate trials passed.

This refines the prior conclusion: readiness gating consistently improves the armed capture window in these two CI pairs, but does not guarantee continuity from the first observed callback. Seven of ten gated traces still have a pre-arm gap; three are fully continuous across the observed trace. The mechanism and conditions that determine whether the first callback gap appears remain unresolved. Do not claim the readiness gate fixes the first callback discontinuity, and do not infer physical output-device continuity from a worklet callback trace. The strict immediate-arm production capture remains a separate CI failure. The A/B step itself completed and emitted ten metrics per run; the overall CI runs remain failed at the strict immediate-arm capture step. Typecheck and preceding unit/build checks did not report errors in these runs.

The A/B summary now separates startupGapFrames, armedGapFrames, overlap callbacks, startupContinuousPasses, armedWindowPasses, and observedTimelinePasses. This is diagnostic instrumentation only. Stage 1 remains open and technique-specific PCM acceptance remains 0/24.

## Replicated readiness A/B and corrected interpretation — 2 January 2027

A second independent paired A/B was run after correcting the summary to classify every callback gap by whether its frame interval ended before or after the exact arm frame. Runs: push [53176902558](https://github.com/fakeguru69/DJ-Mix/actions/runs/53176902558), artifact 18415673837; PR [53176906418](https://github.com/fakeguru69/DJ-Mix/actions/runs/53176906418), artifact 18417275340. Each has five immediate and five readiness-gated trials.

- Repeat push: immediate 0/5 armed-window passes (2,048 dropped frames); gated 5/5 armed-window passes (0 armed drops). Gated startup was continuous in 3/5; the other 2 had pre-arm gaps totalling 896 frames.
- Repeat PR: immediate 1/5 armed-window passes (1,664 dropped frames across the other four); gated 5/5 armed-window passes (0 armed drops). All five gated trials had pre-arm gaps totalling 1,920 frames.
- Across both A/B batches (40 total trials): immediate arm 2/20 armed-window passes; readiness-gated arm 20/20 armed-window passes. But only 3/20 gated trials had a gap-free observed callback timeline from first callback through the capture window. Seventeen of 20 gated trials still had one pre-arm gap (384–896 frames). Immediate-arm failures are in the armed window; readiness gating moves the gap before arm and excludes it from the PCM capture window.

This is strong evidence that the readiness gate makes the **armed capture interval** stable in this Chromium harness, but it is not evidence that the audio graph's startup interval is continuous. The first observed callback interval is intermittently discontinuous; the cause remains unknown. The exact callback trace is retained and startup continuity is counted separately. Do not claim global continuity from a gated capture, do not waive pre-arm gaps, and do not replace the strict immediate-arm production capture. The strict immediate-arm CI step still fails in both runs. No production DSP/routing changes; Stage 1 remains open and technique PCM acceptance remains 0/24.

## Backwards callback overlap: strict integrity check added — 2 January 2027

Inspection of the PR A/B artifact [18417275340](https://github.com/fakeguru69/DJ-Mix/actions/runs/53176906418) found a backwards frame movement in immediate trial 5: callback 277 reported delta -128 frames while armed (flag 9 = capturing + overlap). That trial also had a forward gap; it was not the single immediate-arm pass. The current PCM worklet's dropped-frame counter detects forward gaps but does not count backwards overlap. A trace with a negative callback delta must not be treated as timeline-contiguous.

Commit 044bda2 adds an explicit armed-overlap check to the strict production PCM capture: telemetry deltas are classified before/after the arm callback, and any backwards movement in the armed interval fails the capture gate. Commit a8c275d updates the A/B report to separate pre-arm and armed overlap counts, and to report armed-window integrity (not just the PCM dropped-frame flag). This is a conservative integrity rule; it does not claim that the observed overlap corresponds to an audible device glitch.

The trace artifact shows callback 277 with a -128-frame delta and overlap flag while arm callback was 0. This is a real telemetry anomaly that the prior forward-gap-only acceptance predicate did not reject. The revised strict check must now pass CI and be independently reviewed before we trust it.

## Latest overlap-gate CI and A/B result — commit 3d27e7b, 2 January 2027

The acceptance harness now rejects backwards callback movement in the armed interval and includes deterministic tests for backwards movement, including movement on the arm callback. Classification is strict: callback indices before arm are pre-arm; the arm callback itself belongs to the armed window. The previous implementation classified the arm callback as pre-arm, which could incorrectly exclude a negative delta occurring on that callback. This was corrected in commit b0f1b0d and covered in 3d27e7b.

Paired CI on 3d27e7b:
- Push [53179822141](https://github.com/fakeguru69/DJ-Mix/actions/runs/53179822141), artifact not yet separately inspected: strict immediate capture failed with a 512-frame forward gap. A/B immediate arm 1/5 armed-window passes, 1,536 total armed-gap frames; gated arm 5/5 armed-window passes, but only 1/5 gated traces had pre-arm continuity (1,664 pre-arm gap frames across four callbacks). No backwards overlaps were reported in either condition.
- PR [53179827677](https://github.com/fakeguru69/DJ-Mix/actions/runs/53179827677): strict immediate capture failed with a 384-frame forward gap. A/B immediate arm 5/5 armed-window passes and 5/5 full observed-timeline passes. Gated arm 5/5 armed-window passes but 0/5 full observed-timeline passes (2,048 pre-arm gap frames across five callbacks). No backwards overlaps were reported in either condition.

This pair shows why a readiness-gated result cannot stand in for the strict production capture: the A/B gated windows passed 10/10, but the full observed timeline passed only 1/10. Immediate-arm A/B was 6/10 in this pair, despite both separate strict production captures failing. These runs are noisy and differ between the strict single trial and the five-trial A/B sample; do not average away or dismiss either result. The A/B harness is diagnostic, not a substitute for the strict gate.

The new backwards-overlap rejection is exercised and did not trigger in these two A/B sets; the strict failures here are forward gaps. The test harness captures callback timing, not the physical output stream. Output timestamp/latency fields were collected, but browser playback-stats underrun counters are unsupported in this Chromium run, so there is still no direct physical-output underrun measurement.

Next: isolate the browser's callback gap using a minimal AudioWorklet observer and compare it against destination/output timestamp evidence, with the same browser load and a known graph-startup schedule. Keep strict immediate capture. No production DSP/routing changes. Stage 1 remains open; technique-specific PCM acceptance remains 0/24.

## Cumulative readiness A/B summary — 80 fresh-context trials — 2 January 2027

Combining the four paired push/PR batches (artifacts 18416706258, 18415949145, 18415673837, 18417275340, 18418195552, 18417298756, 18416554341, 18417923102): 40 immediate-arm and 40 readiness-gated fresh-context trials.
- Immediate-arm: 7/40 armed-window integrity passes; 33/40 fail due to forward gaps. One failed immediate trial also contained an armed -128-frame overlap.
- Readiness-gated: 40/40 armed-window integrity passes; no armed forward gaps or backwards overlaps.
- Full observed timeline: only 4/40 readiness-gated trials were gap-free from first callback through the arm/capture window. The other 36/40 had a pre-arm gap (384–896 frames). Thus 90% of gated trials still show a startup callback discontinuity; the gate only waits until after it before starting the PCM capture window.
- Latest pair 3d27e7b: push immediate 1/5 and PR immediate 5/5 armed/full-timeline passes, while gated was 5/5 armed in both conditions but only 1/10 gated full-timeline passes. The strict immediate-arm single capture failed in both CI runs, illustrating sampling variability between the independent single capture and five-trial A/B.

The callback telemetry now rejects backwards movement in the armed interval, including on the arm callback, and the unit tests cover this boundary. The latest 3d27e7b workflows failed only the unchanged strict immediate-arm full-capture step; typecheck, unit tests, build, readiness A/B diagnostics and lifecycle checks passed. Do not use the gated 40/40 as a replacement for strict capture or as evidence of physical output continuity. Keep startup gaps, armed gaps and overlap counts separate. Stage 1 remains open; 0/24 technique PCM acceptance. Next: isolate first-callback discontinuity in a minimal fresh-context/constant-source graph and compare with the already-running production master graph.

## Five-repeat minimal observer result — commit a8fb182, 2 January 2027

Commit a8fb182 repeats the minimal timeline observer five times in five fresh AudioContexts and five times sequentially in the already-running production AudioContext. Paired CI:
- Push [53183095089](https://github.com/fakeguru69/DJ-Mix/actions/runs/53183095089): fresh-context startup discontinuity 4/5 (3,584 missing frames total, four identical 896-frame gaps [128,1024)); same production-context constant-source observers 0/5 startup gaps. Production-master observer during the transition recorded one 128-frame gap [302,976,303,104] across 2,116 armed callbacks. The timeline-only workflow step failed on that gap.
- PR [53183099294](https://github.com/fakeguru69/DJ-Mix/actions/runs/53183099294): fresh-context startup discontinuity 5/5 (4,480 missing frames, five identical 896-frame gaps [128,1024)); same production-context observers 0/5. Production-master observer during transition had zero gaps across 2,110 observed callbacks.

Both strict production PCM captures still failed: push 512 missing frames [26,624,27,136), PR 384 frames [35,072,35,456). Both had complete telemetry and zero backwards overlaps. No-copy capture also failed in both: push 512 frames [27,520,28,032), PR 384 frames [35,968,36,352). Thus copy-loop CPU cost is not necessary for the capture-tap gap.

A/B results:
- Push: immediate 2/5 armed-window passes (1,280 armed-gap frames); gated 5/5 armed-window passes, but only 2/5 full observed-timeline passes (1,152 pre-arm gap frames across three callbacks).
- PR: immediate 0/5 armed-window passes (2,048 armed-gap frames); gated 5/5 armed-window passes, but only 1/5 full observed-timeline passes (1,920 pre-arm gap frames across four callbacks).
- Combined: immediate 2/10; gated armed-window 10/10; gated full observed timeline 3/10. Seven of ten gated trials still contain pre-arm gaps. No backwards overlaps in either A/B group.

Interpretation: fresh-context startup gap is highly repeatable in these runs (9/10), while five sequential same-context baseline observers were clean in both runs (0/10 gaps). The production-master observer under transition load was inconsistent (one gap in push, none in PR). The capture worklet's no-copy control still had gaps in both runs, so sample copying alone is not causal. These observations narrow the investigation but do not establish a root cause or a physical output dropout. Browser playback-stats underrun counters are unsupported; currentFrame telemetry is not a DAC measurement.

Next controlled experiment: hold one AudioContext, graph, channel count and transition schedule constant; attach only one observer at a time and compare the capture processor against the minimal timeline processor in idle and transition-loaded conditions. Record complete pre-arm and armed histories. Repeat enough trials to estimate variability. Do not remove or relax strict immediate PCM capture. No production DSP/routing changes. Stage 1 remains open; technique-specific PCM acceptance 0/24.

## Cumulative 100-trial readiness A/B — 2 January 2027

Adding the e65d537 pair (push [53183095089](https://github.com/fakeguru69/DJ-Mix/actions/runs/53183095089), PR [53183099294](https://github.com/fakeguru69/DJ-Mix/actions/runs/53183099294)) to the earlier four pairs gives 100 fresh-context A/B trials:
- Immediate arm: 9/50 armed-window integrity passes.
- Readiness-gated arm: 50/50 armed-window integrity passes.
- Readiness-gated whole observed timeline: 7/50 gap-free; 43/50 still had pre-arm callback gaps.
- In the e65d537 pair specifically, immediate arm passed 2/10; gated arm passed 10/10, but only 3/10 gated trials were gap-free from first callback through capture.

The five-repeat minimal observer experiment on the same pair found fresh AudioContext startup gaps in 9/10 contexts, each 896 frames [128,1024); five sequential same-context constant-source observers were clean 10/10. Production-master observer during transition was clean in PR and had one 128-frame gap in push. This narrows the likely issue toward observer/worklet initialization and/or fresh graph startup, but does not establish a root cause or physical output dropout. The no-copy capture still had forward gaps, so sample-copy cost is not necessary to reproduce the problem.

Push workflow [53183095089] failed at the strict timeline-only master observer (one 128-frame gap), so later no-copy/strict PCM steps were skipped in that event. PR [53183099294] passed timeline-only, then no-copy and strict capture both failed with a 384-frame gap. The A/B diagnostic passed in both. Typecheck, unit tests, build and applicable lifecycle checks passed. The readiness artifact upload condition is corrected in commit 1357537 so artifacts upload even when an earlier diagnostic fails.

Keep strict timeline and immediate PCM gates unchanged. Do not treat the 50/50 gated armed-window result as full continuity. Stage 1 remains open; technique PCM acceptance 0/24. Next: compare capture and minimal observer processors one at a time on the same already-running context/graph, idle and transition-loaded, while preserving startup telemetry.

## 120-trial cumulative evidence and CI diagnostic continuation — 2 January 2027

The 90caebd pair adds ten more immediate and ten more gated trials to the previous 100-trial summary:
- Push [53184284195](https://github.com/fakeguru69/DJ-Mix/actions/runs/53184284195): immediate 0/5 armed-window passes; gated 5/5 armed-window passes, but 0/5 full observed-timeline passes (1,920 pre-arm gap frames across five callbacks).
- PR [53184289055](https://github.com/fakeguru69/DJ-Mix/actions/runs/53184289055): immediate 1/5 armed-window pass; gated 4/5 armed-window passes, 0/5 full-timeline passes (2,304 pre-arm gap frames across five callbacks). One gated trial had both a 128-frame forward gap and one backwards overlap in the armed interval; the new integrity check correctly rejected it.

Cumulative across six paired push/PR batches (120 fresh contexts):
- Immediate arm: 10/60 armed-window integrity passes.
- Readiness-gated: 59/60 armed-window integrity passes.
- Readiness-gated full observed timeline: 7/60 gap-free.
- 53/60 gated traces contain a pre-arm gap. The single gated armed-window failure includes a forward gap and a backwards overlap.
Readiness gating is therefore not a complete continuity fix; it only makes the armed window more likely to pass. The one failed gated trial confirms why backwards overlaps must remain part of acceptance.

The latest push workflow [53184284195] completed successfully, including strict PCM capture: 4,211 callback records, zero dropped frames, zero gap ranges, zero backwards overlaps. The same run's no-copy diagnostic still found a 384-frame gap [36,352,36,736], but this diagnostic is non-gating. The production-master timeline observer was continuous. The paired PR workflow [53184289055] failed earlier at the timeline-only observer with one 128-frame gap [558,336,558,464], so no-copy and strict PCM steps were skipped by GitHub Actions' default success() condition. Its A/B diagnostic still completed and emitted ten trials. Both runs uploaded the combined trace artifact after the earlier diagnostic failure.

CI correction in this commit: the no-copy and strict PCM steps now use !cancelled() so they still execute after a preceding diagnostic step fails. The workflow remains failed if the timeline-only step fails; this change only ensures later evidence is collected rather than silently skipped. The artifact upload step also has an always() condition that recognises readiness-only artifacts (commit 1357537).

Interpretation: a clean strict push capture is encouraging but not a stable fix, because the paired PR run's timeline-only observer failed and the A/B results remain highly variable. Keep the strict gates and do not declare Stage 1 complete. Next run the controlled same-context, same-graph, one-observer-at-a-time capture-vs-timeline processor comparison in idle and transition-loaded conditions. No production DSP/routing changes; technique-specific PCM acceptance remains 0/24.

## 180-trial A/B and same-context observer comparison — 2 January 2027

The latest pair on commit ef7afb7 adds ten immediate and ten readiness-gated trials, plus ten delayed-attach trials:
- Push [53187916494](https://github.com/fakeguru69/DJ-Mix/actions/runs/53187916494): immediate 0/5 armed-window passes; gated 5/5 armed passes but 0/5 full-timeline passes (2,176 pre-arm gap frames); delayed attach 1/5 armed/full-timeline pass, with 1,536 armed-gap frames.
- PR [53187922284](https://github.com/fakeguru69/DJ-Mix/actions/runs/53187922284): immediate 1/5; gated 5/5 armed but 0/5 full-timeline (2,304 pre-arm gap frames); delayed attach 1/5 armed/full-timeline pass, with 1,664 armed-gap frames.
- Three-second delay before attaching the capture worklet did not improve the armed-window result: delayed condition passed 2/10, the same as the immediate condition in this pair.

Cumulative readiness A/B across nine paired push/PR batches (180 immediate/gated contexts):
- Immediate arm: 15/90 armed-window integrity passes.
- Readiness-gated arm: 88/90 armed-window integrity passes.
- Readiness-gated full observed timeline: 13/90 gap-free.
- 76/90 gated traces contain pre-arm gaps.
The additional delayed-attach condition has 2/10 armed-window passes and 2/10 full observed-timeline passes. The A/B trial-count assertion was corrected to compare against the 15-entry order rather than the former ten-trial constant; the arm boundary now classifies gaps by callback index, including the arm callback.

The same-context same-master-graph observer experiment ran in both CI events:
- Idle programme: five alternating-order pairs per event; minimal timeline and no-copy capture were both clean in all 10/10 pairs (20 observer runs), with no gaps, overlaps or telemetry overflow.
- Transition-loaded: timeline observer on one production transition and no-copy capture on a second production transition, sequentially in the same running AudioContext/master graph. Both observers were clean in both CI events (one clean timeline transition and one clean no-copy capture transition per event).
- Yet the separate no-copy PCM diagnostic step still failed in both events (push 512 gap frames [43,392,43,904), PR 384 [34,688,35,072)), and strict copy-enabled capture failed in both (push 512 [44,672,45,184), PR 384 [35,072,35,456)).
- The five fresh-context minimal probes had the same 896-frame startup gap in all 10/10 contexts. Same-context baseline observers had one gap in push and zero in PR. Production-master timeline observer was clean in both.

This result is intentionally not over-interpreted. A no-copy capture and timeline observer can both be clean in a same-context transition-loaded diagnostic, while separate capture runs still show gaps. The gap is intermittent and dependent on the exact run/graph schedule. The 3-second pre-attachment delay does not fix it. The current evidence cannot distinguish test-runner scheduling, graph complexity, AudioWorklet processor differences, or output-device underruns; playback-stats underrun counters are unsupported. It does not prove physical output dropout.

Next: add a same-context transition-loaded copy-enabled capture pass alongside the no-copy capture and timeline pass, using the same track pair and schedule, one observer at a time. This tests sample-copy cost directly in the same warmed context. Keep strict PCM and timeline gates. No production DSP/routing changes; Stage 1 remains open and technique-specific PCM acceptance remains 0/24.

## 200 immediate/gated trials plus 20 delayed controls; same-context copy comparison — 2 January 2027

The latest pair on commit 26739a9 adds ten immediate, ten readiness-gated and ten delayed-attach trials:
- Push [53189331149](https://github.com/fakeguru69/DJ-Mix/actions/runs/53189331149): immediate 0/5 armed passes; gated 5/5 armed passes but 0/5 full-timeline passes; delayed 1/5 armed/full pass.
- PR [53189335249](https://github.com/fakeguru69/DJ-Mix/actions/runs/53189335249): immediate 0/5; gated 5/5 armed but 0/5 full-timeline; delayed 2/5 armed/full pass.
The delayed condition waits three seconds after production playback starts and before attaching the capture observer. It passed only 3/10, so pre-attachment warm-up does not solve the armed-window gap.

Cumulative across ten paired push/PR batches:
- Immediate arm: 15/100 armed-window integrity passes.
- Readiness-gated arm: 98/100 armed-window integrity passes.
- Readiness-gated full observed timeline: 13/100 gap-free.
- 86/100 gated traces contain pre-arm gaps.
- Additional delayed-attach controls: 5/20 armed-window passes and 5/20 full-timeline passes.
These are test-only Chromium callback observations, not physical output measurements.

The same-context, same-master-graph comparisons now include copy-enabled capture:
- Idle: five alternating-order timeline/no-copy pairs per CI event; all 10/10 pairs were clean.
- Transition-loaded, same AudioContext/master graph, one observer at a time: timeline observer, no-copy capture, and copy-enabled capture were each clean in both CI events (2/2 each).
- In those same workflows, the separate no-copy diagnostic failed in both (push 512 gap frames [43,392,43,904); PR 384 [34,688,35,072)), and the separate strict copy-enabled capture failed in both (push 384 [46,080,46,464); PR 512 [44,672,45,184)).
- The same-context idle capture-vs-timeline comparison is clean, and the same-context transition-loaded copy-enabled pass is clean, while separate strict runs still fail. This does not prove copy cost is harmless or that the output is continuous; it demonstrates run/graph-schedule sensitivity and that a single pass is not enough.
- Fresh-context minimal graph had startup gaps in 9/10 contexts. The warmed same-context baseline had one gap in push and none in PR. The production-master timeline observer and both same-context transition comparison observers were clean in both runs.

The A/B runner now has 15 trials per run (five each immediate/gated/delayed), and the final count assertion uses order.length. Gap classification is by callback index, so a gap on the arm callback is armed. The runner wait timeout was extended to 90 seconds to accommodate the three sequential transition comparisons. All CI workflows reached the later A/B and lifecycle steps despite strict capture failures; both runs failed at the strict capture step only.

Next: repeat the same-context transition-loaded three-observer comparison with reversed order (copy-enabled first vs no-copy first), and under controlled 4× CPU throttling. This checks order and load sensitivity without changing production DSP. Keep strict acceptance gates. Stage 1 remains open; technique-specific PCM acceptance remains 0/24.

## First-capture vs warmed repeat capture — 2 January 2027

Commit 28125d7 adds two repeat captures after the primary strict production phrase-fade capture, in the same still-running AudioContext and master graph. The first repeat disables sample copying; the second enables it. This lets the initial strict capture remain the acceptance gate while collecting later-run diagnostics even when it fails.

Paired CI:
- Push [53190992524](https://github.com/fakeguru69/DJ-Mix/actions/runs/53190992524): primary first capture failed with 384 missing frames, [24,448,24,832). Same-context repeat no-copy passed with zero gaps/overlaps; subsequent copy-enabled repeat also passed with zero gaps/overlaps.
- PR [53190998349](https://github.com/fakeguru69/DJ-Mix/actions/runs/53190998349): primary first capture failed with 512 missing frames, [48,640,49,152). Same-context repeat no-copy passed with zero gaps/overlaps; subsequent copy-enabled repeat also passed with zero gaps/overlaps.
- Both strict jobs completed all later A/B and lifecycle steps. The only failed workflow step was strict primary phrase-fade capture. Typecheck and other pre-capture checks passed.

The repeated result across push and PR weakens the hypothesis that sample copying itself causes the gap: both no-copy and copy-enabled repeated captures were clean after the first capture. It strengthens a first-capture / graph warm-up / observer-attachment-order hypothesis. It does not prove a cause, and the first capture still fails the unchanged strict gate. Processor currentFrame continuity remains worklet callback evidence, not physical output-device measurement.

The same pair's separate fresh-context A/B: immediate armed integrity 1/10; readiness-gated armed integrity 10/10, but only 2/10 gated full observed timelines were gap-free; delayed attach armed integrity 2/10. Four of ten gated traces had pre-arm gaps. Do not treat the 10/10 gated armed-window result as full timeline continuity.

Next: test a controlled priming transition in a fresh production context before the acceptance capture, then compare (a) immediate strict capture on the first transition, (b) capture after one uncaptured priming transition, and (c) capture after a readiness-gated preflight. Keep all pre-arm telemetry, keep the strict armed-window no-gap gate, and record any omitted startup interval explicitly. This isolates engine/context warm-up from observer attachment. Do not change production DSP/routing or relax the gate. Stage 1 remains open; technique-specific PCM acceptance remains 0/24.

## Controlled priming transition experiment — 2 January 2027

Commit d3eb5c3 adds an uncaptured production transition in a fresh AudioContext before attaching the strict phrase-fade PCM tap. It then resets to the outgoing track, starts capture, and executes the acceptance phrase fade. This separates engine/context warm-up from the capture observer's own first attachment. Repeat no-copy and copy-enabled captures remain in the same context after the primary attempt.

Paired CI:
- Push [53193347834](https://github.com/fakeguru69/DJ-Mix/actions/runs/53193347834): primary first capture failed with 512 missing frames [43,392,43,904). Primed capture also failed with 512 missing frames [584,064,584,576). Both repeat captures in the primary run (no-copy then copy-enabled) were contiguous with zero gaps/overlaps.
- PR [53193352269](https://github.com/fakeguru69/DJ-Mix/actions/runs/53193352269): primary first capture passed with zero dropped frames. Primed capture failed with 384 missing frames [564,224,564,608). Both repeat captures in the primary run were contiguous with zero gaps/overlaps.
- Both CI events completed typecheck, unit tests, production build and lifecycle/sample-rate/CPU-emulation checks. Strict phrase capture and the added primed capture are diagnostic/acceptance failures as shown above; no production DSP or routing code changed.

Interpretation: an uncaptured priming transition is not a reliable fix. A first capture can fail after a completed priming transition, while the unprimed primary capture may pass (PR). Later captures remain clean in both events. This is consistent with intermittent startup/first-capture scheduling, but does not identify a cause. It weakens the simple "cold AudioContext only" explanation. The callback-frame gap still cannot be equated with an audible device dropout; output underrun counters are unsupported in this Chromium environment.

Readiness A/B in the same pair:
- Push: immediate armed integrity 0/5; gated armed integrity 5/5 but full observed timeline 0/5; delayed attach armed integrity 1/5.
- PR: immediate 0/5; gated armed integrity 4/5, with one armed overlap and one armed gap; full observed timeline 1/5; delayed attach armed integrity 2/5.
- Gated pre-arm gaps remain visible and must not be described as whole-timeline clean.

Next experiment: strengthen the readiness threshold (longer warm-up and a larger consecutive-contiguous callback run) and test it across at least 20 fresh contexts, recording pre-arm and armed gaps separately. If armed-window misses persist, stop tuning readiness heuristically and investigate callback delivery/AudioWorklet scheduling with a minimal node and controlled render load. Keep strict gate unchanged; no production DSP changes. Stage 1 remains open; technique-specific PCM acceptance 0/24.

## Stable-readiness capture gate passes in paired CI — 2 January 2027

The stronger readiness A/B (1,000 ms render warm-up plus 128 consecutive contiguous AudioWorklet callbacks) was run across 20 fresh contexts in each CI event:
- Push [53200876207](https://github.com/fakeguru69/DJ-Mix/actions/runs/53200876207): gated 10/10 armed-window passes, 2/10 whole observed timelines gap-free; immediate 0/5; 3-second delayed attach 2/5.
- PR [53200880584](https://github.com/fakeguru69/DJ-Mix/actions/runs/53200880584): gated 10/10 armed-window passes, 4/10 whole observed timelines gap-free; immediate 2/5; delayed attach 0/5.
Across both events: stronger gate 20/20 armed-window passes, immediate 2/10, delayed attach 2/10. Gated traces still contain pre-arm gaps in 14/20 contexts (8 push, 6 PR). No armed gaps or overlaps occurred in the 20 gated traces.

The strict production phrase-fade capture now waits for the same readiness condition before arming. Both paired CI workflows completed SUCCESS:
- Push run [53200876207](https://github.com/fakeguru69/DJ-Mix/actions/runs/53200876207).
- PR run [53200880584](https://github.com/fakeguru69/DJ-Mix/actions/runs/53200880584).
Both strict captures recorded zero dropped frames, no gap ranges, no telemetry overflow, and contiguous transition windows. Full capture: push 492,544 frames / 11.1688 s; PR 493,952 frames / 11.2007 s. The phrase-fade transition window in both: 170,710 frames / 3.870975 s, peak 0.705839, RMS 0.079267. Typecheck, unit tests, production build, Chromium crossover, PCM calibration, lifecycle, 44.1 kHz, 48 kHz and 4x CPU-emulated lifecycle all passed.

Interpretation: this is a verified improvement to the test harness's capture-start protocol, not a production audio-engine fix. Pre-arm callback gaps remain visible in telemetry and are not evidence of physical output dropout; browser playback underrun counters were unsupported. The strict armed-window gate remains unchanged. Readiness gating excludes startup callbacks before the capture arm boundary; it does not claim whole-context callback continuity.

Stage 1 next: begin technique-specific PCM acceptance, starting with Phrase Fade. Derive expected envelopes from the actual production schedule and source gains; assert both deck directions, first-audible timing, RMS/peak bounds, transition endpoint levels, clipping/true-peak and abort tails. Keep full-track listening and physical target-device tests as separate gates. Do not advance to detection or technique intelligence until the complete Stage 1 audio-tool matrix is accepted.


## First independent production-deck envelope capture — 2 January 2027

Commit `3ba9b3a421ce76f64caa8253e71a2574f936de9e` adds a diagnostic capture from the two production deck `chopperGate` outputs into separate channels of a test-only ChannelMerger. It runs after the strict post-master phrase-fade capture and records outgoing/incoming per-deck RMS windows, deck direction, capture continuity, readiness boundary and fade/rise ratios. It repeats the pair capture twice to expose run-to-run behaviour. The test branch is disconnected in `finally`; no production routing or DSP is changed.

Important limitation: these deck-envelope values are currently emitted as diagnostics, not yet asserted against calibrated acceptance bounds. They are not a passing Phrase Fade PCM acceptance result. The master capture's strict gate remains separate and unchanged. The diagnostic currently runs two sequential passes from whichever deck is active; verify that the fixture actually exercises both A→B and B→A before claiming bidirectional coverage. Per-deck mono RMS also cannot alone establish stereo programme quality, bass-band handoff, true peak, clipping or audible acceptability.

CI for this commit is not evidence of a pass. Push run [53206446996](https://github.com/fakeguru69/DJ-Mix/actions/runs/53206446996) and PR run [53206452169](https://github.com/fakeguru69/DJ-Mix/actions/runs/53206452169) both ended **cancelled** during the 5-immediate/10-readiness-gated/5-delayed-context comparison step. Typecheck/unit/build job started but the job was cancelled; no result is claimed for the new deck-envelope capture path.

Next: (1) inspect and correct the deck-pair fixture so each run explicitly alternates A→B and B→A; (2) derive expected fade envelopes from the production AudioParam schedule and the actual source programme; (3) add assertions for pre-transition baseline, first-audible timing, monotonic outgoing/incoming envelope trend, endpoint handoff, finite samples, no armed gaps/overlaps and bounded peak/RMS; (4) add abort-tail coverage separately; (5) run CI to completion and inspect the actual PCM artifacts. Do not promote the diagnostic to acceptance until the assertions and both directions are verified. Stage 1 remains open; technique-specific PCM acceptance remains **0/24**. Detection and technique intelligence remain blocked.


## 2027-01-02 — Deck-envelope diagnostic validity correction

A follow-up review found that the independent deck-pair PCM diagnostic previously started capture, waited only 100 ms, and then called `executeTransition`. The engine schedules `transitionStartCtx` at least 350 ms after the command, while the outgoing baseline is requested from 750 ms to 250 ms before that scheduled start. The requested baseline therefore began before capture in the old harness. Its RMS helper silently clipped the missing prefix and could include samples from after the transition began. Those baseline ratios are not valid evidence and must not be used to accept or reject production fade behaviour.

The harness correction on branch `repair/audio-engine-stage-1-envelope-validation`:
- Waits 1,000 ms after arming the pair tap before issuing the transition command.
- Requires a contiguous capture with consistent absolute frame metadata before mapping sample indices to context frames.
- Rejects any RMS window that is not fully covered; no silent clipping or shortened windows.
- Rejects non-finite samples and records exact frame counts/bounds for every measurement window.
- Verifies that the two sequential deck-pair passes cover both A→B and B→A rather than assuming direction from call order.

This is a verification-harness correction, not a production DSP change. It does not establish audible quality, stereo correctness of each deck tap (the diagnostic remains mono-per-deck), physical output continuity, or acceptance of Phrase Fade. Existing CI runs on the source branch were still reported in progress at the last poll and were left untouched; the new branch isolates this harness work from those runs. The new branch's CI result must be inspected before treating the correction as validated.


## 2027-01-02 — CI failure analysis and corrective follow-up

The first CI attempt for commit `bf7ac594828c62801cc5a7f1b5009c74154c89f7` did not validate the new capture path. Typecheck failed at the deck-pair window helper because TypeScript did not retain the nullable `firstFrame` / `lastFrameExclusive` narrowing inside the closure. The downstream browser steps then failed with `ERR_MODULE_NOT_FOUND` for Playwright: the workflow's browser-runner install step was skipped after the typecheck failure, while later browser steps used `if: !cancelled()` and still executed. This is a workflow dependency-condition defect, not a production audio-engine result.

Corrective follow-up prepared on the isolated envelope-validation branch:
- Copy the validated non-null frame bounds into local constants before the RMS closure, then use those constants inside the closure.
- Run the Playwright install step whenever the workflow has not been cancelled and the browser runner exists, so later diagnostic steps do not fail solely because an earlier independent check failed.

Do not interpret any of the failed browser invocations from that run as audio-engine failures; they could not load Playwright. The new corrected commit must pass typecheck, then unit/build, then the actual Chromium checks. Existing source-branch CI run IDs 53214496903 (push) and 53214500982 (PR) were in progress at the time this follow-up was prepared; no source-branch push is made until both finish.


The follow-up CI attempt on commit `f338afe23bca484e3a56e528697866fa678f901c` has now passed the previously failing TypeScript stage and proceeded to Playwright installation / Chromium setup. A final workflow review identified one remaining symmetry issue: the Chromium installation step also needs the `!cancelled()` condition, because later browser probes are allowed to continue after independent test failures. This is being corrected separately; the current in-flight runs are not interrupted.


## 2027-01-02 — Existing browser coverage and EQ evidence gap

Read-only audit of `scripts/verification/audio-engine-browser-entry.ts` confirms meaningful real-browser coverage already exists: rendered equal-power crossfader response on both deck identities, a two-deck centre-sum tone test, echo and convolution-reverb tails with the dry path cut, loop activation/beat-grid alignment/release, and schedule/lifecycle checks across the declared transition-technique inventory. These checks are useful but have different evidence strength: several technique cases assert AudioParam automation and source ownership, not the resulting audible waveform.

A specific EQ coverage gap is visible. In `src/audio/djAudioEngine.ts`, deck EQ nodes are distinct: `low` is a 200 Hz low-shelf, `mid` is a 1 kHz peaking filter, and `high` is a 4.6 kHz high-shelf; `bass` is a separate gain on the dedicated low-frequency path and must not be mistaken for the low-shelf EQ band. The `bass_swap` / `filter_blend` transition code schedules an incoming `high.gain` ramp, but the current `envelopeCases` assertions require only programme gain, bass gain and mid gain ramps. The test therefore does not assert that high-shelf automation was scheduled. The current browser harness also does not establish rendered frequency-response behaviour for low/mid/high EQ bands.

Next Stage 1 EQ work after the current CI run: (1) add an explicit high-shelf schedule assertion where the technique uses it; (2) add deterministic multi-tone rendered-output checks for low/mid/high response at the production deck output; (3) separately test bass-path crossover and bass handoff; (4) verify both deck directions and concurrent EQ/fader/FX operation. Do not label the bass gain as a third EQ band or claim a full 3-band EQ swap based on the current bass/mid schedule checks. No production DSP change is justified by this test-coverage finding alone.


## 2027-01-02 — High-shelf schedule assertion prepared

The isolated follow-up branch now extends the browser transition-envelope test's required-parameter union with `inHigh`, and requires the incoming deck's `high.gain` ramp for both `bass_swap` and `filter_blend`. This closes the specific source-schedule assertion gap found in the audit. It is still only an AudioParam schedule assertion: it does not prove the rendered frequency response, a complete three-band swap, or audible quality. The branch's test change is not yet on the PR branch; it will be propagated after the current CI runs complete, then must pass typecheck and browser CI.


## 2027-01-02 — Readiness A/B harness cost reduction prepared

The 20-context readiness A/B runner currently launches the full production PCM probe for every trial. That probe also performs two same-context repeat transitions and two additional deck-pair transitions, although the A/B experiment only needs the primary transition capture to compare immediate, readiness-gated and delayed-attachment conditions. This unnecessarily multiplies browser transition work and CI duration.

An isolated follow-up branch now adds an explicit readiness-experiment mode passed from the A/B runner into the browser entry. In that mode, the primary capture and its strict integrity checks remain unchanged, but the unrelated repeat/deck-pair diagnostics are skipped. The normal single-run strict capture continues to execute both repeat passes and both deck directions. This is a test-runtime optimisation only; it does not weaken the standalone diagnostic. It is not yet on the PR branch and must pass typecheck/CI before adoption. The current in-flight A/B runs still use the older full-probe path.


## 2027-01-02 — F1/F2 cancellation repair

Implementation is isolated on draft PR #6, branch `fix/f1-f2-transition-cancel-effects`, rebased on the latest validation-branch tip `c4ef024004f762dae3298c6f4fe97c3085d4f7f5` after concurrent progress on the validation branch. No validation-branch or main changes were made by this repair.

### F1 — deleting the incoming track

Previously, `removeTrackCache` aborted only when the removed track matched `keyLocked.trackId`. Cancellation therefore depended on whether a pitch-corrected copy existed. The intended transition target is now tracked from the start of preparation through successful handoff. Removing that target aborts both the preparing and active transition regardless of key-lock use. Abort restores the outgoing deck's stored track level and neutral processing through `resetDeckProcessing` before stopping/resetting the incoming deck.

### F2 — one-shot effects after Pause/seek/cancel

The engine already tracked one-shot sources and their private processing nodes in `transientSources` / `transientNodes`, but only disposed them during engine shutdown. A shared cleanup method now stops and disconnects all tracked one-shots and is called by `abortTransition`, which is reached by Pause, seek/restart, deleted-target cancellation and transition setup failure. It is also reused by dispose. Shared delay/reverb tails and the intentional sub-boom triggered by the skip action remain separate policy/test cases.

Regression tests cover deletion without a key-locked copy, deletion during preparation, restoration of outgoing deck state on abort, and one-shot source/node cleanup. The new test file is added to `npm test`. These tests and browser PCM checks must pass before this repair is accepted. Mocked lifecycle tests alone do not prove actual output silence or absence of clicks.

No detection or DJ technique work was started. PR #6 is draft and targets the validation branch, not main.


## 2027-01-02 — Browser-level F1/F2 regression coverage added

The Chromium production-engine harness `scripts/verification/audio-engine-browser-entry.ts` now exercises the cancellation paths with the real `DjAudioEngine` and instrumented browser Web Audio nodes:

- F2: start a live Slip Roll (multiple scheduled one-shot BufferSources), press Pause, and assert all started buffer/auxiliary sources are disconnected before playback resumes.
- F1 without key lock: schedule a real Phrase Fade, wait until after its transition start, delete the incoming track, and assert the outgoing deck remains the active playing track, the incoming source is stopped, and the outgoing matched programme gain is restored.
- F1 with key-lock state: repeat deletion with a simulated pre-rendered key-lock job and assert its AbortController is aborted and the current song remains playing.

The existing browser harness is run by the CI workflow at desktop, 44.1 kHz, 48 kHz and 4× CPU-throttled mobile-emulation profiles when the job completes. These new browser assertions have been added but have not yet been observed passing in CI. The lifecycle unit tests remain complementary, not a substitute for this rendered-browser evidence.


The browser regression was extended to cover seek/restart as well as Pause: it starts Slip Roll one-shots, seeks the active deck, then requires the only remaining started BufferSource to be the replacement deck source created by the seek. This verifies prior one-shots are disconnected without stopping the resumed programme. The deliberate sub-boom produced by the separate `skipToDrop` UI action is not treated as a stale effect; if the intended product policy is that skip should be completely silent, that should be decided separately.


The existing source-structure regression in `scripts/check-crossover-response.mjs` was updated to assert the new target-identity cancellation rule rather than the old key-lock-only abort branch. This was required because the first CI attempt correctly exposed that stale static expectation. The run was cancelled by a later branch update before completing the suite; no test pass is claimed from it.


A browser-test instrumentation correction was made before accepting the Pause/seek evidence: the engine has persistent per-deck ConstantSourceNode crossover controls, so the harness must not expect the total auxiliary-source set to become empty. It now snapshots those persistent graph sources and asserts they remain while the engine's transient-source registry empties and all started BufferSources disconnect. This distinguishes cleanup of one-shot effects from teardown of the live deck graph.


## F1 follow-up — restore source playback rate on abort

A further code-path review found that `vinyl_brake` and `dub_brake` schedule exponential automation directly on the outgoing `AudioBufferSourceNode.playbackRate`. Resetting deck gain/EQ alone would leave that source slowing towards 0.05 after cancellation. `abortTransition` now captures the outgoing deck's pre-transition rate with `rateAt`, cancels the source-rate automation, restores that rate at the current AudioContext time (including a bass source if present), and resets the deck's rate-ramp bookkeeping. A unit regression checks the AudioParam cancellation/restoration; a Chromium regression deletes the incoming track during a real Vinyl Brake and checks the outgoing source remains at its original speed. CI has not yet validated this latest addition.


## CI finding and correction — 2027-01-02

Run `53215787018` (commit `4114a451`) exposed a TypeScript error in the new seek browser fixture: its local `restartedDeck` name collided with an earlier fixture variable, so TypeScript resolved it as a public `DeckSnapshot` and rejected access to the private source field. The seek fixture variable has been renamed to `restartedDeckAfterSeek`. This is a test-only correction; the next CI run must confirm typecheck passes.

Before the run was cancelled during the 20-context readiness A/B step, the corrected PCM capture itself reported a contiguous 170,710-frame Phrase Fade transition window, zero dropped frames, full stereo output, complete 500 ms baseline window coverage, and both A→B and B→A deck-pair directions. These remain capture/diagnostic results, not fade acceptance or physical speaker continuity. The run was cancelled before all A/B trials and before the new F1/F2 Chromium lifecycle tests; no full CI pass is claimed.


## PR #6 — completed 20-context PCM readiness comparison (2027-01-02)

Workflow run `53217553080`, commit `dda4cd5a4a9fb50a8777fce1186be3646f45b1f6`, completed the planned 5-immediate / 10-readiness-gated / 5-delayed PCM comparison and uploaded artifact `production-phrase-fade-pcm-and-trace` (artifact ID `18432518346`, 79,864,029 bytes).

The artifact's `readiness-ab-summary.json` gives these exact results:

| Condition | Trials | Armed-window passes | Armed dropped frames | Startup-gap frames before armed capture |
|---|---:|---:|---:|---:|
| Immediate attach | 5 | 1/5 | 1,792 total (384–512 per failed trial) | 0 |
| 1 s / 128-callback readiness gate | 10 | 10/10 | 0 | 3,072 total across 8 trials |
| 3 s pre-attach delay | 5 | 4/5 | 384 total (one failed trial) | 0 |

Interpretation must preserve the measurement boundary. Immediate attachment was unreliable: four of five armed capture windows had gaps. The readiness gate produced ten gap-free armed windows, but eight trials reported gaps in the startup/pre-arm timeline before the capture was armed. Therefore this is evidence that readiness gating makes the measured PCM capture window reliable; it is not evidence that the entire output timeline from engine startup is gap-free. A fixed 3-second delay was not sufficient: one of five delayed trials still had an armed-window gap. The summary also records no callback overlaps or telemetry overflow in any condition.

The artifact reports that Chromium did not expose playback-stats/underrun telemetry. These results are production-master PCM capture evidence only, not proof of physical speaker/device output continuity. They do not establish audible transition quality or acceptance of the 24 DJ techniques.

The artifact is available for independent inspection in GitHub Actions. Keep the readiness gate in the test harness, but do not reinterpret its successful armed-window checks as eliminating earlier browser audio-clock gaps.

At the latest poll after artifact upload, run `53217553080` had moved to **Exercise real audio engine lifecycle in Chromium**; 44.1 kHz, 48 kHz and 4× CPU mobile-emulation checks were still pending. The overall job had not completed. F1 scheduled-stop/source-recreation and F2 delayed one-shot cancellation remain open acceptance concerns; no Stage 1 pass is claimed.


## 2027-01-02 — PR #6 Chromium lifecycle failure (run 53217553080)

The run completed with a failed lifecycle step; later sample-rate/mobile checks were cancelled or skipped. Typecheck, unit tests, production build, the production crossover check, PCM capture calibration, same-context observer comparison, no-copy topology measurement, readiness-gated Phrase Fade capture, the 20-context readiness A/B comparison and artifact upload all completed successfully. These successes do not override the lifecycle failure.

The failing browser assertion is the F2 Pause check after a live Slip Roll. At the assertion, the harness reported:
- active BufferSource count: 0;
- production transient-source registry size: 0;
- active auxiliary scheduled-source count: 2.

The assertion also snapshots auxiliary sources before starting Slip Roll and requires those same sources to remain. Therefore the result is not yet enough to classify the two remaining auxiliary sources as leaked FX or as the two persistent per-deck crossover-frequency ConstantSourceNodes. The source instrumentation tracks both oscillator and ConstantSource nodes, while the engine intentionally keeps one low-cut ConstantSource per deck running as part of the persistent graph. The test must identify those persistent nodes by ownership/identity and separately account for every transient auxiliary source created by the effect. Do not weaken the assertion to a blanket count of two without proving the identities.

This is a browser-harness/ownership-accounting ambiguity until resolved, not evidence that F2 passes. The production stopTransientSources implementation clears the transient registry and stops/disconnects every registered source; however, the failed browser assertion means actual cancellation remains unaccepted. Add explicit source-identity diagnostics (created, started, registered transient, disconnected, still active) for the two auxiliary nodes, then rerun desktop, 44.1 kHz, 48 kHz and 4× mobile profiles. Do not proceed to Stage 1 technique PCM acceptance or detection/technique intelligence until this lifecycle check and F1 source-restoration tests pass.


## 2027-01-02 — F1 scheduled-stop cancellation repair added (PR #6)

The code review confirmed a remaining F1 hole: `abortTransition()` restored outgoing gain/EQ and cancelled playback-rate automation, but did not recreate the outgoing `AudioBufferSourceNode`. Techniques such as Drop Swap can schedule that one-shot source to stop at handoff, so restoring AudioParams alone cannot guarantee the current song continues after incoming-track deletion.

The current PR #6 branch now snapshots the active outgoing deck's track, buffer, playhead, playback rate and `heardFromSec` before abort. If an active transition is cancelled while transport is playing, it stops the old source and recreates the outgoing source at the captured playhead/rate after resetting deck processing. Pause remains excluded because it stops transport before calling abort. A browser regression test now starts a real Drop Swap, deletes its incoming track shortly before handoff, and requires a different outgoing source object, selected outgoing track, playing state and restored full gain.

Commits: `1098324` (production F1 repair) and `48bf31c` (Drop Swap regression test). CI run `53219135947` is queued for the combined head. The preceding diagnostic run `53218978423` is still running on the earlier diagnostic-only commit and cannot validate these new F1 changes. This repair is not accepted until the new run passes lifecycle tests and the full 44.1 kHz, 48 kHz and 4× mobile matrix. The two persistent auxiliary source identities in F2 also remain to be confirmed from the diagnostic run. Stage 1 remains open; main is untouched.



## 2027-01-02 — Full browser Stage 1 retest and PCM window reconciliation

PR #6 head `b4d07b4e738491b583e3c14aca985a2c4e484cdd` includes the bounded lifecycle-test timeout correction and browser-timeout diagnostics. CI run [53238026192](https://github.com/fakeguru69/DJ-Mix/actions/runs/53238026192) completed **successfully** on commit `8eadadd8639eac531a2611c65340dfd2c3e925ef` (the immediately preceding head; the subsequent A/B reporting-only commit does not alter production DSP). All steps 1–20 passed: typecheck, unit tests, production build, Chromium crossover, PCM calibration, same-context observer comparison, no-copy PCM topology, readiness-gated production Phrase Fade capture, 20-context readiness A/B, artifact upload, real-engine lifecycle, 44.1 kHz, 48 kHz, and 4× CPU emulation.

The baseline lifecycle step had previously failed only because it inherited the runner's 45-second default, while the explicit 44.1/48 kHz and 4× runs had a 300-second limit and passed. The baseline step now uses the same 300-second limit. On run `53238026192`, the default-profile lifecycle test passed, as did the two explicit sample rates and mobile CPU-emulation run. This closes that CI harness timeout failure; it does not establish physical-device readiness.

### Production PCM evidence

The primary production Phrase Fade capture in run `53238026192` is contiguous at 44.1 kHz: 493,440 frames (11.189 s), zero dropped frames, peak 0.747, stereo RMS 0.09752 / 0.09750. Its isolated scheduled transition window is 170,710 frames (3.871 s), contiguous, peak 0.706, stereo RMS 0.07926 / 0.07927. These figures establish PCM capture integrity and channel balance, not a blind-listening quality verdict, speaker-output continuity, or acceptance of all DJ techniques.

### Readiness A/B interpretation corrected

The 20-context A/B artifact reports whole armed-capture continuity of 0/5 immediate, 8/10 readiness-gated, and 1/5 delayed-attach. However, all **20/20 scheduled transition windows** are contiguous with no gap range overlapping the transition window (5/5 immediate, 10/10 gated, 5/5 delayed). The two gated whole-capture gaps (128 frames each) occur in pre-roll before the scheduled transition, not inside the transition window; immediate and delayed gaps are also outside their transition windows. Some gated pre-roll callbacks also report overlap.

Interpretation:
- Readiness gating improves the whole armed capture compared with immediate/delayed attachment, but it is not 10/10 reliable for the full pre-roll-plus-transition capture.
- The measured transition-window PCM is 20/20 contiguous in this run.
- AudioWorklet observer timeline gaps are not evidence of audible output dropouts from the decks or physical speakers.

Follow-up commit `b4d07b4e738491b583e3c14aca985a2c4e484cdd` updates the A/B runner to report full armed-capture integrity and scheduled transition-window integrity as separate measures, and to gate experiment success on the transition window while retaining all pre-roll gaps/overlaps as diagnostics. This reporting change must pass its own CI run.

### Remaining Stage 1 gates

1. Pass the new CI run for the A/B summary correction.
2. Add direct rendered-PCM acceptance for loop-wrap seams (including repeated wraps, rate change and loop exit).
3. Add rendered frequency-response / neutral-reconstruction tests for the low/mid/high EQ and bass crossover paths; schedule assertions alone are insufficient.
4. Add combined-control PCM cases only after the individual controls pass.
5. Complete supported physical-device tests on actual iOS and Android hardware (or document the explicitly supported platform matrix and limitations).
6. Complete the independent adversarial review and reconcile every finding against current source and CI.

Stage 1 remains **OPEN**. Do not begin Detection Stage 2 or DJ-technique intelligence Stage 3 until these gates are accepted. PR #6 remains draft/unmerged; `main` remains untouched.
