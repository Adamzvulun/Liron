# Improvement changelog

## Scoreboard

`retro` updates this at each retro, from LOG.md.

| As of | Tasks logged | First-time review pass | Avg rework | Tokens per task (trend) | Prompt lines (agents + CLAUDE.md) |
|-------|--------------|------------------------|------------|-------------------------|-----------------------------------|
| Retro 1, 2026-11-28 | 2 | 1 of 2 (50%) | 0.5 (1 of 2 had rework) | — (one full data point: 38.5k subagent tokens for the spell-90 task; the other row was partly inline) | 391 |
| Retro 2, 2026-11-28 | 10 since retro 1 (12 in all) | 2 of 10 (20%) | 0.7 (7 of 10 had rework; 1 more failed) | ~177k per task, rising (1,766k subagent tokens for 10, a lower bound). Tooling tasks: 67k on average (7 rows). Feature tasks: 274k, then 439k, then 584k (15.3a, 15.3b, 15.4) | 366 |

Retro 1 note: 2 rows is too few for a rate or a trend; these are the baseline. Before the log, HANDOFF 203 records rework on #534 (two review rounds) and #541 (a delete-key bug the reviewer caught), with no token counts.

Retro 2 note: the three feature tasks are 73% of the tokens, and each had two review rounds. The "Self-improvement loops" row lists retro 1's 106.8k again; that cost is counted only once here, on the retro row. Two re-reviews (the Read-only Bash row, and 15.4) carry no count. Prompt lines went from 391 to 366: -8 from proposals #1–#3, and most of the rest from the agents' frontmatter `hooks:` moving to `settings.json` (`e785b43`, HANDOFF 208).

## Applied changes

One entry per applied proposal, newest first. Each is its own commit `improve: <what> (proposal #N)`; undo with `git revert <sha>`. Verdicts come from the next retro.

| Date | Proposal | Change | Commit | Metric expected to move | Verdict |
|------|----------|--------|--------|-------------------------|---------|
| 2026-11-29 | #6 | orchestrator step 2: size each builder task to fit its turns (about one module or component with its tests); split a big UI feature rather than resume a builder | 1f00240 | tokens per feature task; "resumed" notes in LOG rows and `wip` commits (target 0) | pending (retro 3) |
| 2026-11-29 | #5 | full local checks (tester's list) pass before the PR, not first in CI; reviewer told tsc, eslint and prettier are blocked and their results come in the brief | fdaee8f | no failures found first in CI; reviewer tool calls per review; a LOG row naming who ran the full checks | pending (retro 3) |
| 2026-11-28 | #8 | deleted the "context comes from the brief" bullet from builder, tester and scribe, and agent-architect's stale graph line (CLAUDE.md keeps both rules) | fbb9671 | prompt lines (-4); builder, tester and scribe still do not run `graphify query` | pending (retro 3) |
| 2026-11-28 | #7 | builder told which tests check `content/` and how the guidebook counts sentences | 1741061 | fix commits after a builder hand-back touching only `content/` or `docs/game/guide-words.md` (target 0); first-time review pass rate | pending (retro 3) |
| 2026-11-28 | #4 | builder gets the risk list for migrations (tests that list tables, column grants), paid APIs and privacy text | 4908c22 | first-time review pass rate on rows touching `supabase/migrations/`, `api/` or privacy text; tokens per feature task | pending (retro 3) |
| 2026-11-28 | #3 | tester names the two known intermittent tests; a repeat failure becomes a root-cause task | 7278143 | first-time review pass rate and rework; a LOG row naming either test | retro 2: **neutral, no data, kept.** `tester` ran in none of the 10 tasks, and no row names either test. It raises the bar and costs 1 line. Measure again at retro 3 (see proposal #5) |
| 2026-11-28 | #2 | memory rule stated once in CLAUDE.md, removed from 7 agents | 2e5c02a | prompt lines (-7); no task state or personal data in agent memory | retro 2: **better** on prompt lines (-7, the same rule in force). The privacy check had nothing to read: `.claude/agent-memory/` still doesn't exist, so no agent has saved memory yet |
| 2026-11-28 | #1 | scout and architect: the graph has no string literals, Grep ids directly; scout's two Grep lines merged | 677d369 | scout and architect tool calls per lookup; prompt lines (-1) | retro 2: **neutral, kept (it simplifies, -1 line).** No literal lookups were logged: architect wasn't called, and scout's 6 calls were guard tests (0 to 5 tool calls). It missed agent-architect's copy of the line (proposal #8) |
