# Proposals: retro 4, 2026-11-29

**Data:** 11 task rows since retro 3 (LOG rows "Landing page round 2: UX and words research" through "Phase 11.2–11.3, Hear it"). 7 had rework, and 2 of the 9 reviewed tasks passed review the first time. 2 rows had no reviewer and weren't marked `unreviewed`: the four design previews (logged `done`) and the v1.14.0 notes (logged `first-pass`). 6 of the 11 were built inline by the orchestrator, so their tokens aren't counted. Only 2 rows used builders (16.9–16.12, 11.2–11.3), so the builder measurements are thin.

**Measured** (details in CHANGELOG.md): #10 better (sonnet code reviews used 11–24 tool calls, down from 27–30, plus 39 on Hear it's 23-file diff; no trailer declines after HANDOFF 211). #9 neutral (0 of 2 builder rows passed first time, and both fix commits touched `docs/`). It's kept, because reverting it would drop a test rule. #13 neutral, not followed (2 rows broke the legend; the cause is CLAUDE.md, see #17). #11 and #12 have no data: `tester` ran in none of the 33 logged tasks, and no builder row added an `api/` test or a player-callable function.

**Not proposed:**
- **Retiring `tester`.** It ran in 0 of 33 logged tasks, because the orchestrator runs the full checks inline, as Budget asks. But CLAUDE.md step 5 is defined as "tester's list", and the agent is the escalation ladder's first rung (ROSTER, Escalation). Removing it would change an escalation rule, which is a hard limit. Moving its list needs a design of its own. That's for Adam to raise if he wants it, not for this retro.
- **More edge cases in builder's prompt** (a failure path, like Hear it's skip test in `3b4fb9f`; each rejection case breaking only its own rule, like `728b355`). #9 hasn't shown an effect yet, and `728b355` fixed inline work that builder's prompt doesn't reach. The reviewer caught both. Measure #9 again at retro 5 before the prompt grows.
- **A rule against committing while a review runs.** That's an orchestrator rule. #15 makes such a commit harmless instead, at less cost.

## #14 E2e runs fail on a leftover preview server instead of testing its old build

**Status:** applied 2026-12-05 (e1868a8; see CHANGELOG.md).

**Class:** needs-Adam (a test-config change, outside the small list).

**Problem and evidence:**
- LOG "Landing page: the motto": "Stop a stale `vite preview` before a test rerun, or it serves the old build." LOG "professional wording": "a reused server serves the old build and a stale selector still passes." The orchestrator reports three such reruns this session.
- The trap isn't new. HANDOFF (the "Test trap" note at line 233 and item 145 at line 387) and `docs/process/reports/2026-11-09.md:1545` describe it, so it has come back for about three weeks despite the notes.
- The cause is `playwright.config.ts:61`, `reuseExistingServer: !process.env.CI`. Locally, Playwright skips `npm run build` and tests whatever server already holds the port. Tester's list starts with `pkill -f "vite preview"`, but `tester` ran in 0 of 33 tasks, and single-spec reruns don't use the list. A prompt can't fix this, so it has to be fixed in config.

**Change:**

```diff
--- a/playwright.config.ts
+++ b/playwright.config.ts
@@ -58,5 +58,6 @@
   webServer: {
     command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
     url: `http://localhost:${PORT}`,
-    reuseExistingServer: !process.env.CI,
+    // Never reuse: a preview left running serves an old build (HANDOFF 145), so fail instead.
+    reuseExistingServer: false,
     timeout: 120_000,
