# DJ-Mix batch 001 (Claude): no more clicks on Pause, seek, Resume and cancel

## 1. Batch number and date
Claude batch 001, 2 January 2027 (Singapore time). ChatGPT has its own batches 001 and 002 on another branch; they are about manual reverb and are not this one.

## 2. Scope and objectives
Stage 1 (audio engine). Remove the hard cut you can hear as a click when the sound is stopped or moved, and stop old echoes following you after a seek or a cancelled mix.

## 3. Files and code inspected
- `src/audio/djAudioEngine.ts`: `initGraph`, `createDeckState`, `startDeckPlayback`, `stopDeckSource`, `pause`, `togglePlay`, `restartActive`, `playTrack`, `abortTransition`, `executeTransition`, scrub, live effect pads, `dispose`.
- `scripts/check-crossover-response.mjs`, `scripts/verification/audio-engine-browser-entry.ts`, `src/audio/djAudioEngineLifecycle.test.ts`, `.github/workflows/ci.yml`.
- Starting point: commit `6527dda` (branch `fix/f1-f2-transition-cancel-effects`, pull request #6).

## 4. Problems
| Name | Problem | Severity |
|---|---|---|
| F3 | Pause, seek, Resume and cancel cut the sound in one instant | Medium |
| F4b | After a seek during echo out, the old echo plays over the restarted song (level 0.179 against a normal 0.125) | Medium |

Before starting, I re-tested my two earlier High faults on `6527dda`. **F1** (deleting the next song left silence) and **F2** (effects kept playing after Pause) are **fixed** by ChatGPT's change.

## 5. Root cause
- `stopDeckSource` calls `source.stop()` with no fade, and `startDeckPlayback` starts a song part-way through its waveform with no fade-in.
- A seek or cancel stopped the sources but left the shared echo loop feeding itself.

## 6. Research and references
No new outside research in this batch. A short fade around a stop is ordinary practice; ChatGPT's study (`docs/DJ_AUDIO_ENGINE_REFERENCE_STUDY.md`, pull request #7) covers other engines. The look-ahead design below is my own.

## 7. Implementation changes
- The shared output now passes through an 8 ms delay (384 samples) and then a gate (a volume control). Sources still stop at once. The gate fades to zero (5 ms) before that stop comes out of the delay, then fades back in when the new sound arrives. This was chosen so that the existing checks, which require sources to be released immediately, stay unchanged.
- Cost: everything, including the recording, is heard 8 ms later.
- Seek or cancel during a mix also empties the shared echo and reconnects it after one echo time.
- Pause still lets echo and reverb ring out. The existing browser test requires this ("post-filter Echo tail survives dry-gain mute, pause and crossfader movement").
- Two source-text assertions in `check-crossover-response.mjs` were updated to describe the new wiring. They still require the echo to return through the master path and the same order of headroom, compressor, peak guard and output. No threshold changed.
- New test `scripts/verification/run-transport-declick-browser.mjs`, added to CI.

### Two mistakes of mine in this batch, and the earlier report
- My first version also silenced the echo tail on Pause. The existing browser test failed at 44.1 and 48 kHz and was right. I changed my code, not the test.
- My first version of the new test used the same title for both songs, so the app refused to mix and three "passes" tested nothing. The test now fails if the mix does not start.
- **Correction to my audit part 2:** finding F4 called the echo after Pause a fault. It is intended behaviour and is tested. It is withdrawn; F4b above is the real part.
- **Correction to my audit part 2:** F1 listed echo out, drop swap and vinyl brake as ending in silence. The app never makes the pitch-corrected copy for those three, so that state could not happen. The claim holds for Phrase Fade, bass swap, filter blend and harmonic fade. This was a real mistake.

## 8. Tests performed
All on a desktop Linux computer and on GitHub's test computers. Rendered sound with a steady 1 kHz test tone. **Not tested on a phone. Not judged by ear.**

## 9. Exact commands
```
npm run lint
npm test
BASE_URL=/DJ-Mix/ npm run build
export PLAYWRIGHT_MODULE_PATH=/opt/npm-tools/node_modules/playwright/index.mjs
node scripts/verification/run-transport-declick-browser.mjs
node scripts/verification/run-crossover-browser.mjs
DJ_ENGINE_SAMPLE_RATE=44100 DJ_ENGINE_TEST_PORT=4644 node scripts/verification/run-audio-engine-browser.mjs
DJ_ENGINE_SAMPLE_RATE=48000 DJ_ENGINE_TEST_PORT=4648 node scripts/verification/run-audio-engine-browser.mjs
DJ_ENGINE_MOBILE_PROFILE=1 DJ_ENGINE_CPU_THROTTLE_RATE=4 DJ_ENGINE_TEST_PORT=4680 node scripts/verification/run-audio-engine-browser.mjs
```

## 10. Actual results
"Edge" is the size of the sharpest jump compared with the same tone playing steadily. About 1 means no click.

| Case | 44.1 kHz before | after | 48 kHz before | after |
|---|---|---|---|---|
| Pause | 57.1 | 1.0 | 22.1 | 1.0 |
| Seek | 54.8 | 1.0 | 1.0 | 1.0 |
| Resume | 51.2 | 1.2 | 5.3 | 1.0 |
| Pause during Phrase Fade | 32.0 | 1.1 | 25.4 | 1.1 |
| Seek during Phrase Fade | 4.9 | 1.1 | 3.7 | 1.1 |
| Cancel during bass swap | 22.9 | 1.4 | 55.0 | 1.8 |
| Seek during echo out | 41.1 | 1.2 | 21.4 | 1.0 |
| Pause during echo out | 15.9 | 1.2 | 15.8 | 0.5 |

- The "before" size varies with where in the wave the cut lands, which is why one 48 kHz seek already read 1.0.
- Seek during echo out, level half a second later: 0.194 / 0.169 before, 0.125 after (normal 0.125).
- New test: 16 of 16 pass after; 15 of 16 fail before.
- Typecheck, unit tests, build, crossover render, engine lifecycle at 44.1 kHz, 48 kHz and 4x slowed CPU: pass locally.
- GitHub run [53248328293](https://github.com/fakeguru69/DJ-Mix/actions/runs/53248328293) on `9952492`: **success**, every step.
- One extra reading of "edge 20" for seek during dub brake is not a click: the tone was slowed by the brake beforehand, so returning to normal pitch reads as a larger figure. Its size stays level after the jump.
- The preview deployment on Vercel failed with "Deployment rate limited — retry in 24 hours". This is a limit on the account, not a code fault.

## 11. Commit and branch
[`9952492`](https://github.com/fakeguru69/DJ-Mix/commit/9952492627ed9bfda1c843f22a46e6aff0c62fe5) on [`claude/stage1-declick`](https://github.com/fakeguru69/DJ-Mix/tree/claude/stage1-declick). Not merged. `main` is unchanged.

Merge check: it combines cleanly with pull request #6 as it stands (`a5c16fc`). With pull request #8 (`d2baa4e`) only `.github/workflows/ci.yml` conflicts; the engine file merges automatically. A clean text merge does not prove the combined code works.

## 12. Outstanding defects
1. Echo freeze button leaves echo repeats high until the next mix, Pause or seek (seen in code, not measured).
2. Changing echo timing during echo out changes the running tail (code only).
3. The live filter switches type in one instant (code only).
4. Fake-out button drops the volume in one instant; the record-platter scrub stops its previous sound in one instant (code only).
5. Nothing fails if a Phrase Fade has the wrong volume shape.
6. Cause of the gaps in live recording is not proven.
7. No test on a real phone.
8. True peak (peaks between samples) is not measured.

## 13. Next actions
Batch 002: measure items 1 to 4 with the new test, fix the ones that fail. Batch 003: add pass/fail checks for the Phrase Fade volume shape.
