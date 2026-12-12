# Upstream: what Gauntlet found that was not already filed

We searched the 350+ open and closed OpenMinion issues (`gauntlet issues search`) before calling anything new. Most failures Gauntlet hits are known; the probe pages link them.

## Original: `skill test` asks for `## Goal`, then reports it missing

| | |
|---|---|
| Probe | `skills.suggested_headings` (no model needed, fails on `echo` in under a second) |
| Version | `openminion==0.1.26`; rechecked on `dev` at `8744a8a0` |
| Cause | `normalize_section_name()` aliases `purpose` to `summary` but not `goal`, while the harness warning tells authors to use either |
| Fix | one alias entry plus a parser regression test that fails without it |
| Issue | draft: [reports/upstream/skill-goal-heading.md](reports/upstream/skill-goal-heading.md) (link added when filed) |
| Fix PR | ready locally on branch `fix/skill-goal-section-alias`; opened against `dev` after the maintainers confirm scope, as CONTRIBUTING asks |

## Known issues Gauntlet reproduces (not claimed as ours)

| Probe | Issue |
|---|---|
| `execution.prompt_budget` | #1074 |
| `models.structured_output` | #1024, #933 |
| `models.clean_text` | #1022 |
| `tools.forced_typo_signal` | #1104 |
| `tools.min_scope_validation` | #1105 |
| `memory.bundle_rejects_malformed` | #1038 |
| `execution.cancel` | #952 |
| `tools.model_choice` | #726, #809 |
| `tools.forced_call`, `permissions.dangerous_denied` | #719, #870, #927 |
| triage classifier on Qwen (closure judge) | #1021, #1050, #1087 |
