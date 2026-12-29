# CI (issue #14)

What runs on GitHub and what you run yourself. The numbers and history behind these rules, word for word: [the page as it was on 2026-12-28](../archive/CI-2026-12-28.md).

`.github/workflows/ci.yml` runs on every pull request ([branches](../decisions/0015-branches-and-environments.md)), whole at [the checkpoint](#the-checkpoint-on-dev-1109) on `dev`, and in part before a merge when [`dev` has moved](#when-dev-has-moved-since-the-green-run-1236). Its jobs run side by side:

| Job | What | PR that [can’t reach the app](#what-skips-the-browser-1109) |
|---|---|---|
| `check` | `npm audit` on what ships (high or critical fails; [RUNNING](RUNNING.md#updating-dependencies)), lint, types, unit and database tests ([not always those of the team’s tools](#tests-of-the-teams-own-tools-1816)), [the new tests on the old code](#new-tests-fail-on-the-old-code-first-1088), changed tests in a far time zone (every unit test into `main` and at the checkpoint), a build, the [first load’s limit](SPEED.md) | runs |
| `browser (1 of 4)` to `(4 of 4)` on a PR into `dev`; `(1 of 8)` to `(8 of 8)` into `main` and at the checkpoint | the browser tests but `@timing`, with [one more try](#no-hidden-retries-1087); [how they are split](#cost) | skipped |
| `browser (timing)` | the `@timing` tests, alone on one worker | skipped |
| `browser (changed specs …)` | the changed spec files, [five times each](#no-hidden-retries-1087): 2 jobs, 3 on a draft; [not again after a green draft](#a-draft-runs-less-1393) | skipped |
| `planted bugs` | [planted bugs](#planted-bugs-the-tests-must-catch-1089-adr-0073) in the listed rule files [the change can move](#planted-bugs-the-tests-must-catch-1089-adr-0073) (every file into `main` and on `dev`); [not again after a green draft](#a-draft-runs-less-1393) | runs |
| `races` | the [race tests](#races-two-calls-at-once-1091-adr-0075), into `main` and on `dev` always; else when `supabase/`, `vitest.races.config.ts`, `ci.yml` or `package-lock.json` changed | the same |
| `all checks` | last; fails unless every job above ended in `success` | runs |

“Skipped” is a job’s steps: the job ends in `success`. A new job goes into `needs` of `all checks`, and into `full` and `whole` in `scripts/merge-when-green.sh` (`tests/ci-all-checks.test.ts`).

**Other workflows**
- `db-migrate.yml`: on a push to `dev` or `main` that touches `supabase/migrations/`, `sources/`, `scripts/content/`, `src/core/content/` or the workflow itself, applies the migrations ([ADR 0018](../decisions/0018-automatic-db-migrations.md)), then uploads the private content (ADR 0023). `db push` refuses a migration dated before the last one applied: merge them in the order of their timestamps; one that would land after a newer one gets a newer timestamp, before any project has it.
- `release-tags.yml`: on a push to `main`, makes the tag and the GitHub Release from the notes. Run again, it changes nothing that exists.
- `delete-branches.yml`: only the owner starts it, by hand, from `dev`, when the line for GitHub is empty; its rules are in `scripts/delete-branches.sh` (#1477). An empty box is a dry run. To finish one that stopped, start a new one: “Re-run” skips the job.

Only Adam can re-run a run or start one by hand (a session gets a 403); a session’s way is a pull request that changes the workflow.

## A draft runs less (#1393)
A piece still being changed is a **draft** (`gh api … -F draft=true`). Its browser jobs run only the spec files the piece changes (6 at most), so a piece of app code alone gets no browser test yet. Its last job is `draft checks`. Marking it ready runs everything, except:

**The changed specs and the planted bugs are not repeated** (#1816) on a pull request into `dev` when the newest `draft checks` on the head commit ended in `success` (`scripts/draft-was-green.sh`): their three jobs end in `success` with their steps skipped, and say why in their logs. Red, cancelled, still running (the short way), none or unreadable: they run. A pull request into `main` and the checkpoint never ask. Only a draft into `dev` ends in `draft checks` (into any other base, `draft checks (not into dev)`): a check belongs to a commit, not to a base.

1. The builder is done and [`before-push.sh`](#locally) passed: `scripts/places.sh push <pr>`, then `scripts/ready.sh <pr>`. Run both in the background with the longest timeout, 7200000, in the piece’s worktree, `E2E_PORT` and `E2E_LOCK` set to its [lane](#locally). Never mark it ready by hand.
2. **It is reviewed at once,** beside the draft’s checks (#1816), and played as a draft once they are green and the review has passed. A red check and the review’s findings are mended there, in one push.
3. `ready.sh` waits for the draft’s checks and asks for the [verdicts](#a-red-check-blocks-merging). One missing: it ends with `NOT READY: draft checks green; no reviewer PASS covers <sha>` and takes no place; run it again when the last verdict is in.
4. With every PASS, `ready.sh` runs here each browser spec that was red on an earlier run, takes [a place](#a-place-among-githubs-20-jobs-1538), marks it ready and waits. Its last line is `FULL RUN GREEN` or `FULL RUN NOT GREEN`. Stopped after `READY`: run it again, it only waits.

- **The repair of a red `dev`** (a line `Fixes dev:` in its text) is marked ready without a PASS; its review runs beside the full run.
- **The short way (#1783)** waits for neither the draft’s checks nor a PASS. Only the changed files decide (a renamed one counts under both names): `browser-scope.sh` skips them all, or each is in `.github/workflows/`, `tests/*.test.ts`, `docs/` or `.claude/`, or is Markdown (not in `src/`, `public/`, `welcome/`, nor `docs/design/landing/copy.md`). Never with `browser-scope.sh`, `ready.sh`, `merge-when-green.sh`, `verdict-ok.sh`, `.claude/hooks/`, `supabase/` or the workflows `db-migrate.yml`, `backup.yml`, `tarab.yml`, `keep-alive.yml` among them. `CHANGES NEEDED` still stops it, and the merge asks for the same as ever: a draft run that ends red refuses it even after a green full run, and a new commit is the way out.
- **Before any push to a ready one,** except a clean merge of its base: back to draft (`gh api -X POST repos/{owner}/{repo}/pulls/{n}/ccr/convert_to_draft`). The new commit needs its verdicts again.
- **“Red checks” after ready, draft, ready without a push:** the second run cancelled the first. Push a commit.

## A place among GitHub's 20 jobs (#1538)
A piece waits in the shell for its place, with no agent open. `scripts/places.sh` is the line all chats share; `scripts/places.sh list` shows it, and `scripts/pulse.sh report` calls a waiting piece `PAUSED`.
- **Who takes one:** `places.sh push <pr>` (6 jobs on a draft; on a ready one 10 into `dev`, 14 into `main`), `ready.sh` (10 or 14), `merge-when-green.sh` before the [test of the merge](#when-dev-has-moved-since-the-green-run-1236) (2). A branch without a pull request starts no checks: `git push` it. The checkpoint starts by itself and is only counted.
- **The order:** the repair of a red `dev`, then a merge, then the earliest row of the [release plan](https://github.com/Adamzvulun/Liron/issues/1508) that names the pull request or its issue, then who joined first. No smaller piece passes the first.
- **A waiter** whose command ended (after two hours at most) runs it again: within an hour it keeps its time.
- **It is no gate.** After five failed reads or writes it lets the piece go.
- **If its file is broken** (`places.json` on the branch `claude/places`): `git push origin :claude/places`, and the next one makes it anew.

## What skips the browser (#1109)
On a pull request into `dev`, `scripts/browser-scope.sh` skips the browser steps only when every changed file is one of these:
- `docs/`, `.claude/` and Markdown files (not Markdown in `src/`, `public/` or `welcome/`, nor `docs/design/landing/copy.md`, which a spec reads),
- unit and database tests (`src/**/*.test.ts(x)`, `tests/*.test.ts`) and everything in `supabase/`,
- shell scripts in `scripts/` (not those the browser jobs run: `browser-scope.sh`, `changed-specs.sh`, `draft-was-green.sh`),
- `scripts/why-lost.ts`, `scripts/blind-records.ts`, `scripts/dashboard-refresh/` and `.github/workflows/delete-branches.yml`.

A release and the checkpoint skip nothing. A list that can’t be made fails the job. Before adding to it, check that neither the build, `playwright.config.ts` nor a spec reads the file.

## Tests of the team’s own tools (#1816)
The test files named in `scripts/tool-tests.sh` judge only the scripts, hooks and workflows. A pull request into `dev`, and the test of a merge into it, leave them out when every changed file is in `src/`, `content/`, `api/`, `supabase/`, `public/`, `art/`, `welcome/` or `docs/` (not `docs/process/` or `docs/archive/`), is `index.html`, `vercel.json` or `playwright.config.ts`, or is a test in `tests/` that isn’t on the list (`*.test.ts`, `tests/e2e/*.spec.ts`). Anything else (a helper or configuration in `tests/`, a `tsconfig`, `.gitignore`), a pull request into `main`, the checkpoint and a list that can’t be read run all. A new test file runs until it is named there. `scripts/before-push.sh` leaves them out too for a change to the game alone.

The team’s tools have a size limit (#1818): `scripts/`, `.claude/hooks/`, `plugins/`, the tests on that list, any other test in `tests/` (not `tests/e2e/`) that names one of those files by its path, and `tests/rough-hands/`. `tests/tool-size.test.ts` holds the number, names the files in `scripts/` that are the game’s own, and fails when the rest grows past it. It isn’t on the list itself, so it runs with every change.

## When `dev` has moved since the green run (#1236)
When `dev` has moved, `scripts/merge-when-green.sh` makes the merge of today’s `dev` and the reviewed commit, pushes it to `claude/premerge-<pr>` and waits for `check` and `races` on it (`premerge.yml`).
- **Red:** no merge, also for a `Fixes dev:`. It names the failing tests.
- **Moved again meanwhile:** it tests again, and gives up after 3 runs. When in doubt, `dev` counts as moved. An answer it can’t read refuses.

## The checkpoint on `dev` (#1109)
At most every three hours if something changed (#1824), `checkpoint.yml` runs everything a release runs on `dev`: phone and computer, accessibility, and the unit tests again in a far time zone.
- **What asks:** each push to `dev`, and a timed run every three hours for what is left over (GitHub starts it late). `scripts/checkpoint-due.sh` says yes when the last run of everything began three hours ago or more, is red (so a repair is tested at once) or can’t be read, and on every re-run. A timed run also needs a commit the last one didn’t have.
- **A run that isn’t due is no result:** its `checkpoint` job is skipped, and it is neither green nor red.
- A running one is never cancelled; of those waiting, only the newest runs. `merge-when-green.sh` refuses every merge but a `Fixes dev:` while the last result is red or being run again.

**Red: repaired within 30 minutes (#1370).** The refusal names what was merged since the last green run; the session with the first of them does it, and finds the guilty merge by running the failing test at each (`git bisect --first-parent`), not by guessing. It repairs in a pull request with a line `Fixes dev:`, and `Brought by: #<pull request>` when that is known. No repair by then:
- **One merge clearly brought it** (it fails again on that merge, not before it): a normal, reviewed `Fixes dev:` pull request takes it out (its migration stays: they only go forward), and it is mended on its own branch.
- **No merge can be shown to be the cause:** stop hunting and tell the front desk what is known; it brings Adam one decision.

**A test fails in a piece that didn’t touch what it tests:** tell the dispatcher at once, with the test and the run. It gets a small pull request of its own, never a mend hidden in yours: otherwise it turns `dev` red later.

**GitHub failed and no test did:** Adam clicks **Re-run failed jobs** at the link the script prints. Or the next reviewed pull request says `Fixes dev: GitHub failed, <run link>`. A release from the red commit needs the re-run or a newer `dev`.

## No hidden retries (#1087)
- **In the four or eight browser parts a failed test gets one more try** (#1370). Failed twice is red. Passed on the second is green and named: in a warning and the run’s summary. `merge-when-green.sh` records each in the issue “Browser tests that passed only on a second try”.
- **No second try anywhere else:** `retries: 0`.
- **A changed spec runs 5 times,** at most 6 files, the most changed first (`scripts/changed-specs.sh`); a warning names those left out, and a change to a helper repeats nothing. A release repeats nothing, nor does a full run [after a green draft](#a-draft-runs-less-1393).

## New tests fail on the old code first (#1088)
`scripts/red-then-green.ts` runs each changed unit or database test file on the new code and on the old.
- **Green:** all pass on the new code, and each file has one that fails on an `expect` on the old. A TypeError, a missing import, a timeout or a database error doesn’t count.
- **What the old code lacks is stood in for:** a new export returns `undefined`, a new shell script does nothing, a new JSON file is `{}`. So assert on the call, then on its value (`await expect(call()).resolves…`); a crash fix has `expect(() => f()).not.toThrow()`. Give a new function that returns a promise `async` or a written `Promise` type.
- **Helpers** (`tests/`, `supabase/tests/`, snapshots, `*.fixture.ts(x)`) go to the old code as they are now.
- **Code** is `.ts`, `.tsx`, `.js`, `.sql` and `.sh` in `src/`, `api/`, `scripts/`, `public/`, `welcome/`, `.claude/hooks/` and `supabase/migrations/`. **Changed and no unit test:** red, unless browser specs changed; those aren’t run on the old code.
- **The way out,** in the newest commit’s message: `No behavior change: <why>` or `Removed: <why>` (a removal only) for all of it, `… in <test file>: <why>` for one file. The reviewer checks that it is true of the whole pull request. A newer commit needs the line again; one true of that commit only is left out, as it switches the check off for the whole pull request.

## Safari’s engine (#981)
`safari.yml` runs the browser tests on WebKit as an iPhone, for the full check (#978). A failed test leaves it green, so read the summaries; red means no report or no pass, and a merge of that commit waits for it. **To start it,** push a change to that file on a branch `claude/safari-<anything>`. “CDP session is only available in Chromium” and “Unknown permission” there aren’t faults of the app. It isn’t a real iPhone: it shows nothing of its memory, sound, microphone or keyboard.

## Cost
A ready pull request into `dev` runs the browser tests but `@timing` in **four** parts, the checkpoint and a pull request into `main` in **eight** (#1866, Adam, 2026-12-29: each machine builds the app before its first test). `merge-when-green.sh` asks for the set by the base: into `main` the eight; into `dev` the four, or the eight that a run made while its branch or base was another’s.

The limit of 25 minutes a part (`timing`: 20), and the number of parts, are Adam’s to change (#1573, #1640). `PWTEST_SHARD_WEIGHTS` in `ci.yml` has one set for four and one for eight. When the parts drift apart, set each weight of a set to the old weight × its parts’ average test-step time ÷ that part’s, over several full runs.

On a pull request into `dev` the phone runs only the tests tagged `{ tag: '@phone' }`. A release and the checkpoint run every test on both (`PHONE_ALL=1`). A pull request into `dev` doesn’t list the accessibility checks ([ADR 0051](../decisions/0051-accessibility-checks-on-release.md)), so its count leaves them out.

### A browser test earns its place (#1804)
A pull request into `dev` runs **1,200 browser tests at most**, computer and phone together, not counting the extra repeats of changed specs; `tests/phone-specs.test.ts` fails over that, and only Adam raises it. A feature brings one for its main way and one for each real loss or fault, and a new kind of screen also one for each of groups 4 and 5, each on one device unless the screen decides; other questions are unit tests. The pull request says the seconds each adds. One stays or is added only as:
1. the main way through a screen or a feature, once, its questions joined in one test;
2. loss of players’ data, coins, points or a recording; sign-in, passwords and privacy;
3. a fault that really reached the dev or live site, or that a player told us of: one test each;
4. use by keyboard and screen reader, once for each kind of screen (WCAG 2.2 AA);
5. the tightest screen a screen must fit: one size, one text size.

To fit: join the question to a test there is, make it a unit test, or take out one that is in none of the five groups; when every one is in a group, ask Adam. The pull request names each test taken out and why it is in none, and its review checks that. Unsure and in group 2, it stays; unsure otherwise, it goes.

- **What each spec file costs** (#1805): `node scripts/second-tries.ts time <run id>` adds up the parts’ test seconds by file and device (not machine time; no `@timing`); compare runs of the same kind only, as a ready pull request into `dev` runs fewer phone tests than the checkpoint.

## "A red check blocks merging"
1. **The merge script,** the only way in: `scripts/merge-when-green.sh <pr> <full head sha> <squash|merge> "<title>"`, in the background with the longest timeout, 7200000. It refuses a draft, a conflict, any red check, a missing or skipped job of the full run ([which parts](#cost) goes by the base), a red [checkpoint](#the-checkpoint-on-dev-1109), and a failed [test of the merge](#when-dev-has-moved-since-the-green-run-1236).
   - **It asks for the verdicts on that exact commit** (`scripts/verdict-ok.sh`): the reviewer’s PASS, and the tester’s when players see the change (`src/**/*.tsx`, `src/**/*.css`, `content/`, `public/`, `welcome/`, `index.html`). Agents end with `VERDICT: PASS <full sha>` or `VERDICT: CHANGES NEEDED <full sha>`, saved inside `.git/` on that machine. Both carry across clean merges of the base, and nothing else. One reviewer’s PASS never replaces another’s CHANGES NEEDED. There is no override, and `lead-guard.sh` refuses the usual other ways to merge or to push to `dev` or `main`: try none.
2. **GitHub’s own rule** for `dev` and `main`: a green `all checks`, no force push, no deletion, nobody exempt. It works once Adam imports [its file](../../.github/rulesets/checked-work-only.json) (#1085 has the clicks). Never rename `all checks`.

## Random cases (#1090, [ADR 0074](../decisions/0074-random-cases.md))
[fast-check](https://fast-check.dev/) makes up cases for rewards and reviews, in `*.random.test.ts`: the same cases in every `npm test`, new ones every Monday (`random-cases.yml`).
- **Run a failure again:** `RANDOM_SEED=<seed> RANDOM_PATH=<path> npx vitest run <file> -t '<test name>'`, with the run’s `RANDOM_RUNS` if it had one.
- **A new property** runs through `check` in `tests/random.ts`, not `fc.assert`. A kind of case never reached fails too.
- **Never narrow a generator** to get green. A real disagreement is a bug.

## Planted bugs the tests must catch (#1089, [ADR 0073](../decisions/0073-planted-bugs.md))
[StrykerJS](https://stryker-mutator.io/) puts one small bug at a time into the rules for rewards, XP, dates, saves and ranks, and runs their tests.
- **Run it:** `scripts/planted-bugs.sh`, or with `<file>…`. `before-push.sh --all` and a pull request into `dev` run only the listed files that `--moved` names: the file or one of its own tests changed, or all of them for a change to the script, the Stryker or Vitest settings, `package-lock.json` or `ci.yml`. The checkpoint and a pull request into `main` run every file, and the checkpoint is where a change it can’t see (an imported module, `content/`, a test helper) is caught. The limit for all of them is 5 minutes: trim before adding more.
- **Which files:** the list at the top of the script, each with its floor. A new rule file joins it. Only the file’s own tests count.
- **Read it:** each file ends `ok` or `LOW`; each `[Survived]` shows the line before (`-`) and with the bug (`+`).
- **A survivor,** a bug no test noticed, is a missing test (write one for what a player would notice) or a change that makes no difference (leave it). Never lower a floor to get green. An error counts as missed, and an `Ignored` one fails the run.
- **The planted constant** `GOLD_PER_XP = 1 * 5` must be caught in every run. Don’t use Stryker’s `testFiles` option. If a score drops sharply after an upgrade, plant one survivor by hand.

## Races: two calls at once (#1091, [ADR 0075](../decisions/0075-race-tests.md))
`supabase/races/` runs calls that overlap on a real Postgres, one test a race, with B seen waiting for a lock: in `ci.yml`, and in `races.yml` every Monday.
- **Run it:** `RACES_DATABASE_URL=postgres://postgres@127.0.0.1:5432/postgres npm run test:races`, as superuser on a Postgres you can throw away.
- **The old-code check doesn’t run them:** see a new one fail with its fix taken out, and say so in the pull request. A change to the database still needs a unit test.

## Locally
Nobody runs the same suite twice on one commit. (GitHub’s full run does repeat the draft’s `check` and `races`: the merge counts one run’s jobs.)

| When | Who | What runs |
|---|---|---|
| While building | builder | the test files of the area |
| Before the push for review | builder, once | `scripts/before-push.sh`, and the area’s browser specs |
| Review | reviewer, or the lead for it | only a test that settles a doubt |
| Players see the change | tester | the app itself, on a phone and a computer; no spec again, but to reproduce a red one or settle a doubt |
| [Draft](#a-draft-runs-less-1393) | GitHub | all but the browser tests; of those the changed specs |
| Ready, into `dev` | GitHub | all but accessibility, the phone half of most tests and the planted bugs the change can’t move |
| Merge, when `dev` has moved | GitHub | [`check` and `races` on the result](#when-dev-has-moved-since-the-green-run-1236) |
| On `dev`, [at most every three hours](#the-checkpoint-on-dev-1109); a release | GitHub | everything |

The lead runs no suite again.

- **`bash scripts/before-push.sh`** (in the background, or with a 10-minute limit): types, lint, format, the first load’s limit, the unit tests the change reaches by imports, the changed test files and the one in `tests/` named like a changed file. Where a migration or a config file makes Vitest name every test, those in `tests/` run only if changed or so named. The draft’s run does the rest; `--all` (in the background: it can pass 10 minutes) runs that here too, to repeat a red draft: the tests that guard files (for a change to the game alone, not [the team’s tools’](#tests-of-the-teams-own-tools-1816), with `--all` too), the new tests on the old code, the far time zone, planted bugs. It lists what failed, and how long each test step waited for the other builders. Uncommitted work counts; with `--all`, a `No behavior change` line not yet in a commit goes in as an argument. It runs no `npm audit` and no browser test.
- **Push once a round,** with `scripts/places.sh push <pr>`: all findings of a review or a play in one push, docs in before the review. Take `dev` in only for a conflict, or when another piece touched the same files or interfaces.
- **Browser tests of a code change:** `npx playwright test --only-changed=origin/dev --trace off`, and the area’s specs (`npx playwright test tests/e2e/<area>*.spec.ts --trace off`). The shell, routing or shared UI: also `--project=phone` whole, and `tests/e2e/accessibility.spec.ts --project=desktop`.
- **Every browser run:** `CHROMIUM_HEADLESS_SHELL=playwright` in front, for GitHub’s own version; never `playwright install`. A test that counts colors hides the words first (#1700).
- **A machine has three lanes:** `flock <lock> npx playwright test …` with `/tmp/waymark-e2e.lock`, `/tmp/waymark-e2e-2.lock` or `/tmp/waymark-e2e-3.lock`: the lane and `E2E_PORT` from the brief, two workers at most. `@timing` only while the other lanes are idle.
- **A screen restyled:** look at it at 320 and 375 px and with larger text. Before rewriting a style sheet, list its media queries and `overflow-wrap` rules and keep them. Before changing a shared part’s `display`, look at each button with elements inside. Grep a new global class name in `welcome/`. A test that skips off the phone is tagged `@phone`. Pictures from a copied tree: compare it with the tree first.
- **A screen changed:** `bash scripts/rough-hands.sh <screen>…` tries double taps and held Enters (names in `tests/e2e/screens.ts`). It replaces no test, review or play.
- **The full check’s sweep** (#979): `SWEEP=1 npx playwright test sweep.spec --project=desktop --workers=1 --trace off`, then `SWEEP=report` with the same `SWEEP_SCREENS` and `SWEEP_SIZES`, no `--shard`. Delete `reports/sweep/` first.
- **A full vitest run** only to find a failure of GitHub’s that the test file alone doesn’t show: `flock /tmp/waymark-vitest.lock npx vitest run --maxWorkers=2`, in the background.
- **Never call a red result a flake.** Reproduce it, find the cause and fix that (`--trace on` for the failing test only). One that fails on a busy machine is also run alone, and both results go in the report; one that fails only under load still needs its cause found. Two were seen once without a cause, the last chest’s Collect in `hud.spec.ts` (#646) and the load budget’s `@timing` test: back again, each is a task of its own.
- **A bug fix starts with a test that fails without it.** Tests are deterministic and test behavior.
- **Database tests** start with `preparedDatabase()` (`supabase/tests/database.ts`), a copy of one prepared database; only `schema.test.ts` builds from nothing.
- **Not in CI:** the drawing of places and people ([art/README](../../art/README.md); tests check that none is older than its scripts), and `npm run coverage`, a report, not a gate.
