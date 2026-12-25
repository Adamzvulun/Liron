# The halls and the square, with room to breathe: the proposal (2026-12-21)

**Status:** accepted by Adam on 2026-12-22. Both halls are built (#1005, #1008). Decision: [ADR 0070](../../decisions/0070-two-rooms-in-each-hall.md). The screens as they are now: [places-v0](../places-v0/README.md). Drawn as throwaway code outside the app, with the app's own painters and fonts; the final art will be finer.

Adam: "space out the caravanserai, the signal tower, and the lobby in general. Everything looks too cramped and messy. Split it as needed." **"The lobby in general" is read as the square**, the first screen after signing in.

## The halls: two rooms each
Top row: the Caravanserai's courtyard (letters) and common room (words and talk). Bottom row: the Signal Tower's ground floor (letters) and lamp room (words and signals).

![The four rooms on a wide screen](halls-wide.jpg)
![The four rooms on a phone](halls-phone.jpg)

| | Now | Proposed |
|---|---|---|
| Things to choose from on one screen | 7 in the Caravanserai, 5 in the Tower, plus a story card and a rank banner | 4 at most |
| Smallest sign text on desktop | 7.3 px and 8.5 px | 14 px |
| Phone, Caravanserai | 1,819 px tall: a painting to drag sideways, then nine boxes | One screen, no dragging |
| Phone, Tower | 1,738 px tall, the same way | One screen, no dragging |

- **The switch at the top** changes rooms. The dot marks the room your next step is in, and the hall opens on that room.
- **The bar at the bottom** says what to do next, and **Go** takes you there. The chapter's name opens the story.
- **The button at the top right** is your rank. It opens the next rank's conditions, the ratings and, in the Tower, the letter speed.

![The story and the rank, opened on a phone](panels-phone.jpg)

A short phone (360 × 640) gets the same rooms, a little smaller, with one line on each sign:

![The four rooms on a short phone](halls-short-phone.jpg)

## The square
![The square on a wide screen](square-wide.jpg)
![The square's three stops on a phone](square-phone.jpg)

- **Wide:** the Quests panel comes off the Caravanserai and the Market. Its next step is the bar at the bottom, and **Quests · 4** opens the rest.
- **Phone:** the square settled on three stops (house and tower; board and Caravanserai; Market); since #1472 the camera stands further back instead ([rule 7](../redrawn-v0/square-layout.md)). The next step moves down, near the thumb. The bottom row has pictures, and "Caravanserai" fits on one line.
- The daily goal shows once, in the top bar.

## What is not right yet in the mockups
The issues name each of these.
- **Not drawn:** a trial at the gate or on the stair, the Caravanserai's finale, friends on the square, and a world event's bunting.
- The common room's right arch has a visible seam and half a lantern.
- On a phone the courtyard's path ends in a hard corner beside the echo well, and one milestone hides behind a sign.
- The spark floats above the Radio Room's door.
- On a 360 × 640 phone the letters on the Tower's lamps fall to about 10 px. The build must keep 12.
- On a 360-wide phone the Tower's sign is cut at the middle stop, and two signs touch the bar at the side stops. On a Pixel 7 a sliver of that sign shows at the middle stop's left edge.
- The bottom row says "Board". The build keeps today's word, "Quests".
- "Opens after a trial" on the singer's corner stands in for the real chapter.
- Looked at only at 1280 × 720, 412 × 839 and 360 × 640.

## Running it
It builds only on code from before #1039, which deleted the old painter of people that `painters.ts` imports, #1055, which deleted the square’s painter, and #1043, which deleted the halls’ painters: check out commit `35b0cc57`, which has both.

From the repo's root, after `npm ci`:

```
node_modules/.bin/rolldown docs/design/places-v1/mockup/painters.ts --format iife --file docs/design/places-v1/mockup/painters.js
python3 -m http.server 4178
```

Open `http://localhost:4178/docs/design/places-v1/mockup/index.html?at=khan`. `at` is `khan`, `inn`, `tower`, `top` or `square`; `&open=story` or `&open=rank` opens a panel; on a phone-sized window `&cx=385` or `&cx=1580` shows the square's side stops. `painters.js` is generated: don't commit it.
