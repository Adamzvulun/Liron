# Proposals: retro 3, 2026-11-29

**Data:** 10 task rows since retro 2 (LOG rows from "15.5" through "15.7"). 7 had rework, and 2 of the 8 reviewed tasks passed review the first time. The rework is no longer the big second build round of retro 2. Each was one round for a missed edge case (a double tap, a hash URL, a finished course), stale docs, or claims with nothing behind them. 4 of the 7 rework rows were the orchestrator's own inline work (the landing answers, 16.1, 16.2, 16.3), which no agent prompt reaches. Tokens are a lower bound: two re-reviews, the landing research's review and 16.3's inline work carry no count.

**Measured** (details in CHANGELOG.md): #6 better (feature tasks 472k–584k down to 196k and 174k, no resumes, no `wip` commits); #5 better, thin data (no CI-first failures, reviewer calls 27–30; nobody logged who ran the full checks); #4 better on its target (no missed table list or privacy line), but its rows still went 0 of 3 first time; #7 better, one data point; #8 better (-4 lines); #3 still no data.

**Not proposed:**
- Letting the reviewer's hook accept `--maxWorkers` or `&&`. That widens a permission, which is a hard limit. #10 tells the reviewer what the hook already allows.
- A `maxWorkers` cap in `vite.config.ts`. It would change CI and every run, there's no measured CI failure, and it's a code change, not a team one. #11 does it in tester's list only.
- A checklist for the orchestrator's inline work (4 of the 7 reworks). It would be a change to the orchestrator rules in CLAUDE.md, and the evidence is lessons with no shared cause: an ADR route, landing words, the art. Watch it at retro 4.
- Anything about the haiku reviews (16.1, 16.2, 16.3, the landing research). Their token counts (53.6k to 67.6k) are about the same as the sonnet reviews, and none was followed by a missed bug. There's no case for a change either way.

## #9 Builder tests each new branch at its edges and fixes the docs it makes false

**Status:** applied 2026-11-29 (commit "improve: … (proposal #9)").

**Class:** small (clarify a prompt).

**Problem and evidence:**
- 15.5 (LOG row "15.5"): "the first draft let a double tap and plain song opens pay contracts." The fix is `2e510b5` ("count a kept line once, hold song-open, caps").
- 16.4/16.7/16.8: "Test a redirect against hash and error URLs (an expired reset link was sent to marketing)." The fix is `e6b3398` ("reset links reach the gate").
- 15.7: the review fix `eeed9fe` starts with "the finished course's words". HANDOFF 211 says "words from finished lessons count as known".
- Docs: the 16.4 review fix `e6b3398` changed `docs/decisions/0060-a-landing-page.md`, `docs/design/landing/copy.md` and `docs/process/PLAN.md`, and then `aa9e4d8` had to change ADR 0060 again. `builder.md` says nothing about docs, though CLAUDE.md asks every PR to update them.
- All three builder rows needed one review round, and each round found one of these.

**Change:**

```diff
--- a/.claude/agents/builder.md
+++ b/.claude/agents/builder.md
@@ -17 +17 @@
-- Ponytail is on: the smallest complete change, reusing what the codebase already has. **Ponytail never cuts tests for risky logic, input validation, security or error handling.** New logic gets a unit test; a bug fix gets a test that fails without the fix.
+- Ponytail is on: the smallest complete change, reusing what the codebase already has. **Ponytail never cuts tests for risky logic, input validation, security or error handling.** New logic gets a unit test; a bug fix gets a test that fails without the fix. Test each new branch at its edges: a repeat (a double tap, a retry), the empty and the finished case (a done course), and for a route, hash and error URLs.
@@ -27 +27 @@
-- Don't commit or push; the orchestrator does that.
+- Don't commit or push; the orchestrator does that. Fix the docs your change makes false (ADRs, specs, PLAN.md) and name them in your report.
```

**Expected effect:** builder's first draft covers the edge cases and the docs that the last three review rounds found. 0 net lines.

**Measure:** first-time review pass rate on builder rows (0 of 3 this retro); review-fix commits that touch `docs/` after a builder task.

## #10 Reviewer: leave the attribution trailer alone, and one plain command per Bash call

**Status:** applied 2026-11-29 (commit "improve: … (proposal #10)").

**Class:** small (clarify a prompt).

