# Proposals: retro 2, 2026-11-28

**Data:** 10 task rows since retro 1 (LOG rows from "Self-improvement loops" through "15.4"). Seven are tooling tasks on the agents and hooks. Three are feature tasks (15.3a, 15.3b, 15.4), and they carry 73% of the logged tokens (about 1,296k of 1,766k). All three needed two review rounds. So this retro is about the feature tasks. Two rows (Read-only Bash, and 15.4) leave out a re-review's cost, so the token figures are a lower bound.

**Measured** (details in CHANGELOG.md): #1 neutral, kept (it simplifies); #2 better on prompt lines, and the privacy check has nothing to read yet; #3 neutral, no data (`tester` was called in none of the 10 tasks).

**Not proposed:** adding `tsc` or `eslint` to the reviewer's read-only Bash. That widens a permission, which is a hard limit, and both can write or run code (`tsc -b` writes build output; eslint runs its JS config). #5 handles the same problem by putting the results in the brief instead. Raising `maxTurns` isn't proposed either: a longer builder run re-reads a larger context on every turn, so #6 splits the work instead.

## #4 Give builder the risk list for migrations, paid APIs and privacy text

**Status:** applied 2026-11-28 (commit "improve: … (proposal #4)").

**Class:** small (add project facts to a prompt).

