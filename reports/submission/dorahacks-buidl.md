# DoraHacks BUIDL: Cortensor Hackathon #5

**Name:** Gauntlet

**Tagline:** 36 checks across the 10 OpenMinion building blocks, run on your model, with an agent that triages every failure.

**Links**
- GitHub: https://github.com/codeswithroh/openminion-gauntlet
- Live demo (no install): https://openminion-gauntlet.vercel.app
- Demo video: https://www.youtube.com/watch?v=Vm4Oh5kgk3Y
- Submission PR: https://github.com/cortensor/community-projects/pull/223

**Tags:** openminion, sdk, testing, agents, cortensor

## Description

Before you ship an OpenMinion agent, Gauntlet tells you which building blocks work on your model.

It runs 36 probes across execution, models, tools, permissions, sessions, memory, skills, tasks, delegation and diagnostics. No probe grades prose. Each one checks something the model can't fake:
- a token that only a tool knows
- a counter inside a function
- a file on disk
- the exception type
- the prompt size on the wire

The same command runs on these targets:
- Cortensor Portal
- Groq: gpt-oss-20b (the same weights as Portal), gpt-oss-120b and Qwen
- Gemini 3.5 Flash-Lite
- Gemma 4 31B
- an offline target for CI

Every failure goes to a triage pipeline of four OpenMinion agents:
1. An investigator with read-only `@tool`s and a `SKILL.md`. It searches the 350+ existing OpenMinion issues and reads the SDK source.
2. A classifier that records a typed verdict.
3. A reviewer `subagent` that checks the verdict.
4. A publisher that saves a draft only after a human approves it through `approval_callback`.

## What we found

- **Two original bugs, each with a fix and a regression test:**
  - `skill test` tells authors to add `## Goal`, then reports `## Goal` as missing ([issue #1203](https://github.com/openminion/openminion/issues/1203), [fix PR #1205](https://github.com/openminion/openminion/pull/1205)).
  - Gemma 4's `<thought>` reasoning leaks into `result.text`, because only `<think>` blocks are stripped ([issue #1204](https://github.com/openminion/openminion/issues/1204), [fix PR #1206](https://github.com/openminion/openminion/pull/1206)).
- **A tool-less Agent sends about 45 KB per request.** That is over Groq's 8,000 tokens-per-minute free tier, so every tool-less call fails with HTTP 413. Attaching one tool drops the request to 11 KB.
- **One full suite costs more than Groq's free daily quota.** Gauntlet records quota hits as `error`, not `fail`, and `--retry` finishes the run in place.
- **Three runtime fallbacks replace the model's answer** with fixed text and still report the run as completed.
- **On Gemini, two more problems showed up:**
  - A non-idempotent tool listed twice in one reply ran twice.
  - An approved handoff ran the peer, then its answer was paraphrased away.

## The dashboard

`gauntlet serve` opens a dashboard with live runs and triage; the hosted snapshot shows every stored run:
- pass rate over time per target, a block × target heatmap and a status donut
- every probe on every target, with expected vs actual, tokens, LLM calls and the evidence
- **Triage with agent** on any failure, with Allow once / Deny for the publisher's write
- a radar and probe-by-probe diff for any two targets
- a searchable index of the 352 OpenMinion issues the triage agent checks for duplicates

## How it uses OpenMinion

`Agent`, `@tool` (scopes, `idempotent`, `dangerous`), `forced_tools`, `approval_callback`, `session_id`, `subagent`, `Handoff`, `output_type`, `MemoryBundle`, `APIRuntime.submit_turn().stream()`, `ProviderError`, `TurnTimeoutError`, and the `skill test`, `doctor --json` and `status readiness` CLIs. Each target gets its own `OPENMINION_HOME`.

## Try it

```bash
git clone https://github.com/codeswithroh/openminion-gauntlet && cd openminion-gauntlet
python3.11 -m venv .venv && source .venv/bin/activate && pip install -e ".[dev]"
gauntlet run --target echo      # no key, about 10 seconds
```
