# Your House, reworked: the proposal (2026-12-21)

**Status:** accepted by Adam on 2026-12-22 and built (#989): it is the only view of a house (#1029). Decision: [ADR 0069](../../decisions/0069-your-house-seen-from-the-corner.md). Drawn as throwaway code outside the app, with the site's fonts; the final art will be finer.

## The room
![The room on a wide screen, seen from the corner](wide.jpg)
![Four moments on a phone, the view following the figure](phone.jpg)

## The walk
Clips: [wide](walk-wide.mp4), [phone](walk-phone.mp4). Eight moments of about half a second:

![Eight frames of the new walk](walk-frames.jpg)

The old view, for comparison: the same still picture in every frame.

![Six frames of today's walk](walk-today.jpg)

## The 3D version, tried for a fair comparison
![A rough Three.js room](three-d.jpg)

Simple shapes and quick lighting, so it looks rougher than a finished one would. It shows the direction: real depth, and a look that no longer matches the painted city.

## What is not right yet in the mockup
- The door sits at rows 2–3. In the build it belongs at row 4, where saved rooms have it.
- On a wide screen the bottom buttons cover a corner of the room.
- The gold button always says "Cupboard"; it should name what the figure stands beside.
- The figure wears one outfit. Sitting and turning are not drawn.

## Running it
In `mockup/`, make a `fonts.css` with `@font-face` rules named `Cz` (Cinzel) and `Al` (Alegreya Sans) from `@fontsource` (Cinzel is no longer a dependency: fetch it with `npm pack @fontsource/cinzel@5.3.0`), then `python3 -m http.server 4199` and open `/index.html?live`. `walk.cjs` takes the frames. `three.html` needs a bundled `three.js` beside it.
