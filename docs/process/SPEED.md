# The speed budget (#137, #315)

What a player feels when the site loads, each with a ceiling that [CI](CI.md) enforces. The measurements behind it: [CI as it was on 2026-12-28](../archive/CI-2026-12-28.md#the-speed-budget-137-315-set-2026-11-16).

On the production build, in a phone-sized window, the CPU slowed 4×. The script’s limit is checked in `check` (`scripts/first-load.ts`), the rest in `tests/e2e/load-budget.spec.ts`, frames on the square in `city-speed.spec.ts`.

| What | Measured | Ceiling |
|---|---|---|
| Script the first load downloads (gzipped) | 174.4 kB | 184 kB |
| All the first visit to the signed-in square downloads, desktop | 828.7 kB | 870 kB |
| The same on a phone | 765.7 kB | 885 kB |
| The square is drawn and a place can be clicked, first visit | about 1.0 s | 3× the yardstick |
| The same on a later visit | about 0.7–0.8 s | 3× the yardstick |
| Back to the square from a hall | about 0.6 s | 2.6× the yardstick |

- **The yardstick** is a fixed piece of work timed on the same page (about 350 ms), because a shared runner can be slow. Best of four rounds, on one worker.
- **Never raise a ceiling to get green** without writing the reason here.
- **The first load is over:** `npx vite build && node scripts/first-load.ts` lists it (build with the `VITE_` values in `playwright.config.ts`). Often it is a library that came along: no static import of `zod/mini` on the way from `main.tsx`, and never the full `zod` in `src/`.
- **A time is over:** the log line `load budget: …` has every round. One number rose and the yardstick didn’t: find what the piece added.
- **Most specs don’t paint the opening drawing** (#1619): `tests/e2e/painted.ts` names those that do.
