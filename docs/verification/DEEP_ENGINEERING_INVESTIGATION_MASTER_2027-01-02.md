# DJ-Mix Deep Engineering Investigation — Cumulative Master Report

Last updated: 2027-01-02
Repository: https://github.com/FakeGuru69/DJ-Mix

## Objective and fixed order

1. Robust audio engine and tools.
2. Robust, efficient detection engine.
3. Reliable DJ techniques and automatic mixing.

No work in stages 2 or 3 should displace verification of stage 1.

## Batch status

| Batch | Scope | Status | Outcome |
|---|---|---|---|
| 1 | Repository and evidence audit | In progress / substantially rechecked | PRs #18–#22 and #6 are open draft/unmerged; PR #22's no-test-observer transition passes, but complete pipeline still fails under 4× CPU. |
| 2 | Independent technical research | Complete | Mixxx, Web Audio/AudioWorklet, output telemetry, compressor makeup gain, and automatic-DJ research reviewed. New flaw found in the interpretation of "no observer". |
| 3 | Root-cause analysis | Not started | Must rank production vs observer vs capture vs browser/device hypotheses and define discriminating experiments. |
| 4 | Test strategy and controlled experiment | Not started | Add MixRecorder ON/OFF to observer matrix; randomize/repeat; preserve raw artifacts. |
| 5 | Production fixes | Not started | Only after evidence demonstrates a production defect. |
| 6 | Verification | Not started | Re-run exact acceptance tests; do not infer from compile or single green test. |
| 7 | Final assessment | Not started | Separate proven DSP, callback continuity, browser output and physical audible continuity. |

## Current repository evidence

- PR #18: https://github.com/FakeGuru69/DJ-Mix/pull/18 — open, draft, unmerged.
- PR #19: https://github.com/FakeGuru69/DJ-Mix/pull/19 — open, draft, unmerged.
- PR #20: https://github.com/FakeGuru69/DJ-Mix/pull/20 — open, draft, unmerged.
- PR #21: https://github.com/FakeGuru69/DJ-Mix/pull/21 — open, draft, unmerged.
- PR #22: https://github.com/FakeGuru69/DJ-Mix/pull/22 — open, draft, unmerged.
- PR #6: https://github.com/FakeGuru69/DJ-Mix/pull/6 — open, draft, unmerged.
- Documentation research PR #23: https://github.com/FakeGuru69/DJ-Mix/pull/23 — open, draft, unmerged; docs only.

Latest inspected PR #22 CI run: https://github.com/FakeGuru69/DJ-Mix/actions/runs/53309017072
- Typecheck, unit tests, build, crossover, PCM calibration, no-test-observer transition, observer comparison, 44.1 kHz and 48 kHz lifecycle steps passed.
- 4× CPU-throttled lifecycle failed at manual reverb PCM capture with 128 dropped frames.
- Another PCM no-copy observer condition in the same run recorded 384 dropped frames; a later readiness-gated capture was contiguous.
- No-observer telemetry: 12.228 seconds of advancing AudioContext time, 39 output timestamp samples, zero timestamp regressions, context remained running.
- AudioPlaybackStats was unavailable in this headless Chromium run. The no-observer result is therefore not proof of no physical output underruns.

## Important correction: PR #22 is not absolutely observer-free

The PR removes test-only PCM/timeline AudioWorklet observers. However, `DjAudioEngine.ensureContext()` unconditionally creates `MixRecorder`. `src/audio/mixRecorder.ts` creates two AnalyserNodes and a low-pass branch, connects them to the master output, and samples them using `getFloatTimeDomainData` from the engine's 60 ms main-thread timer.

Thus the accurate label is: **no test-only observer; production MixRecorder remains active**.

This is a product instrumentation path, not necessarily a defect. But it prevents the current test from being the absolute no-observer control. Batch 4 should expose a verification-only option to disable MixRecorder and compare enabled/disabled conditions.

## Independent technical research conclusions

