# CI Artifact Review — 2027-01-03

## Scope and provenance

This review inspects the retained artifact `production-phrase-fade-pcm-and-trace` from GitHub Actions run [53323138102](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53323138102), commit `ff51650189d69fc39a5db9d99e2981b6ed18753d` on `fix/mixrecorder-trial-timeouts`.

**Important:** this commit predates the capture-arm boundary correction later committed to PR #26. These results are retained as evidence from the old classifier and are not a validation of the corrected revision. The positive PCM gap ranges below begin after the arm frame, so they are not explained by reclassifying the arm callback's preceding telemetry interval.

## Readiness A/B artifact findings

The readiness summary contains 20 trials: 5 immediate, 10 readiness-gated, and 5 with a 3-second observer-attach delay.

| Condition | Full armed capture contiguous | Transition-window contiguous | Total missing PCM frames |
|---|---:|---:|---:|
| Immediate | 0/5 | 5/5 | 2,048 |
| Readiness-gated | 10/10 | 10/10 | 0 |
| 3-second delayed attach | 1/5 | 5/5 | 1,280 |

Each extracted transition window contains 170,710 frames (about 3.871 seconds at 44.1 kHz). All 20 transition windows are independently contiguous. This must not be conflated with full-capture continuity: the full capture fails in 9 of the 10 immediate/delayed trials, while the scheduled transition windows remain intact.

### What the gap ranges show

- Every immediate trial has a positive PCM gap beginning exactly one 128-frame quantum after its arm frame. Missing spans are 256–512 frames per trial.
- Every readiness-gated trial has zero dropped frames and no gap ranges.
- Four of five delayed-attach trials still have positive gaps, 256–384 frames each. Their arm frames precede their reported worklet-ready frames; the fixed 3-second attach delay did not wait for the worklet's readiness signal.

The evidence supports a narrow conclusion: **the capture observer must be armed only after its explicit stable-readiness condition is met.** A fixed wall-clock delay is not an adequate substitute. This is evidence about the test capture path, not proof that production audio output itself dropped frames.

The readiness-gated condition in this run used the configured 1-second warm-up and 128 contiguous callbacks. It achieved 10/10 full-capture continuity. This is strong evidence for the capture-start protocol, but still needs rerunning on the corrected PR #26 head.

## Randomized MixRecorder baseline

The same artifact bundle contains the randomized 48 kHz / 4× CPU experiment:

- 20 trials planned (10 enabled, 10 disabled).
- 19 browser baseline trials completed successfully: 9 MixRecorder enabled and 10 disabled.
- The first trial, `pair-07-recorder-on`, failed before the browser audio test. Vite printed its ready banner and URL, but the runner's HTTP readiness probe never accepted the target page and timed out after about 20.2 seconds.
- No baseline JSON exists for that failed trial. The 19 successful trials report a running AudioContext and advancing output timestamps, but these are timing/context observations, not captured output PCM.

This does **not** show a causal MixRecorder effect. It also does not establish equivalence or absence of audible glitches, because the experiment did not record a physical/output-loopback waveform and AudioPlaybackStats was unsupported.

### Runner diagnosis boundary

The current runner waits for an HTTP `response.ok` from the exact test HTML path. The failed trial log shows Vite itself started, but it does not record the HTTP status or fetch exception from each readiness attempt. Therefore the specific cause (transient request failure, route response, port/process interaction, or another condition) is not established by this artifact. Do not label it an ANSI-output parsing bug: the runner does not parse the Vite banner.

A future runner change should preserve the strict requirement that the test page actually responds successfully, while recording the last HTTP status, fetch error, process exit state, and elapsed time. It should not declare readiness merely because the Vite banner appears.

## Status of remaining checks

At the last inspection of run 53323138102:
- General lifecycle and 44.1 kHz lifecycle steps had passed.
- The 48 kHz lifecycle step was still running.
- The 4× CPU lifecycle step had not started.

No result is inferred for either outstanding step. This run is on the older `ff516501` revision and cannot validate the corrected capture-boundary code at `6760ef7`.

## Engineering decisions

1. Keep the stable readiness gate for PCM capture; do not replace it with a fixed delay.
2. Preserve full-capture and transition-window continuity as separate reported metrics.
3. Add diagnostics to the Vite readiness probe before changing its acceptance rule.
4. Keep MixRecorder enabled by default; this experiment does not justify removing or changing it.
5. Do not change production DSP, EQ, compressor, or transition scheduling based on these capture-path observations.
6. Re-run readiness, 44.1/48 kHz and 4× CPU checks on the corrected PR #26 head and inspect artifacts from that exact SHA before revising conclusions.

**No production audio code was changed in this artifact review.**
