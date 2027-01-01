# DJ Player audio engine audit

1 January 2027. Auditor: Claude. This one file replaces parts 1, 2 and 3.

## Bottom line

- **Fix first:** fault 1 (old song drops in volume), fault 2 (app thinks it is paused) and fault 3 (unreadable song never skipped).
- Faults 1 and 2 are only on the ChatGPT engine. Neither ChatGPT's tests nor mine caught them.
- Passing tests does not yet mean either engine is reliable. Nothing has been judged by ear or on a phone.

## What was audited

| Name used here | Branch | Commit |
|---|---|---|
| **ChatGPT engine** | `chatgpt/audio-engine-stage-1-20270101` | `bda1e2c` (17:40) |
| **Repair branch** (a second, separate line of ChatGPT work) | `repair/audio-engine-stage-1` | `30385b5` (17:58) |
| **Live app** | `main` | `3b2a317` |

- You quoted commit `c9c1732`. It is on the ChatGPT branch but is no longer the newest.
- **Claude engine** (benchmark, unchanged): `7c6cbd4`, branch `console-tools`.
- **After this audit was run,** the repair branch moved to `80a46fc` (18:30), with changes to the engine that are **not** audited.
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
| 6 | An error while setting up a mix leaves the player stuck "mixing" | Medium | Yes | Yes | Not tested today |
| 7 | Manual loop does not start on a beat | Medium | Yes | Yes | Not tested today |
| 8 | "Mix now" while paused blocks later mixes | High | No | Yes | Not tested today |
| 9 | After a manual brake, the song position is wrong | Medium | No | Yes | Not tested today |
| 10 | Loop button during a mix leaves the next song looping | Medium | No | Yes | Not tested today |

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

- **Cause (proved: on a scratch copy, adding the missing starting values brought every "just before the mix" reading back to 0):** a fade is told where to end but not where to begin. The browser then starts it from the previous instruction, which was when the mix was *requested*. A fade meant to last a few thousandths of a second is stretched over several seconds.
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

## 7. Manual loop does not start on a beat (Medium)

- **Where:** `toggleLoop`, lines 1255 to 1261.
- **Reproduced:** the loop started at 3.30 seconds; beats are every 0.5 seconds.
- **Fix:** start the loop on the beat just passed.

## 8 to 10. Repair branch only

Found by the shared tests on `30385b5`. Cause and line numbers not yet traced.

- **8 (High):** "Mix now" pressed while paused, and later mixes never start.
- **9 (Medium):** after a manual brake, the app believes 10.00 seconds, the true position is 9.32.
- **10 (Medium):** loop button pressed during a mix, and the next song is left looping.

## Suspected, not proved

| # | Suspected problem | Severity if true | How to confirm | Suggested correction |
|---|---|---|---|---|
| A | Wrong pitch after pause or seek soon after a mix. The pitch-corrected copy of the song keeps playing, but at normal speed (`keyLock.ts`; `togglePlay`, lines 1209 to 1221). | Medium | Mix at a changed speed, pause, resume, measure the pitch of a tone | Go back to the original song whenever speed returns to normal |
| B | No sound after a phone call or voice assistant. Nothing watches for the phone interrupting the audio. | Medium | Ring the phone during a set; try iPhone too | Watch the audio state and resume, or show a Resume button |
| C | Late or missed mixes with the app in the background, where phones slow the app's timers | Medium | One-hour set with the screen off | Schedule further ahead when hidden |
| D | Memory pressure: about 100 MB for each decoded 5-minute song, and several are held at once | Medium | Watch memory over a 30-song set on the phone | Release the finished song's audio after each mix |
| E | Touching the record platter as a mix starts may override the mix volume (`endScrub`, lines 1925 to 1935) | Low | Hold the platter across a mix start | Ignore platter release during a mix |
| F | Extra battery use from the peak meter, which runs while music plays | Low | About 1 millisecond per reading on my test computer; measure on the phone | Run it only around mixes |

## Tried and not found

- Stacked volume from pressing Slip Roll twice.
- Sound hanging on after pause: the echo fades within about 3 seconds.
- A mix starting while you tap another song: my experiment did not set it off, so this is still open.

## Five highest-risk areas, most important first

1. **Volume fades scheduled ahead of time.** Fault 1 lives here. Test every mix type and button from before it starts to after it ends.
2. **The playing, loading and mixing markers.** Faults 2, 4 and 6 are all a marker left wrong. Test random repeated presses and failures at every step.
3. **Life on a real phone:** interruptions, screen off, switching apps. Fault 5 and suspicions B and C. Computer tests cannot settle these.
4. **Position, speed and pitch after pause, seek, loop and brake.** Suspicion A and the manual loop fault.
5. **Long sets:** memory, battery, bad files. Fault 3 and suspicions D and F.

