# Opening Waymark, round 2 (#1599)

Five samples for Adam to choose from. None is approved. Round 1 (the folder above) was refused.

| Sample | What it combines | First paint | Square ready | Adds (phone) | Way out |
|---|---|---|---|---|---|
| today | plain wood | 0.98 s, white before | 2.48 s | | 0.4 s fade |
| `gates` | the painted gate + the soft square behind it | 0.66 s, wall about 1.0 s | 2.42 s | 7.7 kB | 0.4 s |
| `drawing` | gold outline + the painting | 0.57 s | 2.47 s | 9.9 kB | 0.4 s |
| `night` | dark square + lights + daylight | 0.58 s | 2.39 s | 11.3 kB | 0.4 s |
| `signs` | soft painting + the real bars, places and signs | 0.70 s | 2.51 s | 11.0 kB | 0.3 s |
| `compass` | the square's compass + the name | 0.56 s | 2.45 s | 2.5 kB | 0.4 s |

Medians of four visits in turns (`film.ts`: Pixel 7, CPU 4x, 1.6 Mbps, 150 ms). The rounds differ by up to
0.15 s, so all five are level with today. Weights are brotli: markup + styles + the phone's pictures. A wide
window's gate is 11.8 kB instead of 5.3.

## Building the one he picks

- **Markup:** `<sample>.html` goes in `index.html` right after `#root`. It must not be inside `#root`: React clears that.
- **Styles:** `common.css` + `<sample>.css` as one file, first in the head. The app's own stylesheet moves below the
  markup, or the opening waits for it. No inline styles: the CSP refuses them.
- **Pictures:** `drawn/`, preloaded with the `media` in `../serve.ts` (`ROUND2`). `drawing`, `night` and `compass` have none.
- **`first.js`:** sets `data-opening="square"` on `<html>` when a signed-in player opens `/`, and makes the button
  reload. Both are in `../serve.ts` (`SQUARE_OPENS`). A button, not a link: a link would drop an invite link's `#code`.
- **Leaving:** CSS only. `--go` turns to `running` when `.place-picture--in` is there, or at once when any other page
  is. It never waits for its own animation to end. The app there without its picture: 1.5 s, then a 0.3 s fade.
  The picture's own 0.4 s fade is off (`common.css`), as the opening is the fade.
- **After 10 seconds:** "This is taking longer than it should." and **Try again**, 44 px high, from CSS alone, so it
  works when no script arrives.
- **Reduced motion:** every part stands still and leaves at once. The 10-second words still come.
- **Geometry:** `common.css` repeats `stepBack` and `wideFit` from `core/city/layout.ts`. A test should compare the two.
- **Screen readers:** the picture is `aria-hidden`; the words are plain text.
- **Letters:** system letters only. One Arabic word on the Caravanserai's sign held the square up 0.25 s, so it comes with the app.
- **Nothing in a drawing moves by itself in `signs`:** an animated SVG part is painted again each frame.

Other pages: `gates` shows the gate, and sign-in's own painted gate takes over. `signs` shows the soft square
without bars and signs. The other three are the same everywhere.

## The files

`draw.py` traces the app's paintings into the markup and `drawn/` (Python with opencv, scikit-image, fonttools, brotli,
pillow). `shoot.ts` takes the stills, `show.ts` makes the page and the sheet, `../film.ts` measures.
