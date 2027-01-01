# Audio engine audit, part 1: confirmed faults

1 January 2027. Auditor: Claude.

## What was audited

| Name used here | Branch | Commit |
|---|---|---|
| **ChatGPT engine** | `chatgpt/audio-engine-stage-1-20270101` | `bda1e2c` (17:40) |
| **Repair branch** (a second, separate line of ChatGPT work) | `repair/audio-engine-stage-1` | `30385b5` (17:58) |
| **Live app** | `main` | `3b2a317` |

- You quoted commit `c9c1732`. It is on the ChatGPT branch but is no longer the newest.
- **There are two lines of ChatGPT work, and they have gone different ways.** The repair branch has newer commits than the branch you named, and does **not** have faults 1 and 2 below.
- No ChatGPT file was changed. Experiments ran on separate copies.

**How to read the numbers:** dB (decibels) measures loudness change. 0 means no change. About -10 dB sounds half as loud. -20 dB or lower is very faint.

## Summary

| # | Fault | Severity | ChatGPT engine | Repair branch | Live app |
|---|---|---|---|---|---|
| 1 | Old song drops in volume before the mix starts | Critical | Yes | No | No |
| 2 | App thinks it is paused after some mixes; automatic mixing stops | High | Yes | No | No |
| 3 | An unreadable next song is retried endlessly and never skipped | High | Yes | Yes | Yes |
| 4 | Pause while the first song loads leaves "loading" stuck | Medium | Yes | Yes | Yes |
| 5 | Screen-awake lock is not taken again after leaving the app | Medium | Yes | Yes | Yes |
| 6 | An error while setting up a mix leaves the player stuck "mixing" | Medium | Yes | Not tested this way | Not tested today |

Line numbers are in `src/audio/djAudioEngine.ts` at `bda1e2c`.

## 1. Old song drops in volume before the mix starts (Critical)

- **Where:** `sweep`, lines 2298 to 2313 (the fade lines are 2310 to 2312); `tightenLoop`, lines 2375 to 2376.
- **Measured** (real time, mix requested 3 seconds ahead, new song silent, so only the old song is heard):

| Mix type | Just before the mix, ChatGPT engine | Same moment, live app |
|---|---|---|
| Loop build | -21 dB | 0 |
| Filter blend | -13 dB | 0 |
| Fake-out drop | -7 dB | 0 |
| Loop tighten | -4 dB, then -29 dB half way through | 0, 0 |
| Space drop, vinyl brake | about -9 dB from 2 seconds before | 0 |
| Bass swap, echo out | 0 | 0 |

- **Likely cause (from reading the code, not yet proved by trying a fix):** a fade is told where to end but not where to begin. The browser then starts it from the previous instruction, which was when the mix was *requested*. A fade meant to last a few thousandths of a second is stretched over several seconds.
- **What you would hear:** the song sags or hollows out, then comes back.
- **Confirm it:** play one steady tone, ask for a loop build 3 seconds ahead, record the level.
- **Fix:** set the starting value at the fade's start time (`setValueAtTime(currentValue, startTime)`) before every such fade. Check every other place that fades this way.
- **Why ChatGPT's 92 tests pass:** several of them only check that these lines of code *exist* (for example test file lines 75 and 597). They do not listen to the result.

## 2. App thinks it is paused after some mixes (High)

- **Where:** `startDeckPlayback`, lines 997 to 1012 (sets "not playing" when the song file ends); `finishTransition`, lines 2800 to 2886 (never sets it back).
- **Reproduced:** old song has 8 seconds left at the mix point and the mix lasts 9 seconds. After the mix the new song is audible, but `isPlaying` is `false`. With 14 seconds left, it is correct.
- **What you would see:** the Play button shows although music is playing. No further automatic mix happens. Pressing Play restarts the new song's player.
- **Not measured:** how often real playlists place a mix this close to a song's end.
- **Fix:** the old song ending during a mix must not change "playing"; or set "playing" again when the mix finishes.

## 3. An unreadable next song is retried endlessly (High)

- **Where:** `checkAutoTransition`, lines 1979 to 1990. The "Skipped" message at lines 2042 to 2046 is never reached in automatic play.
- **Reproduced:** 100 to 151 load attempts in about 9 seconds, no message. The current song reaches its end and nothing follows.
- **What you would experience:** the music stops in the middle of a set.
- **Fix:** remember a song that failed, tell the user, and choose another.

## 4. "Loading" stays on screen (Medium)

- **Where:** `playTrack`, lines 1134 to 1142; `pause`, lines 1181 to 1199.
- **Reproduced:** press pause while the first song is loading. `initializing` stays `true`.
- **Fix:** `pause` (and anything else that cancels) must clear the loading state.

## 5. Screen-awake lock is lost after leaving the app (Medium)

- **Where:** `startLoopTicker`, lines 1032 to 1046; `requestWakeLock`, lines 1059 to 1078. Nothing in `src` watches for the app becoming visible again.
- **Reproduced with a stand-in for the phone:** after hiding and showing the page, the lock was requested only once in total.
- **What you would experience:** after switching apps once, the screen can switch off during the set.
- **Fix:** when the app becomes visible and music is playing, request the lock again.

## 6. Stuck "mixing" after a set-up error (Medium)

- **Where:** `executeTransition`, from line 2083. The player is marked "mixing" before the rest of the set-up, with no protection if a later step fails.
- **Reproduced:** with one forced error, the player stayed "mixing".
- **Also seen:** on a browser without `cancelAndHoldAtTime` (a sound-scheduling command that I understand Firefox lacks), the same thing happens. Android Chrome and iPhone Safari have it.
- **Fix:** catch the error, restore the old song, clear "mixing".

## Still to come

- **Part 2:** how good each set of tests is (ChatGPT's and mine), and both engines run through them.
- **Part 3:** suspected but unproven problems, and the five highest-risk areas.

## What you need to do

1. Nothing is required to continue.
2. Tell me which ChatGPT branch is the real one: `chatgpt/audio-engine-stage-1-20270101` or `repair/audio-engine-stage-1`.
3. You can pass this file to ChatGPT now. Faults 1 and 2 are the ones to fix first.
