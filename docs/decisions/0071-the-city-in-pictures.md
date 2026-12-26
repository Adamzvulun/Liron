# 0071 — The city as pictures, its people still painted by the app

- **Status:** Accepted (2026-12-22). Adam: "Yes to all, continue building". Built (#1033): every place shows pictures, and the painters of places are deleted (#1050). People are still painted by the app.
- **Date:** 2026-12-22
- **Look:** [redrawn-v0, B2](../design/redrawn-v0/README.md), Adam approved the redrawn city and its people ([A3](../design/redrawn-v0/README.md#a3-the-approved-look-with-new-signs-paths-and-people-2026-12-22)) on 2026-12-22. B2 puts every screen in the dark wood he asked for, and he said yes to it as drawn the same day.
- **Replaces:** the main choice of [0025](0025-city-painted-in-the-browser.md), that the app paints the city itself, for places. People stay as 0025 has them. In [0069](0069-your-house-seen-from-the-corner.md) it replaces the painted SVG room and the line that cards and the mirror keep today's front view. In [0070](0070-two-rooms-in-each-hall.md) it replaces painting in the browser. The rest of both stands.
- **Plan:** [the-new-look-2026-12-22.md](../research/the-new-look-2026-12-22.md).

## Context
Adam wants the site to "look less ai generated", and approved a look drawn from simple 3D models, inked and colored by our own scripts. ADR 0025 says the app paints the city itself and ships no image files. These drawings can't be painted by the app, so 0025 has to give way in part. On 2026-11-05 it weighed pictures too, and turned them down for two reasons: 285–404 kB for a phone, and a generated file that can fall behind its source. Both are answered below, not ignored.

Two facts have changed since:
- **A phone already gets pictures.** Since v1.2.3 a touch screen turns the painted square into pictures on the first visit (`src/core/city/square.ts`), because the live painting used up an iPhone's memory (#958).
- **The painters are big.** The places are about 7,200 lines of drawing code. A new look means writing all of it again, by hand, in SVG.

## Options considered

| | Download for the square | What it can show | Main cost |
|---|---|---|---|
| **1. Pictures for places, SVG for people** (recommended) | 278 kB once, then cached | The approved look exactly | Files made by a script outside the app |
| 2. Paint the look as SVG in the app | about 17 kB of code today | A copy of it by hand: the shading and ink come from the 3D models | Every place redrawn as code; 1,850 page elements, as today |
| 3. Real 3D in the browser (three.js) | 137 kB of library, plus models | The look, moving freely | About 46 MB for its canvas on a phone, the figures and 49 wearables as 3D models, and links and screen reader access built again |

### Measured
At an iPhone's size (393 × 852 at 3×), in Chromium, 2026-12-22, with [measure.ts](../design/redrawn-v0/mockup/measure.ts). "The most layers can take" is width × height × 4 bytes for every layer, if fully painted.

| Screen | Page elements | The most layers can take | Memory of the page's process | The decoded picture, on top |
|---|---|---|---|---|
| Today's square | 1,850 | 49 MB | 149 MB | in the process |
| Today's square, 8 friends | 2,362 | 49 MB | 158 MB | in the process |
| Today's Settings (the app without a square) | 97 | 23 MB | 68 MB | none |
| Today's Caravanserai | 1,111 | 2,372 MB (one layer of 11,884 × 5,134) | 104 MB | in the process |
| Today's Signal Tower | 1,507 | 366 MB | 98 MB | in the process |
| New square, 2560 × 1440, 10 people | 984 | 61 MB | 23 MB, without the app | 15 MB |
| New hall room, 780 × 1688, 1 person | 237 | 26 MB | 21 MB, without the app | 5 MB |

**How to read it.** The new screens were measured on a bare page. Adding the whole app (68 MB) and the picture gives at most about 110 MB for the new square, against 149–158 MB today (a repeated run moves by up to 20). The new square's layers can take 12 MB more than today's, because it fills the phone's height. The halls get far lighter.

**What this can't tell.** Chromium is not Safari. An iPhone keeps a bitmap for each picture today's square is made of, so today's true number there is probably higher. A real iPhone settles it: [#984](https://github.com/Adamzvulun/Liron/issues/984).

**File sizes** (AVIF at quality 60, the square at 44 and its upright pictures at 50; kB):

| | Computer, 1920 × 1080 | Phone |
|---|---|---|
| Square (#1472) | 183 (1920 × 1350), or 263 (2560 × 1800) on a large or dense screen | 139 on its side (1700 × 1195); upright 153 (1080 × 1800, a phone) or 251 (1440 × 2400, an upright window from 600 px wide) |
| Courtyard / Common room | 162 / 108 | 103 / 68 |
| Ground floor / Lamp room | 116 / 91 | 71 / 56 |
| Your House / Market | 58 / 130 | 45 / not measured again (66 on 2026-12-22, before the last fixes) |

## Decision
Option 1.

**Places are pictures.**
- One picture per room and shape of screen: 1920 × 1080 for a computer, 780 × 1688 for a phone. The square, seen from further back (#1472), reaches past its stage: 1920 × 1350 for a computer (2560 × 1800 on a large or dense computer screen or a large tablet), 1700 × 1195 for every phone on its side, and 1080 × 1800 for an upright phone, however dense, and 1440 × 2400 for an upright window from 600 px wide. The two smaller ones are there for a phone’s memory: opened, a picture takes width × height × 4 bytes, and theirs is 8.1 and 7.8 MB, where 1920 × 1080 took 8.3. A picture shown whole on a card has sizes of its own: the beacon 1200 × 800 and 640 × 800, the Stranger’s table 1200 × 800 and 640 × 640.
- **AVIF only.** The app's own build already asks for Safari 16.4, Chrome 111, Edge 111 and Firefox 114 (Vite 8's default), and by caniuse's figures 99.5% of the use of those versions can show AVIF. The rest is Edge 111 to 120: they get the plain ground and every working sign. A second format would double the files for them.
- They are ordinary built files with a hash in the name, so a browser keeps them for good and a changed picture gets a new name. `vercel.json` already allows and caches them.

**People are SVG, painted by the app** as today: dressed, dyed and moved with no picture files. The city's open plaza has fixed standing places, so nobody has to go behind a building.

The approved people are cut 3D shapes, and they can still be SVG. A script turns the model straight into flat shapes, without a Blender render, and this was tried on 2026-12-22 ([figs.py](../design/redrawn-v0/mockup/figs.py), [turn.py](../design/redrawn-v0/mockup/turn.py), [the picture](../design/redrawn-v0/people/turn.jpg)):
- **Dressing:** legs, arms, body, head and each piece of clothing are drawn on their own and stacked, so a piece can be changed or dyed.
- **Turning:** the back view comes from the same model turned around. The other two directions are mirrored, which also mirrors the side the light falls on.
- **Moving:** arms and legs swing on their own points.
- **Size:** 76 to 111 shapes a person in one piece, up to 129 in parts (today's figure is about 64), and 6 to 8 kB compressed for a dressed one. A piece's shapes are data the app loads when someone on the screen wears it, so the startup script doesn't grow. Until a figure's shapes are there its place stays empty, then the whole figure shows. Every head, face, hair, beard and headscarf is one file, loaded once (71 kB, 17 kB compressed): one person’s share is under 4 kB, but eight friends wear many of them, and one request and one parse are lighter on a phone than a dozen small ones.

**What moves or changes sits on top as small pieces:**

| | How |
|---|---|
| Lamps on the stair, milestones, a lit window | A small cut-out of the lit thing, shown by opacity. The dark one is in the big picture. On the square the approved picture is already lit, so there the cut-out is a stronger light |
| Smoke, a flame | One small layer each, moving by `transform` and `opacity` only (0025's rule stays) |
| A place under the mouse | Its sign answers. A building no longer lifts or glows, because it is part of one picture |
| World events | The bunting stays SVG over the picture |
| Furniture | One small picture per piece and direction, 6–12 kB each, in 0069's drawing order. Only the pieces in the room are loaded |
| Wallpaper and floors | One picture each for the walls and the floor |

**Words are never in a picture.** Signs, names and buttons are page text in their place from the first paint (ADR 0070).

**Slow or broken loading:** the page first shows the ground's color with every sign and link working, then the picture fades in. If it never comes, the page still works. The square's picture is asked for by the first script when a signed-in player opens the square, beside the app (#137; ADR 0060), and otherwise as soon as the app knows a player is signed in. A hall's pictures are asked for at the first sign that the player is going there: the pointer over its sign, a press or the keyboard's focus; the other room's on entering at the latest. A place’s code is asked for at the same signs, and the code (not the pictures) of the place the road points to once the square is quiet (#137). Nothing is asked for ahead when the browser asks to save data. Cut-outs show only with their picture. (Changed 2026-12-23, #1005: the idle square was to fetch them, which put a first visit over its limit and gains almost nothing. Measured with an empty cache, the picture was there when the hall was on slow and normal 4G; only a computer on slow 4G showed the plain color, for 0.12 s. The test's saved state answers at once, and a hall opened by its address wasn't timed.)

**The source lives in the repo, in `art/`:** the scripts, one command that draws a named place, and a list with each picture's size, its places' positions and a hash of the scripts that made it. A unit test compares the hashes, so a changed script with an old picture fails. That is the answer to 0025's "file to keep in step". CI never runs Blender.

**The startup script** is 197.1 kB of 199 today. Taking out the city's painter (38 kB before compression) gives room back. A new limit covers what the first visit downloads in all, pictures included.

**The lettering:** Rakkas for titles instead of Cinzel, 18.6 kB for Latin and 26 kB for Arabic. A new package, `@fontsource/rakkas` 5.3.1, OFL 1.1, from the same family as the four fonts we use.

## Licenses, checked
- **The pictures are ours.** Blender's license covers the program, "not the artwork you create with it" ([Blender's manual](https://docs.blender.org/manual/en/4.3/getting_started/about/license.html)).
- **The scripts are not entirely ours to license.** Blender says published scripts that use its Python API must be shared under a GPL-compatible license ([Blender's license page](https://www.blender.org/about/license/)). This repo is public and has no license, so the drawing scripts need one: GPL 3 or later, on the drawing scripts only. They run apart from the app and never ship with it, so nothing else changes. **Adam said yes on 2026-12-22** (#1035), knowing that a license once given can't be taken back.
- Both pages refuse this container's reader, so the wording comes from search results of the official pages, not from the pages themselves.

## Consequences
- **Changing a place** means editing its script and running one command (about 25 seconds a room), not editing the app. It needs Blender's Python package, which a Claude session installs for free. So does a new piece of clothing.
- **The repo grows** by about 4 MB for the whole city, and by a picture's size each time one is redrawn.
- **The first visit** downloads about 280 kB more on a phone and 200 kB more on a computer. Later visits download none of it.
- **The painters go** as their places change, about 7,200 lines, with the pictures a phone makes for itself on the first visit.
- **Every wearable is drawn once more,** for the new body, front and back. 0069 already needs both views of all 49. Each is modeled once and the script makes both. The new body faces three-quarters, so its front view also serves the square, the cards and the mirror, and no third view is needed.
- **Your House:** 0069's option *a* (painted SVG) becomes pictures for the room and furniture. Its grid, walk and saving don't change.
- **Phones gain on memory by these numbers,** but only an iPhone proves it. Each place's issue measures again: the process may not take more than today, and the square's layers at most 65 MB.
- **Taking it back:** before the old painters are deleted, revert the place's PR. After, the same, from git.
