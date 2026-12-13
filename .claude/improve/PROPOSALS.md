# Proposals: retro 13, 2026-12-13

**Data:** 24 task rows since retro 12 (rows "v1.18.0 release (#832)" through "Correction: no /handoff after two compactions"). 17 of them are the admin dashboard (#839–#859) built as one builder call, then a fix call, then a reviewer; 4 are the regulars road and the admin plan; 2 are Adam's corrections. 6 of 21 reviewed rows are first-pass (29%); 17 of 24 had rework (0.71); 0 failed. Subagent tokens: 3,275k over 23 rows (retro 12's own 133.5k excluded; a lower bound, the inline rows have no count), about 142k a task, up from ~51k, but retro 12's window was mostly inline. Builders 1,872k (57%) in 31 calls on 17 rows, 4 of 17 first-pass (24%, against 0 of 8 at retros 10–12), 13 of 17 rows with a second builder call; reviewers about 1,254k (38%); the admin plan's researcher and Explore calls 149k. The LOG is at 167 task rows: rolled up this run (see LOG.md's top).

**Scoreboard line (retro 13, also in CHANGELOG.md):** 24 tasks since retro 12; first-time pass 6 of 21 reviewed (29%); rework 0.71 (17 of 24); about 142k tokens per task (up from ~51k; a lower bound); prompt lines 301 (CLAUDE.md 106, agents 195; unchanged).

**Corrections from Adam since retro 12: 2, each with its rule commit.**
- Row "Adam: Don't ask me if you can run commands" (12-12): `f50583c2`. No repeat in 22 rows, but no row says a block happened either.
- Row "Correction: no /handoff after two compactions" (12-13): `1ac6092`. **It is the same ask as 12-12's "do it yourself when relevant"** (HANDOFF 231; CLAUDE.md "Fresh sessions", `a50896e`): the first rule said "after about two compactions, run `/handoff` yourself", the session ran five without noticing, and Adam asked. The second rule says it again, still as a thing to remember. That is the top proposal (#55), the same class as retro 8's "a rule that relies on remembering needs a mechanical trigger" (`4b57048`).
Neither correction row names a reviewer, and both rows are logged `rework`, not `unreviewed`. I read both diffs (`f50583c2`, `1ac6092`): neither weakens a test, a safety or escalation rule, or a permission.

**Measured** (details in CHANGELOG.md):
- **Better, thin data:** #51 (the one handoff since, `ca1a866`, moved HANDOFF's "Latest" line to item 234 and its next step is a task; 0 correction rows about `/handoff`), #54 (CHANGELOG 53.2 KB to 47.8 KB, but 48.97 KB now: the file regrows, see #59).
- **Neutral or no data, kept:** `1ac6092` (one session since, so the rule is untested), `f50583c2` (no asks in words logged), #52 (no builder row sent data to an outside service), the five other `/handoff` rows, compaction at 300k (measured 12-13: median context per step 152k against 244k, but the main session is still about 73% of all tokens), the removed skills.
- **Not met:** #53 (rows #815 and #816, from the sonnet `/away` session by HANDOFF 232–233, don't name the model; likely the session started before #53 landed). The sonnet trial has three rows (#814, #815, #816): 1 first-pass, 2 rework (British words, a hard-coded "Chapter 115", unchecked character names), reviewers 76k, 98k and about 60k. Against Opus (about 20% first-pass, reviewers about 50k) that is no visible difference, and the sessions' own tokens aren't counted: **inconclusive; Adam's call, not a retro proposal.**
- No change was worse, so nothing is reverted.

**Not proposed:**
- **A rule for parallel PRs** that touch the same files (`Admin.tsx`, `admin.css`, `isolation.test.ts`; two lessons, rows #842 and #859, plus about 15 "Merge dev" commits). It is the orchestrator's step 4, which is Adam's to change, and the merges cost no review round. Revisit if it costs one.
- **`architect`, at 0 calls in 152 rows:** the second escalation step; removing it is a hard limit.
- **The sonnet `/away` rows reviewed by `general-purpose`, not `reviewer` (3 of 3):** it followed the agent file each time, and no review was skipped. One cause, no harm seen.
- **A reviewer for `improve:` commits made on Adam's correction (2 in this window):** I checked both myself. If the next retro finds one that crosses a limit, it is a proposal.

## #55 A hook counts the compactions and says "run /handoff" at the second

**Class:** needs-Adam (a hook).

**Problem and evidence:** Adam corrected the same miss twice. 2026-12-12: "do it yourself when relevant" (HANDOFF 231), written as CLAUDE.md's "after about two compactions in one session ... run `/handoff` yourself". 2026-12-13: the session ran five compactions and he asked "shouldnt you have opened a new session after 2 compactions?" (row "Correction: no /handoff", `1ac6092`). Rewording the rule did not fix a failure of attention: a long session cannot notice what a summary hides. The measurement behind it: median context per step is 152k with the 300k compaction, against 244k before, yet the main session still uses about 73% of all tokens (81.9M of 112.5M). `.claude/settings.json` already runs `session-start.sh` on `compact` (its matcher is `startup|resume|clear|compact`), and the hook's output lands in the new context. So the trigger can be mechanical.

**Change:** `session-start.sh` reads the event's JSON, counts "compact" starts per session, and prints a reminder from the second. `[ -t 0 ]` keeps a hand run (no stdin) from blocking. The counter files sit in `graphify-out/`, which is in `.gitignore`.

```diff
--- a/.claude/hooks/session-start.sh
+++ b/.claude/hooks/session-start.sh
@@ -9,2 +9,4 @@
 ROOT="${CLAUDE_PROJECT_DIR:-$(pwd)}"
 LOG="$ROOT/graphify-out/session-start.log"
+# stdin is the event's JSON (source, session_id); there is none when the hook is run by hand.
+[ -t 0 ] || input=$(cat)
@@ -80,1 +82,10 @@
 # f. One status line.
+# g. Count compactions: "compact" is in this hook's matcher, so each one runs it again. From the
+# second, the reminder lands in the new context (CLAUDE.md, Fresh sessions).
+if printf '%s' "$input" | grep -q '"source": *"compact"'; then
+  sid=$(printf '%s' "$input" | grep -oE '"session_id": *"[^"]+"' | grep -oE '[^"]+"$' | tr -d '"')
+  cf="$ROOT/graphify-out/compactions-${sid:-unknown}"
+  n=$(( $(cat "$cf" 2>/dev/null || echo 0) + 1 )); echo "$n" >"$cf"
+  [ "$n" -ge 2 ] && echo "COMPACTION $n in this session: finish the step in hand, then run /handoff before any new work (CLAUDE.md, Fresh sessions)."
+fi
```

The apply must test it by hand with a sample payload (`echo '{"source":"compact","session_id":"t1"}' | bash .claude/hooks/session-start.sh`, twice, then delete `graphify-out/compactions-t1`) and confirm the field names against the hooks documentation: the diff assumes `source` and `session_id`, which I did not verify here.

**Expected effect:** the second compaction can't pass unnoticed, so a session ends with at most two. About +9 lines in a hook (not in the prompt-line count); CLAUDE.md's rule stays as it is.

**Measure:** compactions per session at each `/handoff` (target at most 2, the first measure being the 5 of 2026-12-13); `Correction:` rows about handoff timing (2 in 2 days; target 0); scoreboard: tokens per task.

## #56 The builder is told two admin-row findings: focus after an action, and a migration's version prefix

**Class:** small (adds two project facts to a prompt).

**Problem and evidence:** review-fix commits that name focus: `9a4558a` (#842), `36e03b6` (#850), `3ee402c` (#853), `d9183ee` (#859), `7b94c4e` (#852), and earlier `a61e865` (#803): 6 in 10 days, each after a builder hand-back that a reviewer then sent back, across 5 of the 13 admin rework rows (the lessons say "None", see #57). `builder.md` has no line on focus; CLAUDE.md names WCAG 2.2 AA only. Separately, `458f76a` (row "Admin migration order fix") moved a migration because dev's migrate job refused one dated before an already-applied one, after parallel PRs merged out of order.

**Change:**

```diff
--- a/.claude/agents/builder.md
+++ b/.claude/agents/builder.md
@@ -21 +21 @@
-- No blue backgrounds. Visual work: screenshot with `docs/design/concept-v0/tools/render.js` or Playwright and look at it.
+- No blue backgrounds. Visual work: screenshot with `docs/design/concept-v0/tools/render.js` or Playwright and look at it. A control that changes the view, confirms or deletes puts focus on its trigger or the new view's heading, and the e2e checks where focus is (6 review fixes: #803, #842, #850, #852, #853, #859).
@@ -22 +22 @@
-- Migrations are forward-only, each with its own version prefix, with RLS and functions per the existing pattern. A new table also goes ...
+- Migrations are forward-only, each with a version prefix later than the newest on `dev` (parallel PRs merge in order, and `db push` refuses an earlier one: #883), with RLS and functions per the existing pattern. A new table also goes ...
```

(`...` stands for the unchanged rest of the line.)

**Expected effect:** the builder meets the two findings before review, so an admin-style screen loses a round less often. +0 lines.

**Measure:** review-fix commits about focus after a builder hand-back (6; target 0); builder first-pass (4 of 17 here); a migrate job red for order (1; target 0).

## #57 A `rework` row's lesson names what the review found, never "None"

**Class:** small (clarifies a format in LOG.md).

**Problem and evidence:** 8 of the 17 rework rows say "None" (rows #846, #849, #848, #857, #854, #850, #853, #852), and they are the rows with the most calls (up to 4 per row). A retro that must name causes had to read the git history of `Review fixes` commits instead; that found the focus pattern in #56, which the LOG alone hid. The legend's Lesson text asks only for "the agents' Lessons lines", and the builder's "None is fine" carries straight in.

**Change:**

```diff
--- a/.claude/improve/LOG.md
+++ b/.claude/improve/LOG.md
@@ -5 +5 @@
-... **Model:** when the main session ...
+... A `rework` row's lesson names what the review found (the class of finding: a state, a doc, a guard); "None" is for `first-pass` rows. **Model:** when the main session ...
```

(`...` stands for the unchanged rest of the line.)

**Expected effect:** the next retro classifies every rework from the LOG, and a repeat shows up in the table before it shows up in git. +0 lines.

**Measure:** rework rows with the lesson "None" (8 of 17; target 0).

## #58 `/handoff` carries the transcript measurement, and CLAUDE.md points to it

**Class:** needs-Adam (a command and the orchestrator's rules).

**Problem and evidence:** CLAUDE.md's "Fresh sessions" says a change whose metric lives in the transcripts "is measured from them at the next `/handoff`", but `.claude/commands/handoff.md` has no such step (no match for "transcript" or "measure"). The command is what Claude reads when the moment comes, and an early lesson (2026-11-28) says the same: put a rule where its command lives, not only in a caller. The one measurement made so far (CHANGELOG row `62a238c`) was made after Adam asked for it, and the figures show why it matters: the 300k compaction cut the median context per step by 38%, but the share of the main session did not move.

**Change:**

```diff
--- a/.claude/commands/handoff.md
+++ b/.claude/commands/handoff.md
@@ -7 +7 @@
-2. Write the next HANDOFF item (...): ... Bring STATUS and BACKLOG up to date, and point the "Latest" line ... Commit and push.
+2. Measure this session from its transcript: the compactions, the median context per step, and the main session's share of all tokens against its subagents'. Write the result into the CHANGELOG row of each change whose metric it is, and into the HANDOFF item. Then write the next HANDOFF item (...): ... Bring STATUS and BACKLOG up to date, and point the "Latest" line ... Commit and push.
```

```diff
--- a/.claude/CLAUDE.md
+++ b/.claude/CLAUDE.md
@@ -61 +61 @@
-... A change whose metric lives in the transcripts (context per step, tokens) is measured from them at the next `/handoff`, its result written in its CHANGELOG row; a retro's "no data" doesn't close it (Adam, 2026-12-13).
+... A change whose metric lives in the transcripts is measured at each `/handoff` (its step 2) and the result written in its CHANGELOG row; a retro's "no data" doesn't close it (Adam, 2026-12-13).
```

(`...` and `(...)` stand for the unchanged text of those lines. The line number in CLAUDE.md is approximate: match on the text.)

**Expected effect:** the measurement happens in the one place the handoff reads, once per session, and CLAUDE.md says it in fewer words. +1 line in the command, about -10 words in CLAUDE.md.

**Measure:** CHANGELOG rows with a transcript metric that carry a measured result (target all); the handoff's measured line in each new HANDOFF item.

## #59 Roll the retro 9–12 notes and the settled retro 1–8 changes in CHANGELOG.md into one paragraph

**Class:** needs-Adam (it deletes the retro's own records). This is the retro's deletion.

**Problem and evidence:** CHANGELOG.md is 48,974 bytes (120 lines) and LOG.md was 60 KB; every retro reads both whole. #54 cut the notes of retros 1–8 (53.2 KB to 47.8 KB) and the file is already back above that, because each retro adds a note of about 2 KB and each change a row of 0.3 to 1.5 KB. The notes of retros 9–12 (lines 22–38, about 9 KB) were used as their findings became rules (the show-it-red rule `c504e09`, the base-sha command `c7fcc07`, the `/handoff` merge `a0fbd47`); no retro since cites a figure from them. The rows of changes dated 2026-12-09 or earlier (lines 93–120, 28 rows, about 14 KB) are all measured at least once and kept; `git log --grep "^improve:"` gives each one's sha for a revert.

**Change:** delete lines 22–38 (the "Retro 12 note" to "Retro 9 note" paragraphs and the blank lines between them) and lines 93–120 (the rows from "#24" to "#1"), and put two paragraphs in their place. The scoreboard table and the rows for 2026-12-10 and later stay.

```diff
--- a/.claude/improve/CHANGELOG.md
+++ b/.claude/improve/CHANGELOG.md
@@ -22,17 +22,1 @@
-Retro 12 note: corrections: 3 since retro 11, all on `/handoff` ...
-Retro 11 note: corrections: 0 since retro 10 ...
-Retro 10 note: corrections: 1 since retro 9 ...
-Retro 9 note: corrections: 0 since retro 8 ...
+Retros 9–12 (2026-12-10 to 12-12), rolled up by retro 13: pass rate 9% to 36%, rework 0.58 to 0.8 a task, builders 0 of 8 first-pass at the end, corrections 1 then 3 (all on `/handoff`), each with its rule in the same task. Recurring causes: stale docs and an ADR behind its own code (retros 9 and 10; the grep rules), a check that passed without proving anything (the show-it-red rule), builders out of turns (the hand-back-by-turn-30 rule). Full notes: `git log -p -- .claude/improve/CHANGELOG.md`.
@@ -93,28 +77,1 @@
-| 2026-12-09 | #24 | ... (the 28 rows from #24 to #1)
+| 2026-11-28 to 2026-12-09 | #1 to #26 and Adam's asks | the 28 rows are rolled up by retro 13; each was measured and kept. Still without a verdict beyond "no data": #14 (e2e never reuses a preview server) and #25 (the reviewer flags a rule-file edit outside `improve:`). Shas: `git log --grep "^improve:" --since 2026-11-28 --until 2026-12-10` | | |
```

**Expected effect:** about 23 KB (nearly half the file, about 6k tokens) fewer on every retro read, and a file whose notes are the last two retros. About 40 lines fewer in `.claude/improve/` (not in the prompt-line count). Nothing is lost that git doesn't keep.

**Measure:** CHANGELOG.md size (48,974 bytes; target under 30 KB); retro tokens per run (log it when known); no later retro asks for a deleted figure.
