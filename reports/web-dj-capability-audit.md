# Web DJ product capability and real-time audio audit

Date: 2026-12-31
Audited revision before this report: `eded83ec4b503a56a74b3aadf97f8d7c383b2fbb`
Scope: existing React/Vite web application and its production Web Audio engine. Native Android/iOS work is explicitly out of scope.

## Executive verdict

The web app is a capable **automatic / semi-automatic two-deck mixer prototype**, not a complete replacement for a traditional DJ controller. Its source contains a broad set of transition recipes and a browser audio graph capable of scheduling several DSP operations concurrently.

The current evidence does **not** establish consistently good audible mixes or reliable sustained operation on phones. The Mix Lab does instantiate the actual production `DjAudioEngine` and render 19 synthetic-song handovers through its production transition code and master path. However, it renders mono at 22.05 kHz, uses a controlled synthetic stem corpus, and the latest run exercises only three technique IDs. It records 14 of 19 handovers passing all checks (4 loudness jumps and 1 pitch-change failure). The production engine has therefore been integration-rendered for a narrow automatic-mix sample, but not validated across all technique branches, stereo playback or real music. No representative physical-phone performance profile is recorded.

Do not market this revision as a proven professional DJ replacement or a production-ready automatic DJ. Keep PR #2 draft and unmerged.

## 1. Product positioning: console versus automatic mixer

The code is organised around playlist analysis, transition planning, two-deck playback and automatic scheduling. It does not attempt to reproduce every physical control of a club controller.

### Capabilities found in the reviewed source

| Capability | Source evidence | Assessment |
|---|---|---|
| Two-deck playback | `DjAudioEngine`, deck A/B state and separate source graphs | Implemented |
| Automatic track order and transition plan | `transitionEngine.ts`, playlist/persona/order modes | Implemented; quality depends on analysis and planner |
| Phrase/cue selection | phrase boundaries, mix-in/out planning, cue display | Implemented; accuracy not proven on a broad real-music corpus |
| Tempo matching | local beat fitting, playback-rate scheduling | Implemented; detector and drift validation remain |
| Pitch-preserving tempo correction | Signalsmith key-lock preparation/cache | Implemented; not every transition is guaranteed to use a ready corrected buffer |
| Crossfade / phrase fade / cut | gain automation in transition branches | Implemented |
| Three-band channel EQ | low shelf, peaking mid, high shelf nodes | Implemented in graph |
| Bass swap | separate stereo LR4 low branch and bass gain | Implemented |
| High-pass / low-pass transition sweeps | parallel fixed-type paths and AudioParam scheduling | Implemented |
| Echo / feedback delay | shared delay-feedback bus and per-deck sends | Implemented |
| Convolution reverb | shared convolver and per-deck sends | Implemented |
| Loops / loop rolls / loop tightening | BufferSource loops, scheduled handoffs, loop helper | Implemented |
| Scratch / backspin / brake | virtual scrub, scratch patterns, reversed buffer and rate curves | Implemented as software effects |
| Live FX pads | echo freeze, fakeout, slip roll, stab, chopper, vinyl brake hold | Implemented |
| External MIDI/HID controller mapping | no corresponding integration found in reviewed source tree | Not evidenced |
| Headphone cue / split cue monitoring | no independent cue output bus found in reviewed deck/master graph | Not evidenced |
| Hot-cue banks / beat-jump controls | no corresponding deck feature found in reviewed source | Not evidenced |
| Microphone / external line input | no corresponding input capture/mixer path found | Not evidenced |
| Hardware jog wheel / motorised platter support | virtual thumb-scrub exists; hardware integration not found | Partial / not evidenced |

“Not evidenced” means no implementation was identified in the audited source paths; it is not a claim that no UI mock-up or future branch could contain it.

### Important product distinction

The most relevant DJ-console features for an automatic system are not necessarily hardware controls. The essential automatic-DJ requirements are reliable beat/phrase detection, musical cue selection, tempo/key handling, EQ handover, phrase-aware gain automation, clean effects tails, recovery from track-load failure and coherent playlist sequencing. These should take priority over adding a MIDI controller layer or copying every console button.

## 2. Transition catalogue: 24 named techniques

The catalogue in `src/data/djCatalog.ts` defines 24 IDs. The production engine dispatches these through a smaller set of execution branches; therefore 24 names do not mean 24 independent DSP implementations.

