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

## Stage 1A: production crossover browser harness

The production deck now calls `createBassCrossover()` from
`src/audio/crossover.ts`. The browser harness imports that same function; it
does not contain a second implementation of the filter.

Run it locally:

1. Start the Vite server with `npm run dev`.
2. Open `http://localhost:3000/scripts/verification/crossover-browser.html`.
3. Read the rendered RMS response table and the anti-phase diagnostic.
4. Record browser/version and results when reporting verification.

The CI workflow installs a pinned Playwright runner and Chromium, starts Vite,
opens this page headlessly, waits for the render report, and fails the job if
any in-phase tone exceeds the +/-1 dB tolerance or the page throws an error.
The local equivalent is `node scripts/verification/run-crossover-browser.mjs`
after installing Playwright and Chromium.

The harness uses `OfflineAudioContext` to render in-phase stereo sine tones at
40, 75, 120, 150, 180, 300, 1,000 and 8,000 Hz. It reports the summed crossover
level relative to unity and flags deviations greater than 1 dB. It also reports
the attenuation of a 60 Hz anti-phase stereo signal after the production mono
bass fold. That anti-phase measurement is diagnostic rather than a pass
condition: mono summing can cancel out-of-phase low-frequency content.

**Execution status:** the browser harness is now wired into GitHub Actions.
The automated render is considered verified only when the corresponding CI
job completes successfully. The Node unit tests still separately exercise
only the PCM metric helpers.

## Remaining required test layers

1. Automate the browser OfflineAudioContext harness in CI and capture artifacts.
2. Add explicit stereo polarity/correlation tests and decide whether mono bass
   folding is an acceptable product trade-off or should be replaced.
3. Render loop-boundary, echo-tail, slip-roll and transition automation tests.
4. Implement BS.1770 K-weighted loudness and oversampled true-peak measurement,
   validated against known reference vectors.
5. Run deterministic fixture-based Mix Lab regressions with per-transition
   loudness, peak, spectral and stereo metrics.

Do not use the sample peak/RMS helpers as substitutes for LUFS or true peak.
