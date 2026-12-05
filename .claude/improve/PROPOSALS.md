# Proposals: retro 5, 2026-12-05

**Data:** 10 task rows since retro 4 (LOG rows "The factory kit" through "ADR 0061"). As logged: 2 of the 6 reviewed rows passed first time, 4 had rework, 2 failed, and 1 was `unreviewed`. Corrected from git: the release-tags row had a review-fix commit (`96e101e`, "(reviewer)"), so it was rework, and the row that merged v1.15.0 and added `scripts/tag-releases.sh` had no reviewer, so it was unreviewed. The two factory-kit rows were work in another repo, and they account for 718k of the 921k tokens. No builder, scout or researcher ran in Waymark after the changes were applied, so the brief-related measurements are thin.

**Measured** (details in CHANGELOG.md): #18 better (-2 prompt lines, no rule lost). #15 neutral, no data, kept (no mid-review commit since, and it closes a hole). #14, #16 and the refusal rule are too early to judge: no stale-preview lesson in the 6 rows after `e1868a8`, no builder brief after `0c92fab`, and one route found after `a7a1f3b` (tags through CI, row "Release tags and GitHub Releases from CI"). #17 is partly better: every result is now from the legend and ADR 0061 was logged `unreviewed`, but one unreviewed row is still logged `first-pass` (see #20).

