# 0072 — The database library in parts

- **Status:** Accepted (Adam, 2026-12-23), option 1. Built in two steps: #1062, then #1063.
- **Date:** 2026-12-22
- **Research:** [supabase-parts-2026-12-22.md](../research/supabase-parts-2026-12-22.md) (#992).

## Context
The startup script is 193.7 kB gzipped, with a limit of 197. `@supabase/supabase-js` puts all its parts in it, though the square needs only sign-in and data. The live connection and file storage are used in three files, all after the square is up.

## Options considered
1. **List the parts on their own** (recommended). `@supabase/auth-js` and `@supabase/postgrest-js` at startup; `@supabase/realtime-js` and `@supabase/storage-js` when first needed. Saves 27.1 kB. About 40 lines of our own join them.
2. **Keep the library and swap its parts in the build.** Saves 23.6 kB at most, and leaves stand-ins that imitate the library's insides.
3. **Leave it.** Nothing to maintain; every player downloads 27 kB they may never use.

## Decision
Option 1. The four packages are the ones `supabase-js` already installs, from the same maker and at the same version (2.119.0, MIT). Nothing new is downloaded, no data goes anywhere new and nothing costs money. `supabase-js` moves to the development dependencies, for three scripts and tests that never reach a player, and a lint rule keeps it out of `src/`.

## Consequences
- 14% less script before the square.
- The four packages move together at one version. An update means reading the changes to `SupabaseClient.ts` too, since our own file does its job.
- To undo: make `@supabase/supabase-js` a normal dependency again and wrap `createClient` in `src/core/auth/supabase.ts`, and remove the lint rule in `eslint.config.js`. No other file in `src/` changes, and no stored session is touched.
