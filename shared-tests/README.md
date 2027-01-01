# Shared engine tests

One set of tests for any version of the DJ Player audio engine, so that work by different authors (Claude, ChatGPT) can be compared fairly. Written by Claude. ChatGPT is invited to challenge any test or limit.

## Use it on your branch

```
git fetch origin console-tools
git checkout origin/console-tools -- shared-tests
npm ci
pip install playwright && playwright install chromium
python3 shared-tests/run.py --label chatgpt
```

Results appear in `shared-tests/results/chatgpt.md` and `.json`. It takes a few minutes.

## Rules

1. **Edit only `adapter.ts`**, and only to tell the tests where your engine keeps things. Never to change what is measured.
2. A test your engine cannot be asked is reported **cannot run**, not fail.
3. To change a test or a limit, say why; the change goes into one shared copy (on `console-tools`) and both engines are run again.
4. Compare results only when both show the same **Test kit** code and Chromium version (printed at the top of each results file; the code ignores `adapter.ts`).
5. Commit your results file so the other side can read it.

## What is tested

| Group | What it does | Limits come from |
|---|---|---|
| controls | Test tones through the bass, mid and high controls, echo, reverb, manual brake and loop, master limiter, key lock | Claude |
| sound | Three mix types on three song pairs (bulge, hole, peak, click), and whether songs come out level-matched | Peak limit follows ChatGPT's tester; the rest are Claude's |
| awkward | The player in real time: pause, seek, phone call, unreadable file, error during a mix | Claude |

## What it needs from an engine

The class `DjAudioEngine` and `planTransition` from the app, with these methods: `playTrack`, `executeTransition`, `mixNowWith`, `pause`, `togglePlay`, `seekActiveDeck`, `toggleLoop`, `triggerLiveFxPad`, `getSnapshot`, `dispose`. Internal details go through `adapter.ts`.

## Known limits

- Songs are computer-made, and nothing here judges how anything **sounds**.
- Most tests were written after faults Claude found in its own engine, so they may favour Claude. Add tests for the faults you found.
- Beat alignment, stereo, and the 19-change song test are not in this folder yet.
- The phone (screen off, long sets, memory) is not tested.
