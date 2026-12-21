# The city redrawn: three samples (2026-12-21)

**Status:** three samples for Adam to choose from. Nothing in the app changed.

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
- **Faint gray smudges** on the house and tower are the current app's texture showing through the trial, not part of the drawings.
- **Still pictures only.** The figures are part of the picture here; the traveler's clothes, friends, lit places and walking are not drawn.
- **How it would ship is open.** The app paints in the browser with no image files ([ADR 0025](../../decisions/0025-city-painted-in-the-browser.md)); these are pictures, about 350 to 550 kB each as JPEG with the panels. The chosen look needs its own decision, with size and iPhone memory measured.

## How they were made
`mockup/`: simple models in Blender's Python module (`bpy` 5.3.0), photographed as flat color, corners, depth and shadow, then inked and colored in Python. All shapes are our own. `scene.py A 2` writes the passes and `draw.py A 2` the picture, both into `mockup/out/`. Needs `bpy`, `numpy`, `scipy`, `OpenEXR` and `Pillow`.
