# The new look, and what a walk through the site found: plan (2026-12-22)

**Status:** approved by Adam on 2026-12-22 ("Yes to all, continue building"), with every recommendation. The build follows the order below.

**Adam's words:**
> one vision of mine is to make the sites are look less ai generated because now it looks very "claudy" (2026-12-21)

> too much cream. I think removing the dark brown was a bad choice. There's too much cream both on the site and on the landing page. I think the old landing page looked better. I think you could remake it. Just keep it like it was, but update it with the current look of the art design. But too much cream. I don't like the landing page. And the people you showed me in W251, okay, I approve. (2026-12-22)

> I meant these people are what i approve of (2026-12-22, with [the picture of A3's people](../design/redrawn-v0/A3-people.jpg))

**The pictures:** [redrawn-v0, B2](../design/redrawn-v0/README.md). **The decision:** [ADR 0071](../decisions/0071-the-city-in-pictures.md), accepted: places become pictures made by our own scripts, people stay painted by the app.

## The one build order

This replaces the order in [the 2026-12-21 plan](home-places-quality-2026-12-21.md).

1. **#1034, #990, #972:** three things players meet today. The Next button is squashed on some result screens, an open tab breaks at a release, and the Guidebook says something false about gems.
2. **#991 to #993, #1038, #994, #995, #1051 to #1053, #996:** room in the startup script, the sizes, then the dark wood and the lettering, then the one button, the one panel, the cream boxes that are left, and the one way back. The look comes before the button and the panel, so those are built once.
3. **#964, Settings** (approved): #965 to #970.
4. **#1033, the new look, with #988, the halls and the square:**
   1. #1036, #1037: the drawing scripts, and a place shown as a picture.
   2. #1019, #1054, #1020 to #1022, #1039: the people and all 49 things to wear, then everywhere at once.
   3. #1040, #1041, #1055, #1042: the square.
   4. #1002 to #1008: the two halls in two rooms each. #1009: the story opens by itself.
   5. #1010 to #1013: the square's Next bar, signs and phone stops, then the last pass.
   6. #1048, #1049: the front page.
5. **#961, meet Nour first** (approved): #962, #963.
6. **#989, Your House:** #1014 to #1018, #1023 to #1029.
7. **The other places:** #1000, then #1043 to #1047.
8. **#971, the Guidebook** (approved): #973 to #977. It shows the places, so it comes after them.
9. **The rest of #987:** #997, #998, #999, #1001.
10. **#1050:** the old painters go.
11. **#978, the full check** (approved): it walks the finished site. Adam, 2026-12-22: "run the full checks again making sure nothing is clutterd or messy".

**Good moments to release:** after step 3, after step 4 and after step 6. Between them `dev` works but shows two looks side by side. No switch hides the new look: every issue leaves a working site, and `main` stays as it is until a release. An urgent fix goes from `main` ([ADR 0015](../decisions/0015-branches-and-environments.md)). The release that is waiting now (#861) should go before step 4.

## New epic: #1033, the new look

Each issue is one PR of about 30–60 minutes, says when it is done, and names what it waits for.

- #1035 Adam: a license for the drawing scripts (answered: GPL 3 or later)
- #1036 The drawing scripts in one folder, with one command (after #1035)
- #1037 A place shown as a picture (after #1036, #991)
- #1038 Dark wood and the new lettering (after #993)
- #1039 The new people, everywhere (after #1022, #1054)
- #1040 The square's picture, final (after #1036)
- #1041 The square changes to the new picture (after #1037, #1040, #1039, #995)
- #1042 Small life on the square (after #1041)
- #1043 The pictures behind the stations (after #1005, #1008)
- #1044 The Radio Room and the beacon, redrawn (after #1005)
- #1045 The Market, redrawn, with wares shown as things (after #1039, #1037, #1000)
- #1046 The Arena and the Notice Board, redrawn (after #1037, #1000)
- #1047 The city gate: sign in, goodbye and the lost page, redrawn (after #1037, #995)
- #1048 The front page in the new lettering and boards (after #1038)
- #1049 The front page's pictures and Nour (after #1048, #1041, #1005, #1008)
- #1050 The old painters go, and the docs say what is true (after all of these, #976 and #1029)
- #1051 The Morse stations in dark wood (after #995)
- #1052 The Arabic stations in dark wood (after #1051)
- #1053 The last cream boxes: wardrobe, trophies, road book, first page (after #1052)
- #1054 The figure in the app: dressed, colored and moving (after #1019)
- #1055 The old square goes, and the first visit gets a limit (after #1041)

The Arena, the Notice Board, the Radio Room, the beacon, the gate and three close-ups have no approved picture yet. Their issues draw them by the look's rules, and Adam sees the pictures in the PR.

## Issues that were already filed and change

Each has a line "Changed 2026-12-22", and its text says the new thing, not both.

| Issue | What changes |
|---|---|
| #993, #994, #995 | No pill shape. The button and the panel are built in dark wood, once |
| #1002 | The hall's frame shows a picture; a sign answers the mouse, not the building |
| #1003, #1004, #1006, #1007 | The four rooms are drawn as pictures, not painted in code |
| #1010, #1011, #1013 | After the new square; the signs are the approved ones |
| #1015, #1017, #1018, #1027 | The room, the roof and the furniture are pictures |
| #1019 to #1022 | The approved people, made as models by a script (after #1036), and earlier: before the square instead of with the house; they moved to #1033. The front view also serves the square, the cards and the mirror |
| #976 | The Guidebook's pictures are cut from the places' own |
| #979 | The full check starts after #1050 |
| #1005, #1008 | They call the picture helper of #1037, and measure the process's memory too |
| #1023 | Waits for the figure in the app (#1054) |
| #987, #988, #989 | Their lists say so |

Nothing else filed changes: Settings (#964), Nour (#961), the walk, saving, decorating and visiting (#1016, #1024 to #1026) are about what things do, not how they are drawn. The walk below added findings to #997 and #1001.

## What the walk found

On 2026-12-22 every place was opened as a player: 88 screens on a phone and a computer, then 101 more moments inside lessons, results, trials, songs and chats, on a phone. Every picture was looked at, on contact sheets.

| Found | Where it goes |
|---|---|
| **The Next button is squashed** on the result screens of the innkeeper's table on a phone, its second line runs over the edge; both buttons there are gold. The cause was tested: `flex-basis: 100%` in `road.css` | **#1034**, new, first in the order |
| On a computer a station repeats the hall's large title, so a lesson, the slate and the echo well start low and are cut at 1280 × 720 | #997 |
| The links in Settings' Credits are 16 px high to tap, the storyteller's checkbox 17–20 px | #1001 |
| The house shows about 40% of its width on a phone | #1015 already |
| Morse stations stand left, Sending's buttons touch | #997 already |
| The Arena's empty page, the Market's fifth ware alone on its row | #1000 already |
| Notes in red that are not problems (songs, chats, the tables) | #999 already |
| Two ways back with two looks | #996 already |
| Small links ("the road so far", "Next: …", the lost page), page titles, an emoji | #1001 already |

**Looked wrong and is not:**
- The room's buttons can be seen faintly behind an open panel, but the panel covers them and keeps the focus.
- Three cards that say only "opens once…" can't be reached by a player: their signs are locked, and only a test address opens them.
- "Letters up to lesson 3" was the test's own saved state.
- No screen scrolled sideways.

**Not covered:** Safari, a real iPhone, a screen reader, and screens with real recordings and a live chat. The full check (#978) has them.

## Risks
- **Drawing is the slow part.** The people with 49 things to wear come first in step 4, so a slow start shows early.
- **iPhone memory.** Chromium's numbers say the new square is lighter. Only a real iPhone proves it: Adam's ten minutes (#984) could move to right after #1041.
- **A picture is a file that can fall behind.** The stale-picture test in #1036 answers it.

## Adam's calls (2026-12-22: yes to all)

| Choice | Recommendation |
|---|---|
| Places as pictures, people painted by the app (ADR 0071)? | Yes |
| A GPL license on the drawing scripts only (#1035)? It can't be taken back | Yes |
| The dark wood screens as drawn (B2)? | Yes |
| The build order above? | Yes |
| Still open from 2026-12-21: two rooms in each hall (ADR 0070), and the house from the corner (ADR 0069)? | Yes to both: the approved pictures already show them |