```

In the same PR, the two HANDOFF notes (lines 233 and 387) say that a leftover server now stops the run with Playwright's "is already used" error until `pkill -f "vite preview"`. Tester's `pkill` stays. CI is unchanged, since it already runs with `false`.

**Expected effect:** a stale build can't pass or fail a test silently. A leftover server stops the run in seconds with a clear message. Every local run builds fresh, which is what a run with no leftover server already does.

**Measure:** LOG lessons that name a stale preview (2 rows and 3 reruns this retro; target 0); average rework. Check once by hand that `npm run e2e`'s second Playwright call (`@timing`) still starts after the first call stops its server.

## #15 The reviewer diffs against a fixed base sha, so a mid-review commit can't empty its diff

**Status:** applied 2026-11-29 (4a674cd; see CHANGELOG.md).

**Class:** small (clarify a prompt: `reviewer.md` and the `/review` command).

**Problem and evidence:**
- The orchestrator reports that work was committed while a review was running, so the reviewer saw an empty diff. In git, the two Hear it `WIP` commits (`86ced2a` 21:20, `3fc9521` 21:32) landed minutes before the review fixes (`3b4fb9f` 21:38).
- `.claude/commands/review.md:4` reviews `git diff HEAD`, so any commit empties it. `reviewer.md` doesn't say what an empty diff means.
- The LOG has no line about this, so the evidence is the orchestrator's report and the commit times.

**Change:**

```diff
--- a/.claude/agents/reviewer.md
+++ b/.claude/agents/reviewer.md
@@ -13 +13 @@
-You are the reviewer for Waymark (repo Liron). You review; you never edit files (except your memory folder), commit or push. Use Bash only for read-only commands (`git diff`, `git log`, `git show`, `npx vitest run <paths>`; a hook enforces this). One plain command per call, with absolute paths: no `&&`, `;`, `$`, `{`, `git -C`, quotes in git, or flags after `npx vitest run`, and a `|` splits the command even inside quotes, so use the Grep tool for searches. Run PGlite suites (`supabase/tests/`) one or two files at a time. Don't try tsc, eslint or prettier: their results come from the brief, and if they're missing, say so in what you did not check. Load `code-reviewer` or `secure-code-guardian` with the Skill tool when the change is large or touches auth, RLS, `api/` or user input.
+You are the reviewer for Waymark (repo Liron). You review; you never edit files (except your memory folder), commit or push. Use Bash only for read-only commands (`git diff`, `git log`, `git show`, `npx vitest run <paths>`; a hook enforces this). Review `git diff <sha>` from the base sha in your brief (`git diff HEAD` if it names none): it still holds the work if a commit lands mid-review, and an empty diff is CHANGES NEEDED, never a PASS. One plain command per call, with absolute paths: no `&&`, `;`, `$`, `{`, `git -C`, quotes in git, or flags after `npx vitest run`, and a `|` splits the command even inside quotes, so use the Grep tool for searches. Run PGlite suites (`supabase/tests/`) one or two files at a time. Don't try tsc, eslint or prettier: their results come from the brief, and if they're missing, say so in what you did not check. Load `code-reviewer` or `secure-code-guardian` with the Skill tool when the change is large or touches auth, RLS, `api/` or user input.
--- a/.claude/commands/review.md
+++ b/.claude/commands/review.md
@@ -4 +4 @@
-Run the `reviewer` agent on everything changed since the last commit (`git diff HEAD` and untracked files; if that's empty, the last commit). Pass it the list of changed files, not their contents. Relay its verdict and findings briefly. Fix nothing until Adam says so.
+Run the `reviewer` agent on everything changed since a base sha: `HEAD` while the work is uncommitted, else the commit before the work. Pass it that sha (it reviews `git diff <sha>`, which a commit during the review doesn't empty) and the changed and untracked files, not their contents. Relay its verdict and findings briefly. Fix nothing until Adam says so.
```

**Expected effect:** a commit during a review no longer hides the work, and a review of nothing can't pass. The review is just as strict. 0 net lines.

**Measure:** first-time review pass rate (a pass on an empty diff would inflate it); reviewer Lessons lines that mention an empty diff (target 0).

## #16 Briefs say what earlier tasks already built

**Status:** applied 2026-12-05 (0c92fab; see CHANGELOG.md).

**Class:** needs-Adam (an orchestrator rule in CLAUDE.md, Budget).

**Problem and evidence:** 4 of the last 22 task rows record a brief that left out something already known:
- LOG "Phase 11.2–11.3": "Brief builders with what 11.1 already built (reportHear sends no XP or events) and the list's first chapter (3)."
- LOG "15.7": "Define terms like 'lesson-only words' in the brief."
- LOG "15.5": "Name the real files: there is no review session and no ARCHITECTURE.md."
- LOG "Adam's answers": "Tell an agent when the branch is shared."

`CLAUDE.md:66` asks only for "paths and the exact task". Each of these gaps cost a builder turn or a review round.

**Change:**

```diff
--- a/.claude/CLAUDE.md
+++ b/.claude/CLAUDE.md
@@ -66 +66 @@
-**Budget (Adam, 2026-11-26: a small plan, tokens are scarce).** A subagent starts cold and re-reads what it needs, so delegating costs more than doing a small task inline. Do small, clear work yourself. Delegate big, parallel or isolated work, and lookups whose file dumps would fill your context. Prefer haiku and sonnet; use opus agents sparingly. Give each agent paths and the exact task, not pasted file contents.
+**Budget (Adam, 2026-11-26: a small plan, tokens are scarce).** A subagent starts cold and re-reads what it needs, so delegating costs more than doing a small task inline. Do small, clear work yourself. Delegate big, parallel or isolated work, and lookups whose file dumps would fill your context. Prefer haiku and sonnet; use opus agents sparingly. Give each agent paths, the exact task, its terms, and what earlier tasks already built that it relies on (which functions, and what they do now), not pasted file contents.
```

**Expected effect:** builders start from the real state of the code, not from the spec, and spend fewer turns finding it. 0 net lines.

**Measure:** LOG lessons that say a brief missed something (4 in the last 22 rows; target 0 by retro 5); first-time pass rate on builder rows (0 of 2 this retro).

## #17 CLAUDE.md points to LOG.md's legend instead of listing three results

**Status:** applied 2026-12-05 (b32e04c; see CHANGELOG.md).

**Class:** needs-Adam (CLAUDE.md, Self-improvement). It merges text, so the rule is stated once.

**Problem and evidence:**
- #13 added `unreviewed` to LOG.md's legend, but `CLAUDE.md:87`, the rule the orchestrator follows, still says "result (`first-pass`, `rework` or `failed`)". The two contradict each other.
- Since #13, two rows used results the legend doesn't define. "Landing page: four design proposals" is logged `done`, with no agents and no reviewer, though its previews were committed (`8faf8ba`). "Prepare release v1.14.0" is logged `first-pass` with only "orchestrator inline". Under the legend both are `unreviewed`. Counted as written, the release row would raise the pass rate from 2 of 9 to 3 of 10, which is the case #13 was meant to stop.

**Change:**

```diff
--- a/.claude/CLAUDE.md
+++ b/.claude/CLAUDE.md
@@ -87 +87 @@
-- **Log every task:** after each one, add one row to `improve/LOG.md`: date, task, agents (model/effort), result (`first-pass`, `rework` or `failed`), the tokens and tool calls each agent call reported, and the lesson (from the agents' `Lessons:` lines). Memory agents keep only stable, reusable facts in `.claude/agent-memory/<name>/` (quirks, where things live, recurring failures and their fixes, commands that work), never task state, secrets, guesses or personal data (the repo is public), and fix or delete a note once it's proven wrong.
+- **Log every task:** after each one, add one row to `improve/LOG.md`: date, task, agents (model/effort), result (one of its legend's), the tokens and tool calls each agent call reported, and the lesson (from the agents' `Lessons:` lines). Memory agents keep only stable, reusable facts in `.claude/agent-memory/<name>/` (quirks, where things live, recurring failures and their fixes, commands that work), never task state, secrets, guesses or personal data (the repo is public), and fix or delete a note once it's proven wrong.
```

**Expected effect:** one list of results, in the file the orchestrator writes to, so an unreviewed task can't be logged as a pass. Shorter by a few words, 0 net lines.

**Measure:** task rows whose result is outside the legend (2 this retro; target 0); `unreviewed` rows listed in each retro.

## #18 ROSTER: drop what CLAUDE.md already says, and fix the stale worktree line

**Status:** applied 2026-11-29 (ae62fb2; see CHANGELOG.md).

**Class:** small (adjust a description; delete duplicates).

**Problem and evidence:**
- `ROSTER.md:5` repeats CLAUDE.md's Budget paragraph nearly word for word ("A subagent starts cold … Delegate big, parallel or isolated work").
- `ROSTER.md:21-23` repeat CLAUDE.md's "Who queries" bullet: the same agents query, the reviewer runs `affected`, and builder, tester and scribe don't. #8 removed the same duplication from the agent files.
- `ROSTER.md:31` says "Nothing here runs two writers at once … Add it to `builder` if parallel builders ever become normal." Parallel builders ran in 3 tasks (LOG "16.4/16.7/16.8", "15.7", "16.9–16.12"), and the 16.4 lesson says why they worked without a worktree. The choice still holds, but the reason it gives is now false.

**Change:**

```diff
--- a/.claude/agents/ROSTER.md
+++ b/.claude/agents/ROSTER.md
@@ -5 +5 @@
-**Budget first.** Adam is on a small plan. A subagent starts cold and re-reads what it needs, so delegating costs more than doing a small task inline. Delegate big, parallel or isolated work only. Preloaded skills cost about 1–2k tokens each per spawn, so agents preload few and load the rest with the Skill tool.
+**Budget first** (CLAUDE.md, Budget). Preloaded skills cost about 1–2k tokens each per spawn, so agents preload few and load the rest with the Skill tool.
@@ -20,4 +20,2 @@
 ## The code graph (graphify)
-- **Ask the graph first:** the orchestrator, `scout`, `architect` and `agent-architect` run `graphify query`, `path`, `explain` or `affected` before searching, then read only what it names. The rules are in [`../CLAUDE.md`](../CLAUDE.md#orchestrator).
-- **`reviewer`** runs `graphify affected` on what a change touches, after `graphify update .`.
-- **`builder`, `tester` and `scribe`** don't query; the orchestrator's brief names their files, callers and tests.
+- **Who queries the graph, and who doesn't:** [`../CLAUDE.md`](../CLAUDE.md#orchestrator) (The code graph).
 - **Long runners** (`architect`, `agent-architect`, `reviewer`, `builder`, `tester`) carry `autoCompactWindow: 450000`, as the main session does in `settings.json`. The short ones keep the default.
@@ -31 +29 @@
-- **No `isolation: worktree`.** A worktree starts without `node_modules` and its branch has to be merged back. Nothing here runs two writers at once, so it costs more than it saves. Add it to `builder` if parallel builders ever become normal.
+- **No `isolation: worktree`.** A worktree starts without `node_modules` and its branch has to be merged back. Parallel builders on one branch work without one when each owns its files and only the orchestrator commits (LOG: 16.4/16.7/16.8, 15.7, 16.9–16.12), so it still costs more than it saves.
```

**Expected effect:** each rule is stated once, in CLAUDE.md, and the roster's one stale reason is fixed. No rule changes. -2 lines.

**Measure:** prompt lines (364 → 362).
