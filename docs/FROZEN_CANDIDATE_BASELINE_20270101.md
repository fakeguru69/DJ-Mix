# Initial Frozen Audio Candidate Browser Capture

Date: 1 January 2027

Status: **first narrow browser smoke passed; no engine winner or stage sign-off**

## Frozen candidates and environment

| Candidate | Frozen branch | Engine source commit | Frozen checkout commit |
|---|---|---|---|
| ChatGPT | `benchmark/chatgpt-frozen-20270101` | `055acc49bf151a99df5404722b8bfe2af41197bd` | `35c421bb63bbf0718db69f2d1f9e318e6fb993bd` |
| Claude | `benchmark/claude-frozen-20270101` | `69cfb1d6529a89c34924a0a179d4378aada26171` | `7c6cbd4f08df7e83865efaa80b7d678ccf5b409b` |

- Shared harness commit: `0d1c8e802c46c7f3191f89fc00d5b8b146099309`.
- Workflow: [Frozen Audio Candidate Capture run 53099115952](https://github.com/fakeguru69/DJ-Mix/actions/runs/53099115952) — both candidate jobs passed and uploaded raw PCM plus JSON reports.
- Environment: Ubuntu 24.04 runner, Node 20.20.2, Chromium 143.0.7499.4, x64.
- Both candidates captured at 44.1 kHz, stereo. The harness injected the same 48 kHz IEEE Float32 WAV fixtures and synchronised each capture to transport position at or beyond 1.25 seconds.
- Five input tones, amplitude 0.08: 80, 250, 1,000, 4,000 and 10,000 Hz. Output capture used the browser analyser attached to the engine's final AudioContext destination path.

## Measurements

Absolute output amplitude was about 0.0709569 at 1 kHz for both candidates, corresponding to approximately −1.0419 dB relative to the 0.08 input. This is an observed end-to-end gain offset; this smoke does not attribute its cause.

| Frequency | ChatGPT absolute gain error | Claude absolute gain error | ChatGPT relative to 1 kHz | Claude relative to 1 kHz |
|---:|---:|---:|---:|---:|
| 80 Hz | −1.042408 dB | −1.042411 dB | −0.000496 dB | −0.000503 dB |
| 250 Hz | −1.042386 dB | −1.042384 dB | −0.000475 dB | −0.000476 dB |
| 1,000 Hz | −1.041911 dB | −1.041908 dB | 0.000000 dB | 0.000000 dB |
| 4,000 Hz | −1.042151 dB | −1.042154 dB | −0.000240 dB | −0.000246 dB |
| 10,000 Hz | −1.043310 dB | −1.043301 dB | −0.001399 dB | −0.001393 dB |

Derived comparisons:
- Maximum absolute amplitude difference between candidates across these five points: approximately **0.00000851 dB**.
- Maximum difference between their 1 kHz-normalised response curves: approximately **0.00000627 dB**.
- Response span over these five points: approximately 0.00140 dB for each candidate.

These are extremely close readings in this particular smoke test. They are not a meaningful general quality ranking, and the precision shown is not a claim of calibrated metrology. The result supports only that both frozen candidates produced nearly identical output for this basic, unprocessed single-deck tone path under this Chromium setup.

## Interpretation and limitations

- **No winner.** Do not select an engine from this result.
- This tests only a clean single-deck transport path with five steady tones. It does not exercise EQ/crossover curves, gain staging under overlap, transitions, beat timing, FX tails, stereo edge cases, fault recovery, interruption, recording, long-duration resource behaviour or real listening.
- It is one CI run, not a repeated-run distribution. No uncertainty bounds or calibrated measurement chain have been established.
- Both candidates share the same browser and output-capture method, which improves comparability but does not replace listening or physical-device checks.
- The initial unsynchronised capture showed a small 80 Hz discrepancy. The runner was changed to wait for transport position ≥1.25 s before capturing; the table above uses the synchronised run.
- The JSON report now records capture position. The report/comparator code and tests are being hardened separately; see the current branch head and CI for the latest state.

## Next

1. Run the pinned comparator job automatically after both candidate capture jobs pass.
2. Repeat this same capture at least three times per candidate and report variance.
3. Expand from clean tone transparency into shared FX, crossover, transition, fault and lifecycle scenarios.
4. Preserve unsupported operations as UNSUPPORTED and environmental/measurement limitations as INCONCLUSIVE.
5. Keep the frozen candidate refs unchanged; no merge to `main`.


## Automated comparator confirmation — 1 January 2027

The later end-to-end workflow [53099446100](https://github.com/fakeguru69/DJ-Mix/actions/runs/53099446100) reran both candidate captures and automatically compared the reports. Both capture jobs and the comparator job passed. The comparison artifact is `shared-audio-candidate-comparison` (artifact ID `18385498153`); raw candidate artifacts are `18385642535` (ChatGPT) and `18385890663` (Claude).

Exact comparator output:
- Maximum absolute gain difference: **0.000008494 dB**.
- Maximum difference between the 1 kHz-normalised response curves: **0.000006324 dB**.
- Response span: **0.001399022 dB** (ChatGPT) and **0.001393001 dB** (Claude).
- Candidate/harness pins, input fixture hashes, sample rates and channel counts all matched the comparator's required checks.

General CI [53099446137](https://github.com/fakeguru69/DJ-Mix/actions/runs/53099446137) also passed at the same harness head. These numbers remain measurement-only and do not establish a winner.