| Technique | Production execution family | Audit note |
|---|---|---|
| `bass_swap` | shared bass/filter blend branch | Dedicated bass handover; full rendered test pending |
| `phrase_cut` | standalone fade/cut branch | Not a zero-duration sample-accurate cut; uses a short gain ramp |
| `filter_blend` | shared bass/filter blend branch | Adds high-pass sweep to shared bass handover |
| `harmonic_fade` | shared harmonic/long-EQ branch | Same execution branch as long EQ blend |
| `intro_loop` | looped incoming intro plus takeover | Requires loop-to-normal-source handoff validation |
| `loop_bridge` | default harmonic-style branch plus scheduled outgoing loop | Related implementation, not a wholly separate mixer |
| `echo_out` | dedicated delay send/feedback envelope | Tail lasts beyond the nominal handover; needs rendered tail/next-track isolation tests |
| `drop_swap` | drop landing with outgoing bass/gain exit | Drop detector and alignment determine suitability |
| `drop_tease` | temporary incoming drop source then normal landing | Tease source is separately scheduled; verify no source overlap/double gain |
| `loop_tighten` | loop-build family with incoming song under | Multiple source handoffs; high-value end-to-end test |
| `loop_build` | four-stage loop tightening | Multiple scheduled BufferSourceNodes; test seams and CPU |
| `double_drop` | two-deck drop overlap with bass/mid automation | High-risk loudness/phase case; real track validation required |
| `spiral_riser` | shared delay automation plus noise riser | Compound effect; feedback and master peak need tests |
| `slip_roll` | repeated slice BufferSources over outgoing track | Compound scheduling; test gaps, clicks and source count |
| `fakeout_drop` | high-pass sweep, blackout and landing | Silence is intentional; validate timing and restart transient |
| `scratch_cut` | scratch-pattern buffer plus landing | Five scratch patterns exist; no turntable-grade scratch claim |
| `space_drop` | high-pass sweep and reverb send | Tail isolation and gain need tests |
| `vinyl_brake` | exponential rate fall plus low-pass sweep | Playback-rate and pitch behaviour need full render |
| `dub_brake` | vinyl-brake family plus echo send | Combined brake and echo need full render |
| `backspin` | reversed buffer, pitch/filter sweep and landing | Gain scaling repaired; rendered loudness still pending |
| `breakdown_swap` | shared two-deck gain/bass swap at handover | Uses same broad overlap primitives |
| `loop_roll` | scheduled outgoing loop plus incoming overlap | Distinct from live slip-roll; boundary tests pending |
| `long_eq_blend` | shared harmonic/long-EQ branch | Same branch as harmonic fade; name/default duration differs |
| `phrase_fade` | dedicated gain/bass fade branch | Full stereo/loudness render pending |

The five scratch patterns are baby, chirp, flare, crab and stab. The app also has four mix-style families (blend, build, cut, tricks) and several playlist personas.

### Auto versus manual/semi-auto

The planner does not choose every technique freely:
- Tempo/key compatibility constrains whether tracks may overlap.
- Drop techniques require the target to pass a real-drop heuristic and, for some moves, drop alignment.
- Scratch/backspin are associated with the turntablist persona and additional eligibility conditions.
- A one-next-mix style preset can restrict the allowed technique set.
- The Playbook explicitly describes several moves as not selected by Auto and available through a user choice or FX Deck action.

The UI therefore represents a hybrid product: Auto chooses from an eligibility-filtered set, while users can request a particular move or use live pads. We should describe it as automatic/semi-automatic, not as a fully manual multi-channel DJ console.

## 3. Audio graph and real-time execution

### What is architecturally sound

The production engine creates two independent deck graphs. Each deck has:
- a low-shelf EQ feeding a stereo LR4 crossover;
- a stereo low-frequency path with independent bass gain;
- mid peaking and high-shelf EQ;
- vocal attenuation stage;
- fixed all-pass, high-pass and low-pass branches with scheduled gain crossfades;
- chopper gate and deck gain;
- per-deck delay and reverb sends.

The shared master path includes delay feedback, convolution reverb, a master filter, headroom gain, compressor and output. This topology can process both decks and multiple effects simultaneously. Web Audio AudioParam automation is scheduled on the AudioContext clock, so the browser does not need a JavaScript callback for every gain/filter sample.

The engine schedules many events in one transition, including deck start, EQ and bass envelopes, loop sources, filters, delays, reverb sends, rate curves and effect buffers. These are concurrent scheduled operations, not a serial queue that must finish one effect before starting the next.