- Mixxx provides a useful pattern: modular in-place buffer processing and a strict real-time callback that avoids blocking I/O and mutex waits.
- DJ-Mix's current production graph is mainly native Web Audio nodes; `DjAudioEngine` schedules native AudioParams and source nodes. No custom production AudioWorklet DSP engine has been demonstrated in the inspected path.
- AudioWorklet normally processes 128-frame render quanta. At 44.1 kHz this is about 2.90 ms; at 48 kHz about 2.67 ms. A ring buffer resolves block-size mismatch but does not increase the callback deadline.
- Web Audio `DynamicsCompressorNode` defaults to automatic makeup gain under the current specification. The app does not explicitly set `makeupGain`; therefore browser compressor makeup gain is an expected part of the transfer function. The reported approximately +1.5 dB needs independent PCM measurement on each supported browser. Compressor gain reduction is not the same as total transfer gain.
- `AudioPlaybackStats` can expose output-path underrun metrics where supported, but availability is limited/experimental. Missing metrics are unavailable, not passing.
- Automatic-DJ research (Mosaikbox, AutoMashUpper, cue-point detection and real-world DJ mix analysis) demonstrates established approaches for later detection/technique stages, but it does not resolve the current audio-engine reliability question.

## Confirmed vs unproven

### Confirmed
- CI's PCM observer can report frame gaps even while AudioContext state remains running.
- Some observer conditions pass after stronger readiness gating while earlier capture conditions in the same run fail.
- The current no-test-observer path still has the production MixRecorder analyser branch.
- Headless CI's AudioPlaybackStats was unavailable in the latest inspected no-observer run.
- The compressor is instantiated without an explicit makeupGain override; automatic makeup gain is specified behaviour.

### Unproven
- Whether reported frame gaps are caused by production graph deadlines, MixRecorder, test-only observers, callback telemetry/accounting, or headless browser scheduling.
- Whether actual hardware output has underruns or audible glitches.
- Whether the reported +1.5 dB makeup gain is consistent across browser versions, settings and signals.
- Whether the post-compressor peak guard provides a reliable sample-peak and true-peak ceiling.
- Whether the global 8 ms transport gate/delay design from Claude's branch has acceptable latency and recording alignment on real devices.

## Next batch

Batch 3: root-cause analysis. Build a ranked fault tree and an experiment matrix that explicitly includes:
A) MixRecorder disabled, no test observers;
B) MixRecorder enabled, no test observers;
C) timeline observer;
D) PCM observer, copying disabled;
E) PCM observer, copying enabled;
F) combined observers.

Randomize order, repeat at 44.1/48 kHz and normal/4× CPU. Separate startup from steady state. Add hardware loopback before claiming audible continuity. Investigate compressor makeup gain and the full post-compressor transfer function as a separate deterministic DSP question.

No production DSP changes are authorized by the evidence collected so far.


---

## Batch 3 — Root-cause analysis (2027-01-02)

**Status: complete; no production DSP changes.** Full report: [DEEP_ENGINEERING_INVESTIGATION_BATCH_3_2027-01-02.md](./DEEP_ENGINEERING_INVESTIGATION_BATCH_3_2027-01-02.md).

Rechecked PRs #18–#23; all remain draft/open/unmerged. Latest inspected PR #22 CI run #53309017072 passed typecheck, unit tests, build, crossover, PCM calibration, no-test-observer baseline, observer comparisons, readiness tests, 44.1/48 kHz lifecycle; 4× CPU lifecycle failed in manual-reverb PCM capture at send=0.7 with 128 dropped frames. The prior send=0 capture in the same run was contiguous. This does not establish reverb as the cause or prove an audible output underrun.

Important correction: PR #22 removes test-only PCM/timeline observers, but production `MixRecorder` remains active. It creates two AnalyserNodes and a 150 Hz low-pass analysis branch; the engine calls `recorder.sample()` from a 60 ms ticker. The Web Audio spec says node processing continues regardless of whether outputs reach the destination. MixRecorder is therefore a concrete unisolated workload confounder, but its causal contribution is not yet measured.

Batch 3 fault tree separates production render deadline, MixRecorder, test observers, capture readiness/frame accounting, headless Chromium scheduling, and physical output underruns. Ranked first experiment: randomized paired MixRecorder ON/OFF trials at 4× CPU with dry and send=0.7 manual reverb, then test observer topology independently. Include 44.1/48 kHz and normal CPU controls, raw AudioWorklet callback traces, output timestamps, playbackStats support/counters, and saved PCM artifacts. Unsupported playbackStats must be recorded as unavailable, not zero.

Compressor automatic makeup gain and Claude's shared 8 ms output delay are separate investigations. Do not change compressor/headroom or accept the global delay until deterministic pre/post chain and device/loopback latency/alignment measurements exist.

