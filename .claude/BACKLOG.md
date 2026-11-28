# Backlog

The orchestrator's short work list. **PLAN.md and the GitHub issues stay the source of truth** for the phases; this file points to them. "status" summarizes this file; "next" takes the top item of Next.

## In progress
- (none)

## Next
1. **Phase 15, songs** ([#522](https://github.com/Adamzvulun/Liron/issues/522), v1.13.0): 15.1–15.5 built on `dev`. What's left waits for Adam: the keys and the eval (#525), then the release (15.6).
2. **Phase 11, hearing the street** ([#496](https://github.com/Adamzvulun/Liron/issues/496), v1.9.0): 11.1 merged, but players can't see it yet. 11.2 and 11.3 need the sentence list (Blocked).

## Waiting for Adam
- **15.6, release v1.13.0** (#528): after the keys and the eval; a release is Adam's.
- **Retro 2's proposals #5 and #6** (`.claude/improve/PROPOSALS.md`): they change CLAUDE.md's orchestrator steps. `/improve 5` or `/improve 6` is his OK.
- **Provisional decisions to confirm** (HANDOFF 209): raw `fetch` for Claude; 4 unusable listens before `unheard`; the $10 Claude budget; the corner's button under the road line; the retry ladder; song opens not counting as sessions; two blanks from a card's 4th review.
- **15.3's keys** (HANDOFF 209 has the steps): `GEMINI_SONGS_API_KEY` and `ANTHROPIC_API_KEY` in Vercel, with spend limits. Then the eval that gates #525.

## Blocked
- **Phase 11's sentence list:** it needs the licensed deck, which is only on Adam's machine. Adam doesn't want to run anything himself, so it waits until he says otherwise.
- **13.2's retention ADR** ([#516](https://github.com/Adamzvulun/Liron/issues/516)): it needs production numbers that Claude can't read. The size report is in the monthly check; it's needed only if the database grows.
- **Parked by Adam** ([LATER.md](../docs/process/LATER.md)): the third subject (#337), the regulars' voices (#342), the Fellowship's release (#332), the square on his phone (#137).

## Done
- **15.5, *Keep this line*** (#560, 2026-11-28, `/away`).
- **Retro 2** (#559, 2026-11-28, `/away`): proposals #4, #7 and #8 applied; #5 and #6 wait for Adam.
- **15.4, the singer's corner** (#558, 2026-11-28, `/away`).
- **15.3b, `api/song.ts`** (#557, 2026-11-28, `/away`). #525 stays open for the eval (Adam's keys).
- **15.3a, the songs' database** (#556, 2026-11-28, `/away`).
- **The memory write guards work** (#555, 2026-11-28, HANDOFF 208): moved from agent frontmatter, which cloud sessions skip, to a `settings.json` hook keyed on `agent_type`. Seen blocking live.
- **Read-only agents can write their memory** (2026-11-28, HANDOFF 208): Write/Edit added to scout, reviewer, cleanup, researcher.
- **Self-improvement loops** (#550, 2026-11-28): the task log, agent memory with write guards, the retro agent, /retro, /improve, /scoreboard, the guardrails. Retro 1 ran; proposals 1–3 applied.
- **graphify, ponytail and auto-compact in every session** (#549, 2026-11-28): the session-start hook, the code graph, the agents query it (HANDOFF 206).
- (Newest first. Trim to the last ~10.)
- **v1.7.0 and v1.8.0 released** (#485, #547, 2026-11-28). v1.8.0 carries Phases 10 and 12–14. Built issues closed.
- **/away run** (2026-11-26 to 2026-11-27): PRs #533–#544 into `dev` (HANDOFF 203).
- **Agent factory** (PR #531, 2026-11-26): agents, roster, backlog, commands, the orchestrator section. Test run: the two tale fixes (#495) with a regression test; reviewer PASS.
