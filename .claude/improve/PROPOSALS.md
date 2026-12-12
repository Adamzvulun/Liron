# Proposals: retro 11, 2026-12-12

**Data:** 10 task rows since retro 10, from "Retro 10; proposals #41–#45 applied" through "#803 focus follows". All 10 had a reviewer. Row #786 names none, but `ab5160c` and `2323ee0` are its review fixes. By the legend, 2 passed first time (20%): the retro-10 row, and #781, whose `7666a1b` moves a comment and isn't marked as a review fix. 8 had rework (0.8), and 0 failed. Tokens: 1,038k known for the 9 task rows, about 115k a task, up from ~67k. That's a lower bound: #779's second review round, #786's reviewer, row 129's reviewer and all inline work have no count. Builders took 615k (59%) in 9 calls on 6 rows, and none passed first time. 0 of 10 rows use a legend word in the Result column.

**Corrections from Adam since retro 10:** 0. There are no `Correction:` rows. His only words are "Ok all" on retro 10 (row 129, `86b8dde`) and the ear check he still owes (BACKLOG list 3). No rule-file commit has landed since `86b8dde`.

**Measured** (details in CHANGELOG.md):
- **Better, thin data:** #43 (2 builder rows called Gemini and Groq; 0 were blocked or reworked over a key or request shape, against 2 in 15 before). #41 (stale docs were the only finding in 0 of 8 reworks, against 5 of 10 before, though doc fixes still rode along in 3 builder review fixes).
- **Neutral, kept:** #45 (0 fix commits after a red CI run on a spec that passed locally; the one red docs-only PR was a PGlite hook timeout, not an e2e).
- **No data:** #42 (no release since), #44 (no live settings change; prod's Site URL still waits on Adam).
- No change was worse, so nothing is reverted.

