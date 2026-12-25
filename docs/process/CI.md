# CI (issue #14)

`.github/workflows/db-migrate.yml` applies database migrations on pushes to `dev` and `main` that touch `supabase/migrations/`, `sources/`, `scripts/content/` or `src/core/content/` (ADR 0018), or when the workflow file itself changes, or when run by hand. The `migrate` job takes well under a minute; installing the Supabase CLI gets 3 minutes and one retry, since its download once hung until the job's 10 minutes ran out (v1.16.0). Only Adam can re-run a run or start one by hand (the cloud session gets a 403); Claude's route is a change to the workflow reaching the branch. `db push` refuses a migration dated before the last one already applied, so parallel PRs that each add a migration must merge in timestamp order; if one lands out of order, rename its file to a later timestamp before any project has applied it (#842's `admin_requests`, 2026-12-13). A second job, `content`, then uploads the private content (ADR 0023); it has a 20-minute limit, and the first full upload took about 26 minutes.

`.github/workflows/release-tags.yml` runs on every push to `main` (and by hand), with `contents: write` only. It tags past releases from `scripts/tag-releases.sh`'s list, tags the `package.json` version at the pushed commit, and publishes a GitHub Release for each tag without one, from `docs/process/releases/<tag>.md`. Cloud Claude sessions can't write tags or releases, so CI does it. Re-running changes nothing that exists.

`.github/workflows/delete-branches.yml` is started only by hand, by the repository's owner, from `dev`, with `contents: write` only. It deletes the branches [on the list](../archive/branches-2026-12-25.md) ([#1477](https://github.com/Adamzvulun/Liron/issues/1477)): with the box empty it is a dry run, and `delete 916 branches` deletes. The rules are in `scripts/delete-branches.sh`; a second run finishes one that stopped halfway.

`.github/workflows/ci.yml` runs on every pull request (branch flow: [ADR 0015](../decisions/0015-branches-and-environments.md)), and again at [the checkpoint](#the-checkpoint-on-dev-1109) and, in part, before a merge when [the base has moved](#when-dev-has-moved-since-the-green-run-1236). Since 2026-11-18 its jobs run side by side ([a draft runs less](#a-draft-runs-less-1393)):

| Job | What | PR that [can’t reach the app](#what-skips-the-browser-1109) |
|---|---|---|
| `check` | `npm audit` on what ships (a high or critical advisory fails it; [RUNNING](RUNNING.md#updating-dependencies)), lint, typecheck, unit and database tests, then the PR's new tests on the old code ([below](#new-tests-fail-on-the-old-code-first-1088); not on a release PR), then a build and the [first load's script limit](#the-speed-budget-137-315-set-2026-11-16) | runs |
| `browser (1 of 8)` to `browser (8 of 8)` | the browser tests except `@timing`, split in eight (`--shard`, with `fullyParallel` so each part gets an even number of tests; [why eight](#cost)); a failed test gets [one more try](#no-hidden-retries-1087) | skipped |
| `browser (timing)` | the `@timing` tests alone on one worker | skipped |
| `browser (changed specs)` | the spec files the PR added or changed, five times each, on their usual projects ([below](#no-hidden-retries-1087)); nothing to do when none changed, or on a release PR | skipped |
| `planted bugs` | [planted bugs](#planted-bugs-the-tests-must-catch-1089-adr-0073) in every listed rule file | runs |
| `races` | the [race tests](#races-two-calls-at-once-1091-adr-0075) on a Postgres service, when the PR touches `supabase/`, `vitest.races.config.ts`, `ci.yml` or `package-lock.json`; else its steps are skipped and it ends in `success` | runs its steps only under the paths on the left |
| `proof` | one short [summary of what the others found](#the-proof-written-by-ci-1092) | runs |
| `all checks` | runs last, whatever happened before, and fails unless every job above ended in `success`; a new job goes into its `needs` and into `full` and `four` in `scripts/merge-when-green.sh` (`tests/ci-all-checks.test.ts`) | runs |

“Skipped” means the job’s steps: every job still ends in `success`, so `all checks` passes.

`merge-when-green.sh` takes eight browser parts or four as a full set, by what the commit’s own `ci.yml` makes. Four only while the base’s `ci.yml` makes four too, or for a branch that didn’t edit `ci.yml`. A run that made any of eight needs all eight.

## A draft runs less (#1393)
A piece still being changed is a **draft** pull request (`gh api … -F draft=true`). When the builder is done and `scripts/before-push.sh` passed, mark it ready: `gh api -X POST repos/{owner}/{repo}/pulls/{n}/ccr/ready_for_review`. For a round with more than small changes, back to draft: the same with `convert_to_draft`.
- **On a draft** every job runs as usual except the browser ones: only `browser (changed specs)`, which runs the spec files the piece changes, five times each (at most 6 files; the rest wait for ready). A piece that changes only app code gets **no browser test** there, because we keep no map from code to browser tests. The last job is called `draft checks`.
- **Marking it ready** runs everything above on that commit. A push to a ready pull request runs everything too.
- **What keeps a draft out of `dev`:** GitHub doesn’t merge one; a commit pushed to a draft has no `all checks`; and the [merge script](#a-red-check-blocks-merging) refuses a draft, and a commit where a job of the full run is skipped, missing or not green in the same run as `all checks`.
- **Stuck on “red checks” after ready → draft → ready with no push:** the second ready run cancelled the first, and a cancelled check reads as red. Push a commit.

## What skips the browser (#1109)
On a PR into `dev`, `scripts/browser-scope.sh` lists the files the PR changes (moved and deleted ones count) and skips the browser steps only when every one of them is on this list:
- `docs/`, `.claude/` and Markdown files,
- unit and database tests (`src/**/*.test.ts(x)`, `tests/*.test.ts`) and everything in `supabase/`,
- shell scripts in `scripts/`.

Anything else runs everything, and so does a Markdown file in `src/`, `public/` or `welcome/`, and a change to the scripts the browser jobs run (`browser-scope.sh`, `changed-specs.sh`, `second-tries.ts`). A list that can’t be made fails the job. A release PR and the checkpoint skip nothing. Before adding to the list, check that neither the build, `playwright.config.ts` nor a spec reads it (`tests/when-what-runs.test.ts` checks their imports, not the files they open).

## When `dev` has moved since the green run (#1236)
A pull request’s run tests it merged into `dev` as `dev` was when the run started. Two pieces can each pass and break together with no conflict in Git. So when `dev` has moved since, `scripts/merge-when-green.sh` has the result tested before it merges. This is the one place that says how.
- **What it does:** it makes the merge of today’s `dev` and the reviewed commit (no worktree is touched and nothing is added to the branch, so the verdicts stand), pushes it to `claude/premerge-<pr>` and waits for `.github/workflows/premerge.yml`. That calls `ci.yml` with `unit-only`: the `check` job (audit, lint, types, unit and database tests, the build and the first load’s script limit) and `races`.
- **Time:** mostly the `check` job ([how long](#locally)) and the wait for a runner: measured on 2026-12-23 from the push, 3 min 8 s green, and 5 min 48 s red with 3 min of it in the queue.
- **The branch is left over** in a cloud session, whose proxy refuses to delete it: it deploys nothing ([ADR 0057](../decisions/0057-fewer-deploys.md)), and the next time pushes over it.
- **Red:** no merge. It says that `dev` and the pull request disagree, names the failing tests, and links the run. `Fixes dev:` changes nothing here: the result must be green.
- **Not moved:** no push and no wait. “Moved” means `dev`’s tip is not in the reviewed commit and is newer than a minute before the pull request’s first run on that commit was made (a draft’s counts), or the pull request was moved to this base since that run (a stacked one); when in doubt it counts as moved.
- **Moved again meanwhile:** it asks again, looking a last time right before the merge; after 3 runs it gives up and says so. It also asks for the verdicts again right before that merge call, and refuses a run that doesn’t start within 2 minutes or finish within 30 (the queue included), an answer it can’t read (while waiting for the run: five times in a row), and a merge it can’t make or push.
- **What this can’t catch:** a pair that breaks only in the browser jobs or in [planted bugs](#planted-bugs-the-tests-must-catch-1089-adr-0073), or only in the far time zone, which [the checkpoint](#the-checkpoint-on-dev-1109) finds after the merge; and a merge that lands in the second between the last look and the merge call.
- **A base without `premerge.yml`** (`main`, until a release carries it) and a pull request that doesn’t bring it: if the base has moved, no run starts and the script refuses.

## The checkpoint on `dev` (#1109)
Two pull requests that are each fine can break together. So `.github/workflows/checkpoint.yml` runs on each push to `dev` and calls `ci.yml`: everything a release runs, on the phone and the computer (`PHONE_ALL=1`), and the unit tests a second time with `TZ=Pacific/Kiritimati` (14 hours ahead of UTC). Not the new tests on the old code, and no spec is repeated: those belong to pull requests.
- **One runs, the newest waits.** A running checkpoint is never cancelled. A waiting one is cancelled when a newer merge arrives, and the newer one tests both.
- **The result** is the job `checkpoint`. `scripts/merge-when-green.sh` reads the last finished one, after waiting for the PR’s own checks, and refuses every merge while it is red, and while any re-run is still going, whatever the first try said (one older than the last green result aside). A cancelled run with no failed job is no result, none yet doesn’t block, and an answer it can’t read does.
- **The way out, within 30 minutes of the red result (#1370):** one session repairs, and its PR has a line in its text that starts `Fixes dev:`. No repair in a PR by then:
  - **One merge clearly brought it** (it fails again on that merge, not before it): a normal PR, `Fixes dev:` too, reviewed and checked, takes that merge out (a migration it brought stays: they only go forward). It is repaired on its own branch while the others go on.
  - **No merge can be shown to be the cause:** the session tells the front desk what is known, and the front desk brings Adam one decision. Nobody goes on hunting while everyone waits.
- **A test that fails in a piece which didn’t touch what it tests** is told to the front desk at once, with the test’s name and the run, and mended in a small pull request of its own. On 2026-12-24 two pieces met such a failure and mended it only on their own branches; then it turned `dev` red.
- **GitHub failed and no test did** (a runner or a download, not an assertion): Adam opens the link the script prints and clicks **Re-run failed jobs** (sessions get a 403 on a re-run). Or the next reviewed PR says `Fixes dev: GitHub failed, <run link>`, and its own checkpoint decides. A release PR from the red commit itself shows its failed checks, so it needs the re-run or a newer `dev`.

`node_modules` and Playwright's Chromium are cached by the lockfile's hash, so a job doesn't spend 40 s on `npm ci` or download the browser again.

**Where the caches live (2026-11-19).** A PR's run can read caches saved on its own merge ref, its base branch and the default branch (`dev`), never another PR's ([GitHub's docs](https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching)). CI ran only on PRs then, so until that day each new PR started cold: #372's four jobs each ran `npm ci` (40 s) and three downloaded Chromium (25 s), about 3.5 billed minutes a PR. `.github/workflows/warm-cache.yml` runs on each push to `dev`: when both caches are there it only looks them up (under a minute billed, about $0.005); when `package-lock.json` changed it builds them once, at `dev`'s scope, where every PR reads them. A cache nobody reads for 7 days is dropped; the next push to `dev` makes it again.

**Measured (#374, the first PR after it):** `npm ci` skipped in all four jobs and Chromium restored, not downloaded. `check` 1.6 min (2.2 before), `browser (timing)` 2.7 (3.4), the halves 5.4 and 4.4; 5.5 minutes from start to the last job. The warming run itself took a minute when it had work to do. What's left of the browser step (20–30 s) is `--with-deps` adding system fonts: the game ships its own (Latin, Hebrew and Arabic), but tests that measure layout may lean on the system's symbol and emoji fallbacks, so it stays.

**The phone on dev PRs (Adam, 2026-11-18: "16 minutes is way too long").** On a PR into `dev`, the phone project runs only the specs that check the phone: those with phone-only steps or that measure the screen (`PHONE_SPECS` in `playwright.config.ts`; `tests/phone-specs.test.ts` fails if a spec with phone-only steps is missing from it). Every other spec runs on the desktop. A release PR into `main` and the checkpoint set `PHONE_ALL=1` and run every spec on both, so nothing reaches the live site without the whole phone suite ([ADR 0005](../decisions/0005-stack.md)). Local `npm run e2e` runs everything on both, as before.

**Accessibility on releases ([ADR 0051](../decisions/0051-accessibility-checks-on-release.md)).** A release PR into `main` (and the checkpoint) also runs `tests/e2e/accessibility.spec.ts`: axe-core checks every screen against WCAG 2.2 A and AA (2.1 until #691), on the desktop and the phone, and any problem fails the run. A PR into `dev` skips it. Local `npm run e2e` runs it too.

**The full check’s sweep (#979).** Neither CI nor `npm run e2e` runs it. `SWEEP=1 npx playwright test sweep.spec --project=desktop --workers=1 --trace off` takes a picture and writes the findings for every screen in `tests/e2e/screens.ts` at every size into `reports/sweep/` (delete that folder before a new sweep). The sizes are 320, 390, 412 and `side` (a phone on its side) with touch, 768, 1280, and `zoom` (200% at 1280). Run it in parts with `--shard=1/4`, `SWEEP_SCREENS=<regex>` or `SWEEP_SIZES=320,1280,zoom`; then `SWEEP=report`, with the same `SWEEP_SCREENS` and `SWEEP_SIZES` and without `--shard`, writes `summary.txt` and fails if a picture or line is missing or is of another commit. Findings never fail it; a screen it can’t reach does. (`sweep.spec`, not `sweep`: the word alone also matches any folder named like it.)

**Why this costs about the same:** each job pays its own set-up (about a minute with the caches), but the browser tests are the same work split eight ways, and the phone half of a dev PR is about a third smaller. The wait is the longest job's, not the sum.

**Measured (#370, the first run, 2026-11-18, every cache cold):** 6 minutes from start to the last job, against 16 before. `check` 2.2 min; `browser (1 of 2)` 6.0 (its tests 4.7, 160 passed); `browser (2 of 2)` 4.7 (tests 3.4); `browser (timing)` 3.4 (tests 2.0). Nothing retried. Billed: about 16 runner minutes, about $0.08 at $0.005, the same as the one long job. With warm caches each job saves about a minute of `npm ci` and the browser download. The split is uneven (the first half has the slow Morse specs): a third browser job would bring the wait to about 4.5 minutes for about a cent more a run. It was added once the repo went public and runs became free (2026-11-22).

The release PR for v1.1.0 (#371), which runs every spec on the phone too, took 7.7 minutes, all green.

## No hidden retries (#1087)
- **In the eight parts of the browser tests, a failed test gets one more try on the same code** (#1370). Failed twice is red. Failed once, then passed, is green and named: a warning on the run titled `Passed only on a second try` and a list in the job's summary, with project, file and line, title and first error line, the count in [the proof](#the-proof-written-by-ci-1092), and the traces of the second try uploaded. Playwright's own `github` reporter also marks the failed try with a red annotation. The price: a fault a player would meet now and then can get onto `dev` with a warning only, which is why each is recorded.
- **Recording them.** Once the pull request has passed the first refusals (a conflict, a missing verdict), then on the way out, merged or not, `scripts/merge-when-green.sh` runs `scripts/second-tries.ts record`: it reads the warnings on the runs of the pull request’s last 20 commits and of the last 20 finished checkpoints on `dev`, and adds one comment for each new test and run to the open issue “Browser tests that passed only on a second try”, which it finds by its title and makes if there is none. A changed label doesn’t hide an open one. What a closed one already holds is not written again, unless its label was changed and a newer one is open. A comment that another merge wrote first at the same moment is taken back, as far as GitHub already lists it. It gives up after 2 minutes, and says so. A failure to record is printed and changes nothing about the merge. A checkpoint is recorded at a later merge, so the last one waits for the next. To read one by hand: `gh api repos/Adamzvulun/Liron/check-runs/<job>/annotations`.
- **No second try anywhere else:** `playwright.config.ts` has `retries: 0`, so none locally, in `browser (timing)`, in `browser (changed specs)`, or in the unit, race and planted-bug checks. Until 2026-12-22 CI ran a failure once more and counted a pass without naming it, so a flaky test went unseen.
- **A changed spec runs 5 times** (`--repeat-each 5`), its `@timing` tests apart on one worker, so a new or edited test that only passes sometimes fails on its own PR. A change to a helper (`fixtures.ts`, the fakes) repeats nothing.
- **The cap is 6 spec files** (`scripts/changed-specs.sh`), the most changed (lines added plus deleted) first, counted against the base in GitHub's merge commit. Past it, the run stays green for the rest, which run once as usual (on a [draft](#a-draft-runs-less-1393), not until it is ready), and says so: a warning on the PR's checks and in the job's summary names each file not repeated. The job stops at 60 minutes: six big specs (home, admin, hud, welcome, guide, inn-chat) on two projects, five times each, are estimated at 35 to 40 minutes, not yet measured on CI, and runs are free.
- **A release PR repeats nothing:** its specs were repeated on their own PRs into `dev`.

## New tests fail on the old code first (#1088)
A test that also passes without the change proves nothing. `check` runs `scripts/red-then-green.ts` (locally, [`scripts/before-push.sh`](#locally) does it). It runs each unit or database test file the PR added or changed twice, on the new code and on the old code with the PR's tests in it.
- **Green:** every test passes on the new code, and each file has at least one that fails on an assertion (`expect`) on the old code. A TypeError, a missing import, a timeout or a database error doesn't count. New tests that also pass on the old code are named, roughly, and don't fail the run.
- **What the old code lacks** is stood in for, so a test of something new reaches its assertion: a new export returns `undefined`, a new shell script does nothing, a new JSON file is `{}`. So a test of a new function or database function asserts on the call, then on its value (`await expect(call()).resolves…`; that it exists proves little), and a crash fix has `expect(() => f()).not.toThrow()`. A new function that returns a promise without `async` or a written `Promise` type returns nothing on the old code, so `.resolves` fails there as a TypeError.
- **Helpers** go to the old code as they are now: `tests/`, `supabase/tests/`, `__snapshots__/` and `src/**/*.fixture.ts(x)`. A snapshot that doesn't match counts as a failed assertion.
- **Code** is what is in `src/`, `api/`, `scripts/`, `public/`, `welcome/`, `.claude/hooks/` and `supabase/migrations/`.
- **Code changed and no unit test:** red, unless browser specs changed. Those are not run on the old code, and the summary says so.
- **The way out** is a line in the message of the PR's newest commit (merges aside): `No behavior change: <why>` for all of it, or `No behavior change in <test file>: <why>` for one file, for a refactor or a test of what already worked; a removal says `Removed: <why>` or `Removed in <test file>: <why>`. A line for one file doesn't excuse code that no other test proves. The reason shows in the job's summary, and the reviewer checks that it is true. A newer commit needs the line again. A line that is true only of the newest commit still switches the proof off for the whole pull request: leave it out there.

## The proof, written by CI (#1092)
The job `proof` puts one table in the run’s summary (open the run from the pull request’s checks, then **Summary**), made by `scripts/proof-summary.ts` from the other jobs’ outputs: new tests on the old code, unit tests, random cases, planted bugs, races, browser tests and which changed specs ran 5 times, and every changed test, CI file, hook, script or check setting (`vercel.json`’s security headers and `.npmrc` too), deletions first.
- **“Second tries”** adds up what the eight parts of the browser tests counted in their reports: how many tests passed only on a second try, or none. A part with no count reads `no result`, never none.
- **A job that failed, was cancelled or gave no output** reads so (`FAILED`, `no result`), never as a pass.
- **It judges nothing:** `all checks` still reads each job itself. A crash of the script is a red `proof`.
- **What can’t be checked there says so:** a release PR runs no old code and repeats no spec; a checkpoint also lists no changes.
- **Its own limit:** the scripts that make it are in the repo. A pull request that edits them shows that in its list.

## Safari’s engine (#981)
`.github/workflows/safari.yml` runs the browser tests on WebKit as an iPhone (`SAFARI=1`: every spec, the accessibility checks too, all but `@timing`; the only project is `phone`, so tests written for a computer skip there). It reports, it doesn’t judge: a failed test leaves its job green. It is red when there is no report or no test passed. Each of its six jobs writes its counts and the failed tests to its log and summary, and keeps the JSON report. Read them for the full check (#978).
- **To start it from a session,** push a change to that file on a branch named `claude/safari-<anything>`. No other branch starts it, and nor does a merge. That commit’s checks then include it until it ends.
- Tests that drive Chromium’s DevTools fail there, each saying “CDP session is only available in Chromium”: that is the test, not the app. So is “Unknown permission” from `invite.spec.ts`: WebKit refuses its `clipboard-write`.
- It is WebKit on Linux, **not a real iPhone**: it can’t show the phone’s memory limit, and its sound, microphone and keyboard are not the phone’s.

## Cost
- **Free since 2026-11-22: the repo is public** ([ADR 0054](../decisions/0054-the-repo-goes-public.md)). GitHub's standard hosted runners, the arm64 Linux one CI uses among them, cost nothing on a public repo.
- So the browser tests run in eight parts (two until 2026-11-22, three and then four until 2026-12-25; a shorter wait, no cost). Eight, because with four one part was cut off at its 15 minutes (e5c1858e): the parts’ tests added up to 41 to 51 minutes in seven full runs on 2026-12-24, the slowest up to 1.17 times the average, so six parts would still pass 10 minutes and eight should stay near 9. A run now has up to 13 jobs at once, so two runs side by side may queue (GitHub runs 20 at once on its Free plan, 40 on Pro). And the old rule to push as rarely as possible is gone. Small PRs are fine.
- Still kept, because they make CI faster: Chromium only (but for [Safari’s engine](#safaris-engine-981)), the phone suite in full only on release PRs and checkpoints, PRs that can't reach the app skip the browser, and a newer push to a pull request cancels its older run of the same kind, draft or ready (a checkpoint on `dev` is never cancelled halfway).
- *Before (2026-11-02 to 2026-11-22, private):* GitHub Free gave $12 of Actions compute a month, about 2,400 arm64 minutes; a run cost about $0.08. On 2026-11-22 runs were refused ("recent account payments have failed or your spending limit needs to be increased"), which is why the repo went public.

## "A red check blocks merging"

Two locks. The first asks for the review and green checks, and works today. The second is GitHub's, and is **not on until Adam imports it**: it can't ask for a review, but nobody gets round it.

1. **The merge script** (`scripts/merge-when-green.sh <pr> <full head sha> <squash|merge> "<title>"`, run in the background with its longest timeout, 7200000, or it is stopped while it waits). It refuses a [draft](#a-draft-runs-less-1393). It waits until every check on that commit has finished, merges only if none is red (`all checks` and each job of a full run, in the same run, must be green, not skipped), waits for `all checks` by name (GitHub makes its run only after the other jobs; if none appears 5 minutes after the rest have finished, it stops: a pull request whose CI ran before #1085 has no such job, so merge the base into it to run CI again; until the next release has carried the job to `main`, a hotfix into `main` must bring the job along), and stops at once on a pull request that conflicts with its base (CI never starts there). It also refuses while [the checkpoint on `dev`](#the-checkpoint-on-dev-1109) is red, and [tests the merge first when `dev` has moved](#when-dev-has-moved-since-the-green-run-1236).
   - **It also asks for a review of that exact commit** (`scripts/verdict-ok.sh`): the reviewer’s PASS, and the tester’s too when the change is one players see (`src/**/*.tsx`, `src/**/*.css`, `content/`, `public/`, `welcome/`, `index.html`). Those agents end their report with `VERDICT: PASS <full sha>` or `VERDICT: CHANGES NEEDED <full sha>`, which the `record-verdict.sh` hook saves inside `.git/` on that machine. A PASS still counts after clean merges of the base branch, not after any other commit or a resolved conflict; a CHANGES NEEDED from either agent carries across them too. With several reviewers on one commit, one’s PASS never replaces another’s CHANGES NEEDED. There is no override. `lead-guard.sh` refuses, for every agent, merging any other way (`gh pr merge`, the merge API, the merge tools) and pushing to `dev` or `main`; it catches the usual forms, not every one.
2. **GitHub's own rule** for `dev` and `main`: a pull request with a green `all checks` (so every CI job passed), no force pushes, no deletion, nobody exempt. Adam said yes on 2026-12-22; the rule is the file [checked-work-only.json](../../.github/rulesets/checked-work-only.json), and he imports it, because Claude's sessions may not change the repo's settings ([#1085](https://github.com/Adamzvulun/Liron/issues/1085) has the clicks). A new or renamed job changes nothing in the rule; renaming `all checks` does, or nothing can merge. A pull request whose CI ran before the job existed waits on the rule until CI runs again.

## Random cases (#1090, [ADR 0074](../decisions/0074-random-cases.md))

[fast-check](https://fast-check.dev/) makes up cases for the rules of rewards and reviews: any amounts, grades, days and gaps. The files are `*.random.test.ts`; `npx vitest run random` runs just them.

- **On a pull request** they run in `npm test` with a fixed seed (`tests/random.ts`), so every run does the same cases.
- **Weekly** (`.github/workflows/random-cases.yml`, Mondays, by hand, and when that file changes): a new seed and 20 times the cases. The job’s summary has the line that runs the same cases here.
- **A failure** prints the seed, a path and the shortest failing case. `RANDOM_SEED` and `RANDOM_RUNS` (a multiplier) run it again. To run that one case alone: `RANDOM_SEED=<seed> RANDOM_PATH=<path> npx vitest run <file> -t '<test name>'`, with the run’s `RANDOM_RUNS` if it had one. A replayed case skips the “never reached” check.
- **Each array is as long as its `maxLength` allows** (`tests/random.ts`): fast-check’s own default stops near 10.
- **A new property** runs through `check` in `tests/random.ts`, not `fc.assert`: a failed `expect` then still counts for [red-then-green](#new-tests-fail-on-the-old-code-first-1088).
- **Never narrow a generator** to get green. A real disagreement is a bug: fix it.
- **A kind of case never reached** (a streak of 7, a chest opened twice) fails the test too: it would otherwise pass without having looked.

## Planted bugs the tests must catch (#1089, [ADR 0073](../decisions/0073-planted-bugs.md))

[StrykerJS](https://stryker-mutator.io/) puts one small bug at a time into the rules for rewards, XP, dates, saves and ranks (`>` becomes `>=`, `+` becomes `-`, a table is emptied) and runs the rules’ tests. A bug no test notices has “survived”.

- **Run it:** `scripts/planted-bugs.sh`, no arguments: every listed file, from scratch, four at a time, so a change anywhere they read from (`content/` too) is checked.
- **In CI:** the job `planted bugs` runs it on every pull request, docs-only and release ones too, and at the checkpoint. It runs four files at a time. Measured on 2026-12-23, over five runs: 3 min 13 s to 5 min 24 s for 24 files. The limit is 5 minutes: trim before adding more.
- **Which files:** the list at the top of the script, each with its floor. A new rule file joins that list; its tests are the one beside it and those the script names for it.
- **Read it:** each file ends `ok` or `LOW` with its score, the share of planted bugs caught. Above that, each `[Survived]` shows the line before (`-`) and with the bug (`+`). `reports/mutation/<file>.html` shows them in the source (not in git).
- **A survivor is either** a missing test (write one for what a player would notice) **or** a change that makes no difference, such as a fallback that can never be used. Don’t write a test for the second kind, and don’t lower a floor to get green.
- **Only a file’s own tests run:** a test elsewhere in the app doesn’t count. One list for all files was too slow: Stryker runs every listed test for each bug in a constant. The database’s copy of the rules is not planted with bugs.
- **Nothing is left out quietly:** a score counts the bugs caught and missed. A bug that ends in an error (`RuntimeError`, `CompileError`) counts as missed, and `Ignored` (a `// Stryker disable` comment) fails the run. Both are printed as `no test result`.
- **The planted constant:** every run also plants `GOLD_PER_XP = 1 * 5` and fails if no test catches it. With Stryker’s `testFiles` option (10.1.1) every bug in a constant “survived”; don’t use it. If a score drops sharply after an upgrade, plant one survivor by hand and run its test.

## Races: two calls at once (#1091, [ADR 0075](../decisions/0075-race-tests.md))

PGlite has one connection, so `supabase/races/` runs calls that overlap on a real Postgres. One test a race: A calls inside an open transaction (or is stopped half way by a trigger, or waits for a lock the test holds), B calls and is seen waiting for a lock, A goes on, and the test reads the result.

- **Run it:** `RACES_DATABASE_URL=postgres://postgres@127.0.0.1:5432/postgres npm run test:races`, against a Postgres you can throw away, as a superuser. The run makes its own database and drops it; the API roles stay on the server. `npm test` doesn't list these tests, and without the variable they fail, never skip.
- **In CI:** the job `races` in `ci.yml` (Postgres 17, as the projects run; at every checkpoint too), and `races.yml` every Monday.
- **The red-then-green check doesn't run them** (it has no server). See a new one fail with its fix taken out, by hand, and say so in the PR. A change to the database still needs a unit test that proves it, or the `No behavior change` line.

## The speed budget (#137, #315; set 2026-11-16)

What a player feels when the site loads, each with a ceiling that CI enforces: the first load’s script in the `check` job (`scripts/first-load.ts`, on every pull request, before a merge and at the checkpoint; `npm run e2e` ends with it too, when its browser tests pass), the rest in the browser tests (`tests/e2e/load-budget.spec.ts`). Times are taken on the production build, in a phone-sized window with the CPU slowed 4×.

A full profile at the same 4× on a Pixel 7 profile (2026-12-10, #786): drawn 0.75–1.0 s, one 0.5–0.7 s startup task, no idle long tasks; see [the note](../research/square-phone-perf-2026-12.md).

| What | Measured | Ceiling |
|---|---|---|
| Script the first load downloads: the entry and what `index.html` preloads (gzipped) | 176.3 kB | 184 kB |
| Everything the first visit to the signed-in square downloads, desktop | 829.0 kB | 870 kB (plus 5%) |
| The same on a phone (it takes the larger picture) | 843.5 kB | 885 kB (plus 5%) |
| The square is drawn and a place can be clicked, first visit | about 1.0 s | 3× the yardstick |
| The same on a later visit (the code is cached) | about 0.7–0.8 s | 3× the yardstick |
| Back to the square from a hall | about 0.6 s | 2.6× the yardstick |

- **176.3 kB on 2026-12-25** (from 184.0): the code that loads later uses `zod/mini` too, because the full `zod` shares its core with the first load, which then downloaded everything the full one needed (#1428; ESLint refuses the full one in `src/`).
- **If the first load is over:** `check` says by how much. Here: `npx vite build && node scripts/first-load.ts`. CI builds with the two `VITE_` values in `playwright.config.ts`.
- **What the whole visit counts:** every file the page asks our own site for until it goes quiet: text gzipped, pictures and fonts as they are. Left out: the database and its service, the headers, the tab icons (the browser asks for them itself) and anything asked for after the page is quiet. The log line `first visit …` lists each file with its size.
- **The yardstick** is a fixed piece of work (sorting 200,000 numbers) timed on the same page in the same minutes: about 350 ms here at its best. A shared runner can be slow for a whole test, so times are compared with it, not with a stopwatch. Each figure is the best of four rounds. Over four runs on 2026-11-17 the square read 1.9–2.2× and the way back 1.6–1.9×.
- **On the arm64 runner (from 2026-11-18)** the yardstick is quicker against the page than on x64: 321–348 ms, and the first run read drawn 2.5× and back 1.9× (x64 CI read 1.6× and 1.2× that morning). That is closer to the ceilings than on x64. If this test starts failing at random, look here first: compare against an x64 run before blaming the PR, and don't raise a ceiling without writing the reason here.
- **Why the yardstick is long:** Chrome slows the CPU in time slices. The first yardstick (sorting 60,000 numbers, about 80 ms) caught them unevenly and swung by a third between rounds, so the same code read anywhere from 7× to 13×.
- **Why the time ceilings are not "plus 15%":** the same code still reads 1.9× and 2.2× in runs minutes apart. A 15% ceiling would fail at random, and a test that fails at random gets ignored. The ceilings sit about a third above the slowest reading, which still catches the square becoming half as slow again as usual.
- **Drawn and clickable are one moment today:** places are links, usable as soon as they are on screen. The test still measures both.
- **Frames while the square is open** have their own budget in `tests/e2e/city-speed.spec.ts` (#123).
- **Only on one worker.** Run beside other tests, the same code read 17× (2026-11-17), so the timing test skips itself when Playwright runs more than one worker. It and the square's frame budget are tagged `@timing`, and `npm run e2e` runs them alone on one worker after the rest.
- **The square is one picture (#1041).** “Drawn” is when the picture has loaded, not when its box is there. While the player is in a hall the picture is asked for once the page is idle (`fetchPicturesWhenIdle` in `src/core/places/pictures.ts`), so the way back finds it there.
- **If it fails:** the log line `load budget: …` has every round's raw times. If one number rose and the yardstick didn't, something got slower: find what the PR added to the square or to the first load. Don't raise a ceiling to get green without writing the reason here.
- **Four parts instead of three (2026-12-24, Adam’s yes that day).** The suite kept growing. On two workers one part ran out of its 15 minutes (3624123a). With three, the longest part took 11.5 to 12.9 minutes in six checkpoints, and in the next (0485162d) 14.5.
- **CI runs three Playwright workers (2026-12-24).** A public repo’s runner has 4 CPUs, not 2 ([GitHub’s docs](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)). In a trial of the whole suite on both projects, three workers passed 2,013 tests (217 skip themselves), none failed, the three parts in 10:51, 10:56 and 11:21, against 14:08, 14:33 and over 15:00 (cut off) on two. Local runs don’t change; `@timing` still runs alone.
- **Before that, two (2026-11-18),** when the repo was private and the runner had 2 CPUs. On one worker the browser tests took 18 to 20 minutes of a 20 to 23 minute job. On two CPUs locally, two workers ran the rest in 9.6 to 9.7 minutes and the `@timing` tests alone took 2.5, clean twice with no retries, and three starved the tests that wait in real time (Forty Winters, the walk to a door). The `@timing` tests run alone: the two speed budgets, and Forty Winters, which keys Morse at 20 wpm and failed once in two runs beside another worker. The job had 20 minutes (since #370, each browser job has 15; `check` had 10, and 20 since #1088 runs the new tests twice). The first run on GitHub (#365, arm64, two workers) took 16 minutes in all: 10.5 for the suite and 2.5 for the `@timing` tests, nothing retried. At $0.005 a minute that is about $0.08 a run, against about $0.13 for 21 minutes at $0.006 before.

**The pictures of the places are not built here or in CI.** `art/draw.py` is run by hand ([art/README](../../art/README.md)); CI never runs it, and only `tests/places-pictures.test.ts` checks that no picture is older than its scripts (ADR 0071). The people's parts are run by hand too, and `tests/avatar-parts.test.ts` holds them to their scripts.

## Locally

**What runs when (#1101).** Nobody runs the same suite twice on one commit: a second run of the same tests proves nothing new.

| When | Who | What runs |
|---|---|---|
| While building | builder | the test files of the area |
| Before it is marked ready | builder, once | `scripts/before-push.sh`, and the browser specs of the area (more for shared UI, below) |
| Review | reviewer, or the lead when the reviewer can't | only a test that settles a doubt: GitHub runs the rest on that commit |
| Players see the change | tester | the journeys and the specs near the change |
| [Draft](#a-draft-runs-less-1393) pull request | GitHub | as below, but of the browser tests only the changed spec files |
| Pull request into `dev`, ready | GitHub | everything but the accessibility checks and the phone half of most specs; no browser tests when [nothing can reach the app](#what-skips-the-browser-1109) |
| Merge, when `dev` has moved | GitHub | [lint, types, the unit, database and race tests, and the first page’s script limit, on the result](#when-dev-has-moved-since-the-green-run-1236) |
| After merges into `dev` | GitHub | [the checkpoint](#the-checkpoint-on-dev-1109): all of it, phone and computer, and the unit tests in a far time zone |
| Release into `main` | GitHub | everything, phone and computer |

The lead runs no suite again.

**Before a pull request, one command** (with a 10-minute time limit, or in the background: it can take over 4 minutes):
`bash scripts/before-push.sh`
It runs types, lint, formatting, the unit and database tests the change can reach plus those that guard files, a build with the [first load’s script limit](#the-speed-budget-137-315-set-2026-11-16), and [the new tests on the old code](#new-tests-fail-on-the-old-code-first-1088); it goes on after a failure and lists what failed. Uncommitted work counts. A [`No behavior change` or `Removed` line](#new-tests-fail-on-the-old-code-first-1088) not yet in a commit goes in as its argument. It doesn't run `npm audit` or the browser tests.
- **Push once per round.** All of a review’s findings, or all of a play’s, go in one push, docs are in before the review, and `dev` isn’t taken in only to be current (the [premerge run](#when-dev-has-moved-since-the-green-run-1236) tests that); it is still taken in for a conflict, or when another piece touched the same files or interfaces.
- **The full unit and database run is GitHub's** (Adam, 2026-12-23): the `check` job of the pull request, with lint and types, in one and a half to two and a half minutes (twelve runs, 2026-12-23). Nothing merges without it, and if `dev` has moved by then, [it runs once more on the result](#when-dev-has-moved-since-the-green-run-1236). Review and play start when it is green, so that nobody reads a commit that is about to change.
- **Code changes** add Playwright on what the change touches: `npx playwright test --only-changed=origin/dev --trace off` (changed spec files) plus the spec files for the area you changed (`npx playwright test tests/e2e/<area>*.spec.ts --trace off`). A change to the shell, routing or shared UI adds what GitHub leaves out on a pull request: `npx playwright test --project=phone --trace off`, then `npx playwright test tests/e2e/accessibility.spec.ts --project=desktop --trace off`. GitHub runs the rest.
- **A screen restyled** is also looked at at 320 and 375 px, and with larger browser text. Before rewriting a style sheet, list its media queries and `overflow-wrap` rules and keep them. Before changing a shared part's `display`, list the buttons with elements inside and look at each. Grep a new global class name in `welcome/` (the front page). A spec that sets a phone width goes on `PHONE_SPECS`.
- **A screen changed** also gets the rough hands: `bash scripts/rough-hands.sh <screen>…`, with names from the table in `tests/e2e/screens.ts` (about a minute a screen). It tries a double tap, a double click and a held Enter on each button and link, and reports a second press on another button or link where the end differs from a single press’s, and a request sent twice even where the end is the same. A second press on no button or link, or on the same one again, is not compared (only what it sends twice). It judges nothing that needs a step the table lacks, and says what else it left out; a screen where it judged no button fails. GitHub never runs it, and it replaces no test, review or play.
- A full vitest run on the machine is only for finding a failure GitHub showed that the test file alone doesn't: `flock /tmp/waymark-vitest.lock npx vitest run --maxWorkers=2`, in the background, one at a time (some suites are close to their timeout). For before-and-after pictures from a copied tree, compare the copy with the tree first.
- Playwright has three lanes on a machine, so that testers work side by side: `/tmp/waymark-e2e.lock`, `/tmp/waymark-e2e-2.lock` and `/tmp/waymark-e2e-3.lock`. The brief gives each agent one lane and an `E2E_PORT`; every run is `flock <its lock> npx playwright test …`, with two workers at most. `@timing` tests run only while the other lanes are idle. A test that fails on a busy machine is also run alone, and the report gives both results: one that only fails under load still needs its cause found.
- **Docs-only changes:** CI skips the browser tests for them on a PR into `dev`.
- Never run `playwright install`; Chromium is pre-installed.
- **The browser here is newer than GitHub's** (159 against 153, seen 2026-12-23), so a test can be green here and red there. In a cloud session, `CHROMIUM_HEADLESS_SHELL=playwright` in front of the command runs the version GitHub has. Use it for every browser run.
- Never call a red result a flake. Reproduce it, find the cause, and fix the cause (with `--trace on` only for the failing test).
- Seen flaky once, cause not found: the last chest's Collect in `hud.spec.ts` (#646) and the load-budget `@timing` test (first seen with PR #544). If one fails again, make it a root-cause task, not a pass on rerun. (`arabic-words.spec.ts`, “sentence-long choices stack”, first seen with PR #538: its cause was rounds drawn from short words; the test now gives only sentences.)
- A bug fix starts with a test that fails without the fix. Tests are deterministic and test behavior.

**The database tests’ database (#1114).** A test file starts it with `preparedDatabase()` (`supabase/tests/database.ts`): the first file of a run builds it from the shim and the migrations, dumps it into a temp folder that goes with the run, and every other file loads its own copy, about five times faster than building. The dump is named by the hash of the SQL, so a changed migration is never served an old one, and watch mode reruns on a change to the SQL. `schema.test.ts` still builds from nothing, with a player who was there before the migrations.

`npm run coverage` shows which lines the unit tests reach (summary in the terminal, HTML in `coverage/`). It is a report, not a CI step or a gate ([ADR 0030](../decisions/0030-coverage-reports.md)).
