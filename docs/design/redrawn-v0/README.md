# The city redrawn: three samples (2026-12-21)

**Status:** Adam picked **A** and asked for more room; **A2** below is that version and waits for the last yes. Nothing in the app changed.

## A2: A with an open plaza (2026-12-22)

Adam: "A is the best. But i i think that we neeed apace out a little bit. Think about other games that have a public lobby. They have more space in the center for people to stand."

![A2 with eight friends in the square](A2-friends.jpg)
![A2 with only you and Nour](A2-quiet.jpg)
![A2 on a phone, with friends and without](A2-phones.jpg)
![A2, the whole square without the panels](A2-whole.jpg)

- **An open round plaza**, about three times as wide as the compass circle it replaces. All eight friends the square shows at most (`FRIEND_SPOTS`) stand in it with room to spare, and on a phone they all fit in the first view.
- **The buildings moved to its edge** and are drawn about a fifth smaller; the people stay the same size. Benches, lamps and plants sit on the rim.
- **Why:** a lobby should hold the most players it can have ([Epic's lobby guide](https://dev.epicgames.com/documentation/fortnite-creative/building-pregame-lobbies-in-fortnite-creative)), and people like to stand and sit at the edges of a square ([Strong Towns on Jan Gehl](https://www.strongtowns.org/journal/2020/6/22/its-in-the-edges)). No source found gives sizes for a game lobby; the proportions are ours.
- **The friends are examples.** The Quests panel still covers the right side on a computer; [ADR 0070](../../decisions/0070-two-rooms-in-each-hall.md) (proposed) already folds it into a bar.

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
- **The panels and signs** are an earlier trial (flat wood, Rakkas lettering, OFL 1.1), the same in all three. They follow whichever sample wins.
- **A moves some signs** (the Caravanserai's, the Signal Tower's) to sit under the turned buildings, and shows no sky.
- **Faint gray smudges** on the first three samples (gone in A2) are the current app's texture showing through the trial, not part of the drawings.
- **Still pictures only.** The figures are part of the picture here; the traveler's clothes, friends, lit places and walking are not drawn.
- **How it would ship is open.** The app paints in the browser with no image files ([ADR 0025](../../decisions/0025-city-painted-in-the-browser.md)); these are pictures, about 350 to 550 kB each as JPEG with the panels. The chosen look needs its own decision, with size and iPhone memory measured.

## How they were made
`mockup/`: simple models in Blender's Python module (`bpy` 5.3.0), photographed as flat color, corners, depth and shadow, then inked and colored in Python. All shapes are our own. A2 is `D` in the scripts, `E` without friends. `scene.py A 2` writes the passes and `draw.py A 2` the picture, both into `mockup/out/`. Needs `bpy`, `numpy`, `scipy`, `OpenEXR` and `Pillow`.
