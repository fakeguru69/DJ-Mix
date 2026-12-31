# DJ-Mix robustness roadmap

**Required implementation order — do not reorder the gates**

1. **Audio engine robustness**
2. **Detection engine robustness**
3. **DJ technique robustness**

This is the project execution plan, not a list of parallel workstreams. A later gate may be researched or specified while an earlier gate is active, but production implementation and quality claims must not skip the preceding gate. A gate is complete only when its exit criteria are evidenced in CI and, where specified, on physical devices. Keep PRs draft/unmerged until the relevant gates and integration checks pass.

## Gate 1 — Audio engine robustness (current priority)

### Objective
Make every existing user-facing playback and mixing tool reliable in the actual web app and production `DjAudioEngine`, including repeated use, deck isolation, interruption, cleanup and real-time output. A successful build or a control changing its displayed value is not proof that its audio path works.

### Work sequence
1. **Close the current mixer graph defect and verify the fix.**
   - Maintain one unambiguous series path per deck: manual LOW/MID/HIGH EQ → transition/crossfader gain → channel fader → downstream deck/master processing.
   - Remove parallel/bypass routes; assert transition gain at zero silences that deck.
   - Add two-deck rendered tests proving A/B transition-gain isolation, manual EQ independence, channel-fader independence, and correct summed output.
   - Verify FX send/tail policy explicitly: dry channel mute must not accidentally cut intended delay/reverb tails, and neither deck's send may leak into the other deck.
2. **Exercise every existing tool through the real UI and production engine.**
   - Library/import: file selection, decode success/failure, metadata/analysis completion, duplicate/reload, persistence after refresh, track removal/replacement.
   - Transport: select/load, play, pause, resume, seek, previous/next, deck switching, playhead and UI/audio synchronisation.
   - Mixer: crossfader, per-deck channel gain, all three EQ bands, filter sweep/neutral/reset, transition EQ automation and interaction with manual EQ.
   - Performance: loop enable/disable/size changes, cue/drop/skip actions, FX pads, echo/reverb tails, scratch/scrub start-move-release, manual mix, scheduled handover, cancel/replacement.
   - Stress: rapid repeated controls, both decks playing, track replacement during playback, decode/key-lock races, repeated stop/dispose and route/source cleanup.
3. **Verify graph and lifecycle correctness.**
   - Test AudioContext suspended → resumed, closed context, page hidden/visible, browser audio interruption and user-gesture recovery.
   - Test transition cancellation/replacement, stale AudioParam automation, stale timers, source stop/disconnect, in-flight decode/key-lock completion after disposal.
   - Ensure no double connections, stale nodes, stuck gain, clicks, unexpected silence, clipping or cross-deck contamination.
4. **Validate sound, not just UI.**
   - Use deterministic offline renders and assert frequency response, gain, timing, phase/stereo, silence, peak/RMS, tail decay and seam/click behaviour.
   - Render complete production transitions, not only isolated DSP units.
   - Expand corpus to stereo 48 kHz and cover every distinct production execution branch.
   - Keep synthetic CI evidence clearly separate from commercial-track and physical-device evidence.
5. **Profile supported devices.**
   - Measure CPU, memory, scheduling latency, audio glitches, buffer preparation, battery/thermal behaviour and sustained operation on representative mid-range Android Chrome and iOS Safari devices.
   - Explicitly test screen lock/backgrounding, interruptions, audio-route changes and recovery. Do not claim native background audio while the app lacks the required native platform integration.

### Gate 1 exit criteria
- Every existing user-facing tool has a passing real-app interaction test and a corresponding audio/output assertion.
- Two-deck isolation and independence tests pass, including manual EQ/fader, transition gain and FX-tail routing.
- Lifecycle, cancellation, race and disposal tests pass with no stale automation/source leakage.
- Full production-engine transition suite passes on stereo 48 kHz fixtures across all distinct execution branches.
- Device matrix has measured results and documented supported-device limits; unsupported behaviour is explicit.
- No known P0/P1 audio correctness issue remains. CI report, test count, corpus scope and device evidence are recorded in the repo.

**Current status:** in progress; Gate 1 remains open. Stage 38 fixed a discovered parallel-path bypass and added a transition hard-mute assertion. Stage 39 added four rendered two-deck isolation assertions. Stage 40 added ten actual DjAudioEngine runtime assertions for independent manual controls and persistence through processing reset. Stage 41 fixed a UI-state defect: manual EQ/fader changes made before AudioContext creation were stored but not emitted to the UI snapshot, and snapshots defaulted to neutral values until deck nodes existed. Stage 42 added disposal guards to local-file import before context creation and after each asynchronous boundary (startup delay, file read, decode, analysis and IndexedDB save), preventing work from restarting a disposed engine, repopulating its buffer cache, returning a post-disposal track, leaving an orphaned IndexedDB audio blob or reporting a cancelled read as a decode failure. Stage 43 added three production-engine crossfader assertions for equal-power centre and hard-isolation endpoints. The browser suite contains **80 implemented assertions**. CI run #52993428332 failed before executing the browser tests because the test page declared `disposalEngine` twice; TypeScript, unit tests and production build passed. The duplicate test variable was renamed in fix commit `c2687f9`, and the verification README now documents the current suite. A fresh CI run for the corrected head is required before any browser-pass claim. The full tool/lifecycle matrix, actual track-reload persistence test, other decode/key-lock races, full two-source crossfader render and device profiling remain outstanding. The corrected-head PR CI run #52993825405 passed TypeScript, unit tests, production build and all 80 Chromium audio assertions. Its production-engine Stage 34 Mix Lab runner completed, but only 9/19 handovers (47%) passed all judge checks: clashing notes in 7, singer-entry collisions in 2 and loudness jumps in 2; key-lock was used in 14/19 and maximum residual pitch offset was 0.13 semitones. This is a limited 19-handover fixture result, not full technique certification. The duplicate push-triggered run was still in progress at the last poll. Gate 1 review also identified an unproven startup race: an import completed before IndexedDB hydration resolves may be overwritten by the later IDB `setTracks`; reproduce and close it with a deterministic delayed-read browser test before marking persistence complete.

