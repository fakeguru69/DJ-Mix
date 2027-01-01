# Stage 1 PCM capture architecture decision — 1 January 2027

Status: provisional engineering recommendation; independent Claude challenge still required before production implementation.

## Decision summary

Use a **test-only, real-time AudioWorklet capture branch** attached in parallel to the existing production master output as the first PCM-capture experiment. Do not replace the direct production connection to `AudioContext.destination`. Do not refactor the production graph to use OfflineAudioContext as part of this first increment.

This is a recommendation for a small, reversible harness experiment, not a claim that AudioWorklet capture is already implemented or transparent. The capture branch must pass the explicit transparency and overflow gates below before its samples can be used for technique acceptance.

## Why this is the narrowest first experiment

Current production master topology in `src/audio/djAudioEngine.ts` is:

`liveFilter → headroom → compressor → peakGuard → masterGain → destination`

The engine's `MixRecorder` independently taps `masterGain` into analyser nodes. It does not insert itself in series with the output and does not preserve PCM. A test-only parallel branch from `masterGain` can therefore observe the complete post-master graph, including the shared FX returns, while leaving the existing direct master-to-destination connection intact.

The browser harness already retains the engine-owned live `AudioContext`, and the real engine's public `executeTransition()` drives the production deck and master graph. A separate PCM runner can use that existing seam without changing production DSP or the UI.

## Architecture comparison

| Candidate | Strength | Main problem | Decision |
|---|---|---|---|
| Parallel real-time AudioWorklet tap | Captures the actual live production graph after the master chain; keeps the existing direct output route | Adds test-only CPU and messaging; must prove no output perturbation and detect dropped frames | **First experiment** |
| Inline pass-through AudioWorklet | Captures PCM in one serial path | Replaces the production master-to-destination edge and can alter behaviour/latency; unacceptable as the initial proof | Reject for first experiment |
| OfflineAudioContext with copied/rebuilt graph | Deterministic and fast for isolated DSP | A reconstructed graph is not proof of the actual engine path; current engine relies on live context time, resume, async buffer/key-lock preparation, source lifecycle and timer coordination | Defer |
| Shared graph factory plus OfflineAudioContext adapter | Could eventually enable deterministic offline renders with topology parity | Requires a broad BaseAudioContext/clock/lifecycle abstraction and careful parity proof; much larger change than a first capture harness | Defer until real-time capture establishes reference cases |
| Repeated AnalyserNode reads / MediaRecorder | Easy to access | Analyser windows are not continuous raw PCM; MediaRecorder commonly encodes compressed media and is not suitable for sample-accurate measurements | Reject |

## Proposed capture topology

Keep the production edge unchanged:

`masterGain → destination`

Add only in the verification page:

`masterGain → AudioWorkletNode capture input`

The worklet should have an explicit stereo input and a silent output connected to the same destination, while the original direct master connection remains. The worklet must copy input samples to a bounded capture buffer and write zeros to its own output. The zero-output branch is intended to keep the processor actively pulled without placing the worklet in series with the audible path. This design is **not presumed transparent**: verify the output with matched tap-enabled and tap-disabled reference captures. If browser behaviour or channel configuration makes the silent branch unsafe, stop and choose another design rather than silently routing the signal through the worklet.

Tap point is the production `masterGain` output: after the compressor and peak guard, with FX returns already summed through `liveFilter`. It is the Web Audio graph output before browser/device output resampling and hardware conversion. Report it as rendered graph PCM, not DAC capture.

## Bounded data transport

Prefer a fixed pool of transferable ArrayBuffers over SharedArrayBuffer for the first CI implementation. This avoids requiring cross-origin isolation headers just to run the harness on the repository's ordinary Vite/CI origin.

- Use fixed-size stereo interleaved Float32 chunks (candidate: 4096 frames per chunk).
- Preallocate a small pool (candidate: 8 buffers) and transfer buffers between main thread and worklet.
- Never wait or allocate an unbounded queue in the render thread.
- If the worklet has no free buffer, count the exact dropped frame range and mark the capture invalid. Never silently skip frames or report a partial capture as complete.
- Return buffers to the worklet after the main thread has copied or consumed each chunk.
- On stop, flush a final partial chunk and return a completion message containing total frames, first frame, last frame and overflow count.
- Validate that chunk frame ranges are contiguous, ordered, non-overlapping and match the declared total frame count.

The render callback must do only bounded copies, counter updates and bounded message transfer. It must not perform FFTs, file writes, DOM work, logging, or waits.

## Synchronizing PCM with production events

- The worklet reports `currentFrame` and `sampleRate` at capture start and for every chunk.
- Keep the engine's `AudioContext.currentTime` schedule timestamps and the existing AudioParam write trace.
- Convert scheduled context times to expected frame indices using the captured context sample rate; retain both original seconds and derived frame indices in the trace.
- Store technique name, outgoing/incoming deck IDs, planned start, transition duration, source start/offset/rate, trim levels, sample rate and relevant AudioParam automation events.
- Capture a pre-transition baseline, the full transition, and a post-transition tail. Do not stop immediately at the scheduled callback: allow the audio graph to render the entire envelope and any required FX tail.
- Treat handoff callbacks and AudioParam writes as trace metadata only; they are not evidence that the waveform is correct.

## Instrumentation transparency gate

Before any technique can be marked PCM-captured, run a matched deterministic reference fixture with capture disabled and enabled. Compare the original production destination signal using a separate reference observation method or a calibrated loopback fixture that does not share the candidate capture output. Confirm:

1. The direct `masterGain → destination` edge remains present in both cases.
2. The tap is connected only in the test harness and is disconnected on teardown.
3. Captured samples are finite, correctly channelled and contiguous.
4. Tap-enabled and tap-disabled reference output agrees within a predeclared, calibrated tolerance. Explain any floating-point summation or browser implementation variance.
5. CPU overhead is recorded; the test does not claim phone performance from desktop CI.
6. Capture overflow, worklet errors, unsupported AudioWorklet, context suspension and early teardown all fail the capture explicitly.
7. The capture branch is removed and all resources are released before engine disposal completes.

Do not use the candidate tap itself as the only evidence that it is transparent. A zero-output branch is expected to leave the direct route unchanged, but only a matched comparison can validate that expectation.

## Scope and first implementation sequence

