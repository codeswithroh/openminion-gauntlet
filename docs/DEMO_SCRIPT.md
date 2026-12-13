# Demo video script (about 3 minutes)

Record at 1440×900. Terminal on the left half, browser on the right half for the first minute, then the browser full screen.

1. **0:00 hook (12s).** Landing page hero, rotator running.
   "A plain OpenMinion agent asked to say OK sends 44,797 bytes to the model. On Groq's free tier, that fails before the model reads a word. Gauntlet finds things like that, on the model you plan to ship with."

2. **0:12 one command (35s).** Terminal: `gauntlet run --target echo` (ten seconds, no key). Then `gauntlet run --target groq --probes models,tools` already running in a second pane.
   "36 probes, one per contract in the ten OpenMinion building blocks. None of them grade prose. A probe passes on a canary token only a tool knows, a counter inside a function, the type an argument arrived as, or a stopwatch."

3. **0:47 the dashboard (40s).** `/app` Overview: pass-rate ring, block × target heatmap, probe-time bars. Click a red cell, open the run drawer, open `models.structured_output`.
   "Expected a validated Pydantic object. Got a markdown table. Here are the expected value, the actual value, tokens, LLM calls and the request ID."

4. **1:27 triage (45s).** Press **Triage with agent**. The steps fill in: investigator (searches 352 OpenMinion issues, reads SDK source), typed verdict, reviewer subagent. The publisher pauses.
   "The last agent wants to save a bug report. That's a write tool, so OpenMinion stops and asks me." Click **Allow once**. Open Findings, show the draft.

5. **2:12 compare (20s).** Compare page, Cortensor Portal vs Groq. Both serve gpt-oss-20b.
   "Same weights on both sides. When a probe splits, the model isn't the cause."

6. **2:32 the original bug (18s).** Terminal: `openminion skill test` on a skill with `## Goal`, the warning that asks for `## Goal`, then the one-line fix and its test.
   "`skill test` asks for a Goal section and then rejects one. Found by a probe; fix and test in the PR."

7. **2:50 close (10s).** Landing page CTA.
   "Gauntlet. Open source, runs offline in ten seconds, live snapshot at openminion-gauntlet.vercel.app."