**Next:** Batch 4 controlled experiment implementation. Use a verification-only MixRecorder enable/disable seam defaulting to enabled; no production DSP behavior change. Do not merge any PR without explicit user approval.


---

## Batch 4 — Controlled experiment implementation (2027-01-02)

**Status: implementation committed; CI validation pending.** Full report: [DEEP_ENGINEERING_INVESTIGATION_BATCH_4_2027-01-02.md](./DEEP_ENGINEERING_INVESTIGATION_BATCH_4_2027-01-02.md).

Added a verification-only `enableMixRecorder` constructor option to `DjAudioEngine`, defaulting to `true`. Existing production call sites preserve the current recorder behavior. The browser fixture can disable it explicitly and reports the condition; the runner checks the reported condition.

Added sample-rate and Chromium CPU-throttling controls to the production transition runner and a randomized, reproducible paired experiment: 10 MixRecorder-enabled and 10 MixRecorder-disabled trials, shuffled with a fixed seed, each in a fresh browser process/context, with no test-only audio observers. CI is configured to run the staged first comparison at requested 48 kHz and 4× CPU emulation, retaining per-trial JSON and logs plus a summary.

This is deliberately a staged experiment, not the complete observer-topology factorial. 44.1 kHz and timeline/PCM observer conditions are not yet included in the randomized repeated experiment. No causal conclusion is available until CI artifacts are inspected. No production DSP changes were made.

**Validation status:** pending GitHub Actions for the experiment branch. Do not treat implementation or typechecking alone as evidence of a recorder effect. No PR is to be merged without explicit user approval.


### Batch 4 interim CI evidence update

The earlier, non-randomized harness run 53317732455 produced an artifact bundle. One MixRecorder-enabled no-test-observer baseline and one MixRecorder-disabled baseline both completed phrase_fade with the context running and 40/40 monotonic output timestamp samples; AudioPlaybackStats was unsupported in both, so physical underruns remain unmeasured. These single runs do not establish a recorder effect.

The same run's capture-readiness matrix had 20/20 contiguous transition windows, but full armed-capture integrity passed only 1/5 immediate, 9/10 readiness-gated and 2/5 delayed trials. This separates transition-window continuity from full armed-capture integrity and reinforces that capture-window accounting/readiness is a separate fault candidate. The readiness step failed; lifecycle/sample-rate checks were still running when inspected.

The randomized 20-trial run 53317966544 on commit 0d23bf0b14e649974b6778e77d2383aca6e17f91 remained pending with no jobs or artifacts. The prior run was still active in the same Actions concurrency group, so the latest run appears queued. Batch 4 remains unvalidated; no causal claim and no production DSP change. Detailed figures and interpretation are in [Batch 4 report](./DEEP_ENGINEERING_INVESTIGATION_BATCH_4_2027-01-02.md).


### Batch 4 final CI evidence — run 53319263250

Run [53319263250](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53319263250), commit `6477e1a50291c160dde1c483f35294eca290d207`, completed with failure. Typecheck, unit tests, build, crossover, PCM calibration, no-copy topology, stable-readiness phrase fade, readiness A/B, general lifecycle, 44.1 kHz, and 4× CPU lifecycle passed. The randomized experiment step and the 48 kHz full-engine lifecycle step failed.

- Randomized MixRecorder experiment: 10 ON / 10 OFF planned at 48 kHz and 4× CPU. 19/20 trials reached and passed the browser baseline (9 ON, 10 OFF). The sole failed trial was ON trial 07; its log shows Vite printed a ready banner and URL after 304 ms, but the wrapper still raised `Vite did not become ready`. No browser audio test ran in that trial. This is a runner readiness-detection failure, not evidence of an audio failure.
- The 19 completed audio trials reported zero diagnostic observers, zero diagnostic AudioWorkletNodes, running AudioContext at start/stop, about 12.18 s of advancing context time, and zero output-timestamp regressions. AudioPlaybackStats was unsupported, so physical output underruns remain unknown.
- The randomized result does not show a MixRecorder benefit: 9/9 enabled and 10/10 disabled trials that actually ran passed this limited baseline. This is not proof of equivalent audio output or absence of audible glitches.
- 48 kHz full-engine lifecycle: the test failed in the production low-EQ PCM capture at neutral gain, with `dropped=128` frames. At 48 kHz, 128 frames are approximately 2.667 ms. The same run's 44.1 kHz full-engine check passed. This is a capture-continuity failure in the verification path; it is not yet proof of an audible destination-output dropout or an EQ transfer-function defect.

