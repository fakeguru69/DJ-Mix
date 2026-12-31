# Native audio core spike

This is a deliberately small, standalone C++17 prototype. It is **not yet connected** to the Capacitor app or platform audio output.

## Scope

- Two independent interleaved float-PCM decks.
- Mono duplication and stereo input.
- Sample-frame scheduled load/play/stop commands.
- A bounded single-producer/single-consumer command queue.
- Sample-frame equal-power crossfade.
- Linear source-frame interpolation for non-integer playback rates.
- No heap allocation or mutex in the render callback.

## Threading contract

- Exactly one control thread calls `schedule*`.
- Exactly one audio thread calls `render`.
- Commands must be enqueued in nondecreasing audio-frame order and cannot target a frame earlier than the last fully rendered callback boundary. The producer must still schedule at least one callback quantum ahead because the render thread can advance inside the current block before publishing the next boundary.
- The command queue holds at most 255 pending commands; overflow is reported as `false` and must be handled by the control plane.
- PCM memory is externally owned and immutable while a deck may read it. The caller must not free or mutate a loaded buffer until the deck has stopped and no callback can still reference it.
- The render callback must receive a valid output pointer and write interleaved stereo frames.

The queue is not multi-producer/multi-consumer. Do not call scheduling methods from multiple bridge/worker threads without adding a serialized control-plane producer.

## Explicit non-goals

This spike does not implement device I/O, file decoding, native background service/session, key-lock/time stretching, EQ, crossover, effects, limiter, metering, route changes, interruption handling or platform bridge. It is not evidence of mobile performance or background playback.

## Build and test

```sh
cmake -S native/audio-core -B build/native-audio-core -DCMAKE_BUILD_TYPE=Release
cmake --build build/native-audio-core --parallel
ctest --test-dir build/native-audio-core --output-on-failure
```

Before any device integration, add concurrency/lifetime tests and compare deterministic offline renders against the Web Audio reference.


## Current verification

GitHub Actions run [#11](https://github.com/fakeguru69/DJ-Mix/actions/runs/52979258793) passed on the current prototype line:
- CMake configure and strict-warning C++17 build passed.
- CTest: 1 test executable passed, 0 failed.
- The executable checks scheduled two-deck equal-power crossfade samples, mono-to-stereo output across split render calls, fractional source-rate interpolation, invalid/out-of-order/stale command rejection, and bounded queue overflow.

This is host-side deterministic validation only. There is no Oboe/Core Audio device adapter yet, no mobile build, and no physical-device CPU/thermal/background result.
