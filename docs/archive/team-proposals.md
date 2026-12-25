# Proposals: retro 17, 2026-12-22

> **Archived 2026-12-22.** Kept as history; not updated and not a source of rules. Now: [STATUS](../process/STATUS.md) and [the asks](https://github.com/Adamzvulun/Liron/issues?q=is%3Aissue+is%3Aopen+label%3Aask+sort%3Acreated-asc).

**Data:** 10 task rows since retro 16 (LOG rows "W252" to "#1051"): 1 planning, 9 builds, all done inline, 0 `builder` calls. All 10 had a reviewer; 1 first-pass (#1034), 9 `rework`, 0 failed. Subagent tokens about 2,038k, all reviewers (a resumed call's last figure taken as its total; inline work is not counted). About 152k of review per build row, against about 55k a review at retros 14 and 15. Prompt lines 304.

**Scoreboard line (also in CHANGELOG.md):** 10 tasks since retro 16 (223 in all); first-time pass 1 of 10 (10%); rework 0.9; about 204k a task (152k on build rows); prompt lines 304.

**Corrections from Adam since retro 16: 2, both on the W252 row, each with its rule commit.**
- Cream boards and a new landing layout decided while he was away: `527d6c6`.
- "The people you showed me" guessed to be sample 1: `f2b436d`.

No repeat since (HANDOFF 253 to 257 record no new message from him beyond "Continue").

**For Adam's waiting list:** #65 (inline builds read `builder.md`) now has much more behind it: 8 of 9 inline build rows were reworked (it was filed on 2 of 2). Several of those faults are on `builder.md`'s list or in CLAUDE.md already (a red test per check, grep the docs for old wording).

## #73 Put the restyle lessons where the next build reads them

**Class:** small (project facts added to the local checks; nothing is checked less).

**Problem and evidence:** the dark wood work goes on (#1052, #1053, #996, then #964), and the restyle rows keep failing review on the same kind of thing. LOG #995: a column that left words 20 px at 320 px, and small-phone fixes dropped by a rewritten style sheet. #994: a `display` change broke buttons with elements inside. #1038: a global class also reaching `welcome/`. #995's list was written only in HANDOFF 256 ("For #1051 to #1053"); item 257 doesn't repeat it, and a new session is told to read only the item before its own.

**Change:** `docs/process/CI.md`, *Locally*, two bullets after "**Code changes** add Playwright ...".

```diff
--- a/docs/process/CI.md
+++ b/docs/process/CI.md
@@ Locally, after the "**Code changes**" bullet @@
+- **A screen restyled** is also looked at at 320 and 375 px, and with larger browser text. Before rewriting a style sheet, list its media queries and `overflow-wrap` rules and keep them. Before changing a shared part's `display`, list the buttons with elements inside and look at each. Grep a new global class name in `src/core/welcome/`. A spec that sets a phone width goes on `PHONE_SPECS`.
+- One vitest run at a time (some suites are close to their timeout). For before-and-after pictures from a copied tree, compare the copy with the tree first.
```

**Expected effect:** the next restyle issues find these before review, not in a second round.

**Measure:** first-time pass on restyle rows (0 of 4: #1038, #994, #995, #1051).

## #74 The reviewer returns a verdict before its turns run out, and says what it didn't read

**Class:** small (clarifies a prompt; it makes the gate stricter).

**Problem and evidence:** LOG #995 and #1051 both say "stopped at 25 turns", each then resumed; HANDOFF 256: "46 files used up its 25 turns". The v1.17.0 release review ran out the same way (retro 10 note). A stopped review has no verdict, and nothing says which files it covered. Separately, rows W247 and #991 both note that the reviewer can't run `gh`, so the issue's text must be in the brief; its prompt doesn't say so.

**Change:**

```diff
--- a/.claude/agents/reviewer.md
+++ b/.claude/agents/reviewer.md
@@ line 13, end of the paragraph @@
-Don't try tsc, eslint or prettier: their results come from the brief, and if they're missing, say so in what you did not check.
+Don't try tsc, eslint, prettier or `gh`: the check results and the issue's text come from the brief, and if they're missing, say so in what you did not check.
@@ after the "**Adam's corrections:**" bullet @@
+- **Turns:** you have 25. In a large diff read the source and tests first, and by turn 20 give the verdict. Name every changed source, test or doc file you didn't read; if there is one, the verdict is CHANGES NEEDED, so those get a second review.
```

(+1 line.)

**Expected effect:** no review ends without a verdict, and an unread file can't pass.

**Measure:** reviews stopped at the turn cap (2 of 10 rows; target 0); reviewer tokens per build row (152k; should not rise).

## #75 `/handoff` says that a chain of sessions stops at 8

**Class:** small (a project fact in a command).

**Problem and evidence:** HANDOFF 256: this session "is the 6th in a chain of at most 8 that each started the next. W257 and W258 can still start; after that Adam starts one with a pasted prompt". Item 257 doesn't repeat it, so W258, the last of the chain, would not learn it from its own reading and `handoff.md` tells it to call `create_session`.

**Change:**

```diff
--- a/.claude/commands/handoff.md
+++ b/.claude/commands/handoff.md
@@ step 3, after the "A question goes along only if ..." bullet @@
+   - **A chain is at most 8 sessions,** each started by the one before (HANDOFF 256). The 8th doesn't call `create_session`: it writes *The prompt* into `docs/process/next-session-prompt.md`, pushes and tells Adam to paste it. Each HANDOFF item says its place in the chain.
```

(A command, not counted in prompt lines.)

**Expected effect:** the build doesn't stop on a refused `create_session` with no prompt ready.

**Measure:** handoffs that fail on the chain limit, or stall with no prompt for Adam (target 0).

## #76 The visual-work rule points at a superseded picture: name the README's Status line, and drop two stories

**Class:** small (a project fact; every requirement and date stays).

**Problem and evidence:** the rule says to start from "look A3 and its people". Adam has since approved B2, the same look in dark wood (`docs/design/redrawn-v0/README.md`, Status), and the README says the panels in A3 are an earlier trial. This is the fault #69 fixed, back within a day because the rule names a picture. The two newest sentences also carry their stories, which CHANGELOG and LOG already hold.

**Change:** in `.claude/CLAUDE.md`, three replacements inside the **Visual work:** paragraph.

```diff
--- a/.claude/CLAUDE.md
+++ b/.claude/CLAUDE.md
-start from the newest picture he liked (look A3 and its people, `docs/design/redrawn-v0/`), and show
+start from the newest picture he approved (named on the Status line of `docs/design/redrawn-v0/README.md`), and show
-as a sample first (Adam, 2026-12-22: the dark wood turned cream and the landing page rebuilt without asking).
+as a sample first (Adam, 2026-12-22).
-before drawing or planning on one (2026-12-22: "the people you showed me" was guessed, and every screen drawn twice).
+before drawing or planning on one (Adam, 2026-12-22).
```

(0 net lines, shorter text.)

**Expected effect:** the pointer stays right when the next look is approved.

**Measure:** screens drawn from the wrong picture (target 0); CLAUDE.md size (20,898 bytes; should fall).

## #77 Delete BACKLOG's finished list-1 entries and Done notes

**Class:** small (a work list, not a rule).

**Problem and evidence:** every new session reads BACKLOG. It is 10.6 KB; #71 aimed under 10. Most of list 1's 13 entries are built or done. Its item 0 still calls the finished keeper's room "Adam's open epic" while his open work is the new look (In progress), and item 2 points at "question 1 in list 2", which no longer exists. #820, #821, #947 and #825 to #829 are still open (HANDOFF 242, 243) and stay.

**Change:** in `.claude/BACKLOG.md`:
1. In list 1, replace everything from "Adam, 2026-12-10: work autonomously" down to, not including, "## 2." with:

```diff
+Adam, 2026-12-10: work autonomously; a question that isn't major is decided as he would (CLAUDE.md, *Work autonomously*). Older work: it waits while his open work above is open, and after that only what he names.
+- #844's leftover: time `api/admin.ts`'s 5 s invite timeout with one real Accept on dev.
+- Maknuune: #820, #821 (example sentences), #947 (four cards' Latin), then epic #825 (#826–#829).
+- #646, the flaky chest test: waits on its next failure, with a trace.
+- #137 (the phone's speed; Adam's feel is the final check), #727 (development tools' advisories), and #719 (Lighthouse) after the release.
```

2. Add as the first bullet of list 3:

```diff
+- **The release** (#861): his go, best before step 4 of the build order. The keeper's room, built on dev, ships with it.
```

3. Under "## Done", delete every bullet except "Older entries: see git history of this file."

**Expected effect:** about half the file, and no stale "open epic" to mislead a session.

**Measure:** BACKLOG.md size (10.6 KB; target under 7 KB).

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

**Class:** needs-Adam. From retro 15: #937 and #819, built inline, missed what `builder.md` lists. Retro 17: 8 of 9 inline build rows were reworked.

```diff
--- a/.claude/CLAUDE.md
+++ b/.claude/CLAUDE.md
@@ Budget line @@
-Do small, clear work yourself.
+Do small, clear work yourself, to the same rules as the builder's: read `agents/builder.md` before you build inline, and run its checks before `reviewer`.
```

**Measure:** first-time pass on inline code rows (1 of 9 at retro 17).

## #70 Pictures fill the context: survey through a subagent, check on one sheet

**Class:** needs-Adam (an orchestrator rule in CLAUDE.md).

**Problem and evidence:** W250: "Two compactions before one step was finished: reading the whole kit and 108 screenshots in one context filled it". W251, already using contact sheets: "Two compactions again: pictures fill the context". HANDOFF 250 and 251 both say "moved to a fresh session at the second compaction". The Budget rule already delegates "lookups whose file dumps would fill your context", and nothing says pictures count.

**Change:**

```diff
--- a/.claude/CLAUDE.md
+++ b/.claude/CLAUDE.md
@@ Budget line, after "... and lookups whose file dumps would fill your context." @@
+ Pictures are such a dump, each one kept for every later step: have a subagent look through many screens and return a list with their paths; check your own on one contact sheet per round; open a single picture or crop only for what needs a close look (every figure, before Adam sees it).
```

(0 net lines; the rest of the line is unchanged, so #65 still applies.) The close look at figures stays, from W248's lesson, so nothing is checked less.

**Measure:** drawing sessions that hit two compactions inside one step (2 of 2 recorded; target 0), from the HANDOFF item headers; faults Adam finds in a picture that the sheet missed (should not rise).

## #72 End the sonnet `/away` trial

**Class:** needs-Adam (a model choice).

**Problem and evidence:** `a50896e` (2026-12-12) started `/away` sessions on sonnet as a trial, to compare first-pass rate and tokens. Five tasks have run: #814 and #815 `rework`, #816 `first-pass`, #937 and #819 `fixed-after-review`. That is 1 of 5 against about 20% on Opus then (retro 13), so no difference either way, and the saving it was for was never measured. A neutral change stays only if it simplifies, and this one adds a special case. Thin data: if he wants the saving, keep it and close the trial as kept.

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

**Measure:** first-time pass on `/away` rows (1 of 5; should not fall).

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

**Class:** needs-Adam (it deletes the retro's own records). CHANGELOG.md was 55 KB at retro 14 and is about 68 KB now.

**Change:** in `.claude/improve/CHANGELOG.md`, delete the four paragraphs "Retro 12 note:" to "Retro 9 note:" and the table rows from `| 2026-12-09 | #24 |` to `| 2026-11-28 | #1 |`, and put these in their place (the scoreboard, the later notes and the rows dated 2026-12-10 and later stay):

```diff
+Retros 9–12 (2026-12-10 to 12-12), rolled up by retro 14: pass rate 9% to 36%, rework 0.58 to 0.8 a task, builders 0 of 8 first-pass at the end, corrections 1 then 3 (all on `/handoff`), each with its rule in the same task. Recurring causes: stale docs and an ADR behind its own code (the grep rules), a check that passed without proving anything (the show-it-red rule), builders out of turns (the hand-back-by-turn-30 rule). Full notes: `git log -p -- .claude/improve/CHANGELOG.md`.
+| 2026-11-28 to 2026-12-09 | #1 to #26 and Adam's asks | the rows are rolled up by retro 14; each was measured and kept. Still "no data" at their last verdict: #14 (e2e never reuses a preview server) and #25 (the reviewer flags a rule-file edit outside `improve:`). Shas: `git log --grep "^improve:" --since 2026-11-28 --until 2026-12-10` | | |
```

## #63 Delete `agent-architect`: the orchestrator applies a proposal's diff and makes agents itself

**Class:** needs-Adam (removes an agent). BACKLOG recommends "no for now". The team would go from 7 to 6.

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
