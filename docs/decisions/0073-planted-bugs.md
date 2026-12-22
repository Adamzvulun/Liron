# 0073. Planted bugs check the rules’ tests (StrykerJS)

**Status:** accepted, 2026-12-22 ([#1089](https://github.com/Adamzvulun/Liron/issues/1089))

## Context
AI agents write both the code and its tests, and a test can pass while checking nothing. Adam asked for proof that the tests catch real faults. The research is in the factory plan (epic [#1081](https://github.com/Adamzvulun/Liron/issues/1081)).

## Options
1. StrykerJS with its vitest runner: free, Apache-2.0, plants bugs and requires a test to fail.
2. A coverage gate: says a line ran, not that anything checked it ([ADR 0030](0030-coverage-reports.md)).
3. Planting bugs by hand only: already the rule for guards, but nobody repeats it.

When to run it: only the files a PR changes, with a weekly run of all (the issue’s first plan), or every file on every PR.

## Decision
Option 1, as a dev dependency at 10.1.1 (the newest release at least two weeks old with the Vitest 5 fix), on the pure rules for rewards and reviews, with a floor per file. CI runs every listed file from scratch on every pull request. No dashboard. How to run and read it: [CI.md](../process/CI.md#planted-bugs-the-tests-must-catch-1089-adr-0073).

## Consequences
- The runner is developed against Vitest 4.1. On 5.1.0 it was shown honest by hand (2026-12-22), except with its `testFiles` option, which falsely passes bugs in constants; we limit the tests with a Vitest config instead.
- **Trap:** Stryker’s `testFiles` option (10.1.1) switches a bug in a constant on only after its file has loaded, so it always “survives”. Every run plants `GOLD_PER_XP = 1 * 5` and fails unless a test catches it (`scripts/planted-bugs.sh`).
- Measured on 2026-12-22 (PR #1096’s first run, arm64): all 583 bugs in 56 seconds, the whole job 1 min 54 s with a cold cache. That is cheap enough to skip picking changed files, which is better than a weekly run of all and also covers a change in `content/`.
- Screens, `api/` and SQL are not covered.

## First scores (2026-12-22)
From the reports of full runs on the reviewed code. “Before” is the first run whose results could be trusted (after the `testFiles` trap, before the new tests).

| File | Before | Planted | Caught | Missed | Score | Floor |
|---|---|---|---|---|---|---|
| `progress/economy.ts` | 82.29 | 96 | 82 | 14 | 85.42 | 85 |
| `progress/combo.ts` | 92.86 | 28 | 28 | 0 | 100.00 | 100 |
| `srs/grades.ts` | 77.42 | 31 | 26 | 5 | 83.87 | 83 |
| `srs/scheduler.ts` | 80.00 | 15 | 12 | 3 | 80.00 | 80 |
| `player/chests.ts` | 72.97 | 111 | 93 | 18 | 83.78 | 83 |
| `player/quests.ts` | 89.36 | 94 | 88 | 6 | 93.62 | 93 |
| `player/market.ts` | 85.19 | 82 | 72 | 9 | 88.89 | 88 |
| `player/ledger.ts` | 88.10 | 126 | 118 | 8 | 93.65 | 93 |
| **All** | | **583** | **519** | **63** | | |

Caught includes 5 that timed out. The one bug in neither column ended in an error: it empties a `Map` entry in `market.ts`, which crashes the file as it loads. The script allows that one and no other, and no ignored bug.

## What still survives
The 63 missed, from the same report:

| Kind | Count | Where |
|---|---|---|
| No difference a player could see (a fallback never reached, a loop the formula never needs, content that equals its default, inputs that can’t happen) | 43 | economy 14, chests 12, market 6, grades 5, ledger 4, scheduler 2 |
| Words a player reads, untested | 9 | ledger labels 4, the dye’s note 3, daily goal and contracts lines 2 |
| List keys no player sees | 6 | chests |
| Colors | 2 | quests |
| Links (an emptied address would be a dead link) | 2 | quests |
| An error message only a developer sees | 1 | scheduler |
