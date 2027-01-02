# DJ-Mix investigation, batches 1A to 2A

**New in this version: batch 2A (research), at the end.**

## Batch 1A: where things stand

2 January 2027, 22:38 Singapore time. Nothing in the app or its tests was changed for this batch.

Words used: **run** = one round of GitHub's automatic tests. **Pull request** = a proposed change not yet merged. **Capture** = recording the app's sound inside the test browser. **Gap** = the browser's audio clock jumps forward during a capture.

### In short
1. Nothing is merged. `main` (the live app) is still at `3b2a317`. All 22 pull requests are open.
2. The newest fully passing run is pull request #21 (`84928c0`).
3. Many failures come from the tests themselves or from the capture, not clearly from the app. Batch 1B will sort them one by one.
4. One real behaviour of the app was unexplained until now: the last stage adds about 1.5 dB of loudness.

### The five pull requests you named
All are drafts, stacked on one another, and change test code only.

| # | What it is for | Commit | Latest run |
|---|---|---|---|
| 18 | Check that echo stays silent when switched off | `f455392` | [Failed](https://github.com/fakeguru69/DJ-Mix/actions/runs/53304233260): gaps in capture (44.1 kHz, slowed processor, and the recorder comparison step) |
| 19 | Echo out test that follows the play position | `ed3301c` | [Passed](https://github.com/fakeguru69/DJ-Mix/actions/runs/53278289027), but on an older base than #18 now has |
| 20 | Look for clicks when a loop starts and ends | `4551f0a` | [Failed](https://github.com/fakeguru69/DJ-Mix/actions/runs/53298854628): gap in capture at 48 kHz, and the recorder comparison step |
| 21 | Reject captures where the clock goes backwards; remove one extra recorder | `84928c0` | [Passed](https://github.com/fakeguru69/DJ-Mix/actions/runs/53308001303). The commit just before it (`e1e849c`) failed |
| 22 | Play a mix with **no** recorder attached at all | `29961e8` | [Still running](https://github.com/fakeguru69/DJ-Mix/actions/runs/53309017072). Its no-recorder step has passed; the figures cannot be read until the run ends |

A passing run on #21 does not show the gaps are gone. Gaps come and go from run to run.

### Test results, last 100 runs (as listed at 22:17)
| Result | Count |
|---|---|
| Passed | 11 |
| Failed | 26 |
| Cancelled (replaced by a newer commit) | 59 |
| Not finished | 4 |

### The loudness finding
- The app ends its sound path with the browser's built-in compressor (a tool that holds down loud peaks), after lowering the level to 0.75.
- The browser's compressor also raises everything automatically ("make-up gain").
- My measurement (Chromium 159, 44.1 and 48 kHz, 1 kHz tone): the 0.75 step alone should give -2.50 dB. The two together give **-1.04 dB**. So about **+1.46 dB** is added.
- Chromium's [source code](https://chromium.googlesource.com/chromium/blink/+/master/Source/platform/audio/DynamicsCompressorKernel.cpp) computes this make-up gain. The copy I read is an old one, but its result matches the measurement.
- An equalizer test expected -2.50 dB, measured -1.04 dB and failed. It was then changed to measure **before** this stage, so the extra gain is no longer checked anywhere I found.
- What it means: there is less headroom (safety margin before distortion) than the code suggests. I have not shown that you can hear distortion.

### Separate from those pull requests: my own branch
- `claude/stage1-declick` removes clicks on Pause, seek, Resume and cancel. [Passed](https://github.com/fakeguru69/DJ-Mix/actions/runs/53248328293). Not merged, and not part of the stack above.
- I also measured sharp edges in manual controls (loop, fake-out, slip roll, stab, chopper, record scrub, filter). These are early test-tone readings, not fixed or checked by ear. Some, such as the chopper, are meant to sound sharp.

### Still not known
1. The cause of the gaps.
2. Whether a gap is audible on a real phone or speaker.
3. Which check failed in the #21 run on `e1e849c`: the message reports 0 missing samples and does not say what else was wrong.

---

## Batch 1B: why the runs failed

I sorted all 28 failed runs among the last 100 by what actually failed in their logs.

### Main answers
1. **The app code was identical in all 28 failed runs** (apart from unit test files), and in the run that passes fully. None of these failures shows a fault in the app that the same code did not later pass.
2. **Two things cause most failures:** mistakes in the tests, and gaps in captures.
3. **Most gaps happen at the instant the test attaches its recorder.** This is the most important finding so far.
4. **One test requires 10 clean recordings out of 10**, so it fails now and then by chance.

### The 28 failed runs
| Cause in the run | Runs |
|---|---|
| Test mistake only | 11 |
| Capture gap only | 10 |
| Both | 5 |
| Cannot tell from the message | 2 |

One run can fail in several ways:

| What failed | Runs | Fault of |
|---|---|---|
| Gap in a capture | 15 | Capture (see below) |
| Test expected a playing song that was not there after resume | 7 | Test |
| Test measured silence (it was not listening to the sound it meant to) | 5 | Test |
| Test expected -2.50 dB, the app gives -1.04 dB | 4 | Test expectation; the extra gain is real (batch 1A) |
| Recorder too small, or timed out | 3 | Test |
| Message does not say which check failed | 2 | Unknown |
| Test code did not compile | 1 | Test |

Rows marked "Test" were judged from the failing message and from the fact that later changes to the tests alone cleared them. I did not re-run each one.

### Where the gaps come from
One test records the same mix many times in three ways. Added up over 40 runs:

| Way of recording | Trials | Clean | With a gap |
|---|---|---|---|
| Attach the recorder and record at once | 200 | 34 (17%) | 166 |
| Wait 3 seconds, then attach and record | 200 | 53 (27%) | 147 |
| Attach, wait for it to settle (about 1 second), then record | 400 | 394 (98.5%) | 6 |

- In the first two ways, **312 of 313 gaps start within a quarter second of attaching the recorder** (typically at the same instant).
- Waiting **before** attaching does not help. Waiting **after** attaching does. So attaching the recorder sets off the gap.
- The 6 gaps in the third way came 1 to 12 seconds later. Attaching does not explain them.
- Typical gap: 384 or 512 samples, which is about 9 to 12 thousandths of a second.

**Likely mechanism (not yet proven):** Chrome moves sound processing to a different internal thread the first time a recorder of this kind is loaded. The app itself loads none into its live sound path, so this gap would not happen to a listener. Batch 4 can test it: load the recorder's code when the sound system starts, attach later, and see whether the gap goes.

### The all-or-nothing rule
The recording step fails unless all 10 settled trials are clean. At 98.5% per trial, about 1 run in 7 would fail by chance. Seen: 6 gaps over 40 runs.

### What this does not show
- That the app plays without breaks on a phone or speaker.
- What causes the gaps that are not at attach time.
- That no fault exists in parts of the app the tests do not check.

---

## Batch 1C: how the engine is built and what is proven

Based on pull request #22 (`29961e8`), the newest stacked version. The live app (`main`) is older and does not include this stack.

### Sound path
Each of the two decks:
1. Song → low equalizer → splits into a bass branch and an upper branch.
2. Upper branch: mid and high equalizers. The two branches rejoin at the deck filter.
3. Sweep filters → fade volume → crossfader → chopper.
4. Echo and reverb are tapped just after the deck filter, before the fade volume.

Shared by both decks: live filter → level 0.75 → compressor → peak guard → master volume → speaker. Echo and reverb return into the live filter.

### What runs where
| Where | What |
|---|---|
| Browser's own sound processing | All playback, equalizers, filters, echo, reverb, limiting |
| App code inside the sound thread (AudioWorklet) | **None in live playback.** Only the test recorder, and the pitch correction, which works offline ahead of a mix |
| Main thread | A 60 ms timer that decides when to mix; scheduling of fades on the audio clock; decoding; cutting loop and scratch slices |
| Background workers | Song analysis and voice detection |

So "gaps in the app's own real-time code" cannot happen: there is no such code in live playback. A phone can still break up if the browser cannot keep up with the built-in processing.

Memory: at most 3 decoded songs are kept, plus any still on a deck. Pitch correction makes a further copy of the next song.

### Key files
- [Audio engine](https://github.com/fakeguru69/DJ-Mix/blob/29961e8/src/audio/djAudioEngine.ts) (3,257 lines)
- [Mix planning](https://github.com/fakeguru69/DJ-Mix/blob/29961e8/src/audio/transitionEngine.ts)
- [Pitch correction](https://github.com/fakeguru69/DJ-Mix/blob/29961e8/src/audio/keyLock.ts)
- [Test recorder](https://github.com/fakeguru69/DJ-Mix/blob/29961e8/scripts/verification/dj-pcm-capture-worklet.js)
- [Engine browser test](https://github.com/fakeguru69/DJ-Mix/blob/29961e8/scripts/verification/audio-engine-browser-entry.ts)
- [Mix recording test](https://github.com/fakeguru69/DJ-Mix/blob/29961e8/scripts/verification/production-transition-pcm-browser-entry.ts)
- [Test settings on GitHub](https://github.com/fakeguru69/DJ-Mix/blob/29961e8/.github/workflows/ci.yml)

### Proven on GitHub's test computer (passing run on `84928c0`)
Rendered or recorded sound, mostly steady test tones, at 44.1 and 48 kHz:
- Crossfader follows its intended curve on deck B.
- Each deck equalizer band boosts and cuts by the expected amount.
- Echo and reverb tails continue after the deck is cut.
- Echo out: repeats are present, and silent when echo is switched off.
- The engine releases what it creates when shut down.
- 34 unit tests pass.

### Not proven
| Area | State |
|---|---|
| Volume shape of most mix types | Only that changes are scheduled |
| Clicks at loop start, wrap and release | Measured for information; no pass limit |
| Several effects at once during a mix | No pass/fail test found |
| Both decks in both directions | Partly |
| Distortion with two loud songs and effects | Peaks between samples not checked against a limit |
| Tempo and pitch change sound quality | Not tested by rendered sound |
| Phone call or other interruption | The engine has no handler for it |
| Long session, screen off, real phone | Not tested |
| Unbroken sound at the speaker | Not tested; needs a cable loopback recording |

### Outstanding problems, in order
1. Test recorder causes its own gap when attached (verification).
2. All-or-nothing rule fails runs by chance (verification).
3. 6 later gaps with no known cause (unknown).
4. Extra 1.46 dB from the compressor, no longer checked (app).
5. Manual controls make sharp edges (app; early readings).
6. Some failure messages do not say what failed, and one passing check is worded "integrity failed" (verification).
7. No phone or speaker evidence (unknown).

---

## Batch 2A: why attaching the recorder causes a gap

### What the documents say
- Google's [guide to profiling Web Audio](https://web.dev/articles/profiling-web-audio-apps-in-chrome) says sound is normally processed on a thread with **real-time priority** (the system serves it first).
- It says that once an AudioWorklet (app code running inside the sound system, such as our test recorder) is switched on, **all** sound processing moves to the AudioWorklet thread, which does **not** have real-time priority.
- Google's [AudioWorklet design guide](https://developer.chrome.com/blog/audio-worklet-design-pattern) warns that JavaScript's memory clean-up in that code can cause breaks, and suggests producing as little of it as possible.

### What this means for us
1. The app's live playback loads no AudioWorklet, so it runs in the real-time mode.
2. Every test that attaches a recorder **changes the mode of the thing it is measuring**, for the whole recording, not only at the start.
3. That fits what batch 1B found: a gap at the instant of attaching. It would also explain later random gaps, since the thread can be interrupted more easily. Both links are my inference; the documents do not mention our tests.

### What to learn
- A recording made this way can show **what** the sound is (volumes, echo, tone) when it happens to be gap-free.
- It cannot show **whether the app without a recorder plays unbroken**. Even a perfect recording is from the other mode, and a gap in it is not proof the app would gap.
- For sound shape, render offline (computed, not played). There is no deadline, so there are no gaps.
- Keep the live app free of AudioWorklets unless there is a strong reason.

### A quick test that would confirm it (batch 4)
Load the recorder's code when the sound system is created, wait, then attach. If the gap at attach disappears, the switch of thread is the cause. If it stays, attaching the node itself is the cause.

## Next
Batch 2B: how Mixxx, the established open-source DJ program, handles its sound callback, and what carries over to a browser.
