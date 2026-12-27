# The square's layout at every window size (#1011, #1012)

The look is [redrawn-v0](README.md), unchanged. This page says only where things go and how big they are. **Since #1472 the camera stands further back** (rule 7). On computers and sideways phones the anchors, friends’ spots and sign sizes are now `city/layout.ts`’s; the numbers for them below are the 2026-12-23 ones. All positions are stage pixels (1920 × 1080) unless they say px, which is a pixel on the screen.

**Measured** on 2026-12-23 in the app itself, in Chromium, with this layout laid over it: 21 windows from 320 × 568 to 1920 × 1080, eight friends with names of 14 to 18 and of 40 letters, a world event, the longest line in the bar, a message from the keeper, a 40-letter player, 999,999 gold. **No sign, name, face, bar or plot overlaps another.** Upright was redrawn on 2026-12-25 (#1472, rules 1, 2 and 7). What is left is under [Not at zero](#not-at-zero).

## Three modes, as today
| Mode | When | Signs | Friends | Top |
|---|---|---|---|---|
| **Upright** | `city--pan` | upright set | eight, `FRIEND_SPOTS` | two rows |
| **Sideways** | `city--short` (500 px tall or less) | small set | four, `SHORT_FRIEND_SPOTS`, two each side of you (#1478); 500 px tall or less and at least 7:2, `STRIP_FRIEND_SPOTS`, where the Signal Tower’s sign comes down | one row, 44 px |
| **Computer** | the rest | wide set | eight, `WIDE_FRIEND_SPOTS`; a small window (stage scale under 0.372: under 893 px wide and 670 px tall) seats four, `SMALL_FRIEND_SPOTS`, `city--small` (under 31em of browser text tall, so at 200%, the back row of `WIDE_FRIEND_SPOTS`, clear of the taller bar: the names stand as before #1478, so “passes under your feet” and “24 × 24 px” don’t hold there) | one row, 60 px |

## 1. Signs
**Size:** a sign is drawn in stage pixels at the approved size (name 27) and grows to keep its name at 14 px, or, on a computer and a sideways phone, at the size it had before the camera stood back: `signScale` and `wordScale` in `city/layout.ts`. Past `TINY` (upright) or `TINY_WIDE` a sign is its badge alone.

**Parts, in stage pixels:** badge 54 across, line 4 `#3A2218`, cream ring 4, icon 27, 9 of it behind the board. Board: `border: 10px` with `board.svg` (`mockup/screens/`, 28-slice), padding 0 7, Rakkas 27/1, ink `#3A2218`. The Arabic line is 23.2, `#6B4A2E`. Post 10 wide, 32 high, `#7A4A28`. The next step's sign has `board-gold.svg` and all its words in `#3A2218`. Badge colors: tower `#1F7C86`, Caravanserai and Market `#B23A2E`, board `#6D4E90`, house `#D9902A`, Arena `#8A5A3A`.

**Place.** The anchor is the point that stays put when the sign grows. The anchors are `SIGN_SPOTS` and `UPRIGHT_SIGN_SPOTS` in `city/layout.ts`; upright each sign stands by its own middle, by its building. A sign hangs (the Arena) or stands on its post’s foot.

- Where a name is 14 px on the screen, the Arabic line is 12 (#1013).
- The “New” mark is at least 12 px on the screen. On the House, Market and Arena signs it sits on the badge’s shoulder; on phones the House’s is on the left (#1013).
- **Upright, a sign that isn't wholly in the view hides** (`visibility`, no fade: a fade is a layer). The dock still names the place, and the building stays tappable.

**The painted signs leave the picture.** Without that, a moved sign leaves its painted twin behind. Taking the `sign()` call out of `art/scene.py` and redrawing gives a clean square in a minute (199 and 277 kB; today 203 and 283).

## 2. Names under friends
- 18 stage pixels, at least **12 px** on the screen (#1472): `kn = max(1, 12 / (18 × scale))`, scaled from the tag's top middle. Today they are about 5 px on the smallest phones, held either way.
- At most 170 stage pixels wide (`max-width: calc(170px / kn)`), 208 sideways, 248 in a small computer window, 230 upright, then "…". From 568 px wide up, names can’t meet one another, whatever they are. Sideways and in a small window the first friend’s name passes under your feet, each name stays off the middle of every friend’s figure, and each friend keeps at least 24 × 24 px to tap; sideways the paper has 3 stage px at the sides, not 8 (#1478). The whole name stays in the link's label.
- Tag: `top: calc(100% - 17px)`, line height 1.2, no padding above or below, 8 / kn at the sides, paper `#F9E9C4`.
- **Upright spots** (#1472) are two beside you on the circle (870 and 1340, at 850), three on its front rim (at 1060) and three below (at 1270), each row at 1160, 920 and 1400.

## 3. The bar
Its design and place stay. Three widths change:
- sideways: `max(46vw, 17rem)`, and never past the window less 8 px a side (#1327). Only 568 px wide gains: the longest line is 66 px high instead of 83 and leaves the names free.
- computer, 501 to 600 px tall: `min(46vw, 100vh)`, for very wide, low windows.
- narrow computer windows (600 px wide or less and 600 tall or less, or 720 and 540): 19rem, never past the window less 8 px a side. At 46vw a long line made the bar climb over the friends’ names (#1478). With large browser text (the window under 31em tall, so at 200% always) it stays at 46vw, where the Market’s sign is clear.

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

## 7. The camera, upright
The view shows **1400** stage pixels across (`UPRIGHT_SHOWN`), over a taller picture of the same scene (`square.tall` in `places.json`, its `box` in stage pixels). Its edges never show: a view too tall or wide for it draws it a little larger. It opens with stage x **1085** in the middle (`START_X`), so every sign and the Market's stall are whole on a phone, and pans sideways freely to the rest, with no stops. The compass comes 0.62 down the view; with large text it moves to keep the signs under the top and the friends above the foot. Large text never moves the camera closer; where the signs then don't fit between the top boards and the bar, the view also slides down and up (a finger drags it, a focused sign comes into it). At the app's own text size it pans only sideways. Coming back from a place opens 1085 again; turning the phone keeps the middle. A computer and a phone held sideways show **2400** across (`WIDE_SHOWN`) over a wider picture (`square.box`) that fills the window, with no panning; their words stay the size they were before the camera stood back (`wordScale`).

## 8. Nour's card
- **Computer and sideways:** one row (face, words, buttons), at most 640 px, in the message's place; sideways 4 px from the top, over the top bar, at most 760 px. `cardSide` can go. While she talks of the top bar on a sideways phone the card is at the foot, as today.
- **Upright:** in the bar's place, with the bar hidden, name and buttons on the first line and the words under them. While she talks of the bar itself the card stands on it.
- The message waits while she speaks.
- **The meeting (#963), the welcome’s first step:** a taller card with a 92 px portrait, the buttons under the words; on a computer 520 px wide, from 200 px left of the middle. On a sideways phone, and on a computer window where the tall card would lie on Nour’s ring or a sign (44em high or less, 50em when 9:5 or wider, or 52em when 979 px wide or less), a 72 px portrait with the buttons beside the words, 4 px from the top over the top bar, which steps aside for this step (hidden and out of the Tab order; from 1600 px wide it stands clear and stays). The words are the size of the next steps’, except 14 px on a phone held sideways (500 px high or less) and at 348 to 363 px wide and 640 to 719 px high, where the card would cover more. In a window under 310 px wide the portrait is 44 px. On an upright phone under 348 px wide or under 640 px high (both grow with the browser’s text size) it lies over the dock, and the dock’s links are out of the Tab order (not while a warning is in the next step’s place: then every card stands above it, and it stays in sight). For half a second after a press on one of the welcome’s cards, another press does nothing (a double press would land on what stood under the card); keys are not held.

## Not at zero
Measured before the camera stood back (#1472), except where a point says otherwise.
- **Names over a friend’s figure** (#1478): a name may cross the edge of another friend’s figure, never its middle or face.
- **1050 × 300** (#1478): with the longest line in the bar, the first friend’s name touches the bar by under 1 px.
- **The warning about unsaved work** (a press on Reload while the roads can't be read) takes the place of the line over it, beside the buttons where there is room, everywhere but an upright phone: at 1280 × 800 it covers no part of your figure (#1296), and no sign is under the bar at 740 × 300, 667 × 320 or 640 × 360. With both halls named the bar is 75 px high at 740 × 300 and 92 px at the other two, against 52 with a step. A notice to the whole page lies over the top bar there until it is closed, so the square keeps its height.
  - In sideways windows narrower than 465 px (measured at 440 × 320) the unsaved warning lies over a corner of the House's and the Market's boards, 7 × 17 and 8 × 24 px; the badge above each still opens it. The halls' boards are clear.
  - **With large text** (#1327) the warning's words scroll where they must, with a line at their foot while there is more (only in browsers that can tie an animation to scrolling); the keyboard reaches them, and Reload and Quests stay outside what scrolls. At 16 px text nothing scrolls and no bar changes size. Measured with both halls named:
  - **Computer windows 501 to 600 px tall:** the bar is at most 38% of the window's height and may be up to 53% of its width. At 200% no sign is under it at 501 × 501, 540 × 520, 640 × 520, 800 × 560, 800 × 600 and 1024 × 520.
  - **Sideways under 628 px wide at 200%:** the bar stays in the window and the words take at most 38% of its height, less 24 px. The halls' signs are clear at 501 × 360, 501 × 390, 501 × 500, 540 × 360, 540 × 412, 580 × 500, 500 × 390 and 568 × 320. Under the bar: House and Market at all of these and at 590 × 500, and the Notice Board at all but 590 × 500.
  - **Sideways 628 px wide or more at 200%**, the bar is 612 px wide. The Signal Tower's and the Caravanserai's boards are under it at 740 × 300 (also before #1327). The halls' signs are clear at 640 × 360, 667 × 320, 667 × 375, 720 × 480, 800 × 360, 800 × 450, 844 × 340, 844 × 390, 896 × 414, 915 × 412, 932 × 430, 960 × 500, 1024 × 500 and 1280 × 500. At all of these and at 740 × 300 the Notice Board, House or Market are under the bar.
  - **125% and 150%**, at 540 × 520, 800 × 560 and 540 × 412: the words show in full and the halls' signs are clear; House and Market are under the bar at 540 × 412.
- **Pennants behind friends' heads** on the right: the string to the Market hangs there. Friends are painted over it, so no face is covered.
- **Nour's tour, two moments of a first visit.** She speaks of none of the covered things then, and the next tap clears them.
  - "What to do next": upright, her card stands on the bar and may lie over the lower signs and names. Sideways it lies over the top bar.
  - "Up top": sideways, her card is at the foot and covers the House's and the Market's signs, and at most sizes part of two names and Nour's feet. 
- **Windows too small for full signs** (large zoom; `TINY`, `TINY_WIDE`): boards go and badges stay; outside the upright view the Arena’s, the House’s and the Notice Board’s move apart so that each has its 44 px. Today’s top covers some badges upright, and a message covers them until it is closed.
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
| `city/useStage.ts` | the same spot in the middle after a turn |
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
