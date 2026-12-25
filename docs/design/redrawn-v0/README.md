# The city redrawn: three samples (2026-12-21)

**Status:** Adam approved **A, from the corner, with the open plaza** on 2026-12-22 ("Looks good, plan only"). He then asked for new signs, paths to the places and new people. The signs and paths in **A3** below are good ("Good"). Its people he first questioned, and then approved with their picture on 2026-12-22 ("I meant these people are what i approve of"). **B2** below is that look on every screen, in dark wood, and he said yes to it the same day. The build started on his go of 2026-12-22 ("Yes to all").

## The people: three samples (2026-12-22, none taken)

**Adam chose A3's people instead**, the cut ones: [the picture](A3-people.jpg). These three stay only as a record.

Adam, on the people in A3: "Im still not satisfied woth the people models / Create 3 different samples and ill pick again".

The same six people in each: you, Nour, and Basma, Omar, Lina and Sam as example friends. The city, signs and paths are unchanged.

| | Bodies | Faces | Feeling |
|---|---|---|---|
| **1. Long lines** | tall and narrow, small heads, long legs | the nose is part of the outline | a classic adventure comic |
| **2. Big shapes** | short and wide, each person one bold block of cloth | small and square, a wedge nose | wooden toys, a poster |
| **3. Sharp and moving** | straight cuts and points | angular, side on | an action cartoon, caught mid-step |

![1, long lines](people/1-close.jpg)
![2, big shapes](people/2-close.jpg)
![3, sharp and moving](people/3-close.jpg)
![1 in the square](people/1-square.jpg)
![2 in the square](people/2-square.jpg)
![3 in the square](people/3-square.jpg)
![1, 2 and 3 on a phone](people/phones.jpg)

- **All three are flat drawings (SVG), like the people in the app today.** A3's people can be that too (see B2).
- Drawn by the scripts in `people/mockup/`: render the square without people (`art/draw.py square` today; it was `scene.py G 2`, then `draw.py G 2`), then `sheet.py <that picture>` and `shot.cjs <names>`.

## B2: every screen, in dark wood again (2026-12-22)

Adam, on B1: "too much cream. I think removing the dark brown was a bad choice. [...] I think the old landing page looked better. [...] Just keep it like it was, but update it with the current look of the art design. [...] And the people you showed me in W251, okay, I approve."

![Phones: the square, the Caravanserai's two rooms, the Signal Tower's two rooms](screens/phones-1.jpg)
![Phones: Your House, the Market, a lesson, Settings, the landing page](screens/phones-2.jpg)