## Gate 2 — Detection engine robustness (only after Gate 1)

### Objective
Make track analysis and musical/vocal detection accurate, calibrated and safe under uncertainty, with explicit performance budgets suitable for phone chips.

### Work sequence
1. Audit every detector input, feature definition, unit, sample rate, frame/hop size, normalization and missing-data path. Distinguish measured facts from heuristic proxies.
2. Correct missing-data semantics. Unknown vocal information must not silently become “no vocals”; unknown confidence must remain unknown and block risk-sensitive automatic choices where required.
3. Replace weak proxies with measurable features. In particular, do not use sustained bar-level bass energy as a kick/drum detector. Use a tested transient/onset feature (including low-band onset where appropriate) and separate kick, bass sustain, percussion and silence cases.
4. Validate beat/downbeat/grid, tempo, key/harmonic compatibility, vocal activity/phrasing, energy/sections and phrase boundaries against labelled datasets. Report precision, recall, F1, calibration/confidence, false-positive and false-negative rates, and per-genre/per-tempo breakdowns. Include out-of-distribution and low-quality recordings.
5. Establish explicit abstention thresholds. When confidence is insufficient, fall back to user choice or conservative non-overlap behaviour rather than fabricate certainty.
6. Profile CPU, memory, latency and thermal cost on representative mid-range phones. Test worker scheduling, buffer reuse, cancellation, large files and concurrent deck analysis.

### Gate 2 exit criteria
- Each detector has a written specification, labelled evaluation set, reproducible metrics and defined confidence/abstention policy.
- No missing-analysis path is misrepresented as a positive detection or as silence.
- Detection quality meets predeclared thresholds on holdout tracks and relevant difficult subsets; thresholds and failures are recorded rather than averaged away.
- Analysis fits the agreed phone CPU/memory/latency budgets with sustained-device measurements.
- Gate 1 remains green after detector integration.

## Gate 3 — DJ technique robustness (only after Gates 1 and 2)

### Objective
Make every advertised DJ technique musically appropriate, distinct where claimed, reliably executable and robust to imperfect detection and live user intervention.

### Work sequence
1. Inventory all catalogue IDs against actual dispatcher branches. Record which techniques are distinct DSP implementations and which are parameter variants/shared branches; never equate label count with implementation count.
2. Define each technique's preconditions, musical intent, timing, source/destination roles, detector confidence requirements, safe fallback and cancellation semantics.
3. Build technique-specific labelled scenarios: compatible/incompatible keys, vocal entry, kick/bass conflicts, phrase mismatch, loudness jumps, tempo/rate extremes, sparse intros/outros, stereo/phase cases and uncertain analysis.
4. Run all distinct branches through the production-engine Mix Lab using stereo 48 kHz and representative real tracks. Score harmonic clashes, vocal collisions, beat/phrase alignment, loudness/peak discontinuity, timing, artefacts and successful user cancellation. Publish per-technique and aggregate metrics with failure examples.
5. Improve planner and DSP one failure class at a time; add regression fixtures for every corrected failure. Keep manual override and conservative fallback usable.
6. Validate real-time scheduling and technique execution on supported phones under CPU pressure, rapid input and AudioContext interruptions.

### Gate 3 exit criteria
- Every advertised technique is mapped to an implemented branch, with unsupported or shared behaviour clearly disclosed.
- Each technique passes its defined preconditions and failure-mode suite; no aggregate score hides a weak technique.
- Production-engine Mix Lab passes predeclared musical-quality thresholds on holdout synthetic and real-track datasets.
- Phone-device real-time execution meets the agreed latency, audio continuity and resource budgets.
- All three gates pass together in the release candidate.

## Reporting and change control
- Every stage records: commit SHA, exact tests run, pass/fail counts, fixture/corpus scope, device/model/browser where applicable, and unresolved risks.
- Label evidence as unit, OfflineAudioContext, browser/production-engine, real-track, or physical-device. Never blend these evidence classes.
- A failing or pending gate blocks advancement; document exceptions explicitly with owner and rationale.
- Keep PR #2 draft/unmerged until the current audio-engine gate is complete and branch conflicts/overlaps are reconciled.
- Update this roadmap and `reports/implementation-progress.md` in the same stage whenever priorities or gate status change.
