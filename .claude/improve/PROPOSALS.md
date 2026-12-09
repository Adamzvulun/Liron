# Proposals: retro 6, 2026-12-09

**Data:** 11 task rows since retro 5 (LOG rows "Retro 5; small proposals #20 and #22 applied" through "Keys and tokens for the songs and the mail"); today's songs-eval row (#525) isn't logged yet. 2 of 10 reviewed rows passed first time (20%, flat for five retros), 9 of 11 had rework, 0 failed, 1 row had no reviewer. Tokens: 472k for 11 (~43k each), of which 10 reviews are 407k (41k each). Nearly all work is inline by the orchestrator plus one `reviewer` call; one builder call. Thin on agent behavior, so only 4 proposals.

**Measured** (details in CHANGELOG.md): #20 better (0 placeholder rows). #22 better (-1 line). #19, #14, #16 and Adam's fast-checks ask: too early or no data, kept. #21 not followed once (a rule edit inside a handover commit, with a dead sha in its CHANGELOG row); see #25. No change is worse, so no revert.

**Not proposed:**
- **A cheaper or lighter reviewer** for the 41k reviews: retro 5 found lighter models cost no less, and the review step is a hard limit.
- **Trimming BACKLOG.md's Done list** (25 items; the "trim to the last ~10" marker sits mid-list, flagged at retro 5 too). It is the orchestrator's housekeeping, not a prompt: do it at the next `/status`.
- **Removing `tester`, `architect`, `cleanup` or `scout`** (0 calls in 54 rows for the first three; `scout` last used 2026-11-29): `tester` holds the check list that CLAUDE.md step 5 points to and Adam just edited; the others are the escalation path and the on-request report. Revisit if `scribe`'s removal (#24) goes well.

## #23 State the "grep every place that restates it" rule once, where the orchestrator reads it

**Class:** needs-Adam (adds an obligation to CLAUDE.md that the orchestrator carries out).

