# The economy: samples to choose from (2026-12-26)

**Status:** waiting for Adam to choose. Samples for [#1609](https://github.com/Adamzvulun/Liron/issues/1609): three of a dice table, three sets of rare things. Nothing is built.

## The dice table ([all three](dice-sheet.jpg))

| | In one line |
|---|---|
| [A, the table from above](dice-A.jpg) | The bets and stakes are places on the wood, and your coins go on them. |
| [B, across from Abu Sami](dice-B.jpg) | A regular from the Arabic story throws under his cup and calls the dice to you. [Its states](dice-states.jpg). |
| [C, the inlaid board](dice-C.jpg) | All 36 ways the dice can fall are laid in the wood, and a brass peg marks the sum. |

Each phone picture shows the dice called and still under the cup; each computer picture shows the cup lifted. "In Morse" changes the call from Arabic to taps.

## The rare things ([all three](rare-sheet.jpg)), 14,000 gold a set

| Price | [A, grand furniture](rare-A.jpg) | [B, what friends notice](rare-B.jpg) | [C, things that do something](rare-C.jpg) |
|---|---|---|---|
| 3,000 | Courtyard fountain | Gray mare | Brass sky clock |
| 2,500 | Canopy bed | Embroidered thobe | Little railway |
| 2,000 | Long divan | Gazelle | Shadow theater |
| 1,800 | Pearl cabinet | Star coat | Gramophone |
| 1,500 | Lamp tree | Field radio | Telegraph table |
| 1,200 | Carved screen | Peacock | Telescope |
| 1,000 | Lemon tree | Tasseled parasol | Moonflower |
| 1,000 | Standing loom | Inlaid drum | Clockwork songbird |

The prices are the same in each set, so the choice is about the kind of thing.

**What stays:** the city's drawing, people and light (A3), the house, the Market's picture and board, dark wood, the type, colors and buttons (B2).
**What is new:** the dice table and Abu Sami's look, the 24 things, a "Rare things" board at the Market, "See it with you", and the house after sunset.

## To make them again, in `src/`

`dice.py` and `rare.py` hold the drawings, made with the kit in `art/`: `xargs -P4 -L1 python draw.py < scenes.txt` (Python with `bpy`). `pages.cjs` and `style.css` hold the screens. Then `node shoot.cjs` (Playwright; it names cut-off words and targets under 44 px) and `node sheets.cjs`. Both need the three `@fontsource` packages: if `node_modules` lacks them, set `FONTS` to a folder that holds them, or the text silently falls back to another font.
