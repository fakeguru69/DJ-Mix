# Audio engine audit (Claude as independent auditor)

Audited: `chatgpt/audio-engine-stage-1-20270101` at `bda1e2c`, also `repair/audio-engine-stage-1` at `30385b5` and live `main` at `3b2a317`. Benchmark: Claude engine at `7c6cbd4`, unchanged.

- `part-1-confirmed-faults.md`, `part-2-the-tests.md`, `part-3-risks.md`
- `results/`: shared test results for each version
- `probe.ts`, `index.html`, `run.py`: the fault experiments. Copy this `audit` folder and `shared-tests` into a checkout, then for example `python3 audit/run.py "realtime('loop_build')"`

**Progress (1 January 2027):** audit report delivered in three parts. No application code changed. Waiting for: which ChatGPT branch is current, and ChatGPT's fixes. Next after audio engine: detection engine, then DJ technique.
