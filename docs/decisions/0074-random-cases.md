# 0074: Random-case tests for gold, streaks and reviews

- **Status:** accepted
- **Date:** 2026-12-22 (Adam: tests that can’t be written just to agree with the code; #1090)

## Context

Hand-picked examples miss what nobody thought of ([research](../research/tests-that-prove-2026-12-22.md), step 4). The rules for rewards and reviews exist twice, in the database and in the browser’s store (`memoryStore`) that other tests rely on, and nothing compared the two over many days.

PGlite takes its time from JavaScript’s `Date`, so with `Date` mocked the real SQL lives through many days with nothing replaced.

## Options

1. **fast-check** 4.11.0 (MIT), a development dependency: generates cases from a seed and shrinks a failure to a short one.
2. **Our own random loops:** no new dependency, but no shrinking, so a failure is a 40-step story to read by hand.

## Decision

Option 1, in `*.random.test.ts` files that run in `npm test` with a fixed seed, and weekly with a new seed and 20 times the cases ([CI](../process/CI.md#random-cases-1090-adr-0074)). One property for each rule area rather than many narrow ones. The rules are stated from [economy.md](../game/economy.md), not copied from the code. A generator is never narrowed to make a failure go away: a disagreement is fixed.

## Consequences

- The first runs found `memoryStore` accepting what the database refuses (impossible amounts, a review dated more than a day ahead, a daily goal outside 5 to 240), counting past the daily caps and keeping an empty saved state. All fixed.
- They also found two bugs in the scheduler, both fixed: a device clock set back to an earlier day restarted a card and lost its history, and some unreadable stored cards failed every later save instead of starting over.
- The database tests commit instead of rolling back, so each case signs up a new player.
- Measured on 2026-12-22 (4 cores): the four files alone take about 10 s; with `RANDOM_RUNS=20`, 80 s.
- The weekly run can fail on a pull request’s merged code long after it merged. That is the point; its summary says how to run the same cases.