**Problem and evidence:**
- LOG, 15.3a: rework, 2 builder and 2 reviewer calls (273.8k). Lesson: "A migration brief must name the tests that enforce table lists (isolation, delete-account, account) and say 'column grants' when a shared table holds who-did-what." Fix commit `bf5c6d9` touches exactly `isolation.test.ts`, `delete-account.test.ts` and `account.test.ts`. `0d3b519`: the "Download my data" e2e failed because `tests/e2e/fake-supabase.ts` didn't serve the new tables.
- LOG, 15.3b: rework (438.6k). Lesson: "brief a 'what the client controls' list (ids, durations, attempts, ops callable out of order) and a once-per-thing guard in the database; the first draft trusted the client's duration and left settle open." `0d3b519` adds `begin_settle()` and `add_listen_try()` to the 15.3a migration, two cost holes that the 15.3b review found after the 15.3a review had passed.
- LOG, 15.4: rework (583.5k+). Lesson: "privacy lines must name every outside service." The privacy text changed in `e6ce8a6`, then 3 more times for length (#7), then again after the log row in `2e4ff55` ("Say Groq only gets the lyrics").
- These lessons are only in LOG.md. `builder.md` has one generic migration line and nothing about `api/` or privacy, so the next builder starts without them.

**Change:**

```diff
--- a/.claude/agents/builder.md
+++ b/.claude/agents/builder.md
@@ -23 +23,3 @@
-- Migrations are forward-only, each with its own version prefix, with RLS and functions per the existing pattern.
+- Migrations are forward-only, each with its own version prefix, with RLS and functions per the existing pattern. A new table also goes in the tests that list tables (`supabase/tests/isolation.test.ts`, `supabase/tests/delete-account.test.ts`, `src/core/account/account.test.ts`), and in `tests/e2e/fake-supabase.ts` if "Download my data" reads it. A shared table that records who did what gets column grants.
+- Paid or outside APIs (`api/`): trust nothing the client sends (ids, durations, attempt counts, calls made out of order), and guard each paid step once per thing in the database, not only in the handler.
+- Privacy text names every outside service that gets data, and exactly what each one gets.
```

**Expected effect:** builder's first drafts of migration, `api/` and privacy work cover what the second review rounds found. Fewer review rounds on feature tasks. +2 prompt lines, offset by #8.

**Measure:** first-time review pass rate on rows that touch `supabase/migrations/`, `api/` or privacy text, and tokens per feature task.

## #5 Run the full local checks before the PR, and give the reviewer their results

**Status:** applied 2026-11-29, Adam's OK.

**Class:** needs-Adam (it changes the orchestrator rules in `.claude/CLAUDE.md`).

**Problem and evidence:**
- `tester` (the full local checks) appears in none of the 10 LOG rows, including the three feature tasks. CLAUDE.md step 5 says "the tests pass" but not which tests or when.
- HANDOFF 209: "On the way, the CI found that the e2e fake Supabase must serve every table 'Take your data' reads." That failure needed its own fix (`0d3b519`). The three guidebook commits (`635df2f`, `ee35a03`, `879a8b9`) also came after the reviewed fixes were committed.
- The reviewer's read-only Bash allows only `npx vitest run <paths>` from the test tools (`.claude/hooks/write-only-under.sh`, the `npx)` case). `reviewer.md` never says that `tsc`, `eslint` and `prettier` are blocked or where their results come from. The orchestrator reports reviewers hitting that block. The LOG rows don't record it, so the size of this problem is a report, not a measured number. Reviewer tool calls were high on the feature tasks: 21, 28 and 36 against `maxTurns: 25`.

**Change:**

```diff
--- a/.claude/CLAUDE.md
+++ b/.claude/CLAUDE.md
@@ -73 +73 @@
-5. Nothing is done until `reviewer` (with ponytail-review) passes and the tests pass.
+5. Nothing is done until `reviewer` (with ponytail-review) passes and the full local checks (tester's list) pass locally, before the PR, not first in CI. The reviewer's Bash can't run tsc, eslint or prettier, so its brief carries their results.
--- a/.claude/agents/reviewer.md
+++ b/.claude/agents/reviewer.md
@@ -13 +13 @@
-You are the reviewer for Waymark (repo Liron). You review; you never edit files (except your memory folder), commit or push. Use Bash only for read-only commands (`git diff`, `git log`, `git show`, `npx vitest run <paths>`; a hook enforces this). Load `code-reviewer` or `secure-code-guardian` with the Skill tool when the change is large or touches auth, RLS, `api/` or user input.
+You are the reviewer for Waymark (repo Liron). You review; you never edit files (except your memory folder), commit or push. Use Bash only for read-only commands (`git diff`, `git log`, `git show`, `npx vitest run <paths>`; a hook enforces this). Don't try tsc, eslint or prettier: their results come from the brief, and if they're missing, say so in what you did not check. Load `code-reviewer` or `secure-code-guardian` with the Skill tool when the change is large or touches auth, RLS, `api/` or user input.
```

**Expected effect:** no failures found first in CI, and no blocked reviewer calls. This raises the bar, so it stays inside the hard limits. 0 net lines.

**Measure:** a LOG row that names who ran the full checks; review-fix commits that follow a CI failure (0 is the target); reviewer tool calls per review.

## #6 Size builder tasks to fit their turns, instead of resuming builders

**Status:** applied 2026-11-29, Adam's OK.

**Class:** needs-Adam (orchestrator rules in `.claude/CLAUDE.md`).

**Problem and evidence:**
- LOG, 15.4: "builder sonnet/medium (resumed twice)", 149.0k/44, then 169.3k/59 on resume, then 194.4k/27 for the fixes. `builder.md` has `maxTurns: 40`. Two `wip(songs): … in progress` commits (`6404944`, `9529c41`) mark where the builder stopped.
- Each later builder call costs more than the one before (15.3b: 105.4k, then 126.2k; 15.4: 149k, then 169k, then 194k), because a resumed agent carries its whole transcript. Feature-task cost rose 274k, then 439k, then 584k.
- CLAUDE.md step 2 says to pick an agent per task, but not how big a task should be.

**Change:**

```diff
--- a/.claude/CLAUDE.md
+++ b/.claude/CLAUDE.md
@@ -70 +70 @@
-2. Write a short plan: the tasks, the agent for each (model and effort), the order and dependencies, what runs in parallel.
+2. Write a short plan: the tasks, the agent for each (model and effort), the order and dependencies, what runs in parallel. Size each builder task to fit well inside its turns (about one module or component with its tests); split a big UI feature rather than resume a builder.
```

**Expected effect:** no resumed builders and no `wip` commits. Lower tokens per feature task, because each call starts with a small context. 0 net lines.

**Measure:** tokens per task (feature rows), and the number of "resumed" notes in LOG rows and `wip` commits.

## #7 Tell builder which tests check `content/`, and how the guidebook counts sentences

**Status:** applied 2026-11-28 (commit "improve: … (proposal #7)").

**Class:** small (add a project fact).

**Problem and evidence:**
- The 15.4 review fix (`e6ce8a6`) made the songs guidebook page longer. Then three commits, one a minute apart, tried to bring it back under 5 sentences: `635df2f` ("Keep the songs guide page to five sentences"), `ee35a03` ("take two") and `879a8b9` ("take three"). Take two only dropped "(lrclib.net)", which was never counted. The check is `src/core/guide/guidebook.test.ts:8`, which splits at `.`, `!` or `?` followed by a space. Take three joined two sentences with a semicolon.
- LOG, 15.4 lesson: "Prose in `guide.json` must keep the five-sentence check: run the full vitest before the first commit."
- `builder.md:27` says to run "`npx vitest run <tests>`" for what you changed. For `content/`, the checking tests are elsewhere (spelling, overlap, guidebook), so "your tests" misses them. Each take also hand-edited `docs/game/guide-words.md`, which `tests/guide-words.test.ts` generates.

**Change:**

```diff
--- a/.claude/agents/builder.md
+++ b/.claude/agents/builder.md
@@ -20 +20 @@
-- Content (letters, words, tales, lessons, Morse) is data in `content/`, not code.
+- Content (letters, words, tales, lessons, Morse) is data in `content/`, not code. Tests elsewhere check it (spelling, the overlap test, `src/core/guide/guidebook.test.ts`: 2 to 5 sentences a guidebook page, counted at `.`, `!` or `?` plus a space), so after touching `content/` run the whole `npx vitest run`. Remake `docs/game/guide-words.md` with `GUIDE_WORDS=write npx vitest run tests/guide-words.test.ts`, not by hand.
```

**Expected effect:** a content change comes back from builder already passing the content tests, with no extra fix commits. The test stays as it is. 0 net lines.

**Measure:** fix commits after a builder hand-back that touch only `content/` or `docs/game/guide-words.md` (0 is the target); first-time review pass rate.

## #8 Delete the duplicated "context comes from the brief" bullets and agent-architect's stale graph line

**Status:** applied 2026-11-28 (commit "improve: … (proposal #8)").

**Class:** small (clarify a prompt by deleting duplicates).

**Problem and evidence:**
- The same bullet appears word for word in `builder.md:16`, `tester.md:16` and `scribe.md:13`. CLAUDE.md (The code graph, "Who queries") already says it, and every subagent loads CLAUDE.md: "`builder`, `tester` and `scribe` don't query; the orchestrator puts the files and callers that matter in their brief." ROSTER.md says it a third time.
- `agent-architect.md:14` still says "Grep only for exact text in files the graph already named". Proposal #1 (`677d369`) changed that sentence in scout and architect but missed this copy, so the three prompts now disagree. CLAUDE.md already lists agent-architect among the agents that query the graph, with the commands.
- CLAUDE.md "Keep it lean": "Each retro looks for text to merge or delete."

**Change:**

```diff
--- a/.claude/agents/builder.md
+++ b/.claude/agents/builder.md
@@ -16 +15,0 @@
-- **Context comes from the brief.** The orchestrator's task brief names the files, callers and tests that matter (from the code graph). Start there; don't run `graphify query` yourself. If the brief misses something, a targeted Grep is fine.
--- a/.claude/agents/tester.md
+++ b/.claude/agents/tester.md
@@ -16 +15,0 @@
-- **Context comes from the brief.** The orchestrator's task brief names the files, callers and tests that matter (from the code graph). Start there; don't run `graphify query` yourself. If the brief misses something, a targeted Grep is fine.
--- a/.claude/agents/scribe.md
+++ b/.claude/agents/scribe.md
@@ -13 +12,0 @@
-- **Context comes from the brief.** The orchestrator's task brief names the files, callers and tests that matter (from the code graph). Start there; don't run `graphify query` yourself. If the brief misses something, a targeted Grep is fine.
--- a/.claude/agents/agent-architect.md
+++ b/.claude/agents/agent-architect.md
@@ -14 +13,0 @@
-- **Ask the code graph first** (`.claude/CLAUDE.md`, The code graph): `graphify query "<question>"`, `graphify affected "<X>"`, `graphify path "<A>" "<B>"` or `graphify explain "<X>"`, then read only the files and lines it names. Grep only for exact text in files the graph already named. If files changed since the last graph update, run `graphify update .` first.
```

**Expected effect:** -4 prompt lines, and one place for each rule, so the copies can't drift apart again. Nothing is lost: CLAUDE.md keeps both rules.

**Measure:** prompt lines (scoreboard). At the next retro, check that builder, tester and scribe still don't run `graphify query`, which would show up in their tool calls and Lessons.