**Problem and evidence:**
- HANDOFF 211, decisions: "The reviewer's ask to credit Haiku in the commit trailer: declined; the session's attribution rule names the trailer." The orchestrator reports that reviewers raise the trailer at every review. Every commit carries the session's `Co-Authored-By:` and `Claude-Session:` lines (for example `eeed9fe`, `d638fb0`), and `reviewer.md:21` lists "no model ids" with no word about the trailer, so the finding comes back each time and is declined each time.
- The hook (`.claude/hooks/write-only-under.sh`, the `Bash` case) blocks `<`, `>`, `;`, `&`, `` ` ``, `$`, `{` and backslashes. It also blocks `git -C`, quotes in git commands, and any flag after `npx vitest run`, and it splits on every `|`, even inside quotes. `reviewer.md:13` says only "a hook enforces this", so a reviewer learns each rule from a blocked call. The orchestrator reports briefs that waste turns this way, and this retro lost 4 calls to the same rules. Reviewer tool calls were 27–30 on each code review against `maxTurns: 25`.
- The 15.7 lesson says PGlite suites time out at 4 workers, and the reviewer can't pass `--maxWorkers`.

**Change:**

```diff
--- a/.claude/agents/reviewer.md
+++ b/.claude/agents/reviewer.md
@@ -13 +13 @@
-You are the reviewer for Waymark (repo Liron). You review; you never edit files (except your memory folder), commit or push. Use Bash only for read-only commands (`git diff`, `git log`, `git show`, `npx vitest run <paths>`; a hook enforces this). Don't try tsc, eslint or prettier: their results come from the brief, and if they're missing, say so in what you did not check. Load `code-reviewer` or `secure-code-guardian` with the Skill tool when the change is large or touches auth, RLS, `api/` or user input.
+You are the reviewer for Waymark (repo Liron). You review; you never edit files (except your memory folder), commit or push. Use Bash only for read-only commands (`git diff`, `git log`, `git show`, `npx vitest run <paths>`; a hook enforces this). One plain command per call, with absolute paths: no `&&`, `;`, `$`, `{`, `git -C`, quotes in git, or flags after `npx vitest run`, and a `|` splits the command even inside quotes, so use the Grep tool for searches. Run PGlite suites (`supabase/tests/`) one or two files at a time. Don't try tsc, eslint or prettier: their results come from the brief, and if they're missing, say so in what you did not check. Load `code-reviewer` or `secure-code-guardian` with the Skill tool when the change is large or touches auth, RLS, `api/` or user input.
@@ -21 +21 @@
-- **House rules:** American English with curly apostrophes for players; content as data in `content/`; no text from `sources/`; no blue backgrounds; no model ids; docs updated where code and docs disagree.
+- **House rules:** American English with curly apostrophes for players; content as data in `content/`; no text from `sources/`; no blue backgrounds; no model ids (the session's attribution trailer on commits is set by its own rule, so don't flag it); docs updated where code and docs disagree.
```

**Expected effect:** no trailer findings to decline, and no reviewer calls spent learning the hook's rules. It describes the existing guard and doesn't change it. 0 net lines.

**Measure:** reviewer tool calls per review (27–30 now); no "declined: trailer" decision in HANDOFF; the reviewers' Lessons lines stop naming blocked commands.

## #11 Tester's list: drop the duplicate PGlite run and cap vitest at 2 workers

**Status:** applied 2026-11-29 (commit "improve: … (proposal #11)").

**Class:** small (add a project fact; delete a duplicate).

**Problem and evidence:**
- `tester.md:17` runs `npx vitest run`, then `TZ=UTC npx vitest run`, then `npx vitest run supabase/tests`. `vite.config.ts:31` has included `supabase/tests/**/*.test.ts` since the file was created (`56900f7`), so the first two runs already run every PGlite suite. The third runs the same files a third time and adds no coverage.
- LOG 15.7: "Run vitest with `--maxWorkers=2`: PGlite suites time out at 4." LOG 16.4/16.7/16.8: "Run PGlite suites with few workers." This machine has 4 cores (`/proc/cpuinfo`). The list says nothing about workers, so a tester following it would hit those timeouts, and its own rule ("never call a red result a flake") would turn each one into a root-cause hunt.

**Change:**

```diff
--- a/.claude/agents/tester.md
+++ b/.claude/agents/tester.md
@@ -16,2 +16,2 @@
-The full local checks, in order (read the full output; never hide failures with `tail`):
-`pkill -f "vite preview"; npx tsc -b; npx eslint .; npx prettier --check .; npx vitest run; TZ=UTC npx vitest run; npx vitest run supabase/tests; npm run e2e -- --trace off`
+The full local checks, in order (read the full output; never hide failures with `tail`; `npx vitest run` includes `supabase/tests`, and its PGlite suites time out at 4 workers here):
+`pkill -f "vite preview"; npx tsc -b; npx eslint .; npx prettier --check .; npx vitest run --maxWorkers=2; TZ=UTC npx vitest run --maxWorkers=2; npm run e2e -- --trace off`
```

**Expected effect:** the full checks run each test file twice (local time and UTC), not three times, without timeouts. Every test still runs. No test is removed or loosened. 0 net lines.

**Measure:** a LOG row where `tester` ran the full checks, with no PGlite timeout (none yet: `tester` ran in none of the last 20 tasks); tester tokens per run.

## #12 Builder: two project facts from 16.4 and 15.7

**Status:** applied 2026-11-29 (commit "improve: … (proposal #12)").

**Class:** small (add project facts).

**Problem and evidence:**
- LOG 16.4/16.7/16.8: "Tests for `api/` go in `tests/`, since vitest doesn't include `api/*.test.ts`." `vite.config.ts:31` includes only `src/`, `supabase/tests/` and `tests/`, so a test put beside its handler never runs, and nothing fails. That's a silent miss. The tests ended up in `tests/testing-api.test.ts`.
- LOG 15.7: "A new SQL function also goes in isolation.test.ts's reviewed list." `supabase/tests/isolation.test.ts:103-105` lists every function a player may call, and fails until a new one is added (`keep_song_line` and `unkeep_song_line` at lines 188–190). `builder.md:22` names isolation.test.ts for new tables only.

**Change:**

```diff
--- a/.claude/agents/builder.md
+++ b/.claude/agents/builder.md
@@ -22,2 +22,2 @@
-- Migrations are forward-only, each with its own version prefix, with RLS and functions per the existing pattern. A new table also goes in the tests that list tables (`supabase/tests/isolation.test.ts`, `supabase/tests/delete-account.test.ts`, `src/core/account/account.test.ts`), and in `tests/e2e/fake-supabase.ts` if "Download my data" reads it. A shared table that records who did what gets column grants.
-- Paid or outside APIs (`api/`): trust nothing the client sends (ids, durations, attempt counts, calls made out of order), and guard each paid step once per thing in the database, not only in the handler.
+- Migrations are forward-only, each with its own version prefix, with RLS and functions per the existing pattern. A new table also goes in the tests that list tables (`supabase/tests/isolation.test.ts`, `supabase/tests/delete-account.test.ts`, `src/core/account/account.test.ts`), and in `tests/e2e/fake-supabase.ts` if "Download my data" reads it; a function a player may call goes in isolation.test.ts's reviewed list. A shared table that records who did what gets column grants.
+- Paid or outside APIs (`api/`): trust nothing the client sends (ids, durations, attempt counts, calls made out of order), and guard each paid step once per thing in the database, not only in the handler. Their tests go in `tests/`: vitest doesn't include `api/`.
```

**Expected effect:** no `api/` test that never runs, and one less red run per new function. 0 net lines.

**Measure:** fix commits that move a test file into `tests/` or add a line to isolation.test.ts after a builder hand-back (0 is the target).

## #13 Log an unreviewed task as `unreviewed`, not `first-pass`

**Status:** applied 2026-11-29 (commit "improve: … (proposal #13)").

**Class:** small (adjust a description: LOG.md's legend).

**Problem and evidence:**
- LOG row "#579, the navy theme-color": agents "inline", result `first-pass`, and no reviewer. `3407ef8` changed `index.html`, and its test came in a second commit (`d4c8990`). LOG.md:5 defines `first-pass` as "reviewer passed first time", so the row breaks its own legend. CLAUDE.md step 5 says nothing is done until `reviewer` passes, and here the step was skipped without a mark.
- Counted as written, the scoreboard would show 3 of 9 (33%) instead of 2 of 8 (25%). Skipping review would make the metric look better, which the hard limits forbid.

**Change:**

```diff
--- a/.claude/improve/LOG.md
+++ b/.claude/improve/LOG.md
@@ -5 +5 @@
-**Result:** `first-pass` (reviewer passed first time) · `rework` (needed fixes after review or verification) · `failed` (abandoned or escalated). **Cost:** subagent tokens / tool calls, as the Agent tool reports them; `inline` when the orchestrator did it alone.
+**Result:** `first-pass` (reviewer passed first time) · `rework` (needed fixes after review or verification) · `failed` (abandoned or escalated) · `unreviewed` (no reviewer ran: CLAUDE.md step 5 was skipped, and the retro lists each one). **Cost:** subagent tokens / tool calls, as the Agent tool reports them; `inline` when the orchestrator did it alone.
```

Not applied: the #579 relabel. The row was in fact reviewed (a haiku reviewer returned CHANGES NEEDED and asked for the test that came in `d4c8990`), and its LOG row now reads `inline; reviewer haiku | rework`. Only the legend change was applied.

**Expected effect:** a skipped review shows up in the log and the scoreboard, and can't count as a pass. 0 net lines.

**Measure:** `unreviewed` rows per retro (0 is the target); the first-time review pass rate is computed only over reviewed rows.
