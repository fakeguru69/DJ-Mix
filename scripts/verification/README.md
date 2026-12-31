# DJ-Mix verification harness

## Stage 0 scope

This stage adds repeatable CI checks and dependency-free PCM measurement primitives.
It is a foundation, not a claim that the current Web Audio graph has been validated.

## Commands

- `npm test` — deterministic Node.js unit tests for PCM peak, RMS, dBFS, stereo
  correlation and windowed RMS helpers.
- `npm run lint` — TypeScript type-check.
- `npm run build` — production Vite build.

## Measurement semantics

- Inputs are normalized PCM samples (normally in [-1, 1]).
- Peak and RMS are sample-domain measurements.
- `peakDbfs` is sample peak, **not** oversampled true peak (dBTP).
- RMS is **not** BS.1770 integrated/short-term/momentary LUFS.
- Correlation returns null when either channel has zero variance.

## Next required test layers

1. Browser-run OfflineAudioContext tests against production-exported audio graph
   construction functions, not a separately reimplemented filter.
2. Frequency-response and phase-sum tests at the actual crossover frequencies.
3. Stereo polarity/correlation tests through the real bass routing graph.
4. Rendered loop-boundary, echo-tail, slip-roll and transition automation tests.
5. BS.1770 K-weighted loudness and oversampled true-peak measurement, validated
   against known reference vectors.
6. Deterministic fixture-based Mix Lab regression with per-transition metrics.

Do not use the sample peak/RMS helpers as substitutes for LUFS or true peak.
