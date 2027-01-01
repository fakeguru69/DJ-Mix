# Claude review prompt — Stage 1 rendered-PCM acceptance harness

**Target repository:** FakeGuru69/DJ-mix  
**Branch:** repair/audio-engine-stage-1  
**Baseline code commit:** 48c10464072f3e2fca734e87a81c262e7695a58c  
**Latest documentation commits:** 7ff5f13, 919afdb, b778eed (verify actual branch HEAD before review).

## Role

Act as an independent adversarial audio/DSP test architect. Review the current production DjAudioEngine and the proposed next Stage 1 task: a rendered-PCM acceptance harness for the first seven transition techniques. Do not implement, edit, commit, or create a competing engine. Your output should expose design flaws before we spend time implementing a misleading test.

The project priority remains:
1. Robust audio engine and tools.
2. Robust track detection.
3. DJ technique intelligence.

Do not recommend moving to detection while Stage 1 acceptance is incomplete.

## Confirmed baseline evidence

The full CI run [53138741367](https://github.com/fakeguru69/DJ-Mix/actions/runs/53138741367) passed on code commit 48c1046: TypeScript, unit tests, production build, Chromium crossover render, real-engine lifecycle and 4× CPU mobile-emulation lifecycle/rapid-fader probe.

The browser lifecycle harness already exercises a real DjAudioEngine with a real browser AudioContext and includes:
- rendered PCM/analyser measurements for the dedicated crossfader gain path;
- production-engine lifecycle and source/node cleanup checks;
- synthetic FX-tail checks;
- schedule-level AudioParam tests for all 24 transition techniques.

However, rendered-PCM technique acceptance remains 0/24. The 24 schedule probes are not audible-quality acceptance. The 4× CPU test is desktop Chromium throttling, not a physical phone test.

## Your task

Inspect the current production code, especially:
- `src/audio/djAudioEngine.ts`
- `src/audio/transitionEngine.ts`
- schedule helpers under `src/audio/`
- `scripts/verification/audio-engine-browser-entry.ts`
- `scripts/verification/run-audio-engine-browser.mjs`
- `scripts/verification/run-crossover-browser.mjs`
- `docs/TECHNIQUE_ENVELOPE_ACCEPTANCE_MATRIX.md`
- `docs/CLAUDE_AUDIT_DISPOSITION.md`

Do not rely on docs without checking the implementation and existing assertions.

### A. Recommend the right capture architecture

Compare at least these options:
1. Real-time browser AudioContext + direct PCM tap/capture.
2. OfflineAudioContext rendering of the actual production engine graph.
3. A production graph factory shared by real-time and offline contexts.
4. An engine-level injectable clock/context and deterministic render adapter.

For each, evaluate whether it genuinely exercises production routing, transition scheduling, source lifecycle, and real audio output; whether it can support reproducible 44.1/48 kHz tests; whether timers, AudioContext.currentTime, AudioBufferSourceNode scheduling, key-lock and transition async preparation work; and what refactor is required.

Recommend one minimal, defensible first architecture. Be explicit about trade-offs. Avoid duplicating the graph in test code and calling it production parity.

### B. Seven initial techniques

Plan a test matrix for:
- phrase_fade
- phrase_cut
- bass_swap
- filter_blend
- long_eq_blend
- breakdown_swap
- harmonic_fade

Each must execute the real production `DjAudioEngine.executeTransition()` path and produce raw rendered PCM plus a timestamped event trace. Include both outgoing deck identities, both 44.1 and 48 kHz, unity and non-unity track trims, and at least two BPM pairings. Explain how to avoid combinatorial explosion in the first CI tranche while retaining meaningful coverage.

### C. Measurement validity

Specify defensible algorithms and thresholds for:
- pre-transition and transition programme RMS/envelope continuity;
- first audible incoming sample and expected entry time;
- low-band/bass energy transfer around bass swap;
- mid/high energy and filter response for filter/EQ techniques;
- sample peak and a clearly labelled oversampled true-peak estimate;
- adjacent-sample discontinuity/click metric, including how to avoid false positives on normal waveform slopes;
- FX tail persistence/decay and no stuck feedback;
- abort, pause, seek and deck replacement cleanup.

State which thresholds can be absolute and which must be relative to a calibrated no-transition baseline. Avoid invented universal click thresholds. Include deterministic fixtures with known band-limited tones, stereo decorrelation and broadband/transient content.

### D. Timing and test determinism

Review use of AudioContext time, browser timers, requestAnimationFrame, source start/stop scheduling, analyser window length, warm-up and capture windows. Identify where a wall-clock sleep can produce false passes/failures. Recommend sample-aligned event markers and a reproducible capture format.

### E. Existing test pitfalls

Identify existing assertions that:
- only check that an AudioParam write occurred rather than its rendered result;
- reconstruct or approximate the production graph instead of using it;
- measure only a shared bus and cannot attribute output to one deck;
- may pass with silence or stale output;
- use an analyser window that smears timing;
- use a 4× CPU-emulated result as though it were device evidence.

Give exact file and line references.

## Required report format

1. **Verdict:** whether the current architecture can support valid rendered-PCM acceptance without a major rewrite.
2. **Recommended capture architecture:** one preferred approach and a small staged implementation.
3. **Seven-technique matrix:** fixtures, event points, metrics, directions, sample rates, trims and BPM cases.
4. **Metric definitions:** equations/pseudocode and calibrated threshold strategy.
5. **Risks and false-pass modes:** ranked P0–P3.
6. **Minimal engineering sequence:** no more than five steps, each with an acceptance condition.
7. **Detection gate:** explicit statement whether Stage 1 remains the priority.

For every finding cite exact source path and line range. Distinguish confirmed code defects from design risks and missing evidence. Be adversarial: challenge the previous test design and ChatGPT's claims, not merely validate them. Do not modify the repository.