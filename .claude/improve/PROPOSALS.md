# Proposals: retro 14, 2026-12-15

**Data:** 40 task rows since retro 13 (the session-start line said 35; 5 more were logged during this session). 16 are builder rows (the keeper's room #910–#925 and the last of the admin dashboard #843, #851, #860), 7 Adam corrections, 5 docs, handoff or setup rows, and the rest regulars or Maknuune content. 10 of 28 reviewed rows passed first time (36%, was 29%); 12 rows had no reviewer. Rework 0.58 a task (23 of 40; was 0.71); 1 failed (the two handoffs without the team, row "Handoffs to W237"). Subagent tokens about 3,247k over the 26 rows that carry a count, about 125k a costed row (was 142k): builders about 1,640k (50%) over 16 rows, reviewers about 1,550k (48%) over 28 reviews (about 55k each), researchers 61k. Builder first-pass 5 of 16 (31%, was 24%): the 7 admin rows before #913 all needed fixes, the 5 rows #913–#919 passed, and the 4 big stateful ones last (#916 Home, #918 player page, #925 account switch, #921 phone walk) were all fixed after review. Two builders stopped on the usage limit and wrote nothing (#916, #919; HANDOFF 239), tokens uncounted. 3 rows (#817, #822, #918) have no cost because the counts were lost in a compaction.

**Scoreboard line (retro 14, also in CHANGELOG.md):** 40 tasks since retro 13; first-time pass 10 of 28 reviewed (36%); rework 0.58 (23 of 40); about 125k tokens per costed row (down from 142k; a lower bound); prompt lines 303 (CLAUDE.md 108, agents 195; +2).

**Corrections from Adam since retro 13: 8 LOG rows, each with its rule commit.** (Row, rule sha; every sha resolves with `git show`.)
- Stand-in agent for `reviewer` (twice in one conversation, rows "#819" and "Adam's three corrections"): `1e5fa0d`. No stand-in since.
- Sessions titled with an id, and his open epic first: `6159ad9`, `b4297aa`.
- Sessions that start without the team (race on a prewarmed container, row "Handoffs to W237"): `6d67635`, `c92799b`, `08f286f`, `6198322`.
- A step for him copied from an issue (the licensee step) and then a step given with menu names only: `4c32199` and `d10cb91`. Two corrections about steps for Adam on the same day, now one bullet with both clauses.
- A handoff dropped his message in flight, then re-asked a question he had answered: `294682a`, `bd6ee536`, `b1736939`. Two corrections in 1 day about what `/handoff` carries.
- Player-facing words (described Waymark from memory, used "landing page"): `b6e0fe2`, `2293197`.
- **No repeat word for word**, but the family is still `/handoff` and "what Adam told me gets lost": retro 12 had 3 handoff corrections, retro 13 had 2 (compaction timing), and this window 3 (start-up, message dropped, question re-asked). Each rule held after it was written: 0 corrections about `/handoff` since 2026-12-14, over 3 handoffs. So no new proposal for it, only the hygiene in #61.
- I read `d10cb916`, `b6e0fe29` and `22931970` (no reviewer is named on their rows): they add rules and a reviewer check; no limit is crossed. `294682a`, `bd6ee536` and the 12-13 rules went through `reviewer` (rows 156, 158).

**Measured** (details in CHANGELOG.md; no change is worse, so nothing is reverted):
- **Better:** `1ac6092` (4 sessions since with 2, 2, 2 and 1 compactions against 5 on 12-13; median context per step 161k, 150k, 153k against 244k at the start of the audit; the rule needs no hook, so retro 13's #55 is withdrawn), `b4297aa`, `6159ad9`, `294682a`, `08f286f` with `6198322` (3 handoffs, 0 failed starts), `4c32199`'s TO-PLAN list (3 ideas filed, then planned on his ask), `a0fbd47c` (HANDOFF's Latest line is item 240; 0 stalls), `b173693` (W240 did not re-ask).
- **No data, kept:** `d10cb91`, `b6e0fe2` with `2293197`, the `4c32199` step check, `f50583c2` (a second retro with no blocked call on record), #52, #53 (the sonnet trial ended without a comparison; Adam's call).
- **Worse on its metric, kept:** #54 (CHANGELOG 47.8 KB then, 55.3 KB now; #62 repeats retro 13's #59).

**Withdrawn from retro 13** (never applied; the data answers them): #55 (the compaction hook: the rule held for 4 sessions), #57 (a rework lesson never "None": 0 of 23 rework rows say it), #58 (the measuring step: 3 of 4 handoffs wrote the figure without it). **Carried:** #56 as #60 below, #59 as #62.

**Not proposed:**
- `architect` is at 0 calls in 192 rows, but it is the second escalation step and removing it is a hard limit. `cleanup` has 0 calls since 2026-12-10 (about 75 rows); kept for the audits Adam may ask for.
- Parallel builders in worktrees: row #919 found they share Playwright's port 4173 (give each a port), a single lesson. Revisit if it repeats. ROSTER's "no `isolation: worktree`" line is about the agent option; the orchestrator's own worktrees are not covered by it, so it does not contradict practice.
- `improve:` commits inside squash-merged feature PRs (#885, #898, #929): their shas still resolve while the branch exists, and `/improve` already says merge-commit. Note it if a sha stops resolving.
- Reviewer cost (48% of tokens): every rework row's findings were real, so I would not lower its effort or skip a round.
- LOG rows with no count (3) and 4 rows using `fixed-after-review` (off the legend; mapped to rework): too small to be a rule.

## #60 The builder is told the three findings that keep coming back: a load or failed state, focus, and a migration's version prefix

**Class:** small (adds project facts to a prompt). Carries retro 13's #56 (never applied: HANDOFF 235 lists it as waiting for Adam's yes, though it is small).

**Problem and evidence:**
- **A pending or failed state.** #916 (Home): "a nothing-to-do line must wait until every source has loaded", a future empty day counted as a week, and "no empty list beside a failed check" (commits in `3c0480d1`). #925 (account switch): a kept session dropped on a network error, the cache wiped before the switch worked, a token kept for one person not cleared for a third (`94b9b15f`). Earlier: #849, #854, #857 (retro 13). Builder rows #916, #925, #918 and #921 were all fixed after review; `builder.md` line 17 names "the empty and the finished case" but no pending or failed load.
- **Focus.** `7b94c4e` (#852), `d9183ee` (#859), #803, #842, #850, #853 (retro 13), then #913 (a sticky bar hid focused controls), #916 (tab focus) and #911 (the key covered the gear: `toBeVisible` passed on a covered element, row #911). `builder.md` has no focus line.
- **Migration prefix.** `458f76a` (#883) and `d7fba1e` (#888): two parallel PRs, a migration dated before one already applied, DB migrate failed after merge.

**Change:**

```diff
--- a/.claude/agents/builder.md
+++ b/.claude/agents/builder.md
@@ -17 +17 @@
-... a repeat (a double tap, a retry), the empty and the finished case (a done course), an account without the deck, ...
+... a repeat (a double tap, a retry), the empty and the finished case (a done course), a load still pending or failed (no "nothing to do" line until every source has loaded; a failed step leaves the old state whole), an account without the deck, ...
@@ -21 +21 @@
-- No blue backgrounds. Visual work: screenshot with `docs/design/concept-v0/tools/render.js` or Playwright and look at it.
+- No blue backgrounds. Visual work: screenshot with `docs/design/concept-v0/tools/render.js` or Playwright and look at it. After a control changes the view, confirms or deletes, focus is on its trigger or the new heading, and a trial click (not `toBeVisible`) shows nothing covers a control (review fixes: #803, #842, #850, #852, #853, #859, #911, #913, #916).
@@ -22 +22 @@
-- Migrations are forward-only, each with its own version prefix, with RLS ...
+- Migrations are forward-only, each with a version prefix later than the newest on `dev` (`db push` refuses an earlier one after parallel PRs merge: #883, #888), with RLS ...
```

(`...` stands for the unchanged rest of each line. 0 net lines.)

**Expected effect:** the builder meets the three findings before review, so a stateful screen loses a round less often.

**Measure:** builder first-pass (5 of 16 now); review-fix commits about a pending or failed state or about focus after a builder hand-back (about 9 in 16 builder rows; target 3 or fewer); DB migrate runs red for order (2; target 0).

## #61 `/retro` applies its small proposals in the same run, and a due retro runs at the next handoff

**Class:** needs-Adam (a command and an orchestrator rule).

**Problem and evidence:**
- **Small proposals sat.** Retro 13's #56 and #57 were small, were listed under "Waits for Adam" in HANDOFF 235, and were never applied in 3 handoffs. `/retro` says "Apply nothing", and CLAUDE.md says small ones go ahead without him, so nobody owned the step in between. The finding behind #56 then came back: #888 (a migration dated before an applied one) the same day, then focus and failed-state review fixes again in #911, #913, #916 and #925.
- **The retro came late.** CLAUDE.md says suggest `/retro` at 10 tasks. Retro 12 ran at 11, retro 13 at 24, this one at 40. HANDOFF 237, 239 and 240 each wrote "`/retro` is due (16, then 34, then 39 tasks): suggest it only", and no suggestion got an answer. A retro of 40 rows is harder to read and finds the same repeats later.

**Change:**

```diff
--- a/.claude/commands/retro.md
+++ b/.claude/commands/retro.md
@@ -4 +4 @@
-... plus the measured verdicts and the scoreboard line. Apply nothing. Commit the `.claude/improve/` changes as `improve: retro N` on the current branch.
+... plus the measured verdicts and the scoreboard line. Then apply each proposal that CLAUDE.md's list calls small, as `/improve <n>` does (steps 4 to 7), and say which are waiting for Adam. Commit the `.claude/improve/` changes as `improve: retro N` on the current branch.
```

```diff
--- a/.claude/CLAUDE.md
+++ b/.claude/CLAUDE.md
@@ -91 +91 @@
-- **Retro:** the session-start line counts tasks since the last retro. At 10 or more, or after a task that failed twice, suggest `/retro`. The `retro` agent only proposes ...
+- **Retro:** the session-start line counts tasks since the last retro. At 10 or more, or after a task that failed twice, run `/retro` at the next `/handoff` or task boundary (it costs about 100k tokens, once) and tell Adam in a line. The `retro` agent only proposes ...
```

(`...` stands for the unchanged rest. 0 net lines. The line number is approximate: match on the text. `/improve` step 3 still has Adam's `/improve` as the OK for everything that is not small.)

**Expected effect:** a retro runs at about 10 to 15 tasks, and its small proposals are live by the next session.

**Measure:** tasks since the last retro when it runs (11, 24, 40; target 15 or fewer); small proposals still unapplied one session after a retro (2; target 0).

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
