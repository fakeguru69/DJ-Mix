# DJ-Mix audio verification harness

## Purpose

This directory contains repeatable source-level and rendered-audio regression checks. Passing these checks does not establish that the entire DJ engine is acoustically correct on commercial music or mobile devices.

## Commands

- `npm test` — Node.js tests for PCM measurement helpers (run through the project's installed test tooling).
- `npm run lint` — TypeScript type-check.
- `npm run build` — production Vite build.
- `node scripts/verification/run-crossover-browser.mjs` — headless Chromium OfflineAudioContext suite (requires Playwright and Chromium to be installed).

## Browser regression coverage

The browser page is `scripts/verification/crossover.html`. It imports the same production modules used by the engine:

- `src/audio/crossover.ts` — stereo Linkwitz-Riley 4th-order crossover graph.
- `src/audio/transitionFilter.ts` — future-start high-pass/low-pass sweep scheduling and reset.
- `src/audio/loopHandoff.ts` — scheduled loop-source handoff and source-gain crossfade.
- `src/audio/keyLockCache.ts` — key-lock cache identity matcher.

The current browser suite has **80 assertions** covering:
1. Future-start filter scheduling and pre-start output stability.
2. High-pass and low-pass attenuation and passband gain bounds.
3. Filter reset after a scheduled sweep.
4. LR4 summed response at 12 test frequencies.
5. -6 dB low/high branch response at the crossover frequency.
6. Anti-phase stereo bass preservation and channel correlation.
7. Loop-handoff continuity and peak level for a periodic synthetic loop.
8. Key-lock cache identity, readiness and timing parameters.
9. Production manual-mixer series routing and transition hard mute.
10. Two-deck transition-gain isolation, manual-EQ independence and channel-fader isolation.
11. Production-engine manual LOW/MID/HIGH EQ and channel-volume state, including reset persistence and pre-AudioContext UI snapshots.
12. Local-file import cancellation when the engine is disposed during a pending file read.
13. Production-engine equal-power crossfader centre and left/right endpoint isolation.

The CI workflow starts Vite, loads the page in headless Chromium, waits for the render result and fails if any assertion or browser operation fails. The production build is checked separately.

## PCM metric semantics

The helpers in `dsp-metrics.mjs` measure normalized PCM sample peak, ordinary RMS, dBFS, stereo correlation and windowed RMS.

- Sample peak is **not** oversampled true peak (dBTP).
- Ordinary RMS is **not** BS.1770 integrated, short-term or momentary LUFS.
- Correlation returns `null` when either channel has zero variance.
- Silence uses a finite reporting floor.

Do not use these helpers as substitutes for LUFS or true-peak measurement. Add implementations validated against known reference vectors before using those metrics for acceptance.

The 80 assertions are browser regression checks, not proof that every user-facing tool works end-to-end. The crossfader checks inspect production AudioParam response and deck isolation; a full two-source production-engine render during crossfader motion remains outstanding. Track-reload persistence, FX-send isolation, post-save disposal races, complete tool coverage and physical-device profiling also remain open.

## Remaining verification layers

1. Real-music fixtures with partial-phase, one-sided and uncorrelated stereo bass.
2. Mono output/fold-down checks at the master and device-output stages.
3. Complete deck-graph renders for loop_bridge, loop_roll, loop_build, loop_tighten, echo, reverb, backspin and slip-roll.
4. Loudness, clipping and oversampled true-peak tests.
5. Key-lock time-stretch quality, async readiness and memory-peak tests on long tracks.
6. Physical Android/iOS browser and device profiling for latency, CPU, memory, thermal behaviour, battery and audio interruptions.

Record browser/version, sample rate, fixtures and measured outputs when reporting validation. Never describe synthetic OfflineAudioContext checks as real-track or mobile-device verification.
