# What We Learned

Notes from building Gauntlet on OpenMinion `0.1.26` and running it against Groq (`openai/gpt-oss-20b`, `openai/gpt-oss-120b`) and an offline echo model. Every claim below links to a probe you can rerun, a source file, or an issue. Pass/fail tables are in [BUILDING_BLOCKS_TESTED.md](BUILDING_BLOCKS_TESTED.md).

## 1. A tool-less agent can't run on a free tier

`Agent(instructions="Reply briefly.").run("Say OK")` sends **44,797 bytes** on its first request: a 1.3 KB tool-calling contract, a 16.9 KB grounding prompt and eight built-in control tools (`tool.request`, `respond`, `coding`, `plan`, `research`, `decompose`, `clarify`, `review.diff`) at 26 KB. Groq's free tier allows 8,000 tokens per minute, so the request is rejected with HTTP 413 before the model reads a word, and OpenMinion repeats it nine times (three brain retries × three transport retries).

Attach any SDK `@tool` and the same turn drops to **11,143 bytes**, because OpenMinion skips the entry router. Nothing in the docs says so; we found it by intercepting the provider call.

- Probe: `execution.prompt_budget` (sends nothing, measures both paths)
- Related: [#1074](https://github.com/openminion/openminion/issues/1074) (the 413 retry loop)
- What would help: a documented "lean" switch, or skip the router when the agent has no tools to route to. A pre-flight size check against a known provider limit would turn nine wasted requests into one clear error.

**What we did:** probe agents with no tools of their own get one read-only `utc_date` tool, the same on every target, and the worker paces probes by the tokens each one used.

## 2. Free-tier daily quota runs out partway through one suite

Even on the lean path, a turn costs 3,000 to 10,000 tokens: each LLM call carries about 9 KB of prompt, and a simple turn makes 2 to 4 calls (`stats.llm_calls`). Groq's free tier allows 200,000 tokens per day per model. Our first full gpt-oss-20b suite hit the daily limit at probe 12 of 34, partly because the earlier 413 runs had already spent quota. The rest of that suite was finished in place with `gauntlet run --retry <run id>` as quota came back, and the full suite was also run on `gpt-oss-120b`, which has its own quota.

- What would help Cortensor's pitch: this is the exact cost profile where a decentralized endpoint with a different pricing model is attractive. Published per-turn token numbers for OpenMinion would let people size it.

## 3. `output_type` is validated, never requested

`Agent(output_type=Ticket)` parses the reply against `Ticket` after the fact (`api/agent.py`), but the JSON schema is never sent to the provider, as a `response_format` or in the prompt. On gpt-oss-20b, `models.structured_output` got a markdown table titled "Triage Report" and raised `AgentOutputValidationError`.

- Probe: `models.structured_output`
- Known: [#1024](https://github.com/openminion/openminion/issues/1024) (schema not propagated), [#933](https://github.com/openminion/openminion/issues/933) (docs)
- What we did: Gauntlet's own classifier agent puts the schema in its instructions and retries once before falling back to a rule-based verdict.

## 4. Reply text carries a runtime prefix

`result.text` starts with `openminion: ` on Groq (`models.clean_text`). Code that passes text straight to users, or compares it, has to strip it. Known as [#1022](https://github.com/openminion/openminion/issues/1022). `models.exact_instruction` passes only because it looks for the token rather than an exact reply.

## 5. Typos in configuration are accepted silently

Three probes confirm, on 0.1.26 with no model needed:

| Probe | Input | What happens | Issue |
|---|---|---|---|
| `tools.forced_typo_signal` | `forced_tools=["lookup_buildd"]` | ignored, no warning; the turn runs without the forced tool | [#1104](https://github.com/openminion/openminion/issues/1104) |
| `tools.min_scope_validation` | `@tool(min_scope="READ_ONLYY")` | `@tool` and `Agent(tools=...)` both accept it | [#1105](https://github.com/openminion/openminion/issues/1105) |
| `memory.bundle_rejects_malformed` | `MemoryBundle.from_json` with items as a string | accepted, no error | [#1038](https://github.com/openminion/openminion/issues/1038) |

A first version of two of these probes reported **pass** on Groq: the run raised `ProviderError` (rate limit), and the probe counted any exception as the SDK rejecting the typo. The probes now re-raise provider errors and check `min_scope` without a model call. Worth knowing for anyone writing "expect an exception" tests against OpenMinion.

## 6. Original bug: `skill test` asks for `## Goal`, then rejects it

`openminion skill test` warns ``missing purpose/goal section (`## Purpose` or `## Goal`)``. A skill with `## Goal` still gets the warning: `normalize_section_name()` maps `purpose` to `summary` but has no `goal` entry, and the harness only looks for `summary`. OpenMinion's own `examples/agents/hello/SKILLS/hello/SKILL.md` uses `## Goal` and gets the warning.

- Probe: `skills.suggested_headings`
- Fix: one alias line plus a regression test; drafts in [reports/upstream/skill-goal-heading.md](reports/upstream/skill-goal-heading.md)
- Related parser behavior: any `##` after a `# Title` is flattened into the title section, so `## Purpose` under a title also counts as missing. That part is deliberate (`test_mixed_h1_then_h2_emits_flatten_warning`) but surprising; the warning could say "use `#` headings, or drop the title".

## 7. Smaller things

- **Cancellation** raises a bare `RuntimeError("Turn cancelled.")` (`modules/runtime/sync.py`), not a typed exception. `execution.cancel` passes on timing, but callers can't tell a cancel from any other runtime failure without matching the message. Known as [#952](https://github.com/openminion/openminion/issues/952).
- **Provider org IDs leak** into `ProviderError` messages (`org_...` from Groq). Gauntlet redacts them before storing or publishing. Known as [#1020](https://github.com/openminion/openminion/issues/1020).
- **Unicode in canaries.** gpt-oss writes `ENG‑230658` with a non-breaking hyphen (U+2011). `tools.model_choice` failed on Groq even though the model called the right tool. Probe authors should normalize dashes before comparing; Gauntlet's `seen()` does.
- **Rate limits inside `APIRuntime` turns** come back as a `TurnError(code="turn_failed")` whose message starts with `RATE_LIMITED`, not as a structured code. Gauntlet reads the prefix so these count as provider errors, not SDK failures.

## 8. What worked well

- **Approval callbacks** are simple and reliable: `approval_callback(tool_name, args, approval_id) -> bool` gates bare `@tool` writes, and the permission probes confirm a denied tool body never runs.
- **Isolation by home directory** (`OPENMINION_HOME` per target, `openminion setup --no-chat`) made four providers coexist on one machine without config bleed. Keys stay in the environment; the setup stores only the env var name.
- **`openminion doctor --json` and `status readiness --json`** are scriptable and gave Gauntlet its diagnostics block for free.
- **`APIRuntime.submit_turn().stream()`** chunks are versioned (`openminion.turn-stream.v1`) and strictly ordered, which made the task probes straightforward.
- **`subagent()` and `Handoff`** compose cleanly; the triage reviewer is a three-line subagent.

## 9. Cortensor

Cortensor Portal serves the same gpt-oss-20b weights as Groq, so Gauntlet's Compare page can separate "the model can't do this" from "the network or adapter can't do this". The `cortensor-portal` target is configured and waiting for a key (the Discord invite on the hackathon page was broken when we tried; we have asked for a working link). OpenMinion's `cortensor-portal` preset (`modules/llm/setup_catalog.py`) is an OpenAI-compatible adapter with an explicit 480 s request timeout (the Groq preset sets none and uses the default), so the timing probes (`execution.turn_deadline`, `execution.cancel`) and the error-handling probes are where we expect the two to differ first.
