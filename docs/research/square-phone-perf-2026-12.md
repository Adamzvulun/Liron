# The square on a throttled phone: measured, 2026-12-10 (#786, part of #137)

## Method

Playwright chromium, Pixel 7 descriptor (the `phone` project), CDP `Emulation.setCPUThrottlingRate`
rate 4, the production build behind `vite preview`, fake Supabase `signedIn` (as `city-speed.spec.ts`).
One cold load of `/`, then 5 s idle. Recorded with a `longtask` observer, a Chrome trace
(`devtools.timeline`, `v8.execute`) and the CDP sampling profiler (a non-minified build, for names).
A second profile ran `paintCity()` alone in Node. The first probes were throwaway; since #806 `scripts/perf-square.ts` was kept, and it was removed in #1818 (`git show 9a722252:scripts/perf-square.ts > scripts/perf-square.ts` brings it back; build with the e2e Supabase variables, then `node --experimental-strip-types scripts/perf-square.ts 4`; the header has the full command). It takes the numbers below in one trace (`devtools.timeline` with stacks) and a `longtask` observer, so its times run well above the first measurements: its first draw is about 1.45 s against 750-1030 ms in the table below, because it records a trace with stacks. Compare probe numbers with probe numbers only; the first table is not their baseline.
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

## Not found out (before #806)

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

## Breakdown and the road tried later (#806, 2026-12-12)

Four cold runs of the committed probe, 4× slowed, no code changed:

| What | Result |
| --- | --- |
| Long tasks | 5-6: about 560-620, 285-295, 137-146, then two of 50-70 ms (and one early 65-87 ms) |
| First draw (probe) | about 1.46 s (mean of four runs) |
| Longest task (`main` running) | 558-617 ms; `city:paint` inside it 223-253 ms |
| That task's own time, by event | `FunctionCall` (script: the render, `paintCity`, setup) 370-400 ms, layout 40-55, style recalc 42-50, scavenger GC 20-56, HTML parse about 25, microtasks 15-25 |
| Next task | 285-300 ms: about 235 ms with no trace event under it (the browser's own work between the draw and the pictures, not named by the trace), style recalc 48-87, layout 15-20 |
| Layout inside the longest task | 33-50 ms, forced by script: `useStage` reads `clientWidth` and `clientHeight` (`panning`) in a layout effect, right after React inserted the square |

So the 300-440 ms beyond `paintCity` is mostly script (about 150 ms more than `paintCity`: React's first render and the module setup) plus about 100 ms of layout, style and GC. The 220-270 ms "layout" task is not a forced reflow and is not mostly layout: layout is 15-20 ms of it and style 50-90; the rest the trace doesn't name. The one forced layout is the stage's size read, which is needed to size the stage and runs once; it costs 33-50 ms slowed, and moving it (a CSS-only fit) is a bigger change than this task.

**The road after the first draw, tried and reverted.** The compass (`useCompass`) is the only caller of the Arabic road (`subject.road` in `compass.ts`, loaded by `import('./road.ts')` in `subjects/arabic/index.ts`), and it already starts after the state loads, in parallel with the draw. Delaying it by 600 ms with a `setTimeout` gave the same picture: first draw unchanged 1459 ms, road delayed 600 ms 1464 ms (mean of four probe runs each, same session), with the same 5-6 long tasks of the same sizes (the longest 558-617 ms without the change). The 55-65 ms tasks are not the road chunks alone; they just move. No gain, so the code was reverted and the compass is unchanged (its e2e wasn't needed).
