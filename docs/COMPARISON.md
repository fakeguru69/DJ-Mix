# DJ Player audio engine: Claude and ChatGPT compared

As of 1 January 2027, about 13:15 Singapore time. **This is an interim report, not a verdict.** ChatGPT is still changing its work.

## 1. Short answer

- On the tests run so far, **Claude's engine did better**.
- Those tests were **written by Claude**, mostly around faults Claude found in its own work. That favours Claude.
- ChatGPT's tests pass on ChatGPT's work and **cannot start** on Claude's.
- **Nothing has been judged by ear or on a phone.**

## 2. Versions

| Name | Branch | Version used |
|---|---|---|
| Claude | `console-tools` | `d658d2e` (engine unchanged in later saves) |
| ChatGPT | `repair/audio-engine-stage-1` | `df2a081` or `520a7e9`, as marked |
| Live app | `main` | `3b2a317` |

ChatGPT has other branches. This report covers its newest one only, except where stated.

## 3. What was run

| Test | On Claude | On ChatGPT |
|---|---|---|
| Controls (Claude's) | Run | Run, `df2a081` |
| Awkward moments (Claude's) | Run | Run, `520a7e9` |
| 19 song changes (Claude's) | Run | **Not run** |
| ChatGPT's two tests | Tried: cannot start | Run, `520a7e9`: both passed |

ChatGPT's tests stop because they look for a file (`loopRollSchedule.js`) that only ChatGPT's branch has. That is no result either way.

## 4. Controls

Levels are in dB, a measure of loudness. 0 means unchanged; about -10 sounds half as loud.

| Check | Claude | ChatGPT | Better |
|---|---|---|---|
| Untouched sound stays unchanged | 0 | 0 | Equal |
| Bass control off, at 50 Hz | -35 | -35 | Equal |
| Mid control off, at 300 Hz | -10 | -5 | Claude |
| Mid control off, at 1,000 Hz | -26 | -26 | Equal |
| Mid control off, at 2,000 Hz | -16 | -10 | Claude |
| High control off, at 8,000 Hz | -22 | -22 | Equal |
| Echo, fourth beat, 1,000 Hz tone | -14 | -14 | Equal |
| Echo, third beat, 200 Hz tone | -26 | -33 | Claude keeps more body |
| Reverb, first three beats | -9, -14, -16 | -22, -33, -40 | Claude (louder) |
| Manual brake: position the app believes, true position (seconds) | 9.30, 9.30 | 10.00, 9.29 | Claude |
| Manual loop starts on a beat | Yes (3.00 s) | No (3.30 s) | Claude |
| Peak with two loud songs (1.0 distorts) | 0.982 | 0.859 | **ChatGPT** (more safety margin) |
| Key lock on a 440 Hz tone | 441 Hz | 441 Hz | Equal |
| Pass count | 10 of 10 | 7 of 10 | |

The pass marks are Claude's choice. How loud a reverb should be is partly taste.

## 5. Awkward moments

Each case asks: can the player still mix afterwards?

| Case | Claude | ChatGPT | Live app |
|---|---|---|---|
| A normal mix | Pass | Pass | Pass |
| Pause during a mix | Pass | Pass | Pass |
| Seek during a mix | Pass | Pass | Pass |
| Pause while the next song loads | Pass | **Fail** | Pass |
| "Mix now" while paused | Pass | Fail | Fail |
| Pause while the first song loads | Pass | Fail | Fail |
| "Mix now" pressed twice | Pass | Pass | Pass |
| Loop button during a mix | Pass | Fail | Fail |
| Phone call during a mix (imitated) | Pass | Fail | Fail |
| Audio suspended by the phone | Pass | Pass | Pass |
| Next song file cannot be read | Pass | Fail (may be unfair) | Fail |
| Error while setting up a mix | Pass | Fail | Fail |
| Pass count | 12 of 12 | 5 of 12 | 6 of 12 |

Cautions:
- The bad-file case uses a hook that only Claude's engine has, so ChatGPT's result there may be unfair.
- "Pause while the next song loads" failing on ChatGPT's work was seen in one run. It has not been repeated.
- "Mix now" while paused is hard to reach from the screen, because the app starts playing first.

## 6. Song changes

19 changes between synthetic (computer-made) songs. Key lock is left out of this test.

| | Claude | Live app |
|---|---|---|
| Changes passing every check | 7 | 5 |
| Clashing notes | 10 | 13 |
| Sudden loudness jump | 2 | 1 (**live is better**) |
| Starts on a singer | 2 | 2 |
| Speed change over one semitone | 4 | 4 |

ChatGPT's own notes report 9 of 19 for an older branch with a different test setup. It **cannot be compared** with the 7 above. 7 of 19 is still poor.

## 7. Differences found by reading the code

Read at ChatGPT version `65c16ac`, which is older than the versions tested above. Not run.

Claude ahead:
- The next song is no longer turned down by about 10 dB during a bass swap.
- The crossfader respects the loudness matching.
- Scratch, backspin and brake moves are shorter and placed at the end of the mix.
- Slip roll replaces the song instead of playing on top of it.
- Move descriptions match what each move does, and song planning has small changes.

ChatGPT ahead:
- Automatic mixes wait without a time limit for key lock. Claude waits at most 2.5 seconds.
- Loop roll has smoother joins.
- A final safety stage against distortion.
- Choice of echo timing, echo strength and slip-roll starting speed.

Design choice, not yet judged: ChatGPT keeps bass in stereo. Claude and the live app merge it to mono.

## 8. The two testers

| | Claude's | ChatGPT's |
|---|---|---|
| Drives the real player | Yes | Mostly a copy of the sound wiring, plus searches of the code |
| Pause, calls, bad files | Yes | Not seen in the runs done here |
| Overall loudness, peaks between samples, clicks | No | Yes |
| Runs on GitHub and passes | Yes | Yes, on its earlier branches; not checked for `df2a081` |

Neither is better overall. They should be combined.

## 9. Not yet known

- How either one sounds.
- Behaviour with the screen off, over a 60 minute set, and memory use on the phone.
- Results with real songs: all tests use tones or synthetic music.
- ChatGPT's result on the 19 song changes.

## 10. To finish the comparison

1. ChatGPT says its stage 1 is finished, and both sides stop changing.
2. Add loudness, peak and click measurements to the shared tests.
3. Run every shared test on one fixed version of each.
4. Listen on the phone, then choose what goes into the app.