1. Add a separate PCM browser entry/runner so the existing lifecycle and schedule suite stays unchanged.
2. Add a test-only worklet module and bounded transferable-buffer protocol. Attach it to the real engine's post-master node after the engine has created its context.
3. Add one capture-only calibration case using a deterministic, known stereo fixture; verify channel identity, sample count, sample peak, RMS and frame continuity.
4. Run the matched tap-on/tap-off transparency test and a deliberate overflow/error injection. Fail closed on any missing frames.
5. Only after those gates pass, render one simple production transition end-to-end and inspect its raw PCM plus synchronized trace. Then expand to the seven initial techniques.

Do not combine the architecture experiment with production DSP changes.

## Important harness finding

The existing browser entry's seven named fade/EQ/bass probes call production `executeTransition()`, inspect scheduled AudioParam automation, and abort each transition after roughly 25 ms. Their transition start is scheduled in the future. They are valuable schedule and cancellation regressions, but they do not render the complete transition envelope and must not be counted as PCM tests.

The 17 additional technique probes similarly assert control writes/source creation and abort before the transition start. Keep these tests. Build a separate PCM path that deliberately lets a transition start and finish, then captures pre-roll, the complete transition and post-roll. Do not slow the existing lifecycle test by making its schedule probes run to completion.

## Technique acceptance and evidence labels

Keep evidence states separate:

- `schedule-tested`: production method scheduled the expected controls and cancellation/ownership assertions passed.
- `PCM-captured`: a complete, contiguous raw PCM capture and synchronized event trace exist for the production transition.
- `PCM-accepted`: technique-specific metrics and thresholds passed on the required sample rates/directions/trim cases.
- `listening-reviewed`: representative music has been listened to and reviewed.
- `device-verified`: target physical device tests passed.

A successful PCM capture does not automatically mean a technique is PCM-accepted, musically good, or device-verified.

## First-seven matrix

Initial PCM tranche remains:

1. `phrase_fade`
2. `phrase_cut`
3. `bass_swap`
4. `filter_blend`
5. `long_eq_blend`
6. `breakdown_swap`
7. `harmonic_fade`

Across the tranche, the representative CI matrix must cover both deck orientations, 44.1/48 kHz, unity and non-unity trim, and at least two BPM pairings. Keep an explicit table of which test covers each dimension. Add a wider local matrix if the full Cartesian product is too slow for CI.

Report at minimum: 10 ms or similarly justified short-window programme RMS/envelope; first audible incoming sample against a calibrated fixture noise floor; low-band energy handover for bass swap; mid/high response for EQ/filter moves; sample peak; adjacent-sample discontinuity compared with a matched no-transition fixture; and post-abort/FX-tail behaviour where applicable.

True-peak estimates must state the oversampling/reconstruction method and remain separate from sample peak. Do not invent universal click or loudness thresholds. Calibrate thresholds with fixtures and deliberate perturbations.

## Open risks / review questions for Claude

- Confirm that a zero-output worklet branch is reliably pulled by Chromium and supported target browsers when connected to destination.
- Confirm channel count and channel interpretation remain deterministic (stereo, explicit channelCountMode/channelInterpretation).
- Challenge the buffer-pool sizing and message-transfer protocol under a throttled main thread; prove overflow is detected.
- Check whether worklet `currentFrame` and AudioContext timestamps are sufficient for exact event alignment through suspend/resume.
- Verify the tap includes the actual production compressor, peak guard and FX return, with no duplicated sum.
- Decide whether master-only capture is enough for first-stage technique metrics, or if isolated per-deck taps are required. Prefer master-only plus deterministic fixtures initially; add per-deck taps only where attribution is otherwise impossible.
- Check AudioWorklet module loading on CI and Safari/iOS/Android browser targets before device claims.
- Confirm that the existing test fixture can provide sufficiently independent stereo and multi-band material; if not, add dedicated deterministic fixture buffers without altering production graph code.
- Confirm the transition runner can schedule a complete production transition in bounded CI time. Current schedule tests use a future start and abort before it.

## Current evidence

- CI run `53144627838` on `7ee0c03f624a283d0511cdd4f41d167395ad2874` passed typecheck, unit tests, production build, Chromium crossover render, default real-engine lifecycle, explicit real-engine 44.1 kHz and 48 kHz runs, and 4× CPU-emulation lifecycle.
- The sample-rate harness is verified; raw PCM capture is not implemented.
- Current branch has documentation-only follow-up commits `5d4879e` and `e0fe35c` after `7ee0c03`.
- No independent Claude verdict is recorded yet.
- Raw-PCM technique acceptance: 0/7 first tranche, 0/24 overall.
- Stage 1 remains open. Detection remains blocked.


## Updated investigation protocol after CI run 53162987929 — 2 January 2027

### New evidence and interpretation