**Not proposed:**
- **A docs-only PR went red on a PGlite hook timeout, and this session can't re-run CI** (the orchestrator's report; no LOG row or sha). The route is in HANDOFF line 97: merge the latest `dev` into the branch to get a fresh run. A new intermittent test is real work for an issue, not a rule. CI.md line 87 already turns a repeat into a root-cause task. File it with the suite's name and the CI run link the next time it fails.
- **Bash refusals of `git -C`, `node -e`, heredocs and env sourcing** (the orchestrator's report; no LOG row). The repo's `agent-guard.sh` guards only `reviewer`, `cleanup`, `researcher` and `retro`, and `reviewer.md` already lists its banned forms. A builder's refusals come from the session's permission check. Widening that is a hard limit, and CLAUDE.md bars routing around it. Log the refused command if it costs a builder its turns again.
- **Whisper can't judge gender, ح against ع, or dialect forms** (rows #778 and #783). BACKLOG list 3 already holds Adam's ear check for exactly those clips, and the gap cost no review round. Add it to `builder.md` only if a builder offers a Whisper pass as proof of such a clip.
- **`architect`, at 0 calls in 117 rows:** it is still the second escalation step, and removing an escalation rule is a hard limit.

## #46 The builder hands back by about turn 30 instead of running into the 40-turn cap

**Class:** small (clarifies a prompt; #32 gave `cleanup` the same kind of line).

**Problem and evidence:** 3 of 6 builder rows ran out of turns or stopped mid-task. Row #779: "44 tool calls (hit 40-turn limit once)", which took a second call of 81k. Row #783: "46 tool calls (hit 40-turn limit)", with a second call of 78k. Row #787: "51 tool calls (left work uncommitted)", and the orchestrator finished it (`0bb8f0a`, `0140a09`). From #6 (retro 3) to retro 10, no row says a builder hit the cap (8 to 45 tool calls a call). Since then, each builder task has picked up extra work before it can report: the red check with the guard off (#38), the docs grep (#41) and the API probe (#43). A builder cut off by the cap leaves no report, so the orchestrator can't tell what's done. The second calls on #779 and #783 cost 159k, 15% of the window's tokens. The rows don't say how much of that was the resume and how much was review fixes.

**Change:**

```diff
--- a/.claude/agents/builder.md
+++ b/.claude/agents/builder.md
@@ -28,1 +28,2 @@
 - Run the checks that cover what you changed (`npx tsc -b`, `npx eslint <files>`, `npx prettier --check <files>`, `npx vitest run <tests>`).
+- You have 40 turns. By about turn 30, start nothing new: leave the files consistent and report what's done, what's left and which checks ran, so the orchestrator can split off the rest instead of resuming you.
```

**Expected effect:** every builder call ends with a report. A task too big for one call comes back as a short "left" list, and the orchestrator briefs it fresh (#6) instead of resuming. +1 line, which #49 offsets.

**Measure:** builder calls that hit the turn cap or stop without a report (3 of 9; target 0); tokens per builder row (103k; should fall).

## #47 The builder tests the no-deck account, and checks that what the player sees matches what's saved

**Class:** small (clarifies a prompt).

**Problem and evidence:** in this window and the one before, review rounds and a red CI run went to two kinds of gaps that builder's edge list doesn't name.
- **The account without the deck**, twice in two windows. Row #779: "the no-deck guard stopped firing". `575a90c` adds `tests/e2e/no-deck.spec.ts` cases. Row #769 (retro 10): "a no-deck account saw a set of only our phrases", which CI found after review. Row "Batch 3" is the other side of the same state: axe saw only the no-deck message.
- **A shown reward that isn't the one paid.** Row #787: "mark past the cap, XP path untested"; its lesson is "A reward the player sees must be the one paid: test the shown mark and the saved XP from the same rule". `0bb8f0a` changes `ComboMark.tsx` and adds `combo-xp.test.ts`.

Line 17 names the repeat, the empty case, the finished case and route URLs, but neither of these.

**Change:**

```diff
--- a/.claude/agents/builder.md
+++ b/.claude/agents/builder.md
@@ -17 +17 @@
-- Ponytail is on: ... Test each new branch at its edges: a repeat (a double tap, a retry), the empty and the finished case (a done course), and for a route, hash and error URLs.
+- Ponytail is on: ... Test each new branch at its edges: a repeat (a double tap, a retry), the empty and the finished case (a done course), an account without the deck, and for a route, hash and error URLs. A reward or count the player sees comes from the same rule as the one saved, and one test checks both.
```

(The `...` stands for the rest of line 17, unchanged.)

**Expected effect:** the builder finds the no-deck and shown-against-saved gaps before review, so those rows don't need a round for them. +0 lines.

**Measure:** first-time pass on builder rows (0 of 6); review-fix commits that add a no-deck test or a shown-against-saved test (2 in this window; target 0).

## #48 The builder checks its base sha before it edits

**Class:** small (clarifies a prompt, and refreshes a project fact in ROSTER).

**Problem and evidence:** row #779: "A builder in a worktree can start on a stale base: brief the base sha". The orchestrator reports the same for #782. ROSTER line 25 says builders don't use `isolation: worktree`, yet #779 ran in one. The builder never checks which commit it's on, so a stale base shows up only at merge or in review. Retro 9 saw the same class on the reviewer's side, a sha that didn't resolve, and #36 answered it with one command.

**Change:**

```diff
--- a/.claude/agents/builder.md
+++ b/.claude/agents/builder.md
@@ -27 +27 @@
-- Don't commit or push; the orchestrator does that. Before you report, ...
+- First run `git log --oneline -1` and check that it shows the base sha in your brief; if it doesn't, stop and report both shas. Don't commit or push; the orchestrator does that. Before you report, ...
--- a/.claude/agents/ROSTER.md
+++ b/.claude/agents/ROSTER.md
@@ -25 +25 @@
-- **No `isolation: worktree`.** A worktree starts without `node_modules` and its branch has to be merged back. ... so it still costs more than it saves.
+- **No `isolation: worktree`.** A worktree starts without `node_modules` and its branch has to be merged back. ... so it still costs more than it saves. A builder run in one anyway started on a stale base (LOG #779), so every builder brief names the base sha.
```

(The `...` stands for the rest of each line, unchanged.)

**Expected effect:** a builder on the wrong commit stops after one call, before 40 turns of work on the wrong base. +0 lines.

**Measure:** LOG lessons about a stale base, for a builder or a reviewer (1 logged in this window; target 0).

## #49 `/improve` applies a small proposal's diff inline; `agent-architect` only builds or reworks agents

**Class:** needs-Adam (the orchestrator rules in CLAUDE.md, and a command). This is the retro's deletion.

**Problem and evidence:** CLAUDE.md line 99 says a small proposal is applied "via `agent-architect`", and `/improve` step 4 says the same. The last three runs were inline: rows "Retro 9's small proposals #38 and #39", "Retro 9's #36, #37, #40" and "Retro 10; proposals #41–#45 applied". Row 115's lesson: "Applied inline from the proposals' exact diffs: cheaper than agent-architect for one-line prompt edits". The 7 `agent-architect` calls that applied proposals (rows 13, 24, 70, 71, 86, 88, 99) cost about 36k each (253k in all). 4 of the 7 are logged first-pass, though row 71 names no reviewer. The inline runs did as well: row 129 passed first time, and row 115's second round was a changelog sha after a rebase, not the diff. Retro 10 said to propose aligning the rules if this held, and it has. The review step stays: `/improve` step 5 is unchanged. Row 120 had no reviewer, and that's a slip against step 5, not a reason to change it.

**Change:**

```diff
--- a/.claude/CLAUDE.md
+++ b/.claude/CLAUDE.md
@@ -99 +99 @@
-  - **Small** (clarify a prompt, add a project fact, adjust a description): apply via `agent-architect`, then tell Adam in one line. Allowed under `/away`.
+  - **Small** (clarify a prompt, add a project fact, adjust a description): apply the proposal's exact diff yourself (`agent-architect` only for a new or reworked agent), then tell Adam in one line. Allowed under `/away`.
--- a/.claude/commands/improve.md
+++ b/.claude/commands/improve.md
@@ -10 +10 @@
-4. Have `agent-architect` apply exactly the proposal's diff, nothing more.
+4. Apply exactly the proposal's diff, nothing more (`agent-architect` only when it creates or reworks an agent).
--- a/.claude/agents/agent-architect.md
+++ b/.claude/agents/agent-architect.md
@@ -20,3 +20,2 @@
 - Update `ROSTER.md` in the same change.
-- For `/improve`, apply exactly the proposal's diff, nothing more. Don't commit: the orchestrator commits it alone as `improve: <what> (proposal #N)`.
 
```

**Expected effect:** the rule matches what the team does, and each `/improve` saves an agent call of about 36k. -1 line. That offsets #46's +1.

**Measure:** prompt lines (307; -1); tokens per `/improve` row; first-time pass on `/improve` rows (should not fall); `/improve` rows with no reviewer (1 of 3 inline; target 0).

## #50 The LOG's Result column header names the four results

**Class:** small (clarifies a format).

**Problem and evidence:** 0 of 10 rows in this window use a legend word. They say "done", "done after fixes", "passed first time" and "done (measured, no code change)". At retro 10 it was 10 of 15 rows off the legend, at retro 9 it was 1 row, and at retro 4 it was 2. Each time the retro maps them by hand, and "done" hides whether a review ran: row #786's names no reviewer, though `ab5160c` and `2323ee0` are its review fixes. The legend sits in line 5's paragraph, above the table, and it has been ignored in two windows running. Row 89's lesson applies: "A rule that relies on remembering needs a mechanical trigger". The header is the line the writer copies the row's shape from.

**Change:**

```diff
--- a/.claude/improve/LOG.md
+++ b/.claude/improve/LOG.md
@@ -7 +7 @@
-| Date | Task | Agents (model/effort) | Result | Cost | Lesson |
+| Date | Task | Agents (model/effort) | Result: first-pass, rework, failed or unreviewed | Cost | Lesson |
```

**Expected effect:** rows use the four results, so the pass rate is read rather than guessed, and a row without a review says `unreviewed`. +0 lines.

**Measure:** rows whose Result is outside the legend (10 of 10; target 0); rows with review-fix commits but no reviewer named (1; target 0).