**Problem and evidence:** the most repeated cause of a review round is a fact changed in one doc but not where the others restate it, and the reviewer finds it every time.
- Rework rows: "Retro 5 … applied" (release docs still said "Adam merges"), "Fix the DEPLOY heading anchor" (#621 merged red because the anchor in other files wasn't checked), "Backups: Claude makes the age key" (FEATURE-MAP row not updated, LOG lesson: "grep FEATURE-MAP and the other index files"). First-pass row "Search the code for stale facts" carries the same lesson (dated labels).
- Earlier: LOG rows "Feature map, plus stale STATUS/PLAN/LATER lines" (STATUS still said v1.8.0 live), "v1.15.0 prep" (VERSIONS), "Factory kit 0.2.0" (hard-coded literals). That is 7 rows over three retros.
- The FEATURE-MAP rule exists only in `scribe.md:11`, and `scribe` has never run. The orchestrator writes these docs inline and never reads that line.

**Change:**

```diff
--- a/.claude/CLAUDE.md
+++ b/.claude/CLAUDE.md
@@ -56 +56 @@
-- Docs are Markdown in git. If code and docs disagree, fix whichever one is wrong in the same PR.
+- Docs are Markdown in git. If code and docs disagree, fix whichever one is wrong in the same PR. When a change alters a fact other docs restate (a status, version, rule, count, name), grep the repo for its old and new wording before review and fix every place, including the feature's row in `docs/process/FEATURE-MAP.md`, STATUS, PLAN and VERSIONS.
```

**Expected effect:** fewer rework rounds that end "update the other doc"; the FEATURE-MAP rule survives #24. +0 lines.

**Measure:** average rework and first-time pass rate; LOG rows whose lesson is "grep the other places" (7 in 54 rows; 4 in the last 11; target 0).

## #24 Delete `scribe`; fold its one live rule into #23

**Class:** needs-Adam (removes an agent).

**Problem and evidence:**
- `scribe` was never called in 54 logged tasks. STATUS, HANDOFF, release notes and the feature map were all written inline by the orchestrator, as the Budget rule says to do for small work (CLAUDE.md, Orchestrator).
- Its prompt (19 lines) holds one rule found nowhere else (the FEATURE-MAP row, moved by #23); the rest repeats CLAUDE.md (American English, no `sources/` text, no model ids, ponytail) or HANDOFF's own header.
- Its description and ROSTER row load on every session, and `scribe.md` was edited outside the loop once (`396086a`).
- Removing it leaves 9 agents, inside the 6 to 10 range.

**Change:** delete `.claude/agents/scribe.md`, and:

```diff
--- a/.claude/agents/ROSTER.md
+++ b/.claude/agents/ROSTER.md
@@ -15 +14,0 @@
-| `scribe` | sonnet / low | read + edit + Bash | `ponytail` | STATUS, HANDOFF, release notes, docs true to code |
@@ -29 +28 @@
-- **Merged roles:** debugging lives in `tester`, visual and game work in `builder` (it loads `frontend-design` and `game-developer` on demand), content data in `builder`, docs in `scribe`.
+- **Merged roles:** debugging lives in `tester`, visual and game work in `builder` (it loads `frontend-design` and `game-developer` on demand), content data in `builder`, docs inline by the orchestrator (`scribe` was never called in 54 tasks and was removed 2026-12-09).
@@ -34 +33 @@
-- The team is 10 agents, the top of the 6–10 range: a new agent now means merging or removing one.
+- The team is 9 agents (the range is 6–10).
--- a/.claude/CLAUDE.md
+++ b/.claude/CLAUDE.md
@@ -88 +88 @@
-- **Who queries:** the orchestrator, `scout`, `architect`, `agent-architect` and `reviewer` (`graphify affected` on what a change touches). `builder`, `tester` and `scribe` don't query; the orchestrator puts the files and callers that matter in their brief.
+- **Who queries:** the orchestrator, `scout`, `architect`, `agent-architect` and `reviewer` (`graphify affected` on what a change touches). `builder` and `tester` don't query; the orchestrator puts the files and callers that matter in their brief.
```

Apply after #23, and grep `.claude/commands/` once more for "scribe" (none found today). Undo with `git revert <sha>`.

**Expected effect:** -19 lines in `scribe.md`, -1 ROSTER row, one less description in every session's agent list. No behavior changes, since nothing called it.

**Measure:** prompt lines (369 → about 348); a LOG row that says docs work was handed to an agent (target: none needed).

## #25 `reviewer` flags a rule-file edit that isn't in an `improve:` commit

**Class:** small (clarify a prompt: one line in `reviewer.md`).

**Problem and evidence:** #21 said every edit to `.claude/agents/`, CLAUDE.md, commands, hooks or settings goes through an `improve:` commit, with Adam's asks included. Its first test missed. `7fc2313` ("Hand over to a new session; fast local checks") edited `CLAUDE.md`, `tester.md`, `ROSTER.md` and `away.md` inside a handover commit. It was squash-merged, so the branch sha in its CHANGELOG row (`c36bcdd`) no longer exists (fixed to `7fc2313` at this retro). The reviewer's hard-limit check (`reviewer.md:22`) runs only on commits marked `improve:`, so a rule edit that isn't marked never meets it.

**Change:**

```diff
--- a/.claude/agents/reviewer.md
+++ b/.claude/agents/reviewer.md
@@ -22 +22 @@
-- **`improve:` commits:** also check them against the hard limits in `.claude/CLAUDE.md` (Self-improvement); breaking one means CHANGES NEEDED, whatever else passes.
+- **`improve:` commits:** also check them against the hard limits in `.claude/CLAUDE.md` (Self-improvement); breaking one means CHANGES NEEDED, whatever else passes. A diff that edits `.claude/agents/`, `.claude/CLAUDE.md`, commands, hooks or settings must be its own `improve:` commit (`git log --oneline -- <path>`): if it isn't, CHANGES NEEDED, and the CHANGELOG row needs a sha that `git show` resolves.
```

**Expected effect:** the unmarked edit is caught at the review gate, where the check already runs, rather than at the next retro. This adds to the review, never weakens it. +0 lines.

**Measure:** commits touching those paths without `improve:` (1 at retro 6; target 0); CHANGELOG shas that don't resolve (1; target 0).

## #26 builder: a gating script uses the product's code, and no catch swallows an error

**Class:** small (add a project fact to `builder.md`, and delete a stale sentence).

**Problem and evidence:**
- Today's songs eval (#525), reported by the orchestrator (not in the LOG yet): the eval script had silently drifted from the product path it gates (no LRCLIB hint), and a Claude 400 from an unscoped key was swallowed with no log, which hid a broken key.
- The same script's first draft (LOG row "15.3b, `api/song.ts`, its tests and the eval script") needed two review rounds for trusting what the caller sent.
- `builder.md:28` still says "The tester runs the full suite", but `tester` has never run; the orchestrator runs the tester's list (CLAUDE.md step 5, changed today). Delete the sentence rather than keep a wrong one.

**Change:**

```diff
--- a/.claude/agents/builder.md
+++ b/.claude/agents/builder.md
@@ -23 +23 @@
-- Paid or outside APIs (`api/`): trust nothing the client sends (ids, durations, attempt counts, calls made out of order), and guard each paid step once per thing in the database, not only in the handler. Their tests go in `tests/`: vitest doesn't include `api/`.
+- Paid or outside APIs (`api/`): trust nothing the client sends (ids, durations, attempt counts, calls made out of order), and guard each paid step once per thing in the database, not only in the handler. Their tests go in `tests/`: vitest doesn't include `api/`. A script that gates one of these paths (an eval) imports the product's own function rather than copying its steps, and every `catch` logs the error or rethrows: a failed call must never look like a pass.
@@ -28 +28 @@
-- Run the checks that cover what you changed (`npx tsc -b`, `npx eslint <files>`, `npx prettier --check <files>`, `npx vitest run <tests>`). The tester runs the full suite.
+- Run the checks that cover what you changed (`npx tsc -b`, `npx eslint <files>`, `npx prettier --check <files>`, `npx vitest run <tests>`).
```

**Expected effect:** a second eval or script can't drift from the product silently, and a bad key shows as an error at once. Net -0 lines.

**Measure:** first-time review pass rate on builder rows; LOG lessons about a script that differed from its product path or hid an error (2 at retro 6, counting today's; target 0).