### Where real-time reliability remains vulnerable

1. **JavaScript still owns future transition planning.** A 60 ms interval checks whether the next transition should be prepared/scheduled. A 12-second audio-clock lookahead helps with short stalls, but it does not guarantee that the next transition will be planned if the page's JavaScript execution is suspended for longer.
2. **Track preparation is asynchronous.** Decode, analysis, key-lock copy generation and next-track buffer warming must finish before the transition. The engine itself comments that starting before the next song is ready collapses the mix.
3. **Some compound moves create many nodes/sources.** Loop tightening and slip-roll schedule repeated BufferSourceNodes and gains. They are scheduled ahead, but the total CPU/allocation cost has not been measured on representative phones.
4. **Key-lock is memory- and CPU-intensive.** A pitch-corrected buffer may be prepared ahead; actual device memory pressure, long-track preparation time and failure rate have not been benchmarked.
5. **The graph has a shared delay-feedback bus.** Multiple effect techniques use it. The exact tail behaviour when one transition ends and another begins needs full graph renders, not only parameter-level tests.
6. **The master compressor is not a certified true-peak limiter.** The existing 4x windowed-sinc peak estimator is explicitly diagnostic, not an ITU-R BS.1770 true-peak implementation. Peak headroom and inter-sample overs are still merge gates.
7. **Browser lifecycle is not background-audio certification.** Context suspension is detected and the UI reconciles to paused; no uninterrupted background playback promise is justified.
8. **No phone performance evidence is recorded.** Desktop Chromium OfflineAudioContext tests do not measure real-time CPU, battery, thermal throttling, memory pressure, output latency or audio underruns on a phone.

## 4. Current measured evidence

### Positive, but narrow

The PR #2 report records synthetic 48 kHz Chromium OfflineAudioContext measurements:
- LR4 summed response within approximately ±0.00004 dB at 12 tested frequencies.
- Anti-phase 60 Hz stereo low branch retained approximately 97.5% amplitude per channel.
- Periodic loop handoff maximum sample error approximately 0.000025.
- Non-periodic loop seam discontinuity reduced by approximately 97.1%.
- Playback-rate and chopper helper tests produced expected synthetic results.
- CI run #366 completed successfully for TypeScript/build/audio regression at the audited head.

These tests support the correctness of the individual helpers under their tested conditions. They do not establish musical quality of the complete production graph.

### Current end-to-end Mix Lab result

`reports/mixlab-after.md` records:
- 14 / 19 handovers passing all checks (74%);
- 4 loudness jumps;
- 1 pitch change over one semitone;
- 19 handovers dominated by bass swap, echo out and filter blend.

The Mix Lab judge (`scripts/mixlab/judge.ts`) instantiates the actual `DjAudioEngine`, calls its production `executeTransition()`, and renders the resulting transition in `OfflineAudioContext`. It also renders isolated stems by substituting source buffers. This is genuine production-engine integration coverage, not merely a helper test. Its limits are important: the test context is mono at 22.05 kHz; the 20-song corpus is synthesized from known stems; the latest result exercises only `bass_swap`, `echo_out` and `filter_blend`; and it does not prove real-device real-time performance. The separate vocal-handover report records 15 / 19 passes with three loudness jumps, one entry on a singer and one pitch fault. Treat the latest `mixlab-after.md` as the current recorded result; do not combine reports as if they were the same test run.

### Evidence we do not yet have

- End-to-end OfflineAudioContext renders of all 24 production transition branches; the current Mix Lab covers only three technique IDs and mono 22.05 kHz output.
- A real-music corpus with licensed/user-provided tracks and human listening review.
- Standards-conformant integrated/short-term loudness and true-peak measurement.
- Verified echo/reverb tails across successive transitions.
- Full stereo and mono-compatibility test matrix for real bass material.
- Real-time CPU, heap, decode/key-lock preparation time, underrun and thermal measurements on mid-range Android and iPhone devices.
- Long-duration (at least 60-minute) continuous set tests with interruptions and track-load failures.

## 5. Planner issues found during this audit

These are source-level findings, not claims that a specific listening failure has already been heard.

### P1 — set stage is hard-coded to peak

