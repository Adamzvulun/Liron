# Proposals: retro 8, 2026-12-10

**Data:** 10 task rows since retro 7 (LOG rows "Small issues batch 1" through "audits #735 and #736"). All 10 had a reviewer. 4 passed first time (40%, the best rate so far), 6 had rework (0.6), and 0 failed. Tokens: about 1,323k across the 10 rows, not counting retro 7's own 97k, so about 132k per task, up from about 107k. This is a lower bound, because row #706 logs no cost for its `cleanup` call. 13 reviewer calls cost 759k (57%, about 58k each). `cleanup` ran 6 times, its first runs on a Waymark task, for 410k. Of the 6 rework rows, 2 were a check that passed without proving anything (rows "Batch 3" and "audits #735/#736"), 1 took three haiku review rounds on a docs measurement (#700, 182k), and 3 were rule work done the same day.

**Corrections from Adam since retro 7** (every one has a rule commit, and none recurs in the 6 rows after the last one):
1. **Issues sized for away work.** This is the second ask on the same point. Row 84 (counted by retro 7) asked first; #28 (`4f9f2f9`) answered it in `/plan`, and Adam asked again the same day (row "Rule: a plan ends in epics and issues"). The rule is `25e4c47`, with review fixes in `872405f`. Not raised again since.
2. **"Actual, real work"** (BACKLOG Done, row "Rules: a correction becomes a rule, real work only"). The rule is `0859f1a`. 13 issues filed before the rule were closed as not needed. No issue filed since has been closed that way.
3. **A correction becomes a rule, then Adam had to check that it was done** (row "The loop enforces corrections"). This repeats correction 2's rule, and it was answered mechanically in `4b57048` (a UserPromptSubmit hook, the `Correction:` LOG lessons, a reviewer check, and the retro listing corrections first). 0 `Correction:` rows in the 6 rows since.

**Measured** (details in CHANGELOG.md):
- **Better:** #29 (prompt lines 349 → 323, team 8, nothing skipped for want of a tester), #27 (0 of 6 reworks were an `api/` edge case, against 5 of 10; thin data), `0859f1a` (no new busywork issue), `25e4c47` (the away run topped up with two real audits).
- **Too early, kept:** `4b57048`.
- **Neutral, kept as a pointer:** #28, superseded the same day by `25e4c47`.
- **No data:** #30, since there has been no release.
- No change was worse, so nothing is reverted.

**Not proposed:**
- **A haiku reviewer for docs.** Haiku reviews took 3 rounds and 182k on #700 and 72k on the plan rule, against 36k for a sonnet review of the corrections rule. But plan usage is weighted by model, so raw tokens don't settle it. Watch it for one more retro.
- **BACKLOG.md's Done list** (about 47 items against its own "Trim to the last ~10"). This is the fourth retro to flag it. It is orchestrator housekeeping under an existing rule, so trim it at the next BACKLOG edit, without a proposal.
- **Row #706's missing `cleanup` cost** (and row 84's "—"). This is the bookkeeping slip #20 already covers.

## #31 A new check or guard is shown to fail before review

