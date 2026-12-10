# Proposals: retro 10, 2026-12-10

**Data:** 15 task rows since retro 9 (from "#766 `api/voice.ts`" through "#778 word voices"). 11 had a reviewer. By the legend, 1 passed first time (#777, 9%). 4 had a PASS on the first round, but #766 and #654 then applied its notes. 10 had rework (0.67), and 1 failed (#778: the Gemini key answers 402). 3 rows have no logged reviewer and are written `done`, not `unreviewed`. Tokens: 1,006k known, about 67k a task, flat. That's a lower bound: 6 review rounds, the release review and all inline work have no count. Builders took 672k (67%) on 8 rows, and only 1 of them passed first time. 10 of 15 rows put free text in the Result column, so the scoreboard maps them to the legend.

**Corrections from Adam since retro 9:** 1. Row "Adam's answers to list 2": the third subject was listed after he had parked it. Its rule, `7a3e7ae`, landed in the same task, and it hasn't come up again. His "work autonomously" ask has its rule (`0ad8f8d`) but had no CHANGELOG row; retro 10 added one. Nothing is unanswered or repeated, so no proposal answers a correction.

**Measured** (details in CHANGELOG.md):
- **Better:** #40 (-18 lines, team 7), `7a3e7ae` (0 repeats), `0ad8f8d` (three lists kept, workarounds named).
- **Neutral, kept:** #36 (0 lost rounds logged), #37 (thin: one docs review since, still 2 rounds), #38 (builder reworks weren't unproven guards; reverting it would weaken tests).
- **Not met, kept:** #30 (the release still had stale ADR and count words; proposal #42).
- **No data:** #39 (no researcher call), #32 (no `cleanup` call).
- No change was worse, so nothing is reverted.

**Not proposed:**
- **`scripts/merge-when-green.sh` read red twice before CI finished** (the orchestrator's report; no LOG row). This is a bug in a script, so it's real work for an issue, not a rule. A guess that hasn't been checked: `ci.yml` has `cancel-in-progress: true`, which leaves `cancelled` runs on a commit, and the script's line 17 counts `cancelled` as red. The same wait (line 16) could also pass once a fast outside check has finished and before CI's jobs exist. Before fixing it, read the commit's check runs (`gh api repos/…/commits/<sha>/check-runs`) the next time it reads red. One possible fix is to wait until the named `check` job exists.
- **Work stranded on a detached HEAD once** (the orchestrator's report): it happened once, no row records it, and HANDOFF 355 already warns about it. Log it if it recurs.
- **LOG bookkeeping:** free-text results, `done` instead of `unreviewed`, review rounds with no cost, and no row for the release review. The legend already covers all of these (#13, #17, #20), so restating it wouldn't help. The orchestrator should rewrite the 3 `done` rows as `unreviewed` and get a reviewer onto `c7fcc07`, `5a347fc`, `3db1349` and `7a3e7ae` (one of them edits `agent-guard.sh`), since `reviewer` is the only check of the hard limits.
- **`/improve` runs inline, not through `agent-architect`** (2 rows, with the lesson that inline is cheaper). If it stays that way, retro 11 should propose aligning CLAUDE.md with what the team does.
- **`architect`, at 0 calls in 107 rows:** it is still the escalation path's second step, and removing an escalation rule is a hard limit.

## #41 The builder greps `docs/` for its issue before it reports, starting with the ADR

**Class:** small (clarifies a prompt).

**Problem and evidence:** stale docs are again the most common reason for rework: 5 of 10 rework rows. Row #769: "Stale restatements again (PLAN, VERSIONS, FEATURE-MAP, a code comment's count)". Row "The Tarab check" had stale docs. Rows "#775 and #776" and "#792" both had "the ADR behind the code", and ADR 0065 was fixed in two separate review rounds (`6eb6dfe`, `91d74fd`). The release's review fixes (`b309092`) touched ADR 0064 and STATUS. CLAUDE.md already says to grep for every place a fact is restated (#23), but `builder.md` names only "(ADRs, specs, PLAN.md)" and gives the builder no search to run. So every one of these places was found by a reviewer, at the cost of a round. Row #769's own lesson asks for "a grep of its issue number".

**Change:**

```diff
--- a/.claude/agents/builder.md
+++ b/.claude/agents/builder.md
@@ -27 +27 @@
-- Don't commit or push; the orchestrator does that. Fix the docs your change makes false (ADRs, specs, PLAN.md) and name them in your report.
+- Don't commit or push; the orchestrator does that. Before you report, grep `docs/` and code comments for the issue number, the feature's name and each status or count you changed, and fix every place your change makes false, the feature's ADR first (CLAUDE.md, Docs); name them in your report.
```

**Expected effect:** the builder finds the stale ADR, STATUS and FEATURE-MAP lines before review, instead of the reviewer finding them in a second round. +0 lines. It merges builder's partial list into a pointer to CLAUDE.md's rule.

**Measure:** first-time pass on builder rows (1 of 8); rework rows whose cause is stale docs or an ADR behind the code (5 of 10; target 1 or fewer).

## #42 Release prep: grep all of `docs/`, hand the reviewer each claim's source, and drop the ADR count

**Class:** small (a process doc's step and a project fact; #30 changed the same step as small). This is also the retro's deletion.

**Problem and evidence:** #30 put a grep for old status words into VERSIONS step 3, but it only covers STATUS, FEATURE-MAP, PLAN and VERSIONS. v1.17.0's review (`b309092`) found ADR 0064 still saying "Built on `dev`", and STATUS's "61 ADRs" four behind the real number (65). Nobody updated that count for four ADRs. The release review ran out of its 25 turns (the orchestrator's report), because it had to find the source of each claim in the notes itself. v1.16.0's review also took 2 rounds (row "Release v1.16.0"). A count restated in prose rots with every ADR, so deleting it beats checking it.

**Change:**

```diff
--- a/docs/process/VERSIONS.md
+++ b/docs/process/VERSIONS.md
@@ -126 +126 @@
-3. ... Before the release PR, grep STATUS, FEATURE-MAP, PLAN and this file for the shipped features' old status words (🧪, "built on dev", "switched off", "planned").
+3. ... Before the release PR, grep all of `docs/`, ADRs included, case-insensitive, for the shipped features' old status words (🧪, "built on dev", "switched off", "planned"). The reviewer's brief lists each claim in the notes with the ADR or `file:line` it rests on, plus the grep's hits, so it checks rather than searches.
--- a/docs/process/STATUS.md
+++ b/docs/process/STATUS.md
@@ -21 +21 @@
-| **Under it** | ... the wire, two finales. 65 ADRs; unit and browser tests on every PR |
+| **Under it** | ... the wire, two finales. Every decision is an ADR in `docs/decisions/`; unit and browser tests on every PR |
```

(The `...` stands for the rest of each line, unchanged.)

**Expected effect:** the next release review finishes within its turns in one round. One count that rots goes away. +0 lines.

**Measure:** review rounds on the next release (2 for v1.16.0; 2 and out of turns for v1.17.0; target 1); LOG lessons about stale status words at a release (target 0).

## #43 Probe an outside API with one live call before building around it

**Class:** small (clarifies a prompt).

**Problem and evidence:** two builder rows lost their work to an API that wasn't tried first. Row #766: "The brief's request shape came from memory and was wrong: one live call got a 400". Row #778: the builder drafted a whole script and then got a 402 (prepaid credits depleted) on its first call. That cost 37k, the draft was kept out of the repo, and the task is blocked. Two inline rows learned the same thing: "A live check of a paid path finds what mocks can't" (the Tarab check) and "Run the real input through a free step before paying for the next" (#654). CLAUDE.md's Data and APIs list asks for probes only for errors counted as permanent.

**Change:**

```diff
--- a/.claude/agents/builder.md
+++ b/.claude/agents/builder.md
@@ -23 +23 @@
-- Paid or outside APIs (`api/`): CLAUDE.md's Data and APIs list applies, and guard each paid step once per thing in the database, not only in the handler. ...
+- Paid or outside APIs (`api/`): CLAUDE.md's Data and APIs list applies, and guard each paid step once per thing in the database, not only in the handler. Before writing code around one, make the cheapest live call of the kind the task already makes, with the brief's key and request shape; on an error, stop and report its status and body. ...
```

(The `...` stands for the rest of line 23, unchanged.)

**Expected effect:** a bad key or a wrong request shape shows up after one call, not after the script is written. +0 lines.

**Measure:** builder rows blocked or reworked over an API's key or request shape (2 in 15; target 0); tokens per builder row.

## #44 A live settings change is done only when it's read back from the project it names

**Class:** needs-Adam (a CLAUDE.md convention; #31 set the precedent for this section).

**Problem and evidence:** HANDOFF line 906 records "Supabase has the new Site URL and Redirect URLs" as done. But the change had been made on `waymark-dev`: `waymark-prod`'s Site URL was still the old `vercel.app` address (BACKLOG, list 3), so a password-reset mail from the live site lands players on the old address, signed out. Release prep found it only by chance (row "Release v1.17.0 prepared": "read the live value back"). Row "v1.17.0 merged" learned the same thing for releases: "read the live tables back … before writing 'released'". Waymark's two projects have near-identical names and settings screens, so the wrong one is easy to pick.

**Change:**

```diff
--- a/.claude/CLAUDE.md
+++ b/.claude/CLAUDE.md
@@ -58 +58 @@
-  - **Performance and ops:** measure before optimizing; reproducible CI; rollback plans.
+  - **Performance and ops:** measure before optimizing; reproducible CI; rollback plans. A change to a live service's settings (Supabase, Vercel) is done only once its new value is read back from the project it names (`waymark-prod` or `waymark-dev`), and the handover says which.
```

**Expected effect:** no recorded "done" for a setting that sits on the wrong project. +0 lines.

**Measure:** settings found on the wrong project or never changed (1 this window; target 0); LOG lessons saying "read it back" (2; target 0).

## #45 An end-to-end test waits for the state it asserts, not the first paint

**Class:** needs-Adam (a CLAUDE.md convention, next to #31's line).

**Problem and evidence:** the third e2e in three retros that passed for the wrong reason. Row "Release v1.17.0's CI red on the phone": the milestone test caught its offer only before the road's lines loaded, so it passed locally and failed in the release's full phone run (`c16d63b`). Row "Batch 3": axe saw only the no-deck message: "wait for the view's own content, and pick a ready signal only the working state has". Row #748: the preload scanner could run the bundle first, so "the test passes for the wrong reason". #31's rule (turn the guarded code off once) catches a guard that proves nothing. It doesn't catch a test that asserts before the screen has settled. Row 124 was inline work, so the rule belongs in CLAUDE.md, where both inline work and the builder read it.

**Change:**

```diff
--- a/.claude/CLAUDE.md
+++ b/.claude/CLAUDE.md
@@ -51 +51 @@
-  - **Tests:** the testing pyramid; deterministic tests of behavior; a failing test with every bug fix. A new guard, cap or check must be shown to fail before review: ...
+  - **Tests:** the testing pyramid; deterministic tests of behavior; a failing test with every bug fix. An e2e waits for a signal only the finished state has (the view's own content, after its async loads), never the first thing that paints. A new guard, cap or check must be shown to fail before review: ...
```

(The `...` stands for the rest of line 51, unchanged.)

**Expected effect:** no e2e that passes by timing reaches CI. +0 lines.

**Measure:** fix commits after a red CI run on a spec that passed locally (1 this window, on a release; target 0); rework rows whose check passed without proving anything (2 of 10).