In `src/audio/transitionEngine.ts`, `setStage()` returns `'peak'` for every track whenever order mode is `arc`. `STAGE_LABELS` also maps warmup, build, peak and closing to the same label, “Up”. The planner uses stage to gate drop, scratch, fake-out and other high-impact techniques. This means the intended warm-up/build/peak/closing progression is not actually represented by this function. It should be repaired and tested against queue position and set length before relying on stage-aware technique selection.

### P1 — missing vocal analysis is sometimes treated as no vocal

Several planner helpers use `track.barVocal?.[i] ?? 0` or return zero when no vocal map exists. That is an optimistic assumption: missing analysis becomes “no singer”, not “unknown”. The Mix Lab notes explicitly say it supplies the true voice map as if the model had listened perfectly. Real analysis confidence and unavailable/uncertain vocal data need a conservative policy.

### P1 — bass energy is used as a drum proxy

The `steadyDrums()` eligibility helper looks at `barBass` and vocal activity to infer steady drums. Bass energy is not a kick/transient detector. Sustained bass, sub notes or melodic bass can pass this check without a stable kick pattern. Add a distinct onset/kick confidence signal before using this as a hard gate for loop/drop techniques.

### P1 — planner and render are not yet joined by broad evidence

The Mix Lab does run analysis, planner and mixing engine, but its synthetic source corpus and current 14/19 result are too narrow to certify all catalogue branches. The next renderer should run each actual technique and capture the full output, not only the helper under test.

## 6. Required validation programme

### Stage 34 — expand production transition render coverage
Extend the existing `scripts/mixlab/judge.ts` harness rather than building a duplicate engine. It already instantiates the actual `DjAudioEngine` and renders real production transition code. Add stereo 48 kHz output, full master-path metrics, selectable technique IDs, and deterministic coverage for every supported execution branch. Expose only the minimum test seam needed to supply deterministic buffers/track analysis and await the scheduled transition end.

### Stage 35 — technique coverage matrix
For each of the 24 technique IDs:
- test one eligible and one ineligible pair where applicable;
- verify selected technique matches requested/automatic plan;
- render full stereo output through master;
- record start/end timing, RMS/loudness envelope, sample peak and diagnostic oversampled peak;
- detect silence gaps, unexpected discontinuities, bass/vocal overlap and residual FX tail;
- test cancellation, repeated invocation and following normal transition.

### Stage 36 — musical corpus
Use public-domain/appropriately licensed or user-provided tracks. Do not commit copyrighted commercial recordings to the repository without permission. Include house, techno, EDM, hip-hop, pop/open-format, DnB/half-time, vocal-heavy tracks, sparse intros, tempo changes, swung/live drums and anti-phase stereo bass. Keep synthetic fixtures for deterministic unit tests.

### Stage 37 — planner correction
Fix the hard-coded set stage, conservative unknown-vocal handling and kick/transient detection. Add explainable planner traces showing eligibility rejection reasons and the selected technique.

### Stage 38 — phone-browser profiling
Profile current supported Android Chrome and iOS Safari on at least one mid-range and one current device. Measure:
- audio callback/underrun or audible glitch incidence;
- CPU and memory during dual-deck playback, key-lock, loop tightening and multiple FX;
- track decode and key-lock preparation time;
- output latency and battery/thermal trend;
- 60-minute playback, screen lock/background, phone call/audio focus interruption and route change.

## 7. Acceptance gates before PR #2 merge

1. All 24 catalogue techniques have an explicit execution/availability status and test coverage; unimplemented or intentionally manual-only features are labelled honestly. Existing Mix Lab coverage of three technique IDs is a useful starting point, not full catalogue coverage.
2. The full production graph renders each supported automatic transition branch without unexplained clipping, gaps, clicks or stale effects.
3. Mix Lab no longer has unexplained loudness/pitch failures; each remaining exception has a documented musical reason and a listening check.
4. The planner does not use “peak” for every position in an arc, and missing vocal/kick analysis is treated conservatively.
5. Standards-conformant loudness/true-peak analysis or clearly bounded substitutes are reported honestly.
6. Phone-browser performance is measured on real hardware. If the app is expected to continue mixing with screen locked/backgrounded, that is a separate native-platform requirement and is not satisfied by Web Audio scheduling alone.

## Final recommendation

Do not add more transition recipes now. Prioritise the complete production transition renderer, fix the planner's stage/analysis-confidence issues, improve the current 14/19 Mix Lab result, and obtain real-phone performance evidence. Keep the native C++ spike parked and PR #2 draft until these web-product gates are met.
