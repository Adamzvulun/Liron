# Proposals: retro 15, 2026-12-21

**Data:** 11 task rows since retro 14 (LOG rows from "retro 14, then #60" to "/handoff uses Adam's hand-pasted prompt format"), so the retro ran at 11 tasks (retro 14: 40). 0 builder rows: all 11 were inline work (rows #937 and #819 on the sonnet `/away` session), Adam's Settings and iPhone bug reports (5 rows), and rule edits. Reviewed 10 of 11 (row 191, the correction, has none). First-time pass 5 of 10 as logged (50%), but 3 of the 5 (the three Settings fixes before the layer probe) were fixes Adam then said still crashed, so 2 of 10 (20%) once a reported bug counts as fixed only when confirmed. Rework 5 of 11 as logged (0.45), 8 of 11 (0.73) with those three. Subagent tokens about 519k over 10 costed rows (about 52k a row; 9 reviews 497k, about 55k each; `agent-architect` 22k; retro 14's own 170k excluded): there was no builder, so it isn't like for like with retro 14's 125k. Prompt lines 303 (CLAUDE.md 108, agents 195; unchanged).

**Scoreboard line (also in CHANGELOG.md):** 11 tasks since retro 14; first-time pass 5 of 10 reviewed (50%), 2 of 10 (20%) corrected; rework 0.45 as logged, 0.73 corrected; about 52k a costed row; prompt lines 303.

**Corrections from Adam since retro 14: 3, each with its rule commit.** (Every sha resolves with `git show`.)
- #819 started under `/away` after #937, with his open epic exhausted ("Did I tell you to? No!"): `f11501e`, with `fa42a9f` (`/away` step 2). It is the second time in 3 days on this family (12-13: `b4297aa`, "open epic first"); the new rule adds "stop and report when it is exhausted", the part the first lacked. No `/away` session has run since, so it is untested; I do not propose more.
- The iPhone square crash, reported in 5 rows (Settings scroll, keyboard, svh, its own page, then the plaques' glow): `2722908` measure a device crash before any fix. The same lesson as row "#646 flaky chest test" (12-10, "a plausible cause with no red test is a guess"); see #64.
- Adam's hand-pasted prompt format for `/handoff` (row 198, not prefixed `Correction:` though it is one): `78fccda`, `0e5c543`. The `/handoff` family again (retro 12: 3, retro 13: 2, retro 14: 3, now 1), each fixed in its own commit. `handoff.md` has grown from 13 lines to 46; it is a command, not counted in prompt lines, and the template is Adam's own, so I do not propose cutting it.

**Measured** (details in CHANGELOG.md; nothing is worse, nothing reverted):
- **Better:** #61 (`d8486bb`): this retro runs at 11 tasks, against 11, 24 and 40 before (target 15 or fewer), and `/retro` applies the small ones. One run, so thin.
- **No data, kept:** #60 (`9b3176d`: 0 builder rows; the two inline rows #937 and #819 hit the same findings, see #65), `f11501e` (no `/away` session since), `2722908` (no device crash since), `78fccda` (no new session since), `d10cb91`, `b6e0fe2`, `2293197`, `4c32199`, `f50583c2`.
- **Retro 14's other verdicts** are written into the table's blank cells.

**Waiting for Adam, not re-proposed:** #62 (roll up the old CHANGELOG notes and rows) and #63 (delete `agent-architect`; it ran once more, for #61, 7 calls in 203 rows).

**Not proposed:**
- Reviewer effort or model: its findings were real in every rework row of the window (isolation test, focus, Latin vowels); the cost is the guessed fixes, not the reviewer.
- A hook for the "open epic exhausted" rule: one repeat, one sharpened rule, no `/away` since. Revisit if it fires again.
- `handoff.md` (46 lines) and its "Rules" list: Adam pasted the format by hand on 12-21.
- `architect` (0 calls in 203 rows) and `cleanup` (0 since 12-10): kept; `architect` is the second escalation step (a hard limit).

## #64 A fix for a reported bug or crash fails review unless the brief gives its measured cause

**Class:** needs-Adam (changes what the review step checks; it only adds a failing condition, so it does not weaken it).

**Problem and evidence:** five reviewer runs (31k, 41k, 43k, 82k, 34k: about 230k) covered one bug Adam kept reporting. Rows "Settings panel scrolls", "no keyboard on open", "svh", "a page of its own" each passed review (three of them logged `passed` or `first-pass`), and Adam's next message said it still crashed; the fifth, "plaques' ::after glow", found it in one layer-tree probe (row 197 lesson: "three Settings fixes were guesses"). The rule `2722908` now says to measure a device crash first, but it lives in CLAUDE.md's Performance and ops bullet and nothing makes the reviewer ask for the result: the reviewer's own list checks tests, security and house rules, and a guess with a green test passes. Same shape as row "#646" (12-10: "a plausible cause with no red test is a guess"). Row "The loop enforces corrections" already recorded that a rule that relies on remembering needs a mechanical trigger; the reviewer is the trigger the team has.

**Change:**

```diff
--- a/.claude/agents/reviewer.md
+++ b/.claude/agents/reviewer.md
@@ -23,0 +24 @@
+- **A fix for a bug or crash Adam reported:** the brief must say what caused it and how that was shown (a test that fails without the fix, a measurement, a repro; for a device we can't reach, CLAUDE.md's Performance and ops rule). A fix on a guess is CHANGES NEEDED, whatever else passes.
```

(+1 line: 195 to 196 in agents.)

**Expected effect:** a guessed fix costs one review instead of a run of passes, and the orchestrator has to measure first.

**Measure:** reported-bug rows that Adam reports again (3 on the iPhone bug; target 0); reviewer tokens per bug row.

## #65 Inline builds read `builder.md` first (0 net lines)

**Class:** needs-Adam (an orchestrator rule in CLAUDE.md).

**Problem and evidence:** on the sonnet `/away` session the orchestrator built #937 (a migration, Health cards, tests) and #819 inline, and both needed fixes after review. Row #937's lesson ("a migration adding a table or function must run `supabase/tests/isolation.test.ts` before review; a removed card needs focus moved and a status line") is two lines `builder.md` already has (lines 21 and 22, `9b3176d`), so the builder's checklist never reached the inline work. Retro 7 found the same for `api/` edge cases and moved that list into CLAUDE.md, but copying each builder line there would grow the file. One pointer in the Budget bullet, which already tells the orchestrator to build small work inline, costs no line.

**Change:**

```diff
--- a/.claude/CLAUDE.md
+++ b/.claude/CLAUDE.md
@@ Budget line @@
-... Do small, clear work yourself. Delegate big, parallel or isolated work, and lookups whose file dumps would fill your context. ...
+... Do small, clear work yourself, to the same rules as the builder's: read `agents/builder.md` before you build inline, and run its checks before `reviewer`. Delegate big, parallel or isolated work, and lookups whose file dumps would fill your context. ...
```

(Match on the text; the rest of the line is unchanged.)

**Expected effect:** inline code work stops missing what the builder prompt already lists.

**Measure:** first-time pass on inline code rows (0 of 2 now); LOG lessons that repeat a `builder.md` line (2 now; target 0).

## #66 The LOG legend: a reported bug counts as fixed only when confirmed, and the two stray words are named

**Class:** small (a prompt-like legend, in `.claude/improve/LOG.md`).

**Problem and evidence:** the scoreboard's pass rate flatters when a row is `first-pass` for a fix Adam then reports as not working: rows 193, 194 and 195 are `passed` or `first-pass` and each was followed by his "still crashes" (5 of 10 as logged, 2 of 10 corrected). Row 196 says "first-pass (after 3 review fixes)", which the legend calls `rework`. 7 of the 11 Result cells are off the legend (`passed` ×4, `fixed-after-review` ×2, and the correction row), the third retro in a row to find this (retro 12's #50 cut it from 10 of 10 to 2 of 11; retro 14 counted 4 `fixed-after-review`). The retro maps them by hand; naming them saves that and costs no new word. The Model sentence also points at HANDOFF 231, a stale pointer.

**Change:**

```diff
--- a/.claude/improve/LOG.md
+++ b/.claude/improve/LOG.md
@@ line 5 @@
-`first-pass` (reviewer passed first time, and no commit fixed its findings)
+`first-pass` (reviewer passed first time, no commit fixed its findings, and for a bug Adam reported, he or a measurement confirmed the fix: until then `rework`; "passed" means `first-pass` and "fixed-after-review" means `rework`)
@@ line 5 @@
-**Model:** when the main session isn't on the default model (the sonnet `/away` trial, HANDOFF 231), write it in Agents (`inline, sonnet`), so the retro can compare it with the Opus rows.
+**Model:** when the main session isn't on the default model, write it in Agents (`inline, sonnet`).
```

**Expected effect:** the pass rate means what Adam would count, and fewer cells need mapping.

**Measure:** Result cells off the legend (7 of 11; target 2 or fewer); first-time pass rate, as logged against corrected (50% against 20%; target equal).

## #67 Finish #61: the commit rule in `/retro`, and the stale "suggest /retro" in two places

**Class:** small for `retro.md` and `scoreboard.md`; the one-line hook comment is needs-Adam (hooks), so it waits.

**Problem and evidence:** `#61` (`d8486bb`) made `/retro` apply its small proposals, but left three places that contradict it. (1) `.claude/commands/retro.md` ends "Commit the `.claude/improve/` changes as `improve: retro N`", while `/improve` step 6 and CLAUDE.md say each applied proposal is its own `improve:` commit so it can be reverted alone; the practice already differs from the text (retro 14: `fbb331c` the retro, `9b3176d` the applied proposal, separate). (2) `.claude/commands/scoreboard.md:4` says "suggest `/retro` at 10 or more". (3) `.claude/hooks/session-start.sh:87`'s comment says "10 or more means suggest /retro"; the printed "(time for /retro)" is still true.

**Change:**

```diff
--- a/.claude/commands/retro.md
+++ b/.claude/commands/retro.md
@@ -4 +4 @@
-... Commit the `.claude/improve/` changes as `improve: retro N` on the current branch.
+... Commit the retro's own `.claude/improve/` files as `improve: retro N` on the current branch, and each applied proposal as its own commit (`/improve` step 6).
--- a/.claude/commands/scoreboard.md
+++ b/.claude/commands/scoreboard.md
@@ -4 +4 @@
-... (suggest `/retro` at 10 or more).
+... (a retro is due at 10 or more).
--- a/.claude/hooks/session-start.sh   (needs-Adam: a hook; comment only)
+++ b/.claude/hooks/session-start.sh
@@ -87 +87 @@
-... 10 or more means suggest /retro.
+... 10 or more means a retro is due.
```

(0 net lines.)

**Expected effect:** no command or comment still tells a session to only suggest, and the applied proposals stay revertable one by one.

**Measure:** `improve:` commits that bundle a retro and an applied proposal (0 so far; target 0); tasks since the last retro when it runs (11; target 15 or fewer).

## #68 Delete BACKLOG's finished 2026-12-10 entries (15 lines)

**Class:** small (a work list, not a rule; the entries stay in git).

**Problem and evidence:** BACKLOG.md is 91 lines and 16.2 KB, and every new session reads it (the `/handoff` prompt's step 3). Its Done section still holds 15 entries dated 2026-12-10 or earlier, each merged or closed ("v1.17.0 released", "Niche songs", "The Tarab check", the audit batches, "Hydrogen first by ear", "#668"), none of which a session acts on. CLAUDE.md says to keep the backlog short, and the file already ends "Older entries: see git history of this file". I did not touch the "Decisions while Adam was away" blocks: a handoff copies those into HANDOFF, and I could not confirm each one is there.

**Change:** in `.claude/BACKLOG.md`, delete the bullets of the Done section from `- **v1.17.0 released** (2026-12-10, #791)` down to and including `- **A busy second listen gives the settle back** (#668)`; keep the 2026-12-14 entries above them and the "Older entries" line.

**Expected effect:** about 5 KB (about 1.3k tokens) fewer on every session start and every `/handoff`.

**Measure:** BACKLOG.md size (16.2 KB; target under 12 KB); no later session asks for a deleted entry.

# Still waiting from retro 14

## #62 Roll the retro 9–12 notes and the settled #1–#26 rows in CHANGELOG.md into two paragraphs (retro 13's #59, carried)

**Class:** needs-Adam (it deletes the retro's own records). This is the retro's deletion.

**Problem and evidence:** CHANGELOG.md is 55,340 bytes (133 lines), up from 48,974 at retro 13 and above the 47.8 KB that retro 12's #54 reached; every retro reads it whole. The "Retro 12 note" to "Retro 9 note" paragraphs (about 9 KB) were used as their findings became rules; no retro since cites a figure from them. The 28 rows dated 2026-12-09 or earlier (rows "#24" down to "#1", about 14 KB) were each measured at least once and kept; `git log --grep "^improve:"` gives each sha for a revert. After retro 13's note, this retro's note and rows add about 3 KB more.

**Change:** delete the four note paragraphs "Retro 12 note:", "Retro 11 note:", "Retro 10 note:", "Retro 9 note:" (and the blank lines between them), and the 28 table rows from `| 2026-12-09 | #24 |` to `| 2026-11-28 | #1 |`. Put these in their place (the scoreboard, the Retro 13 and 14 notes and the rows dated 2026-12-10 and later stay):

```diff
--- a/.claude/improve/CHANGELOG.md
+++ b/.claude/improve/CHANGELOG.md
-Retro 12 note: ... Retro 11 note: ... Retro 10 note: ... Retro 9 note: ...   (4 paragraphs)
+Retros 9–12 (2026-12-10 to 12-12), rolled up by retro 14: pass rate 9% to 36%, rework 0.58 to 0.8 a task, builders 0 of 8 first-pass at the end, corrections 1 then 3 (all on `/handoff`), each with its rule in the same task. Recurring causes: stale docs and an ADR behind its own code (the grep rules), a check that passed without proving anything (the show-it-red rule), builders out of turns (the hand-back-by-turn-30 rule). Full notes: `git log -p -- .claude/improve/CHANGELOG.md`.
-| 2026-12-09 | #24 | ... |     (the 28 rows from #24 to #1)
+| 2026-11-28 to 2026-12-09 | #1 to #26 and Adam's asks | the 28 rows are rolled up by retro 14; each was measured and kept. Still "no data" at their last verdict: #14 (e2e never reuses a preview server) and #25 (the reviewer flags a rule-file edit outside `improve:`). Shas: `git log --grep "^improve:" --since 2026-11-28 --until 2026-12-10` | | |
```

**Expected effect:** about 23 KB (about 6k tokens) fewer on every retro read, and a file whose notes are the last two retros. About 40 lines fewer in `.claude/improve/` (not in the prompt-line count). Nothing is lost that git doesn't keep.

**Measure:** CHANGELOG.md size (55,340 bytes; target under 35 KB after this retro's additions); retro tokens per run (log it when known); no later retro asks for a deleted figure.

## #63 Delete `agent-architect`: the orchestrator applies a proposal's diff and makes agents itself, with `reviewer` checking

**Class:** needs-Adam (removes an agent and changes orchestrator rules). The team goes from 7 to 6, still inside the 6 to 10 range.

**Problem and evidence:** CLAUDE.md says three times that `agent-architect` applies small proposals and makes agents (step 4, "Who queries", the Small bullet), and `/improve` step 4 says it. In practice it ran on 6 of the 192 rows, the last on 2026-12-12 (row "Retro 11 small proposals"); since 2026-12-10, 2 of 6 retro applications used it. The other 4, and all 13 or more rule commits since retro 13 (`1e5fa0d` to `d10cb91`), were written inline by the orchestrator, and row "Retro 9's small proposals" records why ("cheaper than agent-architect for one-line prompt edits"). It has made no agent since the roster was settled (0 new agents in the 192 rows; the deleted ones, `tester`, `scribe` and `scout`, were removed by retro proposals). So the rule is ignored in most cases, and 23 prompt lines plus an Opus agent description are loaded for a role nobody calls. Its checks are not lost: `reviewer` already checks every `improve:` commit against the hard limits.

**Change:**

```diff
--- a/.claude/CLAUDE.md
+++ b/.claude/CLAUDE.md
@@ -70 +70 @@
-4. Carry it out, with independent tasks in parallel (at most about 4 at once). If no agent fits, have `agent-architect` make or change one first.
+4. Carry it out, with independent tasks in parallel (at most about 4 at once). If no agent fits, make or change one yourself (`.claude/agents/` and ROSTER, as an `improve:` commit that `reviewer` checks).
@@ -87 +87 @@
-- **Who queries:** the orchestrator, `architect`, `agent-architect`, `cleanup` and `reviewer` (...
+- **Who queries:** the orchestrator, `architect`, `cleanup` and `reviewer` (...
@@ -94 +94 @@
-  - **Small** (clarify a prompt, add a project fact, adjust a description): apply via `agent-architect`, then tell Adam in one line. Allowed under `/away`.
+  - **Small** (clarify a prompt, add a project fact, adjust a description): apply the proposal's exact diff yourself, then tell Adam in one line. Allowed under `/away`.
```

```diff
--- a/.claude/commands/improve.md
+++ b/.claude/commands/improve.md
@@ -10 +10 @@
-4. Have `agent-architect` apply exactly the proposal's diff, nothing more.
+4. Apply exactly the proposal's diff yourself, nothing more.
```

```diff
--- a/.claude/agents/ROSTER.md
+++ b/.claude/agents/ROSTER.md
@@ -3 +3 @@
-... Keep this file current: `agent-architect` updates it whenever an agent changes.
+... Keep this file current whenever an agent changes.
@@ -14 +13,0 @@
-| `agent-architect` | opus / medium | read + edit, Bash (`graphify` only) | `ponytail` | A new or changed agent when the roster has a gap |
@@ -19 +18 @@
-- **Long runners** (`architect`, `agent-architect`, `reviewer`, `builder`) carry ...
+- **Long runners** (`architect`, `reviewer`, `builder`) carry ...
@@ -29 +28 @@
-- The team is 7 agents (the range is 6–10); ...
+- The team is 6 agents (the range is 6–10); a new agent: frontmatter fields in exact camelCase (`name`, `description`, `model`, `effort`, `tools` least privilege, `skills`, `maxTurns`; `memory: project` only where it earns its cost), haiku for lookups, sonnet for routine and careful work, opus for architecture, every code-writing agent preloads `ponytail` and says it never cuts tests; ...
```

and delete `.claude/agents/agent-architect.md`. The apply must grep `.claude/`, `docs/` and `tests/` for `agent-architect` afterwards (FEATURE-MAP and the write-guard tests may name it; the current grep of `.claude/` finds only the lines above).

**Expected effect:** about 23 fewer lines in `.claude/agents/` (195 to about 173), one fewer agent description in every session, and a rule that matches what happens.

**Measure:** prompt lines (303 to about 281); `/improve` runs that need a different agent (target 0); `improve:` commits that go through `reviewer` (all, as now).
