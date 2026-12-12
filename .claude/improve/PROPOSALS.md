# Proposals: retro 12, 2026-12-12

**Data:** 11 task rows since retro 11 (rows "#757 four odd videos" through "/handoff stall"). Thin: 6 of the 11 are inline work by the orchestrator, 3 are Adam's corrections of one command, and only 2 are builder calls. By the legend, 1 of 6 reviewed rows is first-pass (row "Retro 11 small proposals", and `3aa3ac77`, a "retro 11 review" fix, says it wasn't, so 0 of 6 if corrected). 8 of 11 had rework (0.73), 0 failed. Tokens known: about 564k, about 51k a task, down from ~115k, but a lower bound (two reviewers and all inline work uncounted) and half the rows are inline. The two haiku `claude-code-guide` calls of the token audit took 227k (40%). 2 of 11 Result cells are off the legend ("done", "pass"), against 10 of 10 before. The LOG is at 142 rows, under the 150 roll-up.

**Corrections from Adam since retro 11: 3, all on `/handoff`, each with its rule commit, none repeated word for word.**
- Row "First /handoff": the new session was told to wait, and answered in about 20 lines. Rule `ca09670`.
- Row "Sonnet /away session stopped at start": the new session started from an older cached clone and asked Adam about the missing sha. Rule `65eabb7`.
- Row "/handoff stall": Adam found the stall, not Claude. Rule `04ad5032`; `f9d2f1db` is its review fix.
The first two have one symptom, a new session that stops at the start, and each fix covered only the cause just seen. The third added a check by the sender. No handoff has run since, so none of the three is tested (#51 is the top proposal for that reason). `f9d2f1db` has no CHANGELOG row; retro 12 added it.

**Measured** (details in CHANGELOG.md):
- **Better, thin data:** #46 (2 builder calls reported at 23 and 30 tool calls, 0 at the cap, against 3 of 9; 64k a builder row against 103k), #48 (0 stale-base lessons), #50 (2 of 11 rows off the legend, against 10 of 10), the shortened correction hook `2eb8b3a` (3 corrections, all logged with `Correction:` and a sha).
- **Neutral, kept:** #47 (both builder rows had rework, none for the no-deck or shown-against-saved class), the reviewer's skill fix `2736c3c`, retro on sonnet `f8d2140` (this run is the check; the earlier sonnet retro cost 85k, the opus ones 97k to 127k).
- **No data, kept:** the four `/handoff` rows (`ca09670`, `65eabb7`, `04ad5032`, `b05b9dc`), compaction at 300k, the skills removed, the sonnet `/away` trial (one task, #814, rework).
- No change was worse, so nothing is reverted.

**Not proposed:**
- **Proposal #49** (`/improve` applies small diffs inline) still waits for Adam (BACKLOG list 3). The one `agent-architect` apply since (row "Retro 11 small proposals", 30k, 6 tool calls) was cheap, and the three correction rules were written inline as CLAUDE.md asks, so there is nothing new to add.
- **British words (rubbish, mobile) in #814's content**, caught by the reviewer in one round. One word in one row isn't a pattern, and the spelling test's list (`tests/spelling.test.ts:9`) is code, not a prompt. Revisit if another British term slips through.
- **The #814 review ran as `general-purpose`, not as `reviewer`** (row says so). One row, no cause recorded.
- **`architect`, at 0 calls in 128 rows:** it is the second escalation step, and removing an escalation rule is a hard limit.

## #51 `/handoff`: one prompt template, the duplicate clauses merged, and the HANDOFF "Latest" line moved with each handoff

**Class:** needs-Adam (a command). It is the retro's merge, and the answer to the three corrections.

**Problem and evidence:** the command was one commit on 2026-12-12 (`a50896e`, 12 lines) and took three corrections and one review fix in about 90 minutes (`ca09670`, `65eabb7`, `04ad5032`, `f9d2f1db`). Step 3's `prompt` bullet is now one line of about 1,400 characters, and it says "never otherwise: Claude can't give itself `/away`", "never hand off into idle" and "within `/away`'s hard limits" in separate clauses. Each correction patched the symptom Adam saw. A second gap no correction has reached: `docs/process/HANDOFF.md` line 3 still says "Start at item 230", while items 231 and 232 exist, and item 231's "Next step: nothing queued... Wait for Adam's next ask" is the idle handoff the command now forbids. The brief names the item number, so the stall is avoided today, but a fresh session that starts from CLAUDE.md's "read HANDOFF" lands on a stale pointer. Step 2 never says to move that line.

**Change:** the same rules, the `prompt` split into its three parts and the next-step rule given its own bullet. Every clause is kept.

```diff
--- a/.claude/commands/handoff.md
+++ b/.claude/commands/handoff.md
@@ -7 +7 @@
-2. Write the next HANDOFF item (...): what was done, open PRs, decisions (...), what waits for Adam, and the exact next step. Bring STATUS and BACKLOG up to date. Commit and push.
+2. Write the next HANDOFF item (...): what was done, open PRs, decisions (...), what waits for Adam, and the exact next step. Bring STATUS and BACKLOG up to date, and point the "Latest" line at the top of HANDOFF.md (line 3) at the new item. Commit and push.
@@ -11 +11,2 @@
-   - `prompt`: start with the reply's length limit ("Reply to Adam in at most 6 lines, then start work"), then "Continue Waymark on branch <branch>. Run `git pull origin <branch>` first (...), then check the session-start line and that `git log -1` shows <sha>; if it still doesn't, fetch and find it yourself before asking Adam. Read docs/process/STATUS.md and HANDOFF item <N>, then <the next step>." For an `/away` run Adam started, the next step is: "read `.claude/commands/away.md` and follow it, with all its limits, as his go". Never otherwise: Claude can't give itself `/away`. **Never hand off into idle** (Adam, 2026-12-12): the next step is a task to start at once, never "wait for Adam"; if BACKLOG list 1 is empty, it is: top up list 1 with real work (CLAUDE.md, *Real work only*), then work it down, deciding as Adam would, within `/away`'s hard limits (no `main`, no money, nothing irreversible).
+   - `prompt`, in this order: (1) "Reply to Adam in at most 6 lines, then start work." (2) "Continue Waymark on branch <branch>. Run `git pull origin <branch>` first (a new session can start from an older cached clone), then check the session-start line and that `git log -1` shows <sha>; if it still doesn't, fetch and find it yourself before asking Adam." (3) "Read docs/process/STATUS.md and HANDOFF item <N>, then <the next step>."
+   - **The next step is a task to start at once, never "wait for Adam"** (Adam, 2026-12-12). For an `/away` run Adam started it is "read `.claude/commands/away.md` and follow it, with all its limits, as his go". Otherwise Claude can't give itself `/away`: the step is to work BACKLOG list 1 down in order, deciding as Adam would, within `/away`'s hard limits (no `main`, no money, nothing irreversible); if list 1 is empty, top it up with real work first (CLAUDE.md, *Real work only*).
```

(`(...)` stands for the unchanged text inside the line.) The apply also sets HANDOFF.md line 3 to the current item once, a docs edit for the orchestrator.

**Expected effect:** the three parts of the brief can't be read as one clause, the next-step rule is stated once, and a fresh session finds the latest item by either route. +1 line, about -150 characters.

**Measure:** `Correction:` rows about `/handoff` (3 in this window; target 0); stalls Adam reports himself (target 0); scoreboard: average rework and first-time pass on the next handed-off session's rows.

## #52 The builder is told where privacy text lives, so a feature that sends data to a service updates every place

**Class:** small (adds a project fact to a prompt).

**Problem and evidence:** the same review finding in two builder rows 14 days apart. Row 15.4 (2026-11-28): "privacy lines must name every outside service". Row #785 (2026-12-12): "The guidebook page is the privacy promise: a change to what goes out must update guide.json too, and each page holds at most five sentences". The review fix `3c3316ab` is the second case: it adds "singing goes to Groq" to `content/core/guide.json`, `SongReview.tsx` and `api/understood.ts`, and remakes `docs/game/guide-words.md`. `builder.md` line 24 already says "Privacy text names every outside service that gets data", and #4 (retro 3) put it there, but it doesn't say where that text is, so the rule was met in one place and missed in the others. A grep by the service's name finds them: `Groq` is in 10 files under `src/` and `content/`.

**Change:**

```diff
--- a/.claude/agents/builder.md
+++ b/.claude/agents/builder.md
@@ -24 +24 @@
-- Privacy text names every outside service that gets data, and exactly what each one gets.
+- Privacy text names every outside service that gets data, and exactly what each one gets. When a feature sends data to a service, grep for the service's name and update every place that says what goes out: the guidebook page in `content/core/guide.json` (five sentences at most), the screen's own notice, and Settings → Services (LOG 15.4, #785).
```

**Expected effect:** the builder finds the privacy places by grep before review, so a feature that sends data out doesn't take a round for a missed line. +0 lines (the same line, longer).

**Measure:** review-fix commits that add or fix privacy text after a builder hand-back (2 in 24 days, both on a builder row; target 0); first-time pass on builder rows (0 of 8 since retro 10).

## #53 LOG rows name the main session's model when it isn't the default, so the sonnet `/away` trial can be judged

**Class:** small (clarifies a format).

**Problem and evidence:** Adam's trial (`a50896e`, HANDOFF 231) asks the next retro to compare first-pass rate and tokens per task on sonnet with Opus (2 of 10 first-pass, about 115k a task) and to keep or go back. One sonnet `/away` task has run, #814, and its LOG row says only "inline; reviewer sonnet (general-purpose)". I found it was the sonnet run in HANDOFF 232 ("/away run, 2026-12-12 (sonnet): #814 done"), not in LOG. The log's Agents column names a model for subagents but never for the main session, so later sonnet rows can't be told from Opus ones and the retro can't make the call Adam asked it to make. Retro 12's reading: one row, rework (British words), the reviewer's 75.6k; no verdict.

**Change:**

```diff
--- a/.claude/improve/LOG.md
+++ b/.claude/improve/LOG.md
@@ -5 +5 @@
-... Write the row once the last verdict is in, never with a placeholder. **Correction:** ...
+... Write the row once the last verdict is in, never with a placeholder. **Model:** when the main session isn't on the default model (the sonnet `/away` trial, HANDOFF 231), write it in Agents (`inline, sonnet`), so the retro can compare it with the Opus rows. **Correction:** ...
```

(`...` stands for the unchanged rest of line 5.)

**Expected effect:** after two or three sonnet `/away` runs the retro has rows to compare, and the trial gets its verdict instead of staying open. +0 lines.

**Measure:** rows from a sonnet session that name it (target all); then first-pass rate and tokens per task, sonnet against Opus, at the retro after three such rows.

## #54 Roll the retro 1–8 notes in CHANGELOG.md into a short summary

**Class:** needs-Adam (not a prompt; it deletes the retro's own records). This is the retro's deletion.

**Problem and evidence:** CHANGELOG.md is 47 KB (124 lines) and LOG.md 53 KB, and every retro reads both whole: about 25k tokens before any proposal, on top of the retro's own work. Lines 37–51 are the notes of retros 1–8 (eight paragraphs, about 9 KB). The scoreboard table above them holds their numbers, and each applied change's row holds the shas and the verdict. The notes' content has been used: their findings became rules (retro 3's grep-the-other-places rule `aa8a155`, retro 7's checklist `3b31707`, retro 8's show-it-red rule `c504e09`). Nothing in retros 9–12 cites a figure from those notes. `git log -p` keeps them.

**Change:** delete lines 37–51 ("Retro 8 note" through "Retro 3 note" and the "Retro 1 note" and "Retro 2 note" paragraphs, which sit lines 47–49) and put one paragraph in their place. The notes for retros 9, 10, 11 and 12 stay.

```diff
--- a/.claude/improve/CHANGELOG.md
+++ b/.claude/improve/CHANGELOG.md
@@ -37,15 +37,1 @@
-Retro 8 note: the 6 rework rows were 2 checks that passed without proving anything ...
-Retro 7 note: 7 of the 10 rework rows were inline work by the orchestrator plus one `reviewer` call ...
-Retro 6 note: pass rate is flat at 20–33% over five retros ...
-Retro 5 note: unreviewed rows: "ADR 0061" ...
-Retro 4 note: the 2 rows with no reviewer are the four design previews ...
-Retro 1 note: 2 rows is too few for a rate or a trend ...
-Retro 2 note: the three feature tasks are 73% of the tokens ...
-Retro 3 note: the pass rate counts only the 8 rows with a reviewer ...
+Retros 1–8 (2026-11-28 to 2026-12-10), rolled up by retro 12: first-time pass 20% to 40% from retro 2 on, rework 0.4 to 0.82 a task, tokens per task 43k to 177k (the scoreboard has each figure). Recurring causes: a fact changed in one doc and not where others restate it (retros 3, 5, 6; the grep rule in CLAUDE.md), `api/` edge cases in inline work (retro 7; the Data and APIs checklist), a check that passed without proving anything (retro 8; the show-it-red rule). Their full notes are in this file's git history (`git log -p -- .claude/improve/CHANGELOG.md`).
```

(Removed lines are listed by their first words; the apply deletes the eight paragraphs and the blank lines between them.)

**Expected effect:** about 9 KB (a fifth of the file, about 2k tokens) fewer on every retro read, and a file whose notes are the last three retros. about 13 lines fewer in `.claude/improve/` (not in the prompt-line count).

**Measure:** retro tokens per run (not known for most runs; log it when it is); CHANGELOG.md size (47 KB; target under 40 KB); no later retro asks for a deleted figure.
