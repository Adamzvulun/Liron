# Proposals: retro 9, 2026-12-10

**Data:** 13 task rows since retro 8 (LOG rows "Apply retro 8's #31, #33, #35" through "ADR 0064"). 12 have a verdict; "ADR 0064" is logged `pending review`, which is outside the legend, and its review fixes have since landed (`b7f59d5`). 11 rows had a reviewer. 4 passed first time (36%), 7 had rework (0.58), and 1 failed (#646, not reproduced, so no fix without a red test). Tokens: about 794k, or 61k per task, down from 132k. This is a lower bound: two review resumes and all inline work aren't counted, and neither are the 3 rounds the orchestrator says were lost to a sha that didn't resolve. Reviewers took 579k (73%). The 4 haiku-reviewed rows cost 342k and all had rework (1 to 4 rounds). The 6 sonnet-reviewed rows cost 236k, and 4 of them passed first time. Builders: 4 rows, 3 first-pass.

**Corrections from Adam since retro 8:** none. No `Correction:` row, and his words in BACKLOG are two "Ok to all" approvals. No proposal answers a correction.

**Measured** (details in CHANGELOG.md):
- **Better:** #33 (-1 line; the one plan since ended in issues and waited for his go), #34 (5 tool calls, no lesson about committing).
- **Neutral, kept:** #31 (the class fell from 2 of 6 reworks to 1 of 7; reverting it would weaken tests), `4b57048` (no corrections to enforce).
- **Not met, kept:** #35 (0 lessons logged, but 3 reviews were briefed with a sha that didn't resolve). Proposal #36 follows it up.
- **No data:** #32 (`cleanup` didn't run).
- No change was worse, so nothing is reverted.

**Not proposed:**
- **Docker Hub's rate limit.** It happened once (row #758), and `scripts/backup-restore-check.sh` already pulls from the AWS public mirror. It's a stable fact, so it belongs in an agent's memory if it comes up again.
- **`architect`, never called in 92 rows.** It is the second step of the escalation path (ROSTER, Escalation), and removing an escalation rule is a hard limit.
- **BACKLOG's long "Next" item 2.** It is orchestrator housekeeping, not a rule.

## #36 The reviewer's base sha comes from a command, and the checkout holds still until the verdict

**Class:** needs-Adam (CLAUDE.md orchestrator step 5).

**Problem and evidence:** #35 (`3c5696a`) says the brief carries "a base sha that already exists locally". Since then, the orchestrator reports 3 reviews briefed with a sha that didn't resolve, each costing a round. No LOG row records them, so the costs above are short by those rounds. Row "#759 research" adds that "a branch reset drops a local commit's file from the checkout, so reviewers see it vanish". The reflog shows the cause. The session branch is reset to `origin/dev` after every squash merge: 9 resets in the last 60 reflog entries. Unmerged commits are then cherry-picked onto the new base with new shas (#759 went from `f68d1b0` to `3c4cb08`, then to the squash `e4819fa`). A sha from before a reset or cherry-pick, or a merge sha that exists only on GitHub, can't be read by a reviewer that can't `git fetch`. A rule that relies on remembering needs a mechanical trigger (row "The loop enforces corrections").

**Change:**

```diff
--- a/.claude/CLAUDE.md
+++ b/.claude/CLAUDE.md
@@ step 5 @@
-... The reviewer's Bash can't run tsc, eslint, prettier or `git fetch`, so its brief carries their results and a base sha that already exists locally.
+... The reviewer's Bash can't run tsc, eslint, prettier or `git fetch`, so its brief carries their results and a base sha copied from `git log --oneline -1 <sha>` run in its checkout after the last reset or cherry-pick; don't reset, cherry-pick or switch that checkout until the verdict is in.
```

(The `...` stands for the rest of step 5, unchanged.)

**Expected effect:** no review round is lost to a base the reviewer can't read, and no file disappears while a reviewer reads it. +0 lines.

**Measure:** review rounds per row (the LOG's cost column); LOG lessons about a missing sha or a vanished file (target 0). Log each lost round from now on.

## #37 Reviews run on sonnet, docs included

**Class:** needs-Adam (model choice).

**Problem and evidence:** retro 8 held this back for one more retro. Rows since retro 7 with a haiku reviewer: "a plan ends in epics" (rework, 72.1k), #700 (3 rounds, 182.5k), #708 (rework plus a resume), the tidy-up (rework, 78.1k, fixes `f6e9bb4`), #653 (4 rounds, 148.9k, fixes `a006c0e` and `478242b`), and #759 (3 rounds, 72.4k, fixes `2342139`). That is 0 of 6 first-pass. Rows with sonnet as the only reviewer in the same window passed first time 9 of 16 times, including both docs-only rows (rows 89 and 99). Haiku's rounds were not cheaper in raw tokens (37k to 61k each, against sonnet's 36k to 66k). Each extra round also costs the orchestrator a fix and a new brief, which the LOG doesn't count. `reviewer.md` already sets sonnet, so the haiku runs are an orchestrator override justified by "Prefer haiku and sonnet". There is a confound: haiku reviewed only docs-only work, which restates many facts.

**Change:**

```diff
--- a/.claude/CLAUDE.md
+++ b/.claude/CLAUDE.md
@@ Orchestrator, Budget @@
-... Prefer haiku and sonnet; use opus agents sparingly. ...
+... Prefer haiku for lookups and sonnet for building and every review, docs included; use opus agents sparingly. ...
```

**Expected effect:** docs reviews take 1 or 2 rounds instead of 3 or 4. This raises the review bar and doesn't lower it. +0 lines.

**Measure:** first-time review pass rate on docs-only rows (0 of 6 under haiku); review rounds and reviewer tokens per docs row.

## #38 The builder's report says which guard it saw go red

**Class:** small (clarifies a prompt).

**Problem and evidence:** #31 put "show a new guard, cap or check failing before review" in CLAUDE.md. One builder row after it still had a check that passed for the wrong reason: row #748, "the preload scanner may run [the bundle] first and the test passes for the wrong reason" (rework). Turning the first script off once would have left that test green. `builder.md` still says only "a bug fix gets a test that fails without the fix", and its report has no place to show that the check was done.

**Change:**

```diff
--- a/.claude/agents/builder.md
+++ b/.claude/agents/builder.md
@@ -17 +17 @@
-... New logic gets a unit test; a bug fix gets a test that fails without the fix. ...
+... New logic gets a unit test; a bug fix, guard, cap or redirect gets a test that fails without it: turn it off once, see the test go red, and say so in your report. ...
```

(The `...` stands for the rest of line 17, unchanged.)

**Expected effect:** the reviewer reads in the report that the test went red, instead of finding out in a second round. +0 lines.

**Measure:** first-time pass rate on builder rows (3 of 4 now); rework rows whose lesson is a check that passed without proving anything (1 of 7; target 0).

## #39 Research that's already answered gets closed, not queued; a researcher returns the text

**Class:** small (clarifies a prompt and adds a project fact to WORKFLOW).

**Problem and evidence:** #644 was queued in epic #760 (row "Adam's tidy-up") and given to a researcher (row #644, 32.1k), but `docs/research/lyrics-sources-2026-12-09.md` already answered it. The issue number is in the note's title, and commit `b2c219a` names it without `Closes`. The researcher then couldn't write `docs/research` and had to return the text. Row 25 learned the same thing on 2026-11-29. `researcher.md` says the orchestrator writes the docs, but its return format is capped at 20 lines, which leaves no room for a document.

**Change:**

```diff
--- a/.claude/agents/researcher.md
+++ b/.claude/agents/researcher.md
@@ -14 +14 @@
-- Check `docs/research/` and `docs/decisions/` first, so you don't redo research we already have.
+- Check `docs/research/` and `docs/decisions/` first (grep the issue number and the topic). If a note already answers it, say so in your first line and add only what the note lacks.
@@ -17 +17 @@
-Return a short summary (≤ 20 lines): the answer, ...
+Return a short summary (≤ 20 lines): the answer, ... When the brief asks for a document, put its full Markdown after the summary: a hook stops you writing `docs/`, and the orchestrator saves it.
--- a/docs/process/WORKFLOW.md
+++ b/docs/process/WORKFLOW.md
@@ -42 +42 @@
-- **Only real work** (CLAUDE.md, *Real work only*): each issue's *Why* names the need it meets, checked in the code, logs or docs. ...
+- **Only real work** (CLAUDE.md, *Real work only*): each issue's *Why* names the need it meets, checked in the code, logs or docs. Before queuing an open issue, grep `docs/` and `git log` for its number: one a note or commit already answers is closed, not queued (#644). ...
```

(The `...` stands for the rest of each line, unchanged.)

**Expected effect:** no research call spent on a settled question, and no researcher turns spent trying to write a doc. +0 lines in the prompts.

**Measure:** LOG lessons saying research was already answered or the researcher couldn't write (2 so far; target 0); researcher tokens per row.

## #40 Delete `scout`: 0 calls in 93 rows

**Class:** needs-Adam (removes an agent and edits a hook).

**Problem and evidence:** `scout`'s last LOG call is row 18 (2026-11-28). It has 0 calls in the 93 rows since, while the orchestrator does its lookups with `graphify`, as CLAUDE.md asks it to. `scribe` (0 in 54 rows) and `tester` (0 in 70) were deleted on the same test, and both were measured **better** (CHANGELOG). Its description, "Use proactively before any change", still sits in every session's agent list. This is the retro's deletion candidate. CLAUDE.md's "Who queries" list also names `scout` and leaves out `cleanup`, which #32 told to query the graph.

**Change:**

```diff
--- a/.claude/agents/scout.md
+++ /dev/null
(the whole file, 17 lines)
--- a/.claude/CLAUDE.md
+++ b/.claude/CLAUDE.md
@@ The code graph @@
-- **Who queries:** the orchestrator, `scout`, `architect`, `agent-architect` and `reviewer` (`graphify affected` on what a change touches). ...
+- **Who queries:** the orchestrator, `architect`, `agent-architect`, `cleanup` and `reviewer` (`graphify affected` on what a change touches). ...
--- a/.claude/agents/ROSTER.md
+++ b/.claude/agents/ROSTER.md
@@ -9 +8,0 @@
-| `scout` | haiku / low | Read, Grep, Glob, Bash (`graphify` only); writes only its memory | none | Lookups: where is X, who calls Y, reading logs and docs |
@@ Deliberate choices, Memory @@
-... `architect`, `builder`, `researcher`, `reviewer`, `scout`, `cleanup`. ... the read-only ones (`scout`, `cleanup`, `reviewer`, `researcher`) ... `scout`, `reviewer` and `cleanup` also get read-only Bash ...
+... `architect`, `builder`, `researcher`, `reviewer`, `cleanup`. ... the read-only ones (`cleanup`, `reviewer`, `researcher`) ... `reviewer` and `cleanup` also get read-only Bash ...
@@ -30 +29 @@
-- The team is 8 agents (the range is 6–10); ...
+- The team is 7 agents (the range is 6–10); ...
--- a/.claude/hooks/agent-guard.sh
+++ b/.claude/hooks/agent-guard.sh
@@ -17 +17 @@
-scout | reviewer | cleanup) args=(".claude/agent-memory/$agent" --bash-read-only) ;;
+reviewer | cleanup) args=(".claude/agent-memory/$agent" --bash-read-only) ;;
--- a/tests/write-guard.test.ts
+++ b/tests/write-guard.test.ts
@@ -98,3 +98,3 @@ and @@ -112 +112 @@
 (`as('scout', …)` becomes `as('cleanup', …)`, and `agent-memory/scout/` becomes `agent-memory/cleanup/`, on lines 98, 99, 100 and 112; the same case branch, so the guard's coverage is unchanged)
```

Lines 122 (`fullstack-dev-skills:scout`, an unguarded plugin agent) and 129 (broken JSON) stay: they test other paths. `agent-architect` greps `docs/` for `scout` too (row "Retro 6's #23 and #24": HANDOFF's mentions are history and stay). The team stays in range at 7.

**Expected effect:** -18 prompt lines, and one fewer agent description in every session. No rule is lost: the graph rule lives in CLAUDE.md, and the write guard keeps its tests.

**Measure:** prompt lines (323 → about 305); a LOG row where a lookup had no agent to go to (target 0); `tests/write-guard.test.ts` stays green.