**Class:** needs-Adam (edits CLAUDE.md's Conventions, which the orchestrator follows for inline work).

**Problem and evidence:** the same lesson has come up three times in 20 rows, each time caught by the review, at the cost of a second round:
- Row "Songs: paste the lyrics" (#643): "a test that fakes the race must make the model's answer valid, or it passes for the wrong reason (check it fails with the fix off)." Rework, 2 review rounds.
- Row "Batch 3" (#692/#693): "A passing check proves nothing until it is shown to fail": 4 axe checks saw only the no-deck message. Rework, review fix in `c727235`, 2 review calls for 147k.
- Row "audits #735 and #736": "A guard test must send an otherwise valid request, or another check refuses it and the test passes without the guard (the body-cap test did, until mutation-checked)." Rework, fix in `3478d10`.

Two of the three were inline work, which `builder.md`'s "a bug fix gets a test that fails without the fix" never reaches. CLAUDE.md asks for a failing test with a bug fix, but says nothing about a new guard or check.

**Change:**

```diff
--- a/.claude/CLAUDE.md
+++ b/.claude/CLAUDE.md
@@ -50 +50 @@
-  - **Tests:** the testing pyramid; deterministic tests of behavior; a failing test with every bug fix.
+  - **Tests:** the testing pyramid; deterministic tests of behavior; a failing test with every bug fix. A new guard, cap or check must be shown to fail before review: turn the guarded code off once and see the test go red, with an otherwise valid input, so no other check refuses it first.
```

**Expected effect:** the review's second round stops finding checks that pass for the wrong reason. This raises the bar before review and replaces nothing. +0 lines.

**Measure:** rework rows whose lesson is a test or check that passed without proving anything (2 of 10 at retro 8; target 0); first-time review pass rate.

## #32 `cleanup` audits: where things live, and report before the turns run out

**Class:** small (adds project facts and clarifies a prompt).

**Problem and evidence:** row "Audits batch 4" (#702–#704: 3 `cleanup` calls, 277k, 30 to 43 tool calls each against `maxTurns: 25`) says: "Audit briefs must name where things live (the RPCs are in supabaseStore.ts; the latest migration per function wins) and how many turns there are, or the auditor runs out before reporting." An audit that runs out of turns returns nothing, and the orchestrator pays for it again. `cleanup` now runs audit issues under `/away` (epic #720: 6 calls in 4 rows, 410k), but its prompt still knows nothing about where the code lives.

**Change:**

```diff
--- a/.claude/agents/cleanup.md
+++ b/.claude/agents/cleanup.md
@@ -15 +15,2 @@
-- Scope to what the orchestrator names (a folder, a phase's diff); audit the whole repo only when asked.
+- Scope to what the orchestrator names (a folder, a phase's diff, an audit issue); audit the whole repo only when asked. Report by about turn 20 even if unfinished, and name what you did not reach.
+- Where things live: the player's database calls are in `src/core/progress/supabaseStore.ts`; a SQL function's live version is the newest migration in `supabase/migrations/` that defines it; `api/` holds the serverless paths. Ask the graph (`graphify query`) before reading whole files.
```

**Expected effect:** audits report inside their turns and spend fewer reads on finding code. +1 line.

**Measure:** tokens and tool calls per `cleanup` call (92k/43, 73k/30, 113k/42, 66k/21, 65k/29 so far); LOG lessons saying an audit ran out of turns (1; target 0).

## #33 Merge the two planning rules into one

**Class:** needs-Adam (rewords two of Adam's rules in CLAUDE.md; nothing in them is dropped).

**Problem and evidence:** CLAUDE.md lines 40 and 41 now say one thing in two bullets. "Planning means planning" asks for research, docs and issues, then a stop. "A plan ends in epics and issues" says what the issues are. The second came the same day as #28 (`25e4c47`, row "Rule: a plan ends in epics and issues"), which also cut `/plan` down to a pointer to WORKFLOW. CLAUDE.md grew by 3 lines since retro 7 (112 now). This is the retro's deletion or merge candidate.

**Change:**

```diff
--- a/.claude/CLAUDE.md
+++ b/.claude/CLAUDE.md
@@ -40,2 +40 @@
-- **Planning means planning.** When Adam asks to plan something (research, plan, make issues), do that and stop: research, use the skills, write the docs and issues, then wait for his go before building (Adam, 2026-11-22).
-- **A plan ends in epics and issues** (Adam, 2026-12-10). Before building, split an agreed plan into epics and issues of about 30–60 minutes each, so a later session can work through them for a couple of hours under `/away` without asking. How: [WORKFLOW](../docs/process/WORKFLOW.md#from-a-plan-to-a-queue).
+- **Planning means planning, and a plan ends in epics and issues** (Adam, 2026-11-22 and 2026-12-10). When Adam asks to plan something, research, use the skills and write the docs, then split it into epics and issues of about 30–60 minutes each, so a later session can work through them for a couple of hours under `/away` without asking ([WORKFLOW](../docs/process/WORKFLOW.md#from-a-plan-to-a-queue)). Then stop and wait for his go before building.
```

**Expected effect:** one rule instead of two, with both of Adam's dates and every requirement kept. -1 line.

**Measure:** prompt lines (323 → 322); LOG lessons saying a plan missed its issues or built too early (target 0).

## #34 `agent-architect` leaves the commit to the orchestrator

**Class:** small (clarifies a prompt that contradicts its own tools).

**Problem and evidence:** `agent-architect.md` line 21 says to apply a proposal "as one commit `improve: <what> (proposal #N)`", but line 14 limits its Bash to `graphify`, and `/improve` step 6 has the orchestrator commit. Row "Small issues batch 1" (applying #28 and #30) logs the lesson "agent-architect cannot commit: the orchestrator commits its edits." The prompt sends the agent after a step it can't take.

**Change:**

```diff
--- a/.claude/agents/agent-architect.md
+++ b/.claude/agents/agent-architect.md
@@ -21 +21 @@
-- For `/improve`, apply exactly the proposal's diff, nothing more, as one commit `improve: <what> (proposal #N)`.
+- For `/improve`, apply exactly the proposal's diff, nothing more. Don't commit: the orchestrator commits it alone as `improve: <what> (proposal #N)`.
```

**Expected effect:** no tool calls spent trying to commit, and no lesson about it. +0 lines.

**Measure:** `agent-architect` tool calls per `/improve` (5 to 28 so far); LOG lessons saying it couldn't commit (1; target 0).

## #35 The reviewer's brief carries a base sha it can read

**Class:** needs-Adam (CLAUDE.md orchestrator step 5).

**Problem and evidence:** three lessons on the same brief gap. Row "Signal Tower" (#629): "Brief the reviewer with `git show <sha>`, not a range." Row "Small issues batch 1": "Give the reviewer a fetched base sha." Row "Rule: a plan ends in epics": "Give the reviewer the shas: the fetch hook blocks `git fetch` in its Bash." Step 5 already says the brief carries the tsc, eslint and prettier results because the reviewer's Bash can't run them. The same applies to `git fetch`, but only `/review` names the sha, and most reviews don't go through `/review`.

**Change:**

```diff
--- a/.claude/CLAUDE.md
+++ b/.claude/CLAUDE.md
@@ -76 +76 @@
-... The reviewer's Bash can't run tsc, eslint or prettier, so its brief carries their results.
+... The reviewer's Bash can't run tsc, eslint, prettier or `git fetch`, so its brief carries their results and a base sha that already exists locally.
```

(The `...` stands for the rest of step 5, unchanged.)

**Expected effect:** fewer reviewer tool calls spent on a base it can't reach. +0 lines.

**Measure:** reviewer tool calls per review (13 to 54 this window); LOG lessons about the reviewer's base sha (2 in 10 rows; target 0).