## The tests

The **shared tests** are my test kit with one small connecting file (`adapter.ts`), so the same checks run on any version. All three runs used the identical kit (code `ac891062`) and the same browser (Chromium 159).

### Shared tests: results (passed / failed)

| Group | Claude engine | ChatGPT engine | Repair branch |
|---|---|---|---|
| Controls and effects (11 checks) | 11 / 0 | 8 / 3 | 7 / 4 |
| Sound of whole mixes (39 checks) | 37 / 2 | 37 / 2 | 36 / 3 |
| Awkward moments, such as pause or a bad file (12 checks) | 12 / 0 | 9 / 3 | 7 / 5 |

**Do not read this as "Claude's engine is better".** See "Where my tests are biased".

- **ChatGPT engine fails:** manual loop does not start on a beat; "loading" stuck after pause; unreadable song retried endlessly; stuck "mixing" after an error; reverb is shorter and the middle control cuts less at one pitch (these last two are partly a matter of taste).
- **Repair branch also fails:** position is wrong after a manual brake; "Mix now" pressed while paused blocks later mixes; the loop button during a mix leaves the next song looping.
- **Small jolt at the start of some mixes:** found in all three, about the same size.

### ChatGPT's tests, run on both engines

| Test | On ChatGPT engine | On Claude engine |
|---|---|---|
| Browser test | Passes | Fails at an early check, so the rest never runs |
| 92 code checks | All pass | 24 pass, 68 fail |

- **The browser failure on mine is a real weakness.** My mix report merges left and right into one before measuring loudness. Sound that is opposite on the two sides cancels out and reads as silence. It affects the report only, not what you hear. The live app very likely does the same (not tested).
- **The 68 failures tell us little.** Most of these checks look for particular wording in ChatGPT's program code, which mine does not have. They cannot compare two engines.

### How good is ChatGPT's testing?

**Worth keeping**

- It runs the real engine in a real browser.
- It checks clean-up when a song ends, and when the engine is shut down and restarted three times.
- It runs nearly every mix type and confirms each one hands over.
- It checks left and right sound separately, which mine did not.

**Blind spots**

- For loop, brake and sweep mixes it only checks that the mix **finishes**, not how loud it was. That is why fault 1 (old song dropping) passes.
- Many code checks confirm that a line exists, including the faulty fade lines. A correct fix could even make some of them fail.
- It checks that the app is "not playing" when a song ends, but not when that happens in the middle of a mix (fault 2).

### How good is my testing?

**What is meaningful**

- Tones sent through each control, with the result measured.
- Twelve awkward moments, run on the real player in real time.
- Loudness, peak and click measurements on whole mixes.

**What it missed**

My shared tests **did not catch fault 1 or fault 2**, the two most serious faults. The reasons:

- They measure only 3 of the mix types (bass swap, filter blend, echo out).
- They never measure the level **before** a mix starts.
- Both songs play together, so the new song can hide a dip in the old one.
- No case has a song file running out during a mix.

**Where my tests are biased**

- I wrote most checks after finding faults in my own engine and fixing them. Passing them is expected.
- Several pass marks (reverb length, middle control strength) describe how my engine is set.
- The connecting file uses internal names that both engines took from my original code, so a very different engine might not connect.

### What neither set of tests can tell

- Whether a mix sounds good to a listener.
- How it behaves on your phone: screen off, phone calls, a one-hour set, memory use.
- Real commercial songs (all test sound is computer-made).

### Tests to add (for either side)

1. Measure the level from 3 seconds before every mix type until after it.
2. Let the old song file end during a mix, then check that playing and automatic mixing continue.
3. Measure each song's loudness separately during a mix.
4. Press pause, seek and Mix now repeatedly at random for several minutes, then check one clean mix still works.

## Best parts to take from each side (for later)

- **From my engine:** clearing the "loading" and "mixing" markers after pause and errors, skipping unreadable songs, and starting loops on the beat. Each passes the shared tests, but none has been tried inside ChatGPT's code.
- **From ChatGPT's engine:** locking buttons during a mix, shutdown and clean-up checks, and checking left and right sound separately.

## Where everything is saved

Branch `claude/audit-audio-engine`, folder `audit` (this report, results, fault experiments) and folder `shared-tests`. No application code was changed and nothing was merged.

## What you need to do

1. Give this file to ChatGPT and ask it to fix faults 1, 2 and 3 first.
2. Tell me which ChatGPT branch is the real one: `chatgpt/audio-engine-stage-1-20270101` or `repair/audio-engine-stage-1`.
3. When convenient, try your phone: ring it during a set, and play a long set with the screen off.
