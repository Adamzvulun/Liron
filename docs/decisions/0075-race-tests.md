# 0075. Race tests on a real Postgres (pg)

**Status:** accepted, 2026-12-22 ([#1091](https://github.com/Adamzvulun/Liron/issues/1091))

## Context
Gold is guarded by row locks and once-only keys, but PGlite has one connection, so no test could make two calls overlap. Two earlier races were fixed by reading the code.

## Options
1. A real Postgres with two connections through `pg` (MIT, tests only).
2. Keep reading the code: free, and already missed the caps, the admin gift and four deadlocks.
3. A local Supabase stack: closer to production, but Docker and minutes a run for locks that plain Postgres shows.

## Decision
Option 1: `pg` and `@types/pg` 8.23.1, dev dependencies. The shim and migrations build a throwaway database, as for PGlite. Calls are ordered by locks, never by sleeps. The tests live apart, in `supabase/races/`. How to run them: [CI.md](../process/CI.md#races-two-calls-at-once-1091-adr-0075).

## Consequences
- `save_session` (and `save_session_on` and `save_state_on`, #1698), the contract board, the achievements screen and opening a chest lock the player’s wallet first, as `buy_item` did already. That order keeps the tested pairs from deadlocking.
- Only the listed pairs are tested; a new function that pays needs its own race test.
- Not Supabase itself: PostgREST and the pooler are not in the loop.
