# The square's layout at every window size (#1011, #1012)

The look is [redrawn-v0](README.md), unchanged. This page says only where things go and how big they are. **Since #1472 the camera stands further back** and the picture reaches past the stage (`city/layout.ts`, `stepBack` and `wideFit`): upright 1400 across, computers and sideways phones 2400, with the words kept the size they were (`wordScale`). The anchors, friends’ spots and sizes are `layout.ts`’s; the table and numbers below are the 2026-12-23 ones. All positions are stage pixels (1920 × 1080) unless they say px, which is a pixel on the screen.

**Measured** on 2026-12-23 in the app itself, in Chromium, with this layout laid over it: 21 windows from 320 × 568 to 1920 × 1080, eight friends with names of 14 to 18 and of 40 letters, a world event, the longest line in the bar, a message from the keeper, a 40-letter player, 999,999 gold. **No sign, name, face, bar or plot overlaps another**, at any stop. What is left is under [Not at zero](#not-at-zero).

## Three modes, as today
| Mode | When | Signs | Friends | Top |
|---|---|---|---|---|
| **Upright** | `city--pan` | small set | eight, two rows of four | two rows |
| **Sideways** | `city--short` (500 px tall or less) | small set | four, `SHORT_FRIEND_SPOTS` | one row, 44 px |
| **Computer** | the rest | wide set | eight, `WIDE_FRIEND_SPOTS` | one row, 60 px |

## 1. Signs
**Size: one rule.** A sign is drawn in stage pixels at the approved size (name 27) and grows only when its name would be under 14 px on the screen:

`k = max(1, 14 / (27 × scale))`, and the sign has `transform: scale(k)` around its anchor.

On a computer k is always 1, so the signs simply belong to the picture. On phones it is 1 to 1.75. The full sign (post, badge, board, الخان) fits at every size, so there is **no smaller form**. The smallest is 48 px high and 55 px wide to tap.

**Parts, in stage pixels:** badge 54 across, line 4 `#3A2218`, cream ring 4, icon 27, 9 of it behind the board. Board: `border: 10px` with `board.svg` (`mockup/screens/`, 28-slice), padding 0 7, Rakkas 27/1, ink `#3A2218`. The Arabic line is 23.2, `#6B4A2E`. Post 10 wide, 32 high, `#7A4A28`. The next step's sign has `board-gold.svg` and all its words in `#3A2218`. Badge colors: tower `#1F7C86`, Caravanserai and Market `#B23A2E`, board `#6D4E90`, house `#D9902A`, Arena `#8A5A3A`.

**Place.** The anchor is the point that stays put when the sign grows. "Middle" is the sign's middle from the anchor and "foot" the post's foot from it; both grow with k.

| Sign | Anchor | Middle | Foot |
|---|---|---|---|
| Arena, all modes | 608, 405 | −63 | hangs: the badge's top is at the anchor |
| Signal Tower, computer and sideways | 808, 648 | 0 | 0 |
| Signal Tower, upright | 796, 648 | 0 | 0 |
| Caravanserai, all modes | 808, 650 | +182 | 0 |
| House, computer | 398, 924 | 0 | 0 |
| Notice Board, computer | 398, 1050 | 0 | 0 |
| Market, computer | 1502, 1038 | 0 | 0 |
| House, sideways | 478, 897 | −101 | 0 |
| House, upright | 478, 965 | −73 | 0 |
| Notice Board, small set | 558, 806 | 0 | 0 |
| Market, small set | 1490, 960 | +52 | +32 |

- The House's sign stands at 924, not 932: a sign is 124 high, and at 118 apart the Notice Board's badge covered the foot of the House's post.
- Where a name is 14 px on the screen, the Arabic line is 12 (#1013).
- The “New” mark is at least 12 px on the screen. On the House, Market and Arena signs it sits on the badge’s shoulder; on phones the House’s is on the left (#1013).
- The Tower and the Caravanserai grow from one point on a computer, and 12 apart upright, so they never touch.
- Upright, the Tower's and the House's signs stand close enough (558 across) that both are whole at the west stop on tall phones. On windows narrower in shape than 360 × 800 the House's may hide there: the dock names it. Sideways the House stays at −101: further right it meets the bar.
- In the small set the Notice Board's sign stands behind its board instead of beside it: beside it are the bar, the house's sign and the free plot.
- **Upright, a sign that isn't wholly in the view hides** (`visibility`, no fade: a fade is a layer). The dock still names the place, and the building stays tappable.

**The painted signs leave the picture.** Without that, a moved sign leaves its painted twin behind. Taking the `sign()` call out of `art/scene.py` and redrawing gives a clean square in a minute (199 and 277 kB; today 203 and 283).

## 2. Names under friends
- 18 stage pixels, at least **11 px** on the screen: `kn = max(1, 11 / (18 × scale))`, scaled from the tag's top middle. Today they are about 5 px on the smallest phones, held either way.
- At most 146 stage pixels wide on the screen's scale (`max-width: calc(146px / kn)`), then "…". The spots are 150 apart, so neighbors can't meet, whatever the name. The whole name stays in the link's label.
- Tag: `top: calc(100% - 17px)`, line height 1.2, no padding above or below, 8 / kn at the sides, paper `#F9E9C4`.
- **Upright spots change**, because today's `FRIEND_SPOTS` put two pairs 70 apart: 905, 1262, 755, 1412 at 770 (the sideways four, so they stay put when the phone turns), then 700, 1320, 890, 1130 at 1000.

## 3. The bar
Its design and place stay. Two widths change:
- sideways: `max(46vw, 17rem)`, and never past the window less 8 px a side (#1327). Only 568 px wide gains: the longest line is 66 px high instead of 83 and leaves the names free.
- computer, 501 to 600 px tall: `min(46vw, 100vh)`, for very wide, low windows.

## 4. The top
Dark boards as approved (`wood.svg`, `wood-mid.svg` for the gear): the plate, the purse, the gear.

| | Computer, 900 px wide or more | Upright, sideways, or under 900 px |
|---|---|---|
| Edge | 16 px, 14 px from the top | 8 px, 4 px from the top |
| Plate | 60 px high, at most 340 px wide | 44 px high, takes the room left |
| Purse | 48 px | 44 px; upright its own row of 44 px, full width |
| Gear | 48 px | 44 px |
| Text | 17 px, second line 15 px | 15 px, second line 13 px; purse upright 14 px |
| Numbers | in full, with units | no units; from 10,000 up "12K", "999K", "1.2M"; "Done" |

- **The plate gives way, nothing else does:** `flex: 0 1 auto; min-width: 0`, the name on one line with "…". The purse and the gear never shrink, so the gear is always whole (#1145).
- Second line: the XP bar and "Level 3". The exact XP and the exact amounts stay in the labels read out.
- **Upright, the picture runs behind the top** (the overlay has no box of its own, `display: contents`, and each part stands in the picture’s cell of the grid), as in the approved phone picture. The purse and the message then can't change the square's size (#1130). The bar still can: a three-line step makes the picture about 4% smaller than a two-line one, so draw the bar's real line before the square shows, or keep its room. It also makes the picture larger than today: by 15 to 20% on tall phones and tablets, by 29 to 45% on short ones (measured at nine upright windows, with a short line in the bar).

## How small a window counts
| Window | What holds |
|---|---|
| Upright from 320 px wide, sideways from 568 × 320, every computer | Nothing is cut or covered, except what the notes here name |
| Smaller, such as a phone at 200% zoom (195 × 332, 422 × 195) | Everything can be read and pressed. It may scroll, take another row, or lie over something else |

## 5. The keeper's message
One place: **over the roofs, right under the top.** It is absolute, so nothing moves.
- Computer: 82 px from the top, in the middle, at most 440 px wide. Upright: 98 px, full width less 16 (under 300 px wide, 142: the purse may take a second row). Sideways: 52 px, at the right edge, 30vw and at least 13rem; under 640 px wide two lines, so it stays above the signs.
- 15 px text, two lines (sideways three) and one 44 px button. If the text fits the button says **Close**. If not it says **More**, which opens it in full (`aria-expanded`, `max-height` to the bar, scrolls) and then says Close. A message can be 280 letters. For 400 ms after More, Close doesn’t close, so a double press can’t lose the message.
- Opened, the button never scrolls away (sticky, on the card’s own color). Sideways the opened card is broad, `min(440px, 100% - 16px)`, and may lie over signs and the bar. On a very low window it keeps at least 10rem. Under 320 px wide upright, opened or with Close at once, the words take the full width and the button a row of its own.

## 6. The dock
A 32 px badge over a 13 px name on one line, 62 px in all: **Tower, Khan, Quests, House, Market**, as approved. "Caravanserai" is 72 px wide at 13 px and a fifth of a 320 px screen is 64. The label read out holds both ("Khan, the Caravanserai"). While a chest waits, Quests wears a small gold round number on its picture’s right shoulder (the left one beside the New mark), and the label ends "1 chest waiting" (#1403).

## 7. Three stops, upright
Stops are the stage x in the middle of the view: **602** (house, Notice Board, Arena, tower), **970** (tower, Caravanserai, you and Nour) and **1600** (Market). CSS scroll snap, `proximity`, so dragging stays free. With reduced motion it jumps.

It opens at 970 for a step in either hall, so the player is always in the first view, as in the approved picture. No step opens 602: both halls’ steps open at 970. Coming back from a place opens 970 again.

#1012 has the Notice Board with the Caravanserai instead. Those two signs span 606 stage pixels, and the view is only 572 to 596 wide at 360 × 800, 390 × 844, 412 × 915 and 430 × 932. Where they do fit, Nour is cut off.

## 8. Nour's card
- **Computer and sideways:** one row (face, words, buttons), at most 640 px, in the message's place; sideways 4 px from the top, over the top bar, at most 760 px. `cardSide` can go. While she talks of the top bar on a sideways phone the card is at the foot, as today.
- **Upright:** in the bar's place, with the bar hidden, name and buttons on the first line and the words under them. While she talks of the bar itself the card stands on it.
- The message waits while she speaks.
- **The meeting (#963), the welcome’s first step:** a taller card with a 92 px portrait, the buttons under the words; on a computer 520 px wide, from 200 px left of the middle. On a sideways phone, and on a computer window where the tall card would lie on Nour’s ring or a sign (44em high or less, 50em when 9:5 or wider, or 52em when 979 px wide or less), a 72 px portrait with the buttons beside the words, 4 px from the top over the top bar, which steps aside for this step (hidden and out of the Tab order; from 1600 px wide it stands clear and stays). The words are the size of the next steps’, except 14 px on a phone held sideways (500 px high or less) and at 348 to 363 px wide and 640 to 719 px high, where the card would cover more. In a window under 310 px wide the portrait is 44 px. On an upright phone under 348 px wide or under 640 px high (both grow with the browser’s text size) it lies over the dock, and the dock’s links are out of the Tab order. For half a second after a press on one of the welcome’s cards, another press does nothing (a double press would land on what stood under the card); keys are not held.

## Not at zero
- **The soles of the player's boots** behind the bar: 2 px at 740 × 300, the belt at 227, the hem at 237, the feet at 248 and the bar's top at 246. Nothing is behind it at 667 × 320, 568 × 320, 844 × 340, 640 × 360 or 844 × 390. Nour is clear. To get there, windows up to 360 px high have a 52 px bar (4 px frame, no padding, 44 px buttons) 2 px off the foot.
- **The warning about unsaved work** (a press on Reload while the roads can't be read) takes the place of the line over it, beside the buttons where there is room, everywhere but an upright phone: at 1280 × 800 it covers no part of your figure (#1296), and no sign is under the bar at 740 × 300, 667 × 320 or 640 × 360. With both halls named the bar is 75 px high at 740 × 300 and 92 px at the other two, against 52 with a step. A notice to the whole page lies over the top bar there until it is closed, so the square keeps its height.
  - In sideways windows narrower than 465 px (measured at 440 × 320) the unsaved warning lies over a corner of the House's and the Market's boards, 7 × 17 and 8 × 24 px; the badge above each still opens it. The halls' boards are clear.
  - **With large text** (#1327) the warning's words scroll where they must, with a line at their foot while there is more (only in browsers that can tie an animation to scrolling); the keyboard reaches them, and Reload and Quests stay outside what scrolls. At 16 px text nothing scrolls and no bar changes size. Measured with both halls named:
  - **Computer windows 501 to 600 px tall:** the bar is at most 38% of the window's height and may be up to 53% of its width. At 200% no sign is under it at 501 × 501, 540 × 520, 640 × 520, 800 × 560, 800 × 600 and 1024 × 520.
  - **Sideways under 628 px wide at 200%:** the bar stays in the window and the words take at most 38% of its height, less 24 px. The halls' signs are clear at 501 × 360, 501 × 390, 501 × 500, 540 × 360, 540 × 412, 580 × 500, 500 × 390 and 568 × 320. Under the bar: House and Market at all of these and at 590 × 500, and the Notice Board at all but 590 × 500.
  - **Sideways 628 px wide or more at 200%**, the bar is 612 px wide. The Signal Tower's and the Caravanserai's boards are under it at 740 × 300 (also before #1327). The halls' signs are clear at 640 × 360, 667 × 320, 667 × 375, 720 × 480, 800 × 360, 800 × 450, 844 × 340, 844 × 390, 896 × 414, 915 × 412, 932 × 430, 960 × 500, 1024 × 500 and 1280 × 500. At all of these and at 740 × 300 the Notice Board, House or Market are under the bar.
  - **125% and 150%**, at 540 × 520, 800 × 560 and 540 × 412: the words show in full and the halls' signs are clear; House and Market are under the bar at 540 × 412.
- **Pennants behind friends' heads** on the right: the string to the Market hangs there. Friends are painted over it, so no face is covered.
- **Nour's tour, two moments of a first visit.** She speaks of none of the covered things then, and the next tap clears them.
  - "What to do next": upright, her card stands on the bar and covers the House's sign (first stop) or the Market's (last stop); at 320 × 568 also the Notice Board's, two names and 6 px of your face. Sideways it lies over the top bar.
  - "Up top": sideways, her card is at the foot and covers the House's and the Market's signs, and at most sizes part of two names and Nour's feet. At 320 × 568 it covers 14 px of the Market's sign.
- **360 × 400** and **320 × 256** (half a phone's screen, or large zoom): boards go and badges stay, and the Notice Board's moves 28 px down so that each badge has its 44 px. Today's top covers some badges upright, and a message covers them until it is closed. At 320 × 256 the picture's edge cuts 4 px off the House's badge, and the name plate is squeezed behind the purse.
- At the edges of an upright view a friend or a name can be cut by the screen, as in the approved picture. A drag shows them.

## For the builder
**#1011, the signs**
| File | Change |
|---|---|
| `art/scene.py`, `art/README.md` | no `sign()`, no `SIGNS`, no `sign` in `places.json`; redraw. The hash covers every script, so every place is redrawn |
| `city/layout.ts` | the anchors above in two sets, `signScale(scale)`, `nameScale(scale)`, the new upright `FRIEND_SPOTS` |
| `city/City.tsx` | `--k` and `--kn` on the stage; the sign inside the place's own link; `boxOf` from the outline only; an `IntersectionObserver` hides cut signs upright; the gold sign from `compass[0]`'s building, passed by `App.tsx` |
| `city/city.css` | `.city__plaque` becomes the sign; `.city__friend-name` |
| `ui/next-bar.css` | the two widths |
| `guide/introductions.ts` | `cardSide` reads `sign`: drop it with rule 8, or give it the new anchors |
| `App.css` | upright, the picture behind the top (rule 4, last point): the signs are measured with it, so it belongs in this piece |

**#1012, the rest**
| File | Change |
|---|---|
| `city/useStage.ts` | three snap points, the first stop, the same stop after a turn |
| `city/City.tsx`, `city.css` | the dock; `DOCK_BREAKS` and `DOCK_LABELS` go |
| `player/Hud.tsx`, `player.css`, `App.css` | the top; the banner goes |
| `city/Announcement.tsx`, `App.css` | the message |
| `guide/guide.css`, `SpeechCard.tsx` | Nour's card |

**Not checked:** a real phone or Safari, larger text settings, keyboard focus, forced colors, reduced motion, turning the phone, and the square while loading or after a failure.

Tests worth having: `layout.test.ts` with the table's numbers at every window above, and one Playwright test that lists overlaps as this check did. **Look at the "New" mark on a sign:** it wasn't in this check. Put it beside the badge, over the board, not past the board's end, where the next sign may stand.

## Pictures
The dock's House badge is brown in these; build it `#D9902A` like the sign. At true size, with short names: [320 and 360](build/1011-upright-small.jpg), [390 and 412](build/1011-upright-large.jpg), [sideways, small](build/1011-sideways-short.jpg), [sideways, larger](build/1011-sideways-long.jpg), [tablet and square](build/1011-tablet.jpg), [1024](build/1011-small-computer.jpg), [1280 × 500 and 1366](build/1011-computer.jpg), [1280 × 800](build/1011-computer-1280.jpg), [1920](build/1011-computer-1920.jpg). With everything at its longest: [upright](build/1011-upright-full.jpg), [sideways](build/1011-sideways-full.jpg). [Beside the approved picture](build/1011-beside-approved.jpg).
- `build/1011-signs.jpg`: as built, in the app: 1280 × 800, 412 × 839 and 740 × 300.
- `build/1011-built-event-412.jpg`, `build/1011-built-event-1280.jpg`: as built, five friends and a world event: no string crosses a sign.
- `build/1011-built-740x300.jpg`: as built on the lowest sideways phone: 2 px of your soles are behind the bar.