Push CI [53162987929](https://github.com/fakeguru69/DJ-Mix/actions/runs/53162987929) passed all 19 substantive steps. The phrase-fade PCM artifact was 44.1 kHz stereo Float32, 579,456 frames / 13.1396 s, zero reported gaps/drops/overflow. In the same run, however, the fresh-context minimal timeline probe reported an 896-frame gap, the same-context minimal probe reported none, and the no-copy PCM topology reported 512 dropped frames. The production timeline-only observer reported no gaps, and the following copy-enabled PCM capture passed. PR run [53162992473](https://github.com/fakeguru69/DJ-Mix/actions/runs/53162992473) failed its production timeline-only gate with one 128-frame gap; its minimal probes reported 1,408 and 384 dropped frames.

This sequence confirms intermittent observer-level timeline findings. It does not establish a physical output dropout or prove that sample copying causes or prevents one. The PCM tap's `currentFrame` detector is not an independent destination reference. The zero-output branch is parallel to the still-connected direct master-to-destination edge, but its transparency has not been established by a matched external reference.

### Deterministic experiment specification

Replace the current sequential, variable-duration diagnostic sequence with a separate runner supporting one condition per browser context. Use one deterministic decoded stereo fixture and a fixed sample rate per experiment. Fix the transition start at an explicit AudioContext frame/time and capture exactly the same number of frames for every repetition. Avoid waiting for a variable wall-clock phrase boundary; either preselect a deterministic transition plan/start or hold the same pre-rendered source buffers and event schedule.

Run at least five repetitions per condition, balanced in order (for example A-B-C-D-D-C-B-A with a predeclared seed), reopening the AudioContext between repetitions:
- A — production graph with no added observer; record only main-thread context-time/current-time and long-task diagnostics, and retain a deterministic offline expected-output reference.
- B — minimal timeline-only AudioWorklet connected in the same zero-output branch topology.
- C — PCM tap with sample copying disabled, retaining the same preallocated storage and callback bookkeeping.
- D — PCM tap with sample copying enabled.

Do not run multiple observer worklets concurrently. For every worklet callback, record or summarize: monotonic callback index, global `currentFrame`, input/output channel lengths, callback quantum, previous callback end frame, gap size, sample rate and processor state. On the main thread, record AudioContext state, `currentTime`, `getOutputTimestamp()` where supported, exact start/stop command times, `performance.now()`, long-task entries and context state changes. Preserve raw per-run JSON and all gap intervals; never average away a failing repetition.

### What the experiment can prove

- A/B differences identify whether adding a given observer topology changes the observed callback pattern under a fixed fixture and schedule.
- C/D differences estimate the incremental effect of sample reads/copies only if topology, frame count, context, schedule and order are otherwise matched.
- Consistent callback continuity does not prove physical device continuity.
- An offline render of the same deterministic fixture gives a sample-accurate expected signal for DSP/envelope comparison, but it is not a measurement of the live destination.
- A separately calibrated system/loopback capture can test actual output continuity on supported host hardware, but should be a separate device test, not another competing AudioWorklet observer in the same graph. Document OS/audio-interface latency, sample-rate conversion and loopback calibration.

### Gate discipline

Keep the strict PCM tap zero-gap/no-overflow check as an observer-capture validity gate, but label it exactly as such. Do not interpret its failure as audible dropout until an independent output reference corroborates it. Do not interpret its pass as technique quality. A technique can be PCM-accepted only after technique-specific envelope, band-energy, first-audible, peak/true-peak, discontinuity and tail criteria pass against calibrated deterministic fixtures. Device-verified remains a separate physical target-device gate.

No production DSP/routing or capture transport change is justified by the present evidence. Do not add SharedArrayBuffer, transferable-buffer pools, gap interpolation, gap suppression or buffer-size workarounds until the controlled matrix identifies a repeatable bottleneck.


## Follow-up: isolate worklet attachment/startup before the full observer matrix — 2 January 2027

CI [53163866861](https://github.com/fakeguru69/DJ-Mix/actions/runs/53163866861) again failed strict PCM capture, but its timing narrows the question. In the no-copy run the tap's first captured frame was 34,432; the gap was [34,560, 35,072), while capture-start context time was 0.902676 s and the transition did not start until 1.980771 s. The copy-enabled run failed with 384 dropped frames in [35,072, 35,456). These are separate contexts and must not be concatenated. The production timeline-only observer later in its own run was contiguous. Both PCM gaps were in pre-roll, not in the scheduled phrase-fade interval.

### Hypothesis to test, not assume

The timing cluster around the newly attached/armed PCM worklet makes processor activation, graph-pull readiness or startup scheduling a plausible explanation. It is not yet established that Web Audio permits the observed skipped callbacks under these conditions, nor that the physical destination signal has a gap. The current processor only counts forward gaps (`currentFrame > lastProcessedFrameExclusive`); it does not retain every callback's frame start/quantum, classify overlap or backward movement, or record readiness separately from capture arming.

### Smallest next experiment

Before implementing the full A/B/C/D observer matrix, add a dedicated test-only observer experiment with two conditions and at least five repetitions each. Every repetition uses a fresh browser context and fresh AudioContext at explicitly verified 44.1 kHz, the same production demo fixture, same transition plan, same start policy and fixed capture frame budget.

- A — immediate arm: attach the test tap and arm it as soon as the current harness does.
- B — readiness-gated arm: attach the tap, observe and retain all callback telemetry from its first process invocation, then require a fixed 250 ms warm-up plus at least 32 consecutive contiguous 128-frame callbacks before arming the capture window. If any gap occurs during warm-up, record it; do not reset/erase the diagnostic. Fail readiness if a new gap occurs during the 32-quantum qualification window.

For every callback, use preallocated bounded typed arrays (no per-quantum allocations or MessagePort posts) to retain callback index, `currentFrame`, input/output frame lengths and channel counts, expected previous end frame, forward gap, overlap/regression and callback quantum. Transfer the arrays once on stop. On the main thread, separately record `performance.now()`, `AudioContext.currentTime`, context state, `getOutputTimestamp()` when implemented, exact attach/arm/transition/stop commands and PerformanceObserver long tasks. Preserve every repetition's JSON trace and summary.

Keep two results distinct:
1. Startup/observer-readiness integrity (all callbacks from first processor invocation).
2. Armed capture-window continuity (strict zero-gap, no overflow, correct exact frame budget).

A readiness warm-up is not an engine fix and must not conceal startup gaps. If the startup interval is excluded from the PCM file, report its frame range and duration in the trace. Do not relax the current strict capture gate. A strict armed-window gap remains a failed capture-integrity result even if it occurs before transition start; technique-window continuity is an additional, separate metric.

Only if immediate-arm repeatedly fails while readiness-gated captures repeatedly pass should we consider making the harness wait for readiness. Then compare the live destination using an independent calibrated system/loopback path where supported. Offline rendering of the deterministic source can verify expected DSP/envelope output but cannot prove live device output continuity.

No SharedArrayBuffer, transferable buffer pool, interpolation, gap suppression or production DSP/routing changes until this test isolates the mechanism. Once startup is understood, proceed to the balanced four-condition observer matrix and then synchronized per-parameter automation tracing for technique-specific PCM acceptance.

## Paired full-capture outcomes and transition-only equivalence — 2 January 2027

Commit 42c78f737d8e6250d9422549108c6a611e853a00 added failure artifact retention and frame-aligned transition-window extraction.

Push CI [53166331548](https://github.com/fakeguru69/DJ-Mix/actions/runs/53166331548) failed the strict full-capture gate with 512 dropped frames in [35,456, 35,968), but exported a packed Float32 sample payload plus a contiguous transition-only WAV. The gap occurred in pre-roll: attach/start snapshot at context time 0.812698 s, transition start at 8.801088 s. Transition-only window: 170,710 frames, 3.870975 s, peak 0.7058392, RMS 0.0792671.

PR CI [53166339193](https://github.com/fakeguru69/DJ-Mix/actions/runs/53166339193) passed the strict full-capture gate: 537,600 frames, zero dropped frames/gaps/overflow. Its transition window had the same frame count, duration, peak and RMS. Decoded Float32 samples compared with max absolute delta 4.56e-8 and mean absolute delta 1.17e-11 (not byte-identical, but extremely close).

This is evidence that the transition-window capture can be contiguous and stable even when the full pre-roll capture fails. It narrows the intermittent failure to a region before the scheduled fade; it does not prove the cause is worklet startup, and it does not establish live destination continuity. getOutputTimestamp() was available; reported base/output latency were 10/32 ms. playbackStats was unavailable, so no underrun counter was observed.

Both jobs passed ordinary, 44.1 kHz, 48 kHz and 4× mobile-emulated lifecycle suites. Echo-tail before/after RMS remained measurable in all profiles, including 4×: push 4.00e-2 / 1.08e-3; PR 3.24e-2 / 1.22e-3. This is a lifecycle check, not full FX acceptance.

### Keep the acceptance dimensions separate

- Full-capture integrity: strict zero-gap/no-overflow gate over the entire declared capture interval. The push job remains failed.
- Transition-window integrity: separately calculated, absolute-frame-aligned subrange with no overlapping gap ranges and exact mapping into packed callback samples. This can pass even if pre-roll is discontinuous.
- Technique quality: requires envelope/parameter automation trace, deck/reference isolation, first-audible timing, band-energy/peak/discontinuity criteria and listening. Not established by these WAV summary metrics.
- Destination continuity: requires independent physical loopback/device evidence or a validated browser output-underrun signal. The parallel PCM tap and output timestamp are not sufficient.

### Next test-only work: callback telemetry + readiness A/B

The current capture worklet tracks gaps only while capturing is true. Add a preallocated bounded telemetry buffer that records every callback from first process() invocation, regardless of capture state: callback index, currentFrame, actual quantum length, previous exclusive end, forward gap, overlap/regression and armed flag. No per-quantum allocation and no per-callback MessagePort post; transfer the telemetry once on stop. Track variable quantum sizes using the actual previous callback length, not a hard-coded 128-frame assumption.

Compare at least five fresh AudioContext repetitions per condition at verified 44.1 kHz:
- Immediate arm after tap attachment.
- Readiness-gated arm after fixed 250 ms warm-up and a processor-ready handshake requiring at least 32 consecutive contiguous callbacks.

Preserve all startup gaps even when they occur before the capture window. Report startup integrity and armed-window capture integrity separately. Do not reset the previous-frame tracker at arm time or discard warm-up telemetry. Keep strict full-capture acceptance unchanged; readiness gating must not hide failures. If readiness gating improves armed-window continuity, treat that as a test instrumentation behavior only until an independent destination reference verifies output continuity.

No production DSP/routing changes. Stage 1 remains open; technique-specific rendered-PCM acceptance remains 0/24. Detection and technique intelligence remain blocked.


## CI 53167157847 follow-up — arm-boundary correlation (2 January 2027)

The run on commit a58d50b000b5abca67142c0abcfe16b6353f1b1f completed **failure** at the strict full-capture PCM gate. The artifact ([18413370616](https://github.com/fakeguru69/DJ-Mix/actions/runs/53167157847)) records a 384-frame gap at [34,176, 34,560) at 44.1 kHz. Main-thread observer attach/start snapshots were both 0.780771 s (estimated frame 34,432); the first captured frame was 34,048. The gap therefore spans the main-thread estimate of the start command. Do not claim this proves the exact AudioWorklet callback in which the message was processed: that event is not currently recorded.

The scheduled phrase fade starts at 8.772063 s (estimated frame 386,848) and ends at 12.643031 s. The extracted transition-only interval is contiguous: 170,710 frames / 3.870975 s, peak 0.7058392, RMS 0.0792671. This is the second documented case where the full capture fails in pre-roll while the separately aligned transition window passes. It remains a capture-observer result, not destination continuity or musical acceptance.

All independent lifecycle checks passed in this run: ordinary, explicit 44.1 kHz, explicit 48 kHz and 4× CPU/mobile emulation. The overall CI conclusion remains **failure** because strict full capture is a required gate. Output latency telemetry (10 ms base, 32 ms output) and getOutputTimestamp() do not replace a physical loopback or browser underrun counter; playbackStats was unavailable.

### Required next test-only instrumentation

The present processor starts continuity accounting only after capturing=true; it cannot show whether the node processed callbacks before arming or identify the exact callback that applied the start message. Add bounded preallocated per-callback telemetry from the first process() invocation, with callback index, currentFrame, actual input/output quantum length, previous exclusive end, signed delta (gap/overlap/regression), and armed flag. Record the start message's receipt/processing boundary and return the telemetry once on stop. No per-quantum allocation or MessagePort posts. Use actual channel-array lengths; never assume 128 frames.

Compare immediate arm against a fixed 250 ms warm-up plus a processor-ready handshake after 32 consecutive contiguous callbacks. Retain startup gaps and never reset continuity state at arm. At least five fresh-context repetitions per condition, fixed 44.1 kHz fixture and transition schedule, balanced condition order. Report startup integrity and armed-window integrity separately; keep the current strict full-capture gate unchanged. A readiness-gated pass is evidence about observer instrumentation only, not a production engine fix or proof of destination continuity.

No production DSP/routing change is justified by this run.


## Paired CI completion — same commit, different full-capture outcomes (2 January 2027)

For branch head `1050d8e7d14f58faed8aaff69e7655de1f3105fd`, push run [53167886609](https://github.com/fakeguru69/DJ-Mix/actions/runs/53167886609) failed the strict full-capture gate and PR run [53167891420](https://github.com/fakeguru69/DJ-Mix/actions/runs/53167891420) passed it. All non-capture checks passed in both, including typecheck, unit tests, build, Chromium crossover, PCM calibration, timeline-only/no-copy diagnostics, ordinary lifecycle, 44.1/48 kHz lifecycle and 4× CPU-emulated lifecycle.

The failed push artifact [18413212411](https://github.com/fakeguru69/DJ-Mix/actions/runs/53167886609) records 384 missing frames in [45,184, 45,568) at 44.1 kHz; its first packed frame is 45,056 and its main-thread arm snapshot estimates frame 45,440. Its scheduled phrase fade begins at 9.021678 s, well after the gap. The extracted transition-only window is contiguous (170,710 frames / 3.870975 s, peak 0.7058392, RMS 0.0792671).

The passing PR capture records 538,368 frames, zero dropped frames/gaps/overflow, first frame 26,112 and last exclusive frame 564,480. Its attach/start snapshot is 0.592109 s and transition is scheduled at 8.592109 s. A separate timeline-only node observed 3,776 callbacks / 483,328 frames with zero gaps and 128-frame quanta in that run. This separate node does not expose the capture processor's own message-processing callback and cannot resolve the failed push run.

Conclusion: same-commit pass/fail disagreement confirms capture intermittency. The recurring pre-transition gap near the main-thread arm estimate strengthens an arm-boundary investigation, but does not prove exact worklet scheduling cause or an audible dropout. Strict full capture remains failed for the push job; transition-only continuity remains a separate metric. No production DSP/routing change is warranted.

Next: bounded preallocated per-callback telemetry in the capture worklet from its first process() callback; exact start-message application callback/frame; actual quantum lengths; prior exclusive frame, signed delta, armed flag; no per-callback allocation or post. Compare immediate arm with 250 ms warm-up + 32 contiguous-callback readiness, at least five fresh-context repetitions per condition, balanced order, identical 44.1 kHz fixture and schedule. Retain all startup gaps and strict full-capture gate.


## CI evidence update — repeated arm-adjacent gaps (2 January 2027)

The paired runs on head `892b4e32f22fcaf9a7e8a15d75a5d77da590641a` both failed the unchanged strict full-capture gate. Push run [53168688433](https://github.com/fakeguru69/DJ-Mix/actions/runs/53168688433), artifact 18414135262, lost 512 frames in [43,392, 43,904); its main-thread arm estimate was frame 43,776. PR run [53168693272](https://github.com/fakeguru69/DJ-Mix/actions/runs/53168693272), artifact 18413052688, lost 384 frames in [35,968, 36,352); its arm estimate was frame 36,224. Both gaps straddle the estimate, and both contiguous transition windows were 170,710 frames / 3.870975 s with matching peak and RMS. All other checks, including ordinary, 44.1 kHz, 48 kHz and 4× CPU-emulated lifecycle, passed.

This strengthens an arm-boundary instrumentation hypothesis, not a causal finding. The main-thread snapshot is not the exact worklet message-processing callback. The transition subrange does not substitute for full-capture continuity or prove destination/DAC continuity. The next experiment is bounded per-callback telemetry from first processor invocation, including pre-arm history and exact arm callback/frame, followed by immediate-arm vs 250 ms + 32 contiguous callbacks readiness A/B with at least five fresh contexts per condition. Keep startup and armed-window records separate and retain the strict gate. No production DSP/routing changes.


## Callback telemetry findings — 2 January 2027

The new callback trace is now available in both CI artifacts. On push run [53172332026](https://github.com/fakeguru69/DJ-Mix/actions/runs/53172332026), the processor armed at callback 0 / frame 35,328; callback 1 began at frame 35,968 although callback 0's exclusive end was 35,456, a +512-frame discontinuity. A later +128-frame gap occurred at [72,320, 72,448). On PR run [53172336630](https://github.com/fakeguru69/DJ-Mix/actions/runs/53172336630), arm was callback 0 / frame 36,608; callback 1 began at 37,248 vs previous exclusive end 36,736, again +512 frames. No telemetry overflow in either artifact. Both strict captures failed; their transition-only windows were contiguous.

This corrects the previous interpretation: the traces do not establish a pre-arm gap. Capture was armed on the first observed callback, and the first discontinuity was callback 0 → callback 1. The exact processor-side discontinuity is now known, but its cause and any audible output-device consequence are not. Next: attach and observe before arming, then compare immediate arm with 250 ms warm-up + 32 consecutive contiguous callbacks, at least five fresh contexts per condition. Preserve strict full-capture gate and separate startup vs armed integrity. No production DSP/routing changes.


## Clean full-capture run — 2 January 2027

Push CI [53173009722](https://github.com/fakeguru69/DJ-Mix/actions/runs/53173009722) completed success across all checks, including strict full phrase-fade PCM capture. Artifact 18414647256: 4,201 callback records; arm callback 0 at frame 44,160; zero dropped frames; no gap ranges; no telemetry overflow; contiguous transition window 170,710 frames / 3.870975 s, peak 0.7058391 and RMS 0.0792671. This is one clean run after two immediately preceding failures (512 and 640 dropped frames), so the evidence remains intermittent and does not establish a fix or stable reliability. Preserve the strict gate and perform the readiness A/B; no production DSP/routing changes.


## Repeated paired startup-gap failure — 2 January 2027

Both push [53173725860](https://github.com/fakeguru69/DJ-Mix/actions/runs/53173725860) and PR [53173730624](https://github.com/fakeguru69/DJ-Mix/actions/runs/53173730624) on `96fff64c34fc9f45fd8f9c74858ba6d3a70b267b` failed strict capture with the same 512-frame gap [34,560,35,072). Both arm at callback 0/frame 34,432; callback 1 begins at 35,072 vs prior exclusive end 34,560. No telemetry overflow; transition windows remain contiguous. The same telemetry code has also produced one clean run and one different gap size, so the failure is intermittent. Next: controlled readiness A/B; readiness must observe 32 consecutive contiguous callbacks after node attachment and 250 ms warm-up before sending start. At least five fresh contexts per condition, balanced order, identical fixture/schedule. Strict gate remains. No production DSP/routing changes.

## Readiness A/B interpretation — 2 January 2027

The paired experiment ran five fresh contexts per condition in both push and PR CI. Push [53175570315](https://github.com/fakeguru69/DJ-Mix/actions/runs/53175570315), artifact 18416706258: immediate arm 1/5 armed windows contiguous (four failures, 1,792 dropped frames); gated arm 5/5 armed windows contiguous (zero armed drops). PR [53175574143](https://github.com/fakeguru69/DJ-Mix/actions/runs/53175574143), artifact 18415949145: immediate arm 0/5 contiguous (five failures, 2,048 dropped frames); gated arm 5/5 contiguous (zero armed drops). Combined: 1/10 immediate vs 10/10 gated armed-window passes.

Crucial caveat: every readiness-gated trace still has a pre-arm callback gap between callback 0 and 1, 384–896 frames. The 250 ms + 32-contiguous-callback gate does not repair that initial discontinuity; it moves capture arming after it. The result supports a test-instrumentation readiness guard only, not whole observed timeline continuity or physical output continuity. Keep startup and armed-window integrity separate, preserve the immediate-arm strict capture as an independent failing control, and do not substitute gated success for Stage 1 acceptance. Next investigate first-callback discontinuity in minimal graph-startup conditions. No production DSP/routing changes.

## Further paired A/B evidence — 2 January 2027 (commit 7de0501)

The A/B harness now reports pre-arm startup continuity and armed-window continuity separately. Push [53176902558](https://github.com/fakeguru69/DJ-Mix/actions/runs/53176902558): immediate 0/5 armed-window passes; gated 5/5 armed-window passes; 3/5 gated traces continuous across the full observed timeline. PR [53176906418](https://github.com/fakeguru69/DJ-Mix/actions/runs/53176906418): immediate 1/5; gated 5/5; 0/5 gated full-timeline passes. Combined: immediate 1/10, gated armed-window 10/10, gated full observed timeline 3/10.

Gated push trials contained 896 pre-arm gap frames over two callbacks; gated PR trials contained 1,920 over five callbacks. Thus seven of ten gated trials still had pre-arm gaps and three did not. This corrects any generalisation from the previous pair (c394cbf), where all ten gated trials had a pre-arm gap. Readiness gating consistently improves the armed window in these runs, but does not guarantee full observed callback continuity. It does not prove physical output continuity. The immediate-arm strict capture remains a failing control; overall CI runs fail at the strict step. No production DSP/routing changes; Stage 1 still open.

## Replicated readiness A/B — startup gap remains unresolved

Second A/B: push [53176902558](https://github.com/fakeguru69/DJ-Mix/actions/runs/53176902558), artifact 18415673837; PR [53176906418](https://github.com/fakeguru69/DJ-Mix/actions/runs/53176906418). Each executes five fresh contexts per condition. Push immediate 0/5 armed-window passes (2,048 dropped frames), gated 5/5 (zero armed drops; startup gap-free 3/5). PR immediate 1/5 (1,664 dropped frames in four failed trials), gated 5/5 (zero armed drops; startup gap-free 0/5).

Across the first and second A/B batches: immediate 2/20 armed-window passes; gated 20/20 armed-window passes. Yet only 3/20 gated traces have a gap-free observed callback timeline from first callback through capture. Seventeen gated traces still contain a pre-arm gap of 384–896 frames. Thus readiness gating stabilizes the **armed capture interval** by delaying arming until after the intermittent startup discontinuity; it does not repair startup continuity. Keep startup and armed-window integrity separate, retain the strict immediate-arm control, and do not claim output-device continuity. No production DSP/routing changes.

## Backwards callback overlap finding and gate — 2 January 2027

Artifact [18417275340](https://github.com/fakeguru69/DJ-Mix/actions/runs/53176906418) includes an armed callback 277 with a -128-frame delta (flag 9: capturing + overlap). The same immediate trial also had forward gaps. Existing PCM droppedFrames only counts forward gaps, so the old strict check could miss a backwards frame movement. Commit 044bda2 adds an armed-window overlap rejection in the browser acceptance harness; commit a8c275d updates A/B metrics to split pre-arm and armed overlaps and calculate armed-window integrity independently of droppedFrames.

Treat a negative currentFrame delta as a telemetry integrity failure, not proof of audible output dropout. This is an acceptance-gate correction, not a production DSP change. Verify typecheck and CI before treating the new gate as validated.

## Latest CI validation of callback overlap gate — 2 January 2027

Commit 3d27e7b adds a deterministic test for backwards callback movement and corrects the arm-boundary rule: callbacks with index less than arm index are pre-arm; the arm callback is part of the armed interval. A negative frame delta on the arm callback must fail armed-window integrity. Commit b0f1b0d applies this classification in both the strict browser harness and A/B report.

Paired CI:
- Push [53179822141](https://github.com/fakeguru69/DJ-Mix/actions/runs/53179822141): strict immediate capture failed with 512 forward-gap frames. A/B immediate 1/5 armed-window passes, 1,536 armed-gap frames; gated 5/5 armed-window passes, only 1/5 pre-arm-continuous, 1,664 pre-arm gap frames. Zero backwards overlaps.
- PR [53179827677](https://github.com/fakeguru69/DJ-Mix/actions/runs/53179827677): strict immediate capture failed with 384 forward-gap frames. A/B immediate 5/5 armed and full-timeline passes; gated 5/5 armed but 0/5 full-timeline passes, 2,048 pre-arm gap frames. Zero backwards overlaps.

Combined A/B: immediate 6/10 armed-window passes; gated 10/10 armed-window passes but only 1/10 full observed-timeline passes. Strict capture failed in both CI events. This variability means readiness gating is not an acceptance substitute. These are AudioWorklet callback traces, not direct physical output measurements; playback-stats underrun counters were unsupported. Continue to keep startup and armed-window integrity separate. Next investigate callback discontinuity with a minimal observer and output timestamp comparison. No production DSP/routing change; Stage 1 remains open and technique PCM acceptance 0/24.

## Cumulative A/B interpretation — 80 trials

Across four paired push/PR batches, 40 immediate-arm and 40 readiness-gated contexts: immediate armed-window integrity passed 7/40; gated armed-window integrity passed 40/40. But only 4/40 gated traces were gap-free from first callback through capture; 36/40 had a pre-arm gap of 384–896 frames. One immediate failed trial also had a backwards -128-frame armed overlap, now covered by a strict check and deterministic test. The latest pair's immediate-arm five-trial samples varied sharply (push 1/5, PR 5/5), even though the separate strict capture failed in both CI runs. Treat the A/B as a measurement of observer arm-window stability only; not a replacement for strict capture and not proof of device output continuity. The next experiment should isolate first-callback behaviour in a minimal graph and compare against the production master graph.

## Five-repeat minimal observer result — 2 January 2027

Commit a8fb182 repeats five fresh-context and five same-production-context minimal observers per CI run.

Push [53183095089](https://github.com/fakeguru69/DJ-Mix/actions/runs/53183095089): fresh-context gap 4/5 (3,584 frames, four 896-frame gaps); same-context baseline 0/5 gaps; production-master observer under transition load had one 128-frame gap [302,976,303,104] and the timeline-only step failed. PR [53183099294](https://github.com/fakeguru69/DJ-Mix/actions/runs/53183099294): fresh-context gap 5/5 (4,480 frames, five 896-frame gaps); same-context baseline 0/5; production-master observer under transition had zero gaps over 2,110 callbacks.

Strict capture failed in both runs: push 512 gap frames [26,624,27,136), PR 384 [35,072,35,456). No-copy capture also failed in both: push 512 [27,520,28,032), PR 384 [35,968,36,352). No backwards overlaps. Copy-loop cost is not necessary to reproduce the capture-tap gap.

A/B push: immediate 2/5 armed passes; gated 5/5 armed but 2/5 full-timeline passes (1,152 pre-arm gap frames). PR: immediate 0/5; gated 5/5 armed but 1/5 full-timeline passes (1,920 pre-arm gap frames). Combined immediate 2/10, gated armed 10/10, gated full timeline 3/10; seven gated trials had pre-arm gaps.

Fresh-context startup discontinuity occurred 9/10 times; same-context baseline was clean 0/10. The production-master observer under transition was inconsistent (one gap in push, none in PR). Capture-tap gaps persist with sample copying disabled. These callback observations do not prove physical output dropout. Playback-stats underrun counters are unsupported.

Next: same-context, same-graph, one-observer-at-a-time comparison of capture vs minimal processors, idle and transition-loaded. Keep strict immediate capture. No production DSP/routing changes; Stage 1 remains open and technique PCM acceptance 0/24.

## Cumulative 100-trial A/B and minimal startup evidence — 2 January 2027

Across five paired push/PR batches, 50 immediate-arm and 50 readiness-gated trials: immediate armed-window integrity passed 9/50; readiness-gated armed-window integrity passed 50/50. But only 7/50 gated traces were gap-free from first observed callback through capture; 43/50 contained a pre-arm gap. This confirms the gate is an arm-window guard, not a startup fix.

In the e65d537 pair, fresh-context constant-source observers showed an 896-frame startup gap in 9/10 fresh contexts, while same-context constant-source observers were clean 10/10. The production-master observer during transition had one 128-frame gap in push and none in PR. The no-copy capture also had a gap, so sample copying alone is not the cause. These observations suggest worklet/fresh graph startup and/or observer scheduling, not a proven production signal dropout. Keep strict gates and startup/armed integrity separate. Next: compare the capture processor and minimal timeline processor one at a time on the same warmed context/graph, idle and transition-loaded.

## 120-trial cumulative evidence and CI step-continuation fix — 2 January 2027

The 90caebd pair adds ten immediate and ten readiness-gated trials:
- Push [53184284195](https://github.com/fakeguru69/DJ-Mix/actions/runs/53184284195): immediate 0/5 armed passes; gated 5/5 armed passes, but 0/5 full-timeline passes (1,920 pre-arm gap frames).
- PR [53184289055](https://github.com/fakeguru69/DJ-Mix/actions/runs/53184289055): immediate 1/5; gated 4/5 armed passes and 0/5 full-timeline passes (2,304 pre-arm gap frames). One gated trial had a 128-frame forward gap and one backwards overlap; the strict overlap check rejected it.

Cumulative across six push/PR batches, 120 fresh contexts: immediate 10/60 armed passes; gated 59/60 armed passes; gated full-timeline passes 7/60; 53/60 gated traces had pre-arm gaps. Readiness is not a full continuity fix. One gated failure contained both a forward gap and a backwards overlap.

Push [53184284195] completed successfully: strict PCM capture 4,211 callbacks, zero dropped frames/gaps/overlaps. Its no-copy diagnostic still had a 384-frame gap. PR [53184289055] failed the timeline-only observer with one 128-frame gap, so no-copy and strict capture were skipped by implicit GitHub Actions success() behaviour. Both artifacts uploaded; the A/B diagnostic completed in both.

This commit changes the no-copy and strict PCM step conditions to !cancelled(), so later diagnostic evidence runs even if the timeline-only step fails. The workflow still fails on the earlier diagnostic; this is not a waiver. Artifact upload also now includes readiness-only artifacts (1357537). Keep Stage 1 open, no production DSP/routing changes, technique PCM acceptance 0/24. Next: controlled same-context, same-graph, single-observer capture-vs-timeline comparison, idle and transition-loaded.

## 180-trial A/B and same-context observer comparison — 2 January 2027

The ef7afb7 pair adds ten immediate, ten gated and ten delayed-attach trials:
- Push [53187916494](https://github.com/fakeguru69/DJ-Mix/actions/runs/53187916494): immediate 0/5; gated 5/5 armed but 0/5 full-timeline; delayed 1/5 armed/full.
- PR [53187922284](https://github.com/fakeguru69/DJ-Mix/actions/runs/53187922284): immediate 1/5; gated 5/5 armed but 0/5 full-timeline; delayed 1/5 armed/full.
The 3-second pre-attachment delay passed 2/10, no better than immediate in this pair.

Cumulative across nine pairs (180 immediate/gated trials): immediate 15/90 armed passes; gated 88/90 armed passes; gated full-timeline passes 13/90; 76/90 gated traces contain pre-arm gaps. Delayed condition: 2/10 armed passes and 2/10 full-timeline passes. The A/B trial-count assertion now checks all 15 conditions; gap classification uses callback index so the arm callback is armed.

Same-context same-master-graph comparison:
- Idle: five alternating-order pairs per event; both timeline and no-copy capture clean in 10/10 pairs.
- Transition-loaded: timeline observer and no-copy capture observer, one at a time on sequential identical transitions in the same context, both clean in both events.
- Separate no-copy diagnostics still failed (push 512, PR 384 gap frames), and strict copy-enabled captures failed too (push 512, PR 384).
- Fresh-context minimal graph startup gap: 10/10; same-context baseline: one gap in push, none in PR.

The result shows intermittent behaviour; it does not prove the capture processor or physical output is defective. Delayed attachment does not fix it. Next compare copy-enabled capture with no-copy capture and timeline observer in the same context under the same transition schedule. Keep strict gates and no production DSP/routing changes. Stage 1 remains open; technique PCM acceptance 0/24.

## 200 immediate/gated trials plus 20 delayed controls — 2 January 2027

The 26739a9 pair adds ten immediate, ten gated and ten delayed-attach trials:
- Push [53189331149](https://github.com/fakeguru69/DJ-Mix/actions/runs/53189331149]: immediate 0/5; gated 5/5 armed but 0/5 full-timeline; delayed 1/5.
- PR [53189335249](https://github.com/fakeguru69/DJ-Mix/actions/runs/53189335249): immediate 0/5; gated 5/5 armed but 0/5 full-timeline; delayed 2/5.
Three-second pre-attachment warm-up passed only 3/10; it does not fix the armed-window gaps.

Cumulative: immediate 15/100 armed passes; gated 98/100 armed passes; gated full-timeline passes 13/100; 86/100 gated traces contain pre-arm gaps. Delayed condition 5/20 armed passes and 5/20 full-timeline passes.

Same-context, same-master-graph comparisons:
- Idle: timeline and no-copy capture clean in all 10/10 alternating-order pairs.
- Transition-loaded: timeline, no-copy capture and copy-enabled capture each clean in both CI runs (2/2 each), one observer at a time on sequential transitions in the same context.
- Separate no-copy diagnostic failed in both runs (512 and 384 gap frames), and separate strict copy-enabled capture failed in both (384 and 512 gap frames).

This discrepancy suggests strong run/graph-schedule sensitivity; it does not prove sample-copy cost harmless or establish physical output continuity. Fresh-context startup gaps occurred 9/10; same-context baseline had one gap in push and none in PR. The A/B now has 15 trials per run and index-based arm classification; timeout is 90 seconds. Later diagnostics continued after strict failure.

Next: reverse the order of same-context transition-loaded no-copy/copy-enabled passes and repeat under controlled 4× CPU throttling. Keep strict gates; no production DSP/routing changes. Stage 1 remains open; technique PCM acceptance 0/24.

## First-capture vs warmed repeat capture — 2 January 2027

Commit 28125d7 added no-copy and copy-enabled repeat captures after the primary strict phrase-fade capture in the same AudioContext/master graph.

- Push [53190992524](https://github.com/fakeguru69/DJ-Mix/actions/runs/53190992524): first capture failed with 384 missing frames [24,448,24,832); subsequent no-copy and copy-enabled captures both passed with zero gaps/overlaps.
- PR [53190998349](https://github.com/fakeguru69/DJ-Mix/actions/runs/53190998349): first capture failed with 512 missing frames [48,640,49,152); subsequent no-copy and copy-enabled captures both passed with zero gaps/overlaps.
- Both workflows completed subsequent checks; strict primary phrase-fade capture was the only failed step. Typecheck passed.

This weakens sample-copy overhead as the primary explanation and strengthens a first-capture / warm-up / observer-attachment-order hypothesis, but it does not establish cause or physical output continuity. Strict gate remains failed.

Same pair A/B: immediate armed integrity 1/10; gated armed integrity 10/10, but full observed timeline only 2/10; delayed attach armed integrity 2/10. Four of ten gated traces had pre-arm gaps. Keep these categories separate.

Next: fresh-context priming experiment comparing first-transition capture, capture after one uncaptured priming transition, and capture after readiness-gated preflight. Preserve pre-arm telemetry and strict armed-window continuity gate. No DSP/routing changes. Stage 1 open; technique PCM acceptance 0/24.

## Controlled priming transition experiment — 2 January 2027

d3eb5c3 adds an uncaptured production transition in a fresh AudioContext before strict PCM capture.

- Push [53193347834](https://github.com/fakeguru69/DJ-Mix/actions/runs/53193347834): primary capture failed 512 frames; primed capture failed 512 frames. Both later same-context repeat captures (no-copy and copy-enabled) were contiguous.
- PR [53193352269](https://github.com/fakeguru69/DJ-Mix/actions/runs/53193352269): primary capture passed; primed capture failed 384 frames. Both later same-context repeats were contiguous.
- Lifecycle, sample-rate, CPU-emulation and other pre-capture checks passed.

Priming is not a reliable fix. A completed uncaptured transition does not prevent a later first-observer capture gap. Primary first capture itself is intermittent (push fail, PR pass). Later captures are clean in both events. This weakens a simple cold-context explanation but does not identify cause or prove physical output dropout.

Readiness A/B: push immediate 0/5 armed, gated 5/5 armed but 0/5 whole timeline, delayed 1/5 armed. PR immediate 0/5, gated 4/5 armed (one overlap and one gap), 1/5 whole timeline, delayed 2/5 armed. Keep startup and armed integrity separate.

Next: test stronger readiness (longer warm-up and more consecutive contiguous callbacks) over at least 20 fresh contexts. If armed misses persist, investigate callback scheduling with minimal node / controlled render load rather than tuning thresholds indefinitely. Strict gate unchanged; no DSP changes. Stage 1 open; technique PCM acceptance 0/24.

## Stable-readiness capture gate passes in paired CI — 2 January 2027

The A/B uses 1,000 ms warm-up plus 128 consecutive contiguous callbacks:
- Push [53200876207](https://github.com/fakeguru69/DJ-Mix/actions/runs/53200876207): gated 10/10 armed-window passes, 2/10 whole observed timelines; immediate 0/5; delayed attach 2/5.
- PR [53200880584](https://github.com/fakeguru69/DJ-Mix/actions/runs/53200880584): gated 10/10 armed-window passes, 4/10 whole timelines; immediate 2/5; delayed attach 0/5.
Combined: gated 20/20 armed-window passes; immediate 2/10; delayed 2/10. Pre-arm gaps remain in 14/20 gated traces; no gated armed gaps or overlaps.

The strict production phrase-fade capture now waits for readiness before arming. Both push and PR workflows succeeded. Both strict captures had zero dropped frames, no gap ranges or telemetry overflow, and contiguous transition windows. Capture lengths were 492,544 frames (11.1688 s) and 493,952 frames (11.2007 s). Transition window in both: 170,710 frames (3.870975 s), peak 0.705839, RMS 0.079267. Typecheck, tests, build, Chromium crossover, PCM calibration, lifecycle, 44.1/48 kHz and 4x CPU-emulated lifecycle passed.

This is a capture-harness protocol improvement only, not a production DSP fix. Gaps before the arm boundary remain in telemetry and do not establish physical output dropout. Strict armed-window no-gap gate unchanged; pre-arm interval is explicitly outside the capture window.

Next: start technique-specific PCM acceptance with Phrase Fade, deriving expected envelopes from production schedules and gains. Test both deck directions, first-audible timing, RMS/peak, endpoints, clipping/true-peak and abort tails. Continue to defer detection and technique intelligence until Stage 1's full tool matrix passes.
