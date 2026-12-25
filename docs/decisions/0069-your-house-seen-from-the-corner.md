# 0069 — Your House seen from the corner, with a figure that walks

- **Status:** Accepted (2026-12-22). Adam: "Yes to all, continue building". Built in `src/core/home/corner/`: the only view of a house, yours or a friend’s (#1029). The old view’s files are deleted (#1366).
- **Date:** 2026-12-21
- **Look:** [home-v1](../design/home-v1/README.md), pictures and two clips.
- **Replaces:** the *Perspective* choice and the room's size in [0055](0055-a-walkable-home-drawn-in-the-page.md). Keeps its *Drawing* and *Storing* choices.

## Context
Adam, 2026-12-21: the home "looks flat", "needs to be bigger", and its movement is "the most basic movement ever, like paper sliding on paper. Too 2D."

He is right about the cause. One still picture, always facing front, slides one square every 250 ms at a constant speed. It is 52% of the room's height, so there is little room to walk in. The floor is seen almost edge-on, five rows deep.

ADR 0055 turned down a view from the corner because it would be a second art style beside the city. That cost is still real: the square is painted from eye level. It now weighs less than a room that reads as flat.

## Options considered
**The view**
1. **Keep today's view, make it bigger, add a real walk.** Cheapest; no furniture redrawn. The floor stays a thin strip, so it still looks like a stage set.
2. **From the corner and above, two walls** (recommended). You see the floor, the tops and two sides of everything, and the figure goes behind and in front of things. All furniture is redrawn once.

**What draws it.** Sizes measured 2026-12-21, gzipped.

| | Download | Depth | Cost |
|---|---|---|---|
| **a. Painted SVG, as now** (recommended) | 0 kB of library; the mockup's own code is 9 kB | From the drawing and the order of the pieces | Two new views of the figure |
| b. PixiJS 8.24.0 | 175.9 kB | None by itself; it draws the same flat pictures, faster | As a, plus keyboard and screen reader access built again |
| c. Three.js 0.188.0 | 136.6 kB | Real | Every piece of furniture and 49 things to wear modeled in 3D, in a look unlike the rest of the city, plus access built again |

**Phone memory** (393 × 852 at 3×, the most the page's layers could take if fully painted): today's room 61 MB, the mockup 24 MB. If the moving room is made its own browser layer, the same measure rises to 97–171 MB, so it must not be. Three.js needs about 46 MB for its canvas alone (worked out at 2×, not measured).

**Speed:** the mockup held 60 frames a second in Chromium slowed down four times. That is this container, not an iPhone.

## Decision
View 2, drawn with a.

- **The room:** 18 × 13 squares instead of 12 × 5, and the roof the same (#1294, Adam, 2026-12-24; [the samples](../design/redrawn-v0/1294-larger-house.md)). It fills the screen, and the view follows the figure, a step back: 1,000 to 1,250 of the stage’s height, twice the screen’s in px, so a phone on its side keeps the nearer view. Not on an upright phone or tablet: see the amendment of 2026-12-25.
- **The figure:** about a sixth of a tall screen’s height, a fifth on a phone on its side. Two painted views, front and back at three-quarters, each mirrored, give the four directions the path finder already uses. Legs, arms, body and head move apart.
- **The walk:** distance drives the steps, so a planted foot stays put (measured drift: 0.1 px while the body moves 48). It speeds up and slows down at the ends, and turns at corners.
- **Order of drawing:** by which piece is behind which, not by row alone.
- **No blend modes and no filters** (ADR 0025). The mockup uses one for the lamp's glow; the build uses a plain gradient.

## Consequences
- **Saved rooms** stay valid. Every old square exists in the new room at the same number, so furniture keeps its place and the new space opens in front. One migration widens the limits in `save_home`.
- **Friends' visits:** the live link sends where a seated friend sits as a point on the picture, which means something else in the new view. It must send the square instead, and ignore an older tab's points.
- **Decorate** keeps its rules. The squares become diamonds, still real buttons of at least 24 px.
- **Reduced motion:** no walk; the figure appears at the square, as today.
- **The roof** follows in its own step (#1027, in two parts: the roof to be in, then Decorate on it), on the house’s grid since #1294. Until then the two look different, so they should be released together.
- **Every wearable needs a back view and a three-quarter front**, 49 in all. It is the largest part of the work and can be split by kind.
- The wardrobe's mirror and friends' cards keep today's front view.
- Taking it back before release is reverting its PRs. After release, a room using the new squares would not fit the old one, so the wider limits must stay.

## Amendment (2026-12-24, #1029)
The corner view is the only view, at home and on a visit, and an old `?view=corner` link opens the same. The live link no longer sends a seated friend’s point on a picture: it sends the seat’s square and the way faced (`q`, `f`), and a point from an older tab (`s`) is not gone by. A tab from before stands the friend on their square. A sitter’s own square (`c`) is no longer held to the old 12 × 5 floor, so a tab from before that only knows that floor doesn’t show a friend past it until it is reloaded.

## Amendment (2026-12-25, #1473)
On an upright phone or tablet (portrait, with a coarse pointer) the view is farther, one distance for the house and the roof: 1,100 of the stage’s width across 390 px, farther only where the room’s height wouldn’t fit between the buttons, and never wider than the room. This replaces the cap of #1294 there, so a square is smaller than a finger, and a tap forgives: what is within 22 px is meant where the square under it can’t be walked to, and a small piece wins within 12 px. One finger slides the room until the next walk, held at its edges, the view then comes back no faster than a walk moves it (at once with reduced motion), and a second tap within 350 ms and 12 px of the first does nothing; two fingers zoom the page, as anywhere; who can’t slide walks there with the arrow keys or a tap on the farthest square in sight. The roof has a second, taller picture that only those screens load. Computers and a phone on its side are as before.
