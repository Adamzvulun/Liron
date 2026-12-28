# The team's own tools

For Claude, not for running the game (that is [RUNNING](RUNNING.md)). **Each script and hook says at its head what it does, prints and can't see;** this page holds only what no head can say. Who runs what, and when, is in the skill `run-asks`.

## What was decided
- **Compaction:** `"autoCompactWindow": 300000` in `.claude/settings.json`. Lowered from 450000 on 2026-12-12 (Adam): the main session re-sent a median 244k tokens a step, about 70% of all usage; 300000 compacts sooner without forgetting as often as 200000 would.
- **Agents' history:** `"subagentPromptCacheTtl": "1h"` there (Adam, 2026-12-24): it stays cached for an hour, not five minutes. 47 to 72% of what agents wrote to the cache was their own history again after a pause over five minutes. The estimated saving is up to 33% of the agents' cost; an hour's write costs more, so measure again before keeping it for good.
- **Tools left out:** `permissions.deny` there names tools our chats never use, so that a chat starts with less to read (Adam, 2026-12-27, [#1722](https://github.com/Adamzvulun/Liron/issues/1722)). A chat here can't change its cloud environment or ask for a key by a form: Adam does that in the environment's settings. To have one back (Adam decides), take its line out; it needs a new chat.
- **Another project's names** go in `.claude/dashboard.json` ([#1481](https://github.com/Adamzvulun/Liron/issues/1481)); its keys are at the head of `scripts/dashboard.sh`. The merge gate reads none of them.

## Comparing two days blind
`scripts/blind-records.ts` writes the records ([#1720](https://github.com/Adamzvulun/Liron/issues/1720)); its head has the command. It takes whole, finished UTC days from 2026-12-25 on (before that the report calls browser failures "cause unknown"), with no run still running.
- **Each judge's brief** names only its own folder. The key is opened when all three verdicts are in. A judge starts without CLAUDE.md (`omitClaudeMd`), which describes today's way of working and so hints at the later day.
- **`--extra`** files are made the same way for both days, with the same headings. They, the folders and the key stay in the scratchpad, never in a checkout.
- **What still shows** is counts, sizes, the lengths of red times and waits, how long merged pieces were open, and how CI ran then. For two days side by side, a red time that crosses midnight stands in both, a merged piece's average counts its runs of the day before, and a piece open at one day's end may be merged in the next: a judge who matches these may guess the order.

## graphify
- **It sets itself up** in every session (`.claude/hooks/session-start.sh`). A failed step is logged to `graphify-out/session-start.log`, and the session goes on. Its skill, its `hook-guard` hooks in `.claude/settings.json` and a merge rule in `.gitattributes` belong to it.
- **Upgrading:** change the version in that script. It must be at least two weeks old (ADR 0030).
- **Removing it** is Adam's to decide:
  1. Take its steps out of `session-start.sh` (which also does other work) and the `hook-guard` entries out of `.claude/settings.json`.
  2. Delete `.claude/skills/graphify/`, the `.gitattributes` line, the graph line in `.claude/CLAUDE.md` and those in the agents.
  3. Run `graphify hook uninstall` and `uv tool uninstall graphifyy` in any session that had it.

*Untested in a live chat: the front desk clearing itself (`.claude/hooks/clear-itself.sh`).*
