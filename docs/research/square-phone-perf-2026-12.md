# The square on a throttled phone: measured, 2026-12-10 (#786, part of #137)

## Method

Playwright chromium, Pixel 7 descriptor (the `phone` project), CDP `Emulation.setCPUThrottlingRate`
rate 4, the production build behind `vite preview`, fake Supabase `signedIn` (as `city-speed.spec.ts`).
One cold load of `/`, then 5 s idle. Recorded with a `longtask` observer, a Chrome trace
(`devtools.timeline`, `v8.execute`) and the CDP sampling profiler (a non-minified build, for names).
A second profile ran `paintCity()` alone in Node. The probe scripts were throwaway and are not kept, so this can't be re-run as is: #806 keeps one.
Three cold runs, read together: a run moves by about a sixth.

## Numbers (before; nothing was changed)

| What | 4× slowed |
| --- | --- |
| Square drawn (first `a.city__place`) | 750-1030 ms after navigation |
| First contentful paint | 1230-1660 ms |
| Long tasks over 50 ms, one load | 6: about 520-670, 220-270, 110-200, then three of 55-70 ms |
| Longest task: running `main`, which includes `paintCity` | 520-670 ms, of which `city:paint` is 230 ms |
| Next: the task after the first paint | 220-270 ms, of which layout and style are about 60 ms (the rest wasn't broken down) |
| Next: painting the pictures (`Paint`, `PaintImage`) | 110-200 ms |
| Arabic road chunks, run after the square is drawn | 55-65 ms each, two of them |
| Idle, 5 s after the load | no long task |

`paintCity()` costs 44 ms in Node unthrottled. Its time is spread out: garbage collection about a
third, then `smooth` (path strings), `segments` (the sprite split) and `soft`. No function holds
more than a quarter of it.

## Not found out

- What the other 300-440 ms of the longest task is (the render, parsing, setup): the profile wasn't broken down past `paintCity`.
- Whether the layout work is a forced reflow.

Both go to #806, with the probe kept and the Arabic road tried after the first draw.

## Decision

Nothing was changed, so there are only before numbers. The longest task is mostly the one-time work of building the square: the scene is
painted once per page (`scene()` in `square.ts`, already cached and already timed as `city:paint`),
the markup is turned into pictures once, and the browser draws them. After it the square is idle.
A fix would be one of:

- rewrite the painter to build less string (cuts about a quarter of 230 ms at best, so about 60 ms
  slowed, on a path that runs once);
- split the first render so the sky and ground show before the places (a change in what the player
  sees first, and in the budgets' meaning);
- load the Arabic road after the first draw (it is the 55-65 ms tasks, and needs a look at who reads
  it first).

None is a small safe change with a clear gain, and the existing budgets (CI.md) hold: drawn 3×
and clickable 3× the yardstick. No budget number changed. Adam's feel on his own phone stays the
final check; if the first second there feels slow, the order above is where to start.

The load-budget spec on the same day (best of four rounds, yardstick about 330 ms): drawn 1.3x, clickable 1.3x, back 1.6x, against ceilings of 3, 3 and 2.6. The frame budget passed (square idle compositor 492 ms/s against a reference of 152).
