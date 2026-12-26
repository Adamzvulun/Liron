# Opening Waymark, round 3 (#1599)

Adam liked `gates` and `drawing` of round 2 and wants both better before he chooses. Neither is approved yet.
Read [round 2's notes](../round2/README.md) first: this says only what differs. `sheet.jpg` has the old above the new.

| | First paint | Square ready | A repeat visit: paint, square | Adds (phone) |
|---|---|---|---|---|
| today | 0.94 s, white before | 2.15 s | 0.29, 0.43 s | |
| `gates3` | 0.62 s, whole | 2.20 s | 0.26, 0.43 s | 13.2 kB (was 7.7) |
| `drawing3` | 0.63 s | 2.17 s | 0.27, 0.45 s | 10.4 kB (was 10.0) |

Medians of five visits in turns (`../film.ts`, the same slow phone; `AGAIN=1` for the repeat visit). A round of one
sample differs by up to 0.17 s. In three such sets the gate's square came 0.02 to 0.06 s after today's, the drawing's
0.00 to 0.02 s. The repeat visits were timed before the drawing's last change, which touches only its first visit.
Brotli; a wide window's gate also fetches `gates-wide.svg`, 12.7 kB.

## Both

- **Styles:** round 2's `common.css` + `<sample>.css`.
- **`first.js`** also keeps the day of the last opening (`waymark:opened`) and sets `data-again` on `<html>` when that
  is today (`SQUARE_OPENS` in `../serve.ts`). First visit of the day: the way out is 0.4 s. After that, 0.2 s.
- **When the square is there,** whatever still moves stops, so nothing runs behind it.

## `gates3`

- The upright painting is **in the page**, so doors and wall are one picture. A wide window's comes as a file, preloaded
  with `(min-aspect-ratio: 1)`; its wall color stands there until then.
- Upright windows (`max-aspect-ratio: 999/1000`, the app's own) show the app's upright gate, 780 x 1688, the others the
  wide one, 1920 x 1080. The five numbers of each (`--left`, `--top`, `--leaf`, `--high`, size) hang the doors.
- **Behind the doors:** `square.avif`, 1.4 kB, lies exactly on the real square (stage x 640, y 280, 800 x 960).
- **The walk:** gate to 3.6x, doors to 86 degrees, and `.city__stage` from 0.95 to exactly 1 with the `scale` and
  `translate` properties, so its own `transform` stays free. Measure nothing on the stage in those 0.4 s.
- The sign is ours, not in the app's gate painting: sign-in's own gate has none, so there it fades out.

## `drawing3`

- The lines come from the 3D model the paintings are made of (`/art`), with what is hidden removed. A place that
  moves in the model needs `lines.py` run again.
- Order: compass and circles, paths, market and benches, greens and front roofs, house and tower, hall and Arena, the
  town. All drawn 1.45 s after the first paint.
- **While it waits:** four groups of windows glow in turn and a glint goes round the circle, 5 s each. Nothing flashes.
- **The way out:** a round hole in the wood, `--r` 0 to 124%, from the compass. A browser without `@property` shows
  the square at once, under the lines, which fade.

## The files

`gate.py` and `lines.py` draw, `page.py` puts the markup together, `show.ts` makes the page and the sheet. Stills:
`../round2/shoot.ts`.
