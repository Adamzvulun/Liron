# The pictures of the places and the people

These scripts draw the places of the city as pictures ([ADR 0071](../docs/decisions/0071-the-city-in-pictures.md); the look is [redrawn-v0, B2](../docs/design/redrawn-v0/README.md)). The app ships the pictures in `src/assets/places/`, never the scripts.

**License:** [GPL 3 or later](LICENSE), for these scripts only, not the app, the pictures or the lessons.

## Install
Python 3.13, in a venv outside the repo. Nothing here runs in CI ([CI.md](../docs/process/CI.md)).

```bash
python3.13 -m venv ~/.venvs/waymark-art
~/.venvs/waymark-art/bin/pip install bpy==5.3.0 numpy scipy OpenEXR "Pillow>=11.3"
```

## Redraw a place
```bash
~/.venvs/waymark-art/bin/python art/draw.py court
```
Places: `square`, `court`, `common`, `ground`, `lamp`, `house`, `market`, `arena`, `notices` (the wall the Notice Board stands at), `radio`, `beacon`, `inn-table`, `desk`, `stranger-table`, and the city gate, `gate` and `gate-open`. A room takes under a minute (the courtyard, the Tower's two rooms and the beacon are drawn twice, shut and open). It writes the place's AVIF files to `src/assets/places/` (1920 × 1080 and, for a phone, 780 × 1688; some places have sizes of their own: the square 1920 × 1350, 2560 × 1800 and three for phones, below, the beacon 1200 × 800 and 640 × 800, the Stranger’s table 1200 × 800 and 640 × 640) and its entry in `places.json`: the color to show until the picture arrives, each picture's size, where its stations are in its pixels, and a hash of the scripts.

The square's entry has no stations but a `box`, what its `pictures` and `short` cover on a 1920 × 1080 stage (`[x, y, width, height]`: they reach past it on every side, so that a wide screen can stand further back, #1472), and a `stage`, everything the app lays over the picture, in that stage's pixels whatever size is shown: each place's `outline` to tap (outlines can overlap: where two do, the one that reaches lowest belongs on top, which `SPOTS` in `City.tsx` gives today; the app lays each place’s sign over the picture, where `city/layout.ts` says; an outline is cut to the stage above and below, and at the sides to the wide picture, so what is drawn beside the stage can be pressed), the traveler's `path` from the compass to its door, where it has lights, its `lit` cut-out (a file and its box, faded in over the picture, which is already drawn lit), the two free `plots`, `smoke` (the mouths of the chimneys smoke rises from, the House’s first), where `you` and `nour` stand (friends’ places are the app’s, in `city/layout.ts`), and the `bunting` strings (`from`, `to`, `sag`). Outlines, paths and strings come from the scene; where you and Nour stand is as the approved picture has it (`scene.py`).

Phones have pictures of their own, apart from `pictures` (#1472). On its side: `short`, `square-1700.avif` (1700 × 1195), the wide picture made smaller, because an opened picture takes width × height × 4 bytes of a phone’s memory. Upright: `tall`, `square-tall.avif` (1440 × 2400), with its file, its size and its `box`, what it covers on the same stage, from above it to below; and `tallSmall`, `square-tall-1080.avif` (1080 × 1800), the same picture and box for a phone (the large one is for an upright window from 600 px wide). All are the same scene (`tall.py` has what each covers); the tall one is seen further up and down: behind the square more roofs, the city's wall and the evening sky, in front the road to the gate, two greens and the next houses. What `aside` adds is left and right, in the wide ones only. Inside the stage all look as the approved picture does, and `stage` and the `lit` cut-outs lie on each as they are. What `beyond` in `scene.py` adds in front must not stand or throw a shadow above the stage's lower edge. Nothing there is a place to press: keep it paler or duller than the places.

The two rooms of the Caravanserai also give each picture `boxes` (what each thing covers, `[left, top, right, bottom]`, for the overlap test). The courtyard (`court`) is drawn with its gate shut and no milestone passed, and each picture has two `cutouts` (a file and its size in that picture's pixels), each centered on a named point: `milestone`, one file for all of `milestone1` (the nearest) to `milestone8`, and `open`, the open gate, on `doorway`. Lay the milestones over the open gate: on a phone its edge reaches the two stones beside it. `gate` is where a trial's or the finale's sign hangs; in `common`, `trial` is where a regular's does.

On the Tower's ground floor (`ground`) every lamp is dark and the gate shut, and `boxes` covers each thing as above. Its `cutouts` have the courtyard's form: `lamp`, a lit lamp, for any of `lamp1` to `lamp9`; `lamp-dark`, the dark lamp with its bracket and shadow, on `lamp1`; and `open`, the open gate, on `gateway`. The picture hangs `lamp2` (bottom) to `lamp9` (by the gate), for a chapter of eight letters. A chapter of nine starts one step further down, on `lamp1`: the picture leaves that place bare, so lay `lamp-dark` there first, then `lamp` over it once lit. No cut-out reaches another lamp, so their order is otherwise free. `gate` is where a trial's sign hangs.

The Arena and the Notice Board's wall have no stations: the app lays only its boards over them. The boards are dark wood, and so must every word be on one: both pictures are daylight, too light for cream or gold words of their own. The Arena's gate and slate stand to the right of the boards on a computer, and the wall's papers and door beside them.

In the Tower's lamp room (`lamp`) the great lamp is lit, the Radio Room's door is shut under its padlock and the spark over it is off; `boxes` covers each thing as above. Its `cutouts` have the courtyard's form, one for each thing that changes: `open`, on `doorway`, the door open and the padlock gone, for as long as that station isn't locked; `spark`, on `spark`, the spark lit, for a station that is on the air; and `light`, on `light`, the great lamp at full strength with a glow around it, for the beacon relit. Each can be laid alone, and all three in any order: only the clear edges of `open` and `spark` overlap. The end of the spark's glow falls on the door's stone arch, never on the door itself. `radio`, where its sign hangs, is a little above the door's foot.

The Market (`market`) has no stations: only the wares' board lies over it, in the middle. The stalls, the cloth rail and the goods stand above and beside that board, so start it no higher than 31% of the screen's height on a computer (the goods and the cloth rail end at 335 of 1080 pixels) and 40% on a phone (they end at 650 of 1688, the picture cropped from the middle). On a laptop the board covers part of the two upper stalls. A phone's list is longer than the screen: keep the picture as tall as the screen, behind the scrolling list, or it is stretched over the whole page. The street is in daylight, so cream words never stand on it without a board, the loading and failed lines included.

The Radio Room (`radio`) stands behind screens of words, so it has no stations and nothing in it changes. `boxes` covers its two pieces of furniture, `desk` and `chest`. On a computer the middle of the floor is bare from x 520 to 1490; on the wall over it, above y 270, hang the clock and the cards, the lightest things there.

The beacon (`beacon`), the finale's picture, is the lamp room at night, seen closer, and is shown whole: 3:2, or 4:5 on a phone's narrow card. It is drawn with the great lamp dark, and the far beacon burning in both states. Its one cut-out, `light`, is the lamp burning, its beam over the sea and its light on the room. It is exactly as large as the picture and centered on it, so lay it at the same place and size and fade it in. `lamp` is the middle of the lamp's glass. `boxes` covers `lamp` and `guildmaster` (she, her chair and the desk; on a phone it ends beyond the picture's right edge).

Three tables from close by (`close_ups.py`) have no stations, only their pictures. `inn-table` (the innkeeper's table) and `desk` (the listening desk) are 1920 × 1080 and 780 × 1688 and lie behind a lesson: fill the screen from the middle (`cover`), no blur and no tint, under one plain layer of `rgb(31 17 10 / 70%)` (`station-picture.css`), the same for every station. It is 70% so that the soft cream words (`--cream-soft`) that stand on the picture keep 4.5 to 1 even on its lightest pixel. What is worth seeing stands left and right of the middle on a computer, and above and below it on a phone. On the desk's chart and notepad are Morse signals, no letters: the chart starts with the first 15 in the lessons' order, the first two in red. `stranger-table`, for the finale's last card, is 1200 × 800 and, for a phone, 640 × 640: the card is about 300 pixels wide there, and the square makes the people half again as large. Show it whole, with no layer. `pictureSources` (`src/core/places/pictures.ts`) gives a phone a square picture where a place has none taller than wide, and `FinalePicture` shows it.

**After any edit to an `art/*.py` file, redraw every place listed in `places.json`** (and after one to `toon.py`, the people too, below). `tests/places-pictures.test.ts` compares the hashes and fails until you do. The beacon and the Stranger’s table have people in them, so their hashes also cover `art/people/*.py`, `art/people/pieces/_*.py` and `pieces/shawl.py`: after an edit to one of those, redraw these two.

Your House from the corner has its own command, which takes no name and draws the walls for every wallpaper, the floor for every floor style and the lamp's light into `src/assets/corner/`:

```bash
~/.venvs/waymark-art/bin/python art/corner/draw.py
```

The house is 18 × 13 squares, `COLS` and `ROWS` in the script and in `src/core/home/corner/grid.ts`: they must agree, and `BOX`, what the pictures cover, goes with them. Run it after any edit to `art/ink.py`, `art/toon.py` or `art/corner/draw.py`; `tests/corner-pictures.test.ts` fails until you do. A new wallpaper or floor in `content/core/home.json` needs its colors there first.

### The roof
```bash
~/.venvs/waymark-art/bin/python art/corner/roof.py
```
It draws `roof.avif` and `roof.json`: what of the stage the picture covers (`box`: the sky, the city below, the house and its roof), and where its floor's corners, its hatch and its six wall places are on it, on the house's grid. The furniture is the house's. Run it after any edit to `art/ink.py`, `art/toon.py`, `art/corner/roof.py` or the roof's door in `content/core/home.json`, and keep `COLS` and `ROWS` in the script equal to `src/core/home/corner/grid.ts`; `tests/corner-roof.test.ts` and `src/core/home/corner/roof.test.ts` fail until you do. The box covers screens up to 2.4 times as wide as high (on a wide one the app shows less of the height). It goes up as far as a phone with text at 200% looks from the back corner, and down below our house, so that such a phone can bring whoever stands at the roof’s front above the buttons. It takes about 5 minutes and 7 GB of memory.

It also draws `roof-tall.avif` (1280 × 2866, `TALL` in the script), for a phone held upright, which sees the room from farther and more of what is above and below it: the same scene and the same houses where the two overlap, with more sky and stars over it, and below it the city down to two streets that cross. `tall` in `roof.json` has its file, size and `box`. Everything else in `roof.json` is on the stage, so it holds for both.

### A piece of furniture
One new file, `art/corner/pieces/<id>.py`, the id as in `content/core/home.json` with `:` as `-` (`home-chest.py`, `home-window-seat.py`). Nothing lists the pieces: the app finds them by name. Then:

```bash
~/.venvs/waymark-art/bin/python art/corner/pieces/_make.py home-chest   # no name: every piece
```

It writes the pictures and `<id>.json` (the size it was drawn at, each picture's box from its anchor, and a floor piece's shadow) into `src/assets/corner/pieces/`. Run `npx vitest run tests/corner-furniture-pictures.test.ts` (it fails for a piece in `home.json` that has no pictures), and look at it at `/house?view=corner`. `home-chest.py` and `home-lantern.py` are simple examples.

The file holds `piece(state=None)`, which draws the model with `toon.py`, and only for a piece with a second picture `STATES`, such as `('lit',)`: `piece` is then also called with each one. A piece has one state at most that the app shows at a time. Size, place and turns are read from `home.json`, never repeated here.

- **Units:** a square of the floor is `U` = 0.87 (`_models.py`).
- **A floor piece** is modeled around the middle of its footprint, on the floor (z = 0), its front toward -y (the room), `size[0]` squares along x and `size[1]` along y. In the room's first view +x runs down-right on the screen and the front faces down-left. `_make.py` turns it for each of its `turns` (only square pieces and `away` keep their squares).
- **A wall piece** is modeled around the middle of the slots it covers: the wall is the plane y = 0, the piece sticks out toward -y, +x runs right along the wall and z = 0 is the height a slot hangs at. `_make.py` draws it on both walls.
- A floor picture stays within its squares, give or take 10 stage units; a picture is at most 12 kB, a grand piece’s (#1908) at most 30 kB (quality 60, 1.6 pixels to a stage unit). Shadows are not in the picture: the app draws them.

Scripts named `_*.py` there are shared by every piece. **After an edit to them, to `art/ink.py`, to `art/toon.py` or to a piece, run `_make.py` again**; the test fails until you do. Don't import `rooms.py`: copy the model into the piece.

The Guidebook's pictures are crops of finished ones, cut by `python3 art/guidebook/crop.py` (only Pillow) into `src/assets/guide/`. The three from the square (the compass, the Caravanserai, the Tower) are cut by `draw.py square` instead, from its render at twice the size, so that they stay sharp; `crop.py` only notes which square they belong to. Your House’s is its starter room, laid from the corner view’s walls, floor and pieces. Run it after redrawing the square, the Market, the Arena, the Notice Board’s wall, that room or the letterbox; `tests/guide-pictures.test.ts` fails until you do.

`art/draw.py wares` draws the Market's wares as cut-outs into `art/out/` (not in git). The app has no use for them yet.

## The gold drawing while Waymark opens
```bash
~/.venvs/waymark-art/bin/pip install mathutils==5.1.0 numpy==2.5.5 scipy==1.18.1 opencv-python-headless==5.1.0.95 pillow==13.0.0 fonttools==4.69.1 brotli==1.2.1
~/.venvs/waymark-art/bin/python art/opening/draw.py
```
It writes `src/core/opening/opening.html`: the square's lines from the model in `scene.py`, the name from the Rakkas font in `node_modules` (run `npm ci` first) and the words. `bpy` isn't needed. It takes under a minute. These are the versions it was last drawn with; others may move a line. Run it after the square changes; `tests/opening-drawing.test.ts` fails when a place or the compass is no longer under its lines.

## The people's parts
```bash
~/.venvs/waymark-art/bin/python art/people/parts.py
```
This writes the people the app paints as parts into `src/core/avatar/parts/` ([ADR 0071](../docs/decisions/0071-the-city-in-pictures.md); the look is [A3, the people](../docs/design/redrawn-v0/A3-people.jpg)). No Blender render: each model is turned into flat shapes directly. It takes about a minute, and fails if a view of a figure is over 160 shapes or 12 kB compressed. **After any edit to `art/people/*.py` or `art/toon.py`, run it again**; `tests/avatar-parts.test.ts` fails until you do.

| File | What it holds |
|---|---|
| `slim.json`, `average.json`, `broad.json` | a build: the body, arms and legs from the front and the back, and the legs sitting |
| `head.json` | the skull, faces, hairs, beards and headscarf |
| `pole.json` | per build, Nour's lantern on its pole and the arm that holds it |
| `index.json` | the color places, the four strengths of light, the order the parts are stacked in, and the scripts' hash |

A shape is `{place, light, line, d}`: an SVG path, the color place that fills it, which strength of light multiplies that color, and the width of its ink line (0 for none; `open` marks bare lines). The point `0,0` is the ground between the feet. `turn` is the point a limb or head turns on. For sitting, the legs are `sit.legL` and `sit.legR`, and every other part moves by `sit.move`. The head is stacked in this order: skull, beard, face, then hair or headscarf (a beard drawn after the face would cover the mouth). A headscarf takes the place of the hair. `behind` is long hair behind the back. `src/core/avatar/figure.ts` stacks and colors them, and `shapes.ts` loads them when a figure needs them.

A place with `of` takes its color from `src/core/avatar/looks.ts`:

| `of` | Color |
|---|---|
| `skin` | the skin's mid tone, moved toward its light one the darker it is (bronze 0.4, umber 0.8, ebony all the way) |
| `hair` | halfway between the hair's light and dark |
| `scarf` | from the cloth's dark, 0.65 of the way to its light |
| `mouth` | the place's own `color`; on the three darker skins, moved toward a near black by the same shares as `skin` |
| `dye` | the dye's mid tone, or the place's own `color` without a dye |

### A piece of gear
One new file, `art/people/pieces/<gear id>.py`, then `~/.venvs/waymark-art/bin/python art/people/pieces/_make.py <gear id>`, which writes `src/core/avatar/pieces/<gear id>.json`. The app finds it by its name; there is no list to edit. Its `piece()` returns:

- `front` and `back`, each `{part: shapes}`, drawn over that part's own. `L` in a part's name is the viewer's left seen from the front, so from the back `legL` is on the viewer's right.
- `sit`, for parts that look different sitting (a cloak), drawn where they are; a part not listed is `front`'s, moved. A piece with `front.legL` or `legR` has `sit.legL` or `legR` too.
- One `front`, `back` and `sit` for every build, or `slim`, `average` and `broad` each holding those.
- On hand gear only, `pose`: the arms it draws itself (`['armR']`), raised or bent, in the places `shirt`, `cuff` and `skin`. The app leaves out the bare arm and the sleeve worn on it, colors `shirt` and `cuff` as that sleeve, and doesn’t swing it. What is held goes in another part, so the Market can show it alone.
- `thing='back'`: on its own (the Market), the piece is painted from behind, for one whose face is there (the field radio’s dial).
- On a hat only, `hair`: the hair worn under it, by the hair worn, for example `{'swept':'crop','curly':'crop','bun':'crop'}`. Hairs not listed stay. A headscarf stays too and a hat has one version, so it must sit on the wider scarf.

The parts, back to front in each view:

| View | Parts |
|---|---|
| front | `far`, `behind`, `legL`, `legR`, `under`, `body`, `over`, `armL`, `armR`, `head`, `top` |
| back | `far`, `legR`, `legL`, `armR`, `armL`, `under`, `body`, `over`, `head`, `top` |
| sit | `far`, `behind`, `under`, `body`, `over`, `legL`, `legR`, `armL`, `armR`, `head`, `top` |

The legs, arms and head turn, and what a piece draws on them turns with them; `far`, `under`, `over` and `top` don't. `behind` isn't seen from the back.

A small pet is modeled at `0,0` like a person and draws in `top` only; `figure.ts` moves it beside the person, and `paintPet` draws it alone. It stands 100 of the data’s pixels to the side and the box ends at about 143, so keep it about 85 pixels wide (0.55 model units), centered on `0,0`.

A **large** animal (the gray mare, the gazelle, the peacock) is wider than that and stands whole behind its person: it draws in `far` only, and says where it stands in `large: {x, y, shadow}`, in the data’s pixels. `x` is from the person’s middle to the animal’s, `y` lifts its feet (negative is up), `shadow` is the half width of its shadow ([sizes and places](../docs/design/rare-animals-v0/README.md)). The shapes carry no shadow and no offset. `front` has the head to the viewer’s right and `back` to the left, as the model turns; the app mirrors them so that the head points away from the person. A second state is `open: {large, front, back}` beside the closed one (the peacock’s tail).

Colors of its own are `PLACES` in the script, written as in `model.py`, each `color` as `#rrggbb`; a name is the piece's own. `of='dye'` takes the player's dye, with `color` for none; only the tunic is dyed, as today. `_make.py` also writes `covers`: which of the bare figure's shapes the piece hides whole, so the app leaves them out (`pieces/_covers.py`). Scripts named `_*.py` in `pieces/` are shared by pieces. **After an edit to them, to `art/people/*.py` or to `art/toon.py`, run `_make.py` for every piece again.**

| Script | What it does |
|---|---|
| `draw.py` | the command |
| `scene.py`, `rooms.py` | the square; the rooms |
| `tall.py` | the square from further back: what its pictures cover, their sky and colors |
| `gate.py` | the city gate |
| `inn_rooms.py` | the Caravanserai's two rooms |
| `tower_rooms.py` | the Signal Tower's two rooms |
| `yards.py` | the Arena from inside and the Notice Board's wall |
| `market.py` | the Market |
| `radio.py` | the Radio Room, and the beacon with the Guildmaster |
| `close_ups.py` | the innkeeper's table, the listening desk and the Stranger's table, from close by |
| `places.py`, `toon.py` | the buildings; the model kit and camera |
| `ink.py` | inks and colors the render |
| `guidebook/crop.py` | cuts the Guidebook’s pictures |
| `corner/draw.py` | the command for Your House from the corner |
| `corner/roof.py` | the command for its roof |
| `corner/pieces/_make.py` | the command for its furniture |
| `lit.py` | cuts out what lights up: on the square, the courtyard's gate and milestones, the Tower's gate and lamps, its lamp room's door, spark and light, and the beacon's |
| `people/model.py`, `people/flat.py`, `people/parts.py` | the people as models; a model to flat shapes; the command |