| On a computer | |
|---|---|
| ![The square](screens/square.jpg) | ![The Caravanserai's courtyard](screens/court.jpg) |
| ![The Caravanserai's common room](screens/common.jpg) | ![The Signal Tower's ground floor](screens/ground.jpg) |
| ![The Signal Tower's lamp room](screens/lamp.jpg) | ![Your House](screens/house.jpg) |
| ![The Market](screens/market.jpg) | ![A lesson](screens/lesson.jpg) |
| ![Settings](screens/settings.jpg) | |

![The landing page](screens/front.jpg)
![The landing page on a phone, top to bottom](screens/front-phone.jpg)

**What stays:** every place and what it does, the cartoon spirit, each guild's color, and A3's drawing of the square with its small cream signs. The halls have the two rooms of [ADR 0070](../../decisions/0070-two-rooms-in-each-hall.md) and the house is [ADR 0069](../../decisions/0069-your-house-seen-from-the-corner.md)'s, both accepted.

**The rules of the look:**
- **Bars and panels are dark wood** with cream words, cut corners, a dark line and a lighter line inside it. Buttons and the signs inside a hall are a lighter wood. Titles are in Rakkas (OFL 1.1), text in Alegreya Sans as today. No glow, gradient, blur, pill or all-caps label.
- **Cream is for two things only:** the small signs on the square, and paper (the landing page's letter and pinned notes).
- **Gold is what to do next.** The rest is the place's own color. Light red text is a price you can't pay yet, or deleting your account.
- **The landing page is today's page**, `welcome/`: same order, same words, same trail, letter, notice board and arched questions. New are the four pictures, the lettering, the flat boards, and Nour.
- **The people are A3's**, the ones Adam approved. They are the same models, turned into flat shapes (SVG) by a script, so the app can paint, dress, dye, turn and move them with no picture files.
- **Settings** has two columns on a computer, one on a phone. **The Market's wares** are drawn as things, not on a figure.

![One person taken apart: other clothes, the back, four directions, walking](people/turn.jpg)

**Only examples:** the names, the note, the amounts, "Sea-blue sofa" as a ware, and the lesson's two words. Indigo dye costs 60 in the game; it shows 30 here so one price can be paid.

B1, the same screens on cream boards with another landing page, was refused; it is in git at `f1d2911`.

## A3: the approved look, with new signs, paths and people (2026-12-22)

Adam: "I dont like the signs tho and i think we should add some kind off routes the the areas you canc go to to indicate that", then: "Good. Now i noticed the character models are still to round and thats what i think makes them lookvibecoded, rwork them".

![The people, close up](A3-people.jpg)
![The square with eight friends](A3-friends.jpg)
![Only you and Nour](A3-quiet.jpg)
![On a phone, with friends and without](A3-phones.jpg)
![The whole square without the panels](A3-whole.jpg)

- **People are cut, not blown up.** No ball heads, ball hands or tube arms: every part is a faceted shape with flat sides. The heads are smaller and the legs longer, the faces have a jaw, a nose and brows, and the pink cheek dots are gone.
- **You can tell each one by the outline alone:** a braid, a brimmed hat, a wrapped scarf, a robe, a vest, a wide or a narrow build, and a pose each (hand on hip, waving, arms folded) instead of ten copies of one doll. You keep the teal coat; Nour keeps the blue robe, gray hair and lantern.
- **One sign for every place:** a post, a round badge in the place's color with its picture, and a small cream board with its name. The names are real text laid over the drawing.
- **Brick paths** run from the plaza to the six places you can enter. The two empty plots have none, so a path always means "you can go here".


## A2: A with an open plaza (2026-12-22)

Adam: "A is the best. But i i think that we neeed apace out a little bit. Think about other games that have a public lobby. They have more space in the center for people to stand."

![A2 with eight friends in the square](A2-friends.jpg)

- **An open round plaza**, about three times as wide as the compass circle it replaces. All eight friends the square shows at most (`FRIEND_SPOTS`) stand in it with room to spare, and on a phone they all fit in the first view.
- **The buildings moved to its edge** and are drawn about a fifth smaller; the people stay the same size. Benches, lamps and plants sit on the rim.
- **Why:** a lobby should hold the most players it can have ([Epic's lobby guide](https://dev.epicgames.com/documentation/fortnite-creative/building-pregame-lobbies-in-fortnite-creative)), and people like to stand and sit at the edges of a square ([Strong Towns on Jan Gehl](https://www.strongtowns.org/journal/2020/6/22/its-in-the-edges)). No source found gives sizes for a game lobby; the proportions are ours.
- **The friends are examples.** In these pictures the Quests panel still covers the right side on a computer; [ADR 0070](../../decisions/0070-two-rooms-in-each-hall.md) (accepted) already folds it into a bar.

## The three samples

Adam: "Should still be cartoony, just redrawn. Like the house we rebuilt before. Give me 3 different samples of what you think i mean and ill choose what i like." The house he means is [home-v1](../home-v1/README.md).

All three keep the city, its places and the real screen's buttons, quests and signs. Every building, figure and prop is a new model. Each sample is one screen, the square, on a computer and a phone.

| | Seen from | Line | Color and light |
|---|---|---|---|
| **A. From the corner** | above and from the corner, like Your House | thin, even, dark brown | flat light and dark sides, daylight |
| **B. Crooked storybook** | the front, as today | thick, uneven, like a brush | bright, leaning shapes, banded sky |
| **C. Lamplit evening** | the front, a little above | none: flat shapes | dusk, windows and lamps lit |

![A, from the corner](A.jpg)
![B, crooked storybook](B.jpg)
![C, lamplit evening](C.jpg)
![The three on a phone, A, B and C](phones.jpg)

Today, for comparison:

![Today's square](today.jpg)

## Not settled yet
- **The panels in A3 and earlier** are an earlier trial (flat wood). B2's boards take their place.
- **Signs moved** to stand by the paths, and the view shows no sky.
- **The traveler's clothes.** Players dress their traveler, so every hair, garment and hat in the app has to be modeled for the new body (#1019 to #1022); `mockup/people.py` shows only ten examples.
- **Faint gray smudges** on the first three samples (gone in A2) are the current app's texture showing through the trial, not part of the drawings.
- **Still pictures only.** Lit places are not drawn, and walking only as single steps.
- **How it would ship** is [ADR 0071](../../decisions/0071-the-city-in-pictures.md), accepted: pictures for the places, SVG for the people.

## How they were made
Simple models in Blender's Python module (`bpy` 5.3.0), photographed as flat color, corners, depth and shadow, then inked and colored in Python. All shapes are our own. The scripts that draw the places are in [`art/`](../../../art/README.md) since #1036, without the people in the square; `mockup/` keeps `people.py`, the people, and `sheet.py`, their close-up.

**The pictures on this page** were drawn when those scripts were still in `mockup/` (in git at `31535c49`): A3 is `D` there, `E` without friends; `scene.py D 2` then `draw.py D 2` wrote the picture into `out/`, and `rooms.py court w 2` then `draw.py court-w 2` a room (`p` for the phone). The names, bars and panels are a web page over those pictures: `node screens/shoot.cjs [names]` photographs it at both sizes, once `out/` holds every picture: `rooms.py` then `draw.py` for `court`, `common`, `ground`, `lamp`, `house_room` and `market` (`w` and `p`) and `wares` (`w`), and `scene.py G 2` then `draw.py G 2` for the square (`4`, with `save(…,2)` in `draw.py`, for the sharper one shown here); a missing one leaves a gap with no error (its fonts, copied into `screens/fonts/`, are not in git). The people come from `figs.py`, one SVG each; `turn.py <file.svg>` draws one taken apart, turned and walking (both need `opencv-python` too), and the landing page from `node app/front.cjs <built app> out`, which lays `app/front.css` and the new pictures over the real page. Needs `bpy`, `numpy`, `scipy`, `OpenEXR` and `Pillow`. `app/run.sh <empty folder> "look [DE]"` then photographs it in a throwaway copy of the app, on a computer and a phone.