**Not proposed:**
- **A cheaper reviewer for docs-only work, so it isn't skipped.** The evidence doesn't support it: retro 3's lighter-model doc reviews cost 40–68k, no less than this period's docs reviews (43.6k, 54.2k, 59.6k). The fix for skipped reviews is honest logging (#20), not a new rule.
- **Trimming BACKLOG.md's Done list** (22 items under "trim to the last ~10", with the marker in mid-list). That's the orchestrator's housekeeping, not a prompt. It should do it at its next `/status`.

## #19 One statement of who merges and tags a release

**Status:** applied 2026-12-05 (8c3acc6; Adam: "ok to all").

**Class:** needs-Adam (an orchestrator rule in CLAUDE.md, plus the release docs that contradict it).

**Problem and evidence:**
- The period's two `failed` rows are both a release step parked for Adam: "Release v1.15.0 PR #613 green; Claude's merge into `main` blocked" and "Lesson from Adam: blocks were parked as 'Adam does it'". Commit `b7b0301` is titled "Hand the v1.15.0 merge to Adam: the session can't merge into main".
- The docs gave that handover a written basis. Six places state who merges a release, and they disagree:
  - Claude merges: `WORKFLOW.md:34` and `STATUS.md:96` (Adam, 2026-11-21: "merge yourself"), `STATUS.md:59` (2026-11-19), and `CLAUDE.md:83` (2026-12-05, when Adam has asked for a release).
  - Adam merges: `DEPLOY.md:61` ("When CI is green, Adam merges it"), `VERSIONS.md:128` ("Adam's part: … Then he merges the release PR").
  - HANDOFF 218 cites DEPLOY for "Adam's, as in every release: merge the release PR … then tag", so the same handover happened at v1.14.0.
- Tags have the same split. CI now tags every push to `main` (`CI.md:5`, `VERSIONS.md:128`, `STATUS.md:114`), but `DEPLOY.md:62`, `DEPLOY.md:71` and `WORKFLOW.md:32` still say to tag by hand, and `CLAUDE.md:83` says "tags it where tagging works".

**Change:** CLAUDE.md states the rule once. The release docs point to it, and the tag steps name the workflow. This doesn't widen anything: `/away`'s limit stays, and so does "when Adam has asked for a release".

```diff
--- a/.claude/CLAUDE.md
+++ b/.claude/CLAUDE.md
@@ -83 +83 @@
-- **Standing OK** (Adam, 2026-12-05, in a live session): when Adam has asked for a release, Claude merges its green, reviewed release PR into `main` and tags it where tagging works. Not under `/away`, which keeps its limits.
+- **Standing OK** (Adam, 2026-11-21, again 2026-12-05 in a live session): when Adam has asked for a release, Claude merges its green, reviewed release PR into `main` with a merge commit, and the `Release tags` workflow tags it (`docs/process/CI.md`). Not under `/away`, which keeps its limits. The release docs point here.
--- a/docs/process/DEPLOY.md
+++ b/docs/process/DEPLOY.md
@@ -61,2 +61,2 @@
-3. When CI is green, Adam merges it with a **merge commit**.
-4. Tag `main` with `vX.Y.Z`.
+3. When CI is green, it is merged with a **merge commit** (who merges: `.claude/CLAUDE.md`, Standing OK).
+4. The `Release tags` workflow tags `main` with `vX.Y.Z` and publishes its GitHub Release ([CI](CI.md)).
@@ -64 +64 @@
-### The first real release, v1.0.0
+### The first real release, v1.0.0 (done 2026-11-17; kept for its one-time steps)
--- a/docs/process/VERSIONS.md
+++ b/docs/process/VERSIONS.md
@@ -128 +128 @@
-5. **Adam's part:** for an X.0, the release checklist (about 45 minutes; extended for what's new). For an X.Y, a short list of the new things only (about 10 minutes). Then he merges the release PR, watches the DB migrate run on `main` go green, signs in on the live site, and the `Release tags` workflow (`.github/workflows/release-tags.yml`) tags it and publishes its GitHub Release on that push to `main`.
+5. **Adam's part:** for an X.0, the release checklist (about 45 minutes; extended for what's new). For an X.Y, a short list of the new things only (about 10 minutes). Then the release PR is merged (who merges: `.claude/CLAUDE.md`, Standing OK), the DB migrate run on `main` goes green, he signs in on the live site, and the `Release tags` workflow (`.github/workflows/release-tags.yml`) tags it and publishes its GitHub Release on that push to `main`.
--- a/docs/process/WORKFLOW.md
+++ b/docs/process/WORKFLOW.md
@@ -32 +32 @@
-  - **Release:** when Adam is happy with the dev site, a PR from `dev` into `main` (`Release vX.Y.Z`, merge commit, then tag `main`).
+  - **Release:** when Adam is happy with the dev site, a PR from `dev` into `main` (`Release vX.Y.Z`, merge commit; the `Release tags` workflow tags it).
```

`WORKFLOW.md:34` and `STATUS.md:59`/`:96` already say Claude merges, so they stay. Whoever applies this should grep `docs/` for "Adam merges" and "Tag `main`" once more before committing.

**Expected effect:** no release doc tells the orchestrator to hand a covered merge or tag to Adam. A permission-check denial still goes to Adam at once under the refusal rule. 0 net lines.

**Measure:** `failed` rows for a release step parked for Adam (2 this retro; target 0); average rework.

## #20 Write the LOG row after the last verdict, and count review fixes as rework

**Status:** applied 2026-12-05 (43d4c0c, `/away`).

**Class:** small (clarify a description: LOG.md's legend).

**Problem and evidence:** 4 of the 10 rows were written before the review ended, or don't match git:
- "v1.15.0 prep" was committed as `first-pass` with cost "(filled below)" (`f77b051`). The reviewer caught the placeholder, and `abf1524` changed the row to `rework`.
- "Release tags … from CI" was committed with "(reviewer below)" (`2efe0c2`). `96e101e` filled in the cost but left `first-pass`, though that same commit fixes the reviewer's findings ("document in CI.md, check the tag locally (reviewer)").
- "v1.15.0 merged into `main` …; tags scripted" is logged `first-pass` with no reviewer. It added a 31-line script that pushes tags (`94dd9bf`), fixed a minute later with no review (`ae30c43`). Under the legend it is `unreviewed`, which is the case #13 and #17 were meant to stop.
- The refusal rule's `improve:` commit had a review round with fixes (`8418833`, "(reviewer)"), but no row lists that reviewer or its cost.

Logged as written, the pass rate is 2 of 6. Corrected, it is 1 of 6.

**Change:**

```diff
--- a/.claude/improve/LOG.md
+++ b/.claude/improve/LOG.md
@@ -5 +5 @@
-**Result:** `first-pass` (reviewer passed first time) · `rework` (needed fixes after review or verification) · `failed` (abandoned or escalated) · `unreviewed` (no reviewer ran: CLAUDE.md step 5 was skipped, and the retro lists each one). **Cost:** subagent tokens / tool calls, as the Agent tool reports them; `inline` when the orchestrator did it alone.
+**Result:** `first-pass` (reviewer passed first time, and no commit fixed its findings) · `rework` (needed fixes after review or verification) · `failed` (abandoned or escalated) · `unreviewed` (no reviewer ran: CLAUDE.md step 5 was skipped, and the retro lists each one). **Cost:** subagent tokens / tool calls, as the Agent tool reports them, every review round included; `inline` when the orchestrator did it alone. Write the row once the last verdict is in, never with a placeholder.
```

**Expected effect:** the scoreboard's pass rate and rework count match git, so later retros measure real changes. 0 net lines.

**Measure:** rows committed with a placeholder or changed after the review (2 this retro; target 0); rows logged `first-pass` with no reviewer or with a review-fix commit (2 this retro; target 0); first-time review pass rate.

## #21 Every prompt or rule edit goes through an `improve:` commit

**Status:** applied 2026-12-05 (ed28d2c; Adam: "ok to all").

**Class:** needs-Adam (the Self-improvement block in CLAUDE.md).

**Problem and evidence (thin: one case):**
- `396086a` ("Add the feature map and fix stale status lines") also changed `.claude/agents/scribe.md`, adding the FEATURE-MAP rule. It has no `improve:` commit and no CHANGELOG row, so the reviewer's hard-limit check for `improve:` commits never saw it, and no retro will measure it.
- The one edit this period that did go through `improve:` (`a7a1f3b`, Adam's direct ask) went too far: it widened `/away`'s limits beyond Adam's words. The reviewer caught it, and `8418833` put the limit back. That check runs only because the commit was marked `improve:`.
- Before this, the last prompt edits outside the loop were on 2026-11-28 (`e785b43`, `d2ffe98`, `0363653`, `95e492f`).

**Change:**

```diff
--- a/.claude/CLAUDE.md
+++ b/.claude/CLAUDE.md
@@ -97 +97 @@
-  - Each applied change is its own commit, `improve: <what> (proposal #N)`, with a row in `improve/CHANGELOG.md` (date, proposal, the metric it should move). The next retro measures it: better, neutral (kept only if it simplifies) or worse (propose `git revert`).
+  - Each applied change, and any other edit to `.claude/agents/`, this file, commands, hooks or settings (Adam's direct asks too), is its own commit, `improve: <what> (proposal #N or the ask)`, with a row in `improve/CHANGELOG.md` (date, proposal, the metric it should move). The next retro measures it: better, neutral (kept only if it simplifies) or worse (propose `git revert`).
```

**Expected effect:** the reviewer checks every rule edit against the hard limits, and every edit gets a verdict. It adds no new review round, since these edits go through `reviewer` anyway (step 5). 0 net lines.

**Measure:** commits that touch `.claude/agents/`, `.claude/CLAUDE.md`, `.claude/commands/`, `.claude/hooks/` or `.claude/settings.json` without `improve:` (1 this retro; target 0).

## #22 ROSTER: delete two lines CLAUDE.md already holds

**Status:** applied 2026-12-05 (9f50d13, `/away`).

**Class:** small (adjust a description; delete duplicates, as #2 and #18 did).

**Problem and evidence:**
- `ROSTER.md:26` sits under "Escalation" but is about ponytail. Its level and its repo-copy preloads are already in CLAUDE.md ("Ponytail runs at its default level, `full`. Every coding agent preloads `ponytail` (the repo's copy …)", and in Skills: "where the plugin isn't loaded, the agents still preload them").
- `ROSTER.md:31` restates the memory rule ("Stable, reusable facts only, never task state, secrets or personal data: the repo is public"). #2 removed the same sentence from 7 agents, since `CLAUDE.md:92` states it.

**Change:**

```diff
--- a/.claude/agents/ROSTER.md
+++ b/.claude/agents/ROSTER.md
@@ -24,3 +24,2 @@
 ## Escalation
 - A failing task goes to the same agent once more with the error. Next it moves up: `tester` to `effort: high` (say so in the prompt), then `architect`. The second failure on the same task goes to Adam.
-- Ponytail runs at its default level, `full`. With the plugin loaded, its `SubagentStart` hook adds its rules to every subagent. The `skills:` preloads name the repo's copies (`.claude/skills/ponytail*`), so they work with or without the plugin.
@@ -31 +30 @@
-- **Memory** (`memory: project`, in `.claude/agent-memory/<name>/MEMORY.md`): `architect`, `builder`, `researcher`, `reviewer`, `tester`, `scout`, `cleanup`. Stable, reusable facts only, never task state, secrets or personal data: the repo is public. Memory does not add Write and Edit to an explicit `tools:` list (seen 2026-11-28), …
+- **Memory** (`memory: project`, in `.claude/agent-memory/<name>/MEMORY.md`): `architect`, `builder`, `researcher`, `reviewer`, `tester`, `scout`, `cleanup`. The rule is in CLAUDE.md (Self-improvement). Memory does not add Write and Edit to an explicit `tools:` list (seen 2026-11-28), …
```

(The `…` stands for the rest of line 31, unchanged. Match the edit on the text, not the line number.)

**Expected effect:** each rule is stated once, and the Escalation section holds only escalation. No rule changes. The escalation rule on line 25 stays.

**Measure:** prompt lines (367 → 366).
