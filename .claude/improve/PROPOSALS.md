# Proposals: retro 16, 2026-12-22

**Data:** 10 task rows since retro 15 (LOG rows "W244" to "W251"), all planning, design or setup: 0 builder rows, no app code. Reviewed 2 of 10 (W244 and W247's plans, both `rework`); 8 have no reviewer. Rework 6 of 10 (0.6), 1 failed (W247 started without the team). Subagent tokens about 385k on the 2 costed rows, a lower bound. Prompt lines 304.

**Scoreboard line (also in CHANGELOG.md):** 10 tasks since retro 15 (213 in all); first-time pass 0 of 2 reviewed; rework 0.6; about 190k a costed row (2 rows only); prompt lines 304.

**Corrections from Adam since retro 15: 4, each with its rule commit.**
- W247 started without the team (address in the wrong letter case): `0e37028`.
- A prompt asked for quick, "just enough" research: `4680c7f`, `3f17a49`.
- A new design drawn when he asked for a rework: `867cc09`.
- One version of the people drawn when he asked for them reworked: `d700e4d`. This is the second time on the samples rule in one day (the first rule covered a whole look, not a part), so #69 is on top. No identical repeat since `d700e4d`; his pick is pending.

**Held:** "Fresh sessions" (W250 and W251 each handed off at the second compaction).

**To do, not a proposal:** `4680c7f` and `3f17a49` (two CLAUDE.md edits) reached `dev` in PR #1031 with no reviewer logged, and the reviewer is the only check of the hard limits. `867cc09` and `d700e4d` are still on the work branch. The docs PR's reviewer brief should name all four.

## #69 The visual-work rule: say the samples rule once, and fix its stale picture

**Class:** small (a project fact and a clarification; every requirement stays).

**Problem and evidence:** the paragraph sends a redesign to "the newest picture he liked (now `docs/design/home-v1`)", which is Your House. Since 2026-12-22 the approved look is A3 in `docs/design/redrawn-v0/` (HANDOFF 249), so a session following the rule starts from the wrong picture. The samples requirement was also written in two halves after two corrections (`867cc09`, then `d700e4d` for "one part"), ending in a history of what was missed that LOG and CHANGELOG already hold.

**Change:** in `.claude/CLAUDE.md`, replace the whole **Visual work:** paragraph.

```diff
--- a/.claude/CLAUDE.md
+++ b/.claude/CLAUDE.md
-**Visual work:** always screenshot ... When he asks for a look to be reworked, ... (now `docs/design/home-v1`), and show two or three samples of one screen before drawing the rest; the same holds for one part of an approved look ... all missed).
+**Visual work:** always screenshot what you draw (`docs/design/concept-v0/tools/render.js`) and look at it before showing Adam. To rework a look, or one part of it (the people, the signs): first say in one line what stays (places, layout, functions, the cartoon spirit) and what is redrawn, start from the newest picture he liked (look A3, `docs/design/redrawn-v0/`; its people were refused), and show two or three samples that differ in kind, never the refused one smoothed, on one screen before drawing the rest (Adam, 2026-12-21).
```

(0 net lines, shorter text.)

**Expected effect:** one trigger covers a look and a part of one, and it points at the right picture.

**Measure:** redirects from Adam per design ask before he picks (3 before `867cc09`, 1 on the people; target 0).

## #70 Pictures fill the context: survey through a subagent, check on one sheet

**Class:** needs-Adam (an orchestrator rule in CLAUDE.md).

**Problem and evidence:** W250: "Two compactions before one step was finished: reading the whole kit and 108 screenshots in one context filled it". W251, already using contact sheets: "Two compactions again: pictures fill the context". HANDOFF 250 and 251 both say "moved to a fresh session at the second compaction". The caller reports W248 did too; the LOG and HANDOFF don't record it. The Budget rule already delegates "lookups whose file dumps would fill your context", and nothing says pictures count.

**Change:**

```diff
--- a/.claude/CLAUDE.md
+++ b/.claude/CLAUDE.md
@@ Budget line, after "... and lookups whose file dumps would fill your context." @@
+ Pictures are such a dump, each one kept for every later step: have a subagent look through many screens and return a list with their paths; check your own on one contact sheet per round; open a single picture or crop only for what needs a close look (every figure, before Adam sees it).
```

(0 net lines; the rest of the line is unchanged, so #65 still applies.) The close look at figures stays, from W248's lesson, so nothing is checked less.

**Expected effect:** a drawing session finishes its step before the second compaction.

**Measure:** drawing sessions that hit two compactions inside one step (2 of 2 recorded; target 0), from the HANDOFF item headers; faults Adam finds in a picture that the sheet missed (should not rise).

## #71 Delete BACKLOG's two "Decisions while Adam was away" blocks (they are in HANDOFF)

**Class:** small (a work list, not a rule).

**Problem and evidence:** every new session reads BACKLOG (the handoff prompt, step 3). It is 14.8 KB; #68 aimed under 12 KB and missed. The blocks dated 2026-12-10 and 2026-12-12 are copied word for word in HANDOFF items 231 and 232 (lines 1300-1320), which is where `/handoff` step 2 puts them. Retro 15 left them because it couldn't confirm that; I checked. The "admin dashboard's last issues" line under In progress ends in "Done", and #861 is also in list 1.

**Change:** in `.claude/BACKLOG.md`:

```diff
--- a/.claude/BACKLOG.md
+++ b/.claude/BACKLOG.md
-- The admin dashboard's last issues (W237): PR #894 merged 2026-12-13; ... Done; #861 waits for the keeper's room (Adam's b, 2026-12-14).
-## Decisions while Adam was away (2026-12-12, /away)
-  ... (every line down to, not including, "## Done", both blocks)
```

**Expected effect:** about 5 KB less on every session start.

**Measure:** BACKLOG.md size (14.8 KB; target under 10 KB).

## #72 End the sonnet `/away` trial

**Class:** needs-Adam (a model choice).

**Problem and evidence:** `a50896e` (2026-12-12) started `/away` sessions on sonnet as a trial, to compare first-pass rate and tokens. Five tasks have run: #814 and #815 `rework`, #816 `first-pass`, #937 and #819 `fixed-after-review`. That is 1 of 5 against about 20% on Opus then (retro 13), so no difference either way, and the saving it was for was never measured (the session's own tokens aren't counted). Retro 13 said "Adam decides", and it never reached BACKLOG's question list. A neutral change stays only if it simplifies, and this one adds a special case. It also fits his 2026-12-21 rule that the budget decides who does the work, never how well. Thin data: if he wants the saving, keep it and close the trial as kept.

**Change:**

```diff
--- a/.claude/commands/handoff.md
+++ b/.claude/commands/handoff.md
-   - `model`: `sonnet` for an `/away` run Adam started (the trial he OK'd on 2026-12-12), otherwise this session's model;
+   - `model`: this session's model;
--- a/.claude/BACKLOG.md
+++ b/.claude/BACKLOG.md
-- **Token audit** (2026-12-12): done, PRs #811 and #812; the next `/away` is the sonnet trial (HANDOFF 231).
```

**Expected effect:** one model rule for every session, and no open trial.

**Measure:** first-time pass on `/away` rows (1 of 5; should not fall).

# Still waiting (not filed again; kept so `/improve <n>` can apply them)

## #64 A fix for a reported bug or crash fails review unless the brief gives its measured cause

**Class:** needs-Adam. From retro 15: five reviewer runs (about 230k) on guessed fixes of one iPhone crash.

```diff
--- a/.claude/agents/reviewer.md
+++ b/.claude/agents/reviewer.md
@@ -23,0 +24 @@
+- **A fix for a bug or crash Adam reported:** the brief must say what caused it and how that was shown (a test that fails without the fix, a measurement, a repro; for a device we can't reach, CLAUDE.md's Performance and ops rule). A fix on a guess is CHANGES NEEDED, whatever else passes.
```

**Measure:** reported-bug rows that Adam reports again (target 0); reviewer tokens per bug row.

## #65 Inline builds read `builder.md` first

**Class:** needs-Adam. From retro 15: #937 and #819, built inline, missed what `builder.md` lists.

```diff
--- a/.claude/CLAUDE.md
+++ b/.claude/CLAUDE.md
@@ Budget line @@
-Do small, clear work yourself.
+Do small, clear work yourself, to the same rules as the builder's: read `agents/builder.md` before you build inline, and run its checks before `reviewer`.
```

**Measure:** first-time pass on inline code rows (0 of 2 at retro 15).

## #67 (the rest) The hook's stale comment

**Class:** needs-Adam (a hook; comment only). `retro.md` and `scoreboard.md` were applied (`c4a49ee`).

```diff
--- a/.claude/hooks/session-start.sh
+++ b/.claude/hooks/session-start.sh
@@ -87 +87 @@
-... 10 or more means suggest /retro.
+... 10 or more means a retro is due.
```

## #62 Roll the retro 9–12 notes and the settled #1–#26 rows in CHANGELOG.md into two paragraphs

**Class:** needs-Adam (it deletes the retro's own records). CHANGELOG.md was 55 KB at retro 14 and is about 66 KB now.

**Change:** in `.claude/improve/CHANGELOG.md`, delete the four paragraphs "Retro 12 note:" to "Retro 9 note:" and the table rows from `| 2026-12-09 | #24 |` to `| 2026-11-28 | #1 |`, and put these in their place (the scoreboard, the later notes and the rows dated 2026-12-10 and later stay):

```diff
+Retros 9–12 (2026-12-10 to 12-12), rolled up by retro 14: pass rate 9% to 36%, rework 0.58 to 0.8 a task, builders 0 of 8 first-pass at the end, corrections 1 then 3 (all on `/handoff`), each with its rule in the same task. Recurring causes: stale docs and an ADR behind its own code (the grep rules), a check that passed without proving anything (the show-it-red rule), builders out of turns (the hand-back-by-turn-30 rule). Full notes: `git log -p -- .claude/improve/CHANGELOG.md`.
+| 2026-11-28 to 2026-12-09 | #1 to #26 and Adam's asks | the rows are rolled up by retro 14; each was measured and kept. Still "no data" at their last verdict: #14 (e2e never reuses a preview server) and #25 (the reviewer flags a rule-file edit outside `improve:`). Shas: `git log --grep "^improve:" --since 2026-11-28 --until 2026-12-10` | | |
```

## #63 Delete `agent-architect`: the orchestrator applies a proposal's diff and makes agents itself

**Class:** needs-Adam (removes an agent). The team goes from 7 to 6. It ran on 7 of 203 rows at retro 15; 0 of the 10 since.

**Change:** delete `.claude/agents/agent-architect.md`, then grep `.claude/`, `docs/` and `tests/` for the name. Edit:

```diff
--- a/.claude/CLAUDE.md
-4. ... If no agent fits, have `agent-architect` make or change one first.
+4. ... If no agent fits, make or change one yourself (`.claude/agents/` and ROSTER, as an `improve:` commit that `reviewer` checks).
-- **Who queries:** the orchestrator, `architect`, `agent-architect`, `cleanup` and `reviewer` (...
+- **Who queries:** the orchestrator, `architect`, `cleanup` and `reviewer` (...
-  - **Small** (...): apply via `agent-architect`, then tell Adam in one line. Allowed under `/away`.
+  - **Small** (...): apply the proposal's exact diff yourself, then tell Adam in one line. Allowed under `/away`.
--- a/.claude/commands/improve.md
-4. Have `agent-architect` apply exactly the proposal's diff, nothing more.
+4. Apply exactly the proposal's diff yourself, nothing more.
--- a/.claude/agents/ROSTER.md
-... Keep this file current: `agent-architect` updates it whenever an agent changes.
+... Keep this file current whenever an agent changes.
-| `agent-architect` | ... |
-- **Long runners** (`architect`, `agent-architect`, `reviewer`, `builder`) carry ...
+- **Long runners** (`architect`, `reviewer`, `builder`) carry ...
-- The team is 7 agents (the range is 6–10); the log, retro and `/improve` rules are in ...
+- The team is 6 agents (the range is 6–10); a new agent: frontmatter fields in exact camelCase (`name`, `description`, `model`, `effort`, `tools` least privilege, `skills`, `maxTurns`; `memory: project` only where it earns its cost), haiku for lookups, sonnet for routine and careful work, opus for architecture, every code-writing agent preloads `ponytail` and says it never cuts tests; the log, retro and `/improve` rules are in ...
```

**Measure:** prompt lines (304 to about 282); `improve:` commits that go through `reviewer` (all).