**Diagnosis update:** two distinct test problems are now evidenced: (1) a Vite-ready wrapper false negative in one randomized trial; (2) an intermittent 48 kHz PCM capture gap in the full-engine low-EQ measurement. Do not conflate either with a production audio defect. MixRecorder is not supported as the root cause by this randomized baseline. No production DSP changes were made.

**Next:** fix and unit-test Vite readiness detection, then repeat the exact 48 kHz low-EQ capture with frame-delta diagnostics and minimal/no-copy controls, paired against 44.1 kHz. Keep PR #25 open/draft/unmerged; no merge without explicit approval. Full per-step evidence is in [Batch 4 report](./DEEP_ENGINEERING_INVESTIGATION_BATCH_4_2027-01-02.md).


### Follow-up: experiment summary reproducibility fix (2027-01-03)

A code review found that the final `summary.json` write omitted `trialTimeoutMs` and `totalBudgetMs`, even though interim writes included them. The final serialization now retains both timeout settings and the fixed random seed (`20270102`). This is a reporting/reproducibility fix only; it does not change audio behavior or timeout policy. Commit: `62d374c7e23b95cff7550364fc0f0dd1ce68ffdd`. CI for this exact revision is still required; no pass is claimed.


### Capture-boundary audit (2027-01-03)

The PCM harness previously classified the frame delta on the arm callback as part of the armed capture. That delta describes the interval ending at the arm callback, which is before the first captured quantum. Updated the overlap validator to start at the callback after arming, and updated diagnostic gap/overlap summaries to classify the arm callback's delta as pre-arm. Added a regression test. This is a verification-only correction; no production DSP or playback graph behavior changed. Re-run readiness and sample-rate matrices on the corrected commit before replacing prior statistics. Positive gaps after the arm callback remain a separate unresolved issue.


### Artifact-level readiness diagnosis — 2027-01-03

Inspected the retained artifact from older run [53323138102](https://github.com/FakeGuru69/DJ-Mix/actions/runs/53323138102), commit `ff51650189d69fc39a5db9d99e2981b6ed18753d`. The 20-context readiness A/B summary reports full armed-capture continuity of 0/5 immediate, 10/10 stable-readiness-gated, and 1/5 after a fixed 3-second attach delay. All 20 scheduled transition windows were contiguous. The immediate and delayed PCM gap ranges begin after their arm frames; this is not explained by the later arm-callback telemetry boundary correction. Delayed trials armed before their reported worklet-ready frames, showing that fixed delay is not a substitute for the explicit readiness gate.

The same artifact's randomized 48 kHz / 4× CPU MixRecorder experiment had 19/20 browser baselines pass (9 enabled, 10 disabled). The sole failure occurred before the browser test: Vite printed its ready banner, but the runner's HTTP probe did not accept the test page. The runner currently does not retain the last HTTP status or fetch exception, so the precise cause remains unknown. These baseline trials report context/timestamp telemetry, not output PCM; they do not establish a MixRecorder effect or physical output continuity.

Detailed trial figures, gap ranges and interpretation: [CI_ARTIFACT_REVIEW_2027-01-03.md](./CI_ARTIFACT_REVIEW_2027-01-03.md). This evidence is from an older commit and is not validation of corrected PR #26 head `6760ef7`. Keep production DSP unchanged. Next, improve readiness-probe diagnostics without relaxing its HTTP-success requirement, then rerun the full readiness and sample-rate/mobile matrix on the corrected head.


### HTTP readiness-probe diagnostics added — 2027-01-03

Updated `scripts/verification/run-production-transition-pcm-browser.mjs` to preserve the strict requirement for a successful HTTP response from the exact verification HTML URL while retaining the last probe's attempt number, HTTP status/status text, response URL, fetch/timeout error, elapsed time, Vite exit/signal state, and bounded tail of server output on failure. Each fetch is bounded to 2 seconds; non-success response bodies are cancelled before retry. This is a diagnostic-only runner change and does not infer or mask readiness. Commit: `5e2373fe4a43a61c1f3b47c21b32b4159a0838f`. At documentation time, no GitHub Actions run for this exact SHA was visible; therefore this change is **not yet CI-verified**. Existing in-progress run `53324887996` tests the earlier `6760ef7` head and must not be credited to this change.
