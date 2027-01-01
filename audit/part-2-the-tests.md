# Audio engine audit, part 2: the tests

1 January 2027. Auditor: Claude.

## What was compared

| Name used here | Commit | What it is |
|---|---|---|
| **Claude engine** | `7c6cbd4` (`console-tools`, also kept as `benchmark/claude-frozen-20270101`) | My existing engine, unchanged |
| **ChatGPT engine** | `bda1e2c` | `chatgpt/audio-engine-stage-1-20270101` |
| **Repair branch** | `30385b5` | `repair/audio-engine-stage-1` |

The **shared tests** are my test kit with one small connecting file (`adapter.ts`), so the same checks run on any version. All three runs used the identical kit (code `ac891062`) and the same browser (Chromium 159).

## Shared tests: results (passed / failed)

| Group | Claude engine | ChatGPT engine | Repair branch |
|---|---|---|---|
| Controls and effects (11 checks) | 11 / 0 | 8 / 3 | 7 / 4 |
| Sound of whole mixes (39 checks) | 37 / 2 | 37 / 2 | 36 / 3 |
| Awkward moments, such as pause or a bad file (12 checks) | 12 / 0 | 9 / 3 | 7 / 5 |

**Do not read this as "Claude's engine is better".** See "Where my tests are biased".

- **ChatGPT engine fails:** manual loop does not start on a beat; "loading" stuck after pause; unreadable song retried endlessly; stuck "mixing" after an error; reverb is shorter and the middle control cuts less at one pitch (these last two are partly a matter of taste).
- **Repair branch also fails:** position is wrong after a manual brake; "Mix now" pressed while paused blocks later mixes; the loop button during a mix leaves the next song looping.
- **Small jolt at the start of some mixes:** found in all three, about the same size.

## ChatGPT's tests, run on both engines

| Test | On ChatGPT engine | On Claude engine |
|---|---|---|
| Browser test | Passes | Fails at an early check, so the rest never runs |
| 92 code checks | All pass | 24 pass, 68 fail |

- **The browser failure on mine is a real weakness.** My mix report merges left and right into one before measuring loudness. Sound that is opposite on the two sides cancels out and reads as silence. It affects the report only, not what you hear. The live app very likely does the same (not tested).
- **The 68 failures tell us little.** Most of these checks look for particular wording in ChatGPT's program code, which mine does not have. They cannot compare two engines.

## How good is ChatGPT's testing?

**Worth keeping**

- It runs the real engine in a real browser.
- It checks clean-up when a song ends, and when the engine is shut down and restarted three times.
- It runs nearly every mix type and confirms each one hands over.
- It checks left and right sound separately, which mine did not.

**Blind spots**

- For loop, brake and sweep mixes it only checks that the mix **finishes**, not how loud it was. That is why fault 1 (old song dropping) passes.
- Many code checks confirm that a line exists, including the faulty fade lines. A correct fix could even make some of them fail.
- It checks that the app is "not playing" when a song ends, but not when that happens in the middle of a mix (fault 2).

## How good is my testing?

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

## What neither set of tests can tell

- Whether a mix sounds good to a listener.
- How it behaves on your phone: screen off, phone calls, a one-hour set, memory use.
- Real commercial songs (all test sound is computer-made).

## Tests to add (for either side)

1. Measure the level from 3 seconds before every mix type until after it.
2. Let the old song file end during a mix, then check that playing and automatic mixing continue.
3. Measure each song's loudness separately during a mix.
4. Press pause, seek and Mix now repeatedly at random for several minutes, then check one clean mix still works.

## What you need to do

1. Nothing is required now.
2. Pass this to ChatGPT with part 1.
3. Open question: which ChatGPT branch is the real one?
