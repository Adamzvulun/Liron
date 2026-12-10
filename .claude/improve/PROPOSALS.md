# Proposals: retro 7, 2026-12-10

**Data:** 15 task rows since retro 6 (LOG rows "Retro 6's small proposals #25 and #26 applied" through "Split the work into 41 small issues"). All 15 had a reviewer: 5 passed first time (33%, the best since retro 3), 10 had rework (0.67), 0 failed. Tokens: about 1,287k on the 12 rows that carry a cost (~107k each, up from ~43k at retro 6), because builders and researchers ran again (4 rows, 573k) and 6 rows had two review rounds. 3 rows (the two songs-eval rows and the issue split) have no cost at all. 7 of the 10 rework rows were inline work by the orchestrator, which no agent prompt reaches; 5 of the 10 were an edge case in `api/` code (a race on a row, a time budget, the attempt a client really sends, which path a measurement was taken on, an error's real bodies). One was a planning miss: Adam had asked for small issues that fill hours of away work.

**Measured** (details in CHANGELOG.md): #24 better (-20 prompt lines, no docs task needed an agent). #19 better (v1.16.0 shipped, 0 `failed` rows, tag by CI). #21 and #25 better, no data to test #25 (0 rule-file edits outside `improve:` commits). #26 neutral, thin data (builder rows 2 of 4 first-pass). #23 neutral: one more stale-status lesson in the v1.16.0 release row. #20 slipped for 3 rows. #14, #16 and Adam's fast-checks ask: no data, kept. No change is worse, so no revert.

**Not proposed:**
- **A cheaper reviewer** for the ~45k reviews: the review step is a hard limit, and retro 5 found lighter models cost no less.
- **Deleting `architect` or `cleanup`** (0 calls in 70 rows): `architect` is the top of the escalation ladder (a safety rule), and `/cleanup` calls `cleanup`.
- **Trimming BACKLOG.md's Done list** (about 43 items; flagged at retros 5 and 6): orchestrator housekeeping, not a prompt.
- **Costs for the 3 rows with none:** #20 already says it. The slip is bookkeeping; the next row author should write "inline" or the tokens.

## #27 One checklist for paid or time-limited `api/` work, in the file the orchestrator reads

**Class:** needs-Adam (changes an orchestrator rule in CLAUDE.md).

**Problem and evidence:** half of the rework rows are an `api/` edge the happy path hides, and most were inline work that `builder.md` never reaches.
- Rework rows: "Songs: paste the lyrics" (a paste and a slow settle race on one row; the test passed for the wrong reason), "a refused listen fails clearly" (a 4xx can be our key or a retired model: probe the free cases, measure the whole set), "Hydrogen for songs heard by ear" (measured on the lyrics path, switched on the by-ear path; an env override must keep the old one working), "Tarab corrects songs" (a new step inside a request with a time limit; worst case not added up, 5 review calls, 317k tokens), "#648 cleanups" (what attempt the client sends).
- Five of the 10 rework rows in 15; four were inline. Earlier retros found the same class (15.3b, 15.5) and fixed it in `builder.md` only.
- CLAUDE.md's Conventions already name "timeouts and rate limits" but give no way to check them.

**Change:** one line in CLAUDE.md, and `builder.md` points to it instead of repeating half of it.

```diff
--- a/.claude/CLAUDE.md
+++ b/.claude/CLAUDE.md
@@ -49 +49 @@
-  - **Data and APIs:** backward-compatible migrations, REST conventions and status codes, timeouts and rate limits, privacy by design.
+  - **Data and APIs:** backward-compatible migrations, REST conventions and status codes, timeouts and rate limits, privacy by design. Before review, for a paid or time-limited `api/` path write down: what the client controls (ids, durations, attempt counts, calls out of order); what a repeat or a second call at the same moment does (re-read a row after any long call); the path's worst-case time, added up from measured numbers; for an error counted as permanent, its real response bodies, probing the free cases first. A measurement counts only on the path it was taken on.
--- a/.claude/agents/builder.md
+++ b/.claude/agents/builder.md
@@ -23 +23 @@
-- Paid or outside APIs (`api/`): trust nothing the client sends (ids, durations, attempt counts, calls made out of order), and guard each paid step once per thing in the database, not only in the handler. Their tests go in `tests/`: ...
+- Paid or outside APIs (`api/`): CLAUDE.md's Data and APIs list applies, and guard each paid step once per thing in the database, not only in the handler. Their tests go in `tests/`: ...
```

(The `...` stands for the rest of the line, unchanged.)

**Expected effect:** the second review round on `api/` work catches less, because the orchestrator and the builder run the same list first. It adds to the review's inputs and never replaces it. +0 lines.

**Measure:** rework rows whose cause is an `api/` edge case (5 of 10 at retro 7; target 2 or fewer); first-time review pass rate.

## #28 `/plan` sizes issues for away work and checks the plan against Adam's words

**Class:** small (clarify a prompt: `/plan` command).

**Problem and evidence:** LOG row "Split the work into 41 small issues": Adam had asked during planning for issues that fill hours of away work, the plan missed it, and he had to say so again (BACKLOG Next, 2026-12-10; issues #674–#714 now fix it). `plan.md` says what to list but not how big an issue is or to compare the plan with the request. CLAUDE.md's only sizing rule is for builder tasks (step 2).

**Change:**

```diff
--- a/.claude/commands/plan.md
+++ b/.claude/commands/plan.md
@@ -7 +7 @@
-Restate it in one or two lines. Then give the plan: tasks, the agent for each (with model and effort), the order and dependencies, what can run in parallel, and the risks and anything that costs money, shares data or locks us in. Add it to `.claude/BACKLOG.md` under Next. Then stop and wait for Adam's go.
+Restate it in one or two lines. Then give the plan: tasks, the agent for each (with model and effort), the order and dependencies, what can run in parallel, and the risks and anything that costs money, shares data or locks us in. Make each task an issue of about 30 to 60 minutes (one module with its tests), and turn every open gap (coverage, axe, debt, docs) into such issues, so `/away` has a full queue. Add it to `.claude/BACKLOG.md` under Next. Before you stop, reread Adam's request and tick off each thing he asked for; say what the plan leaves out. Then wait for Adam's go.
```

**Expected effect:** a plan answers what Adam said, and `/away` finds sized work. +0 lines.

**Measure:** LOG lessons that say a plan missed something Adam asked for (1 at retro 7; target 0).

## #29 Delete `tester`; the check list moves to `CI.md`, where the orchestrator runs it from

**Class:** needs-Adam (removes an agent, edits orchestrator rules).

**Problem and evidence:**
- `tester` has never run on a Waymark task: 0 calls in 70 LOG rows (once in the factory's 2026-11-26 test, as a general-purpose stand-in, HANDOFF 201). Retro 6 kept it because CLAUDE.md step 5 points to its check list, and said to revisit once `scribe`'s removal (#24) was judged. #24 was better: -20 lines, no docs task needed an agent.
- The orchestrator is the one who runs the list ("the local checks (tester's list)"), so the list sits in a file it only reads by following a pointer. Retro 6's lesson: put a rule where the doer reads it.
- The agent's description loads in every session and `tester.md` is 28 lines.

**Change:** move the list into `docs/process/CI.md` ("Locally") word for word, keeping "never call a red result a flake", both known intermittent tests, and the bug-fix-starts-with-a-failing-test rule; delete `.claude/agents/tester.md`; point the references at it. The escalation ladder stays: a failing task goes up to `builder` at `effort: high`, then `architect`, then Adam. Tests and the review are not weakened.

```diff
--- a/docs/process/CI.md
+++ b/docs/process/CI.md
@@ -76 +76,12 @@
-The same steps are `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `npm run e2e` (see the README).
+The same steps are `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `npm run e2e` (see the README).
+
+**The local checks before a PR, in order** (read the full output; never hide failures with `tail`; `npx vitest run` includes `supabase/tests`, and its PGlite suites time out at 4 workers here). CI runs the whole browser suite on every PR and is the merge gate (Adam, 2026-12-09):
+`pkill -f "vite preview"; npx tsc -b; npx eslint .; npx prettier --check .; npx vitest run --maxWorkers=2; TZ=UTC npx vitest run --maxWorkers=2`
+- **Code changes** add Playwright on what the change touches: `npx playwright test --only-changed=origin/dev --trace off` plus `npx playwright test tests/e2e/<area>*.spec.ts --trace off`. A change to the shell, routing or shared UI runs everything.
+- **Docs-only changes** stop after vitest (the doc-link tests live there); CI skips the browser tests for them too.
+- **Release PRs into `main`** run everything: the list above, then `npm run e2e -- --trace off`.
+- Never run `playwright install`; Chromium is pre-installed.
+- Never call a red result a flake. Reproduce it, find the cause, and fix the cause (`--trace on` only for the failing test).
+- Known intermittent, cause not found yet: `arabic-words.spec.ts:201` (phone choices stack, #538) and the load-budget `@timing` test (#544). If one fails again, make it a root-cause task, not a pass on rerun.
+- A bug fix starts with a test that fails without the fix. Tests are deterministic and test behavior.
--- a/.claude/CLAUDE.md
+++ b/.claude/CLAUDE.md
@@ -73 +73 @@
-5. Nothing is done until `reviewer` (with ponytail-review) passes and the local checks (tester's list) pass, before the PR; ...
+5. Nothing is done until `reviewer` (with ponytail-review) passes and the local checks (`docs/process/CI.md`, Locally) pass, before the PR; ...
@@ -88 +88 @@
-... `builder` and `tester` don't query; ...
+... `builder` doesn't query; ...
--- a/.claude/agents/ROSTER.md
+++ b/.claude/agents/ROSTER.md
@@ -12 +11,0 @@
-| `tester` | sonnet / medium | read + edit + Bash | `ponytail`, `test-master` | The local checks, e2e and axe tests, root causes of red tests |
@@ -21 +20 @@
-- **Long runners** (`architect`, `agent-architect`, `reviewer`, `builder`, `tester`) carry ...
+- **Long runners** (`architect`, `agent-architect`, `reviewer`, `builder`) carry ...
@@ -24 +23 @@
-... Next it moves up: `tester` to `effort: high` (say so in the prompt), then `architect`. ...
+... Next it moves up: `builder` to `effort: high` (say so in the prompt), then `architect`. ...
@@ -28 +27 @@
-- **Merged roles:** debugging lives in `tester`, visual and game work in `builder` ...
+- **Merged roles:** debugging, e2e and axe tests, and visual and game work live in `builder` ...
@@ -29 +28 @@
-... `.claude/agent-memory/<name>/MEMORY.md`): `architect`, `builder`, `researcher`, `reviewer`, `tester`, `scout`, `cleanup`. ...
+... `.claude/agent-memory/<name>/MEMORY.md`): `architect`, `builder`, `researcher`, `reviewer`, `scout`, `cleanup`. ...
@@ -31,3 +30 @@
-## Self-improvement
-- Every agent's report ends with a `Lessons:` line; ... (a second copy of CLAUDE.md's Self-improvement)
-- The team is 9 agents (the range is 6–10).
+- The team is 8 agents (the range is 6–10); the log, retro and `/improve` rules are in CLAUDE.md (Self-improvement).
--- a/.claude/agents/architect.md
+++ b/.claude/agents/architect.md
@@ -3 +3 @@
-... hard bugs the tester could not solve, ...
+... hard bugs the builder could not solve, ...
--- a/.claude/commands/away.md
+++ b/.claude/commands/away.md
@@ -54 +54 @@
-- The tester's local checks before every push.
+- The local checks (`docs/process/CI.md`, Locally) before every push.
```

Also in `docs/process/VERSIONS.md` step 2, "(HANDOFF lists them)" becomes "(`docs/process/CI.md`, Locally)". Delete `.claude/agents/tester.md`. Apply in one commit after #30. Grep `.claude/` and `docs/` for "tester" once more (HANDOFF's history lines stay). Undo with `git revert <sha>`.

**Expected effect:** -31 prompt lines (349 to about 318), one agent description fewer in every session (team 8, inside 6 to 10), and the check list lives where it is run. No behavior changes, since nothing called the agent. The list in `CI.md` is the one added text (+12 lines, loaded only when read).

**Measure:** prompt lines; a LOG row that says a check was skipped because no agent owned the list (target 0); first-time pass rate and red CI runs after a local pass (should not rise).

## #30 Release prep greps the shipped features' old status words

**Class:** small (add a project fact to a release doc).

**Problem and evidence:** the same release-prep slip, three retros running.
- LOG row "Prepare release v1.14.0": check each claim against an ADR or the code. Row "v1.15.0 prep": check VERSIONS against the last release before naming a number. Row "Release v1.16.0 (the songs)": two review rounds, lesson "grep the shipped features' old status words (🧪, "built on dev", "switched off", "planned"), not only the version" (142k tokens).
- #23's general rule is in CLAUDE.md, but the release steps (`docs/process/VERSIONS.md`, "The release steps, the same every time") are what a release task reads, and they do not name the words.

**Change:**

```diff
--- a/docs/process/VERSIONS.md
+++ b/docs/process/VERSIONS.md
@@ -126 +126 @@
-3. `package.json` carries the version. `docs/process/releases/vX.Y.0.md` says what a player gets, in plain words. `tests/version.test.ts` fails until the version matches the newest notes.
+3. `package.json` carries the version. `docs/process/releases/vX.Y.0.md` says what a player gets, in plain words, and each claim in it is checked against an ADR or the code. `tests/version.test.ts` fails until the version matches the newest notes. Before the release PR, grep STATUS, FEATURE-MAP, PLAN and this file for the shipped features' old status words (🧪, "built on dev", "switched off", "planned").
```

**Expected effect:** the v1.17.0 release PR passes review in one round on status wording. +0 lines.

**Measure:** the next release row's review rounds (2 for v1.16.0; target 1); LOG lessons about stale status words in a release (3 rows in 3 retros; target 0).
