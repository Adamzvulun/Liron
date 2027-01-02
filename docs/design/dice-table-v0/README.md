# The dice table

**Status:** the look is Adam's choice (sample B, with the graph of sample C on "How it works"). These pages draw every state of it for #1964.

**What stays from sample B:** the scene, the sign on the table, the board, its parts and their words. **What is new:** the states it lacked, "How it works", and the way in.

**What differs, and why:**
- The dice show the number on top only. The sides are toned down with pale pips, because white sides read as numbers too.
- The call is two numbers set apart, as in the recordings, without "and", on a line of its own.
- Under the cup, the gold and the rounds stay as before the throw, and the bets not chosen look off.
- "How it works" is a quiet button beside the average, in the style of "In Morse". The average wraps to two lines on a phone to make room.

## The pictures
| | |
|---|---|
| [A round, 390](round-390.jpg), [trouble and closed, 390](trouble-390.jpg) | every state |
| [Every state, 320](all-320.jpg), [1280](computer-1280.jpg) | |
| [200% text, 320](large-320.jpg), [200% text, 390](large-390.jpg) | |
| How it works: [phones](how-it-works-phone.jpg), [1280](how-it-works-computer.jpg), [200% text](how-it-works-large.jpg) | a dialog |
| The way in: [phones](way-in-phone.jpg), [computer](way-in-computer.jpg) | the real app, with the sign tried in it |
| Beside sample B: [390](beside-sample-phone.jpg), [1280](beside-sample-computer.jpg) | |

## To build from
`src/dice.css` uses only the app's tokens and parts, and can be taken over whole; `src/pages.cjs` has the words, the class names and the order of each state. Its Arabic words are stand-ins: show the deck's own.

**Which picture when** (`src/assets/dice/table.json`, `pictures[0]` for a computer, `[1]` for the column):

| State | Picture |
|---|---|
| before a bet, waiting, called, the answer lost, a bet refused, too little gold | `cup` |
| the cup lifted | `lifted` + two faces from `dice`; after a loss also `calm.file` at `calm.box` |
| closed: `goal` | `closed` |
| closed: `rounds`, `down` (the last round's result stays first, on `lifted`) | `today` |
| reading, or couldn't read | none: the color `ground` |

**A die's face.** The `dice` sheet has six columns (the face, 1 to 6) and two rows (left die, right die), each `dice.cell` big. Its cell's top left corner lies at `dice.left` or `dice.right` in the picture's pixels. Left is the first number called. Load the sheet with the table, so nothing pops in at the lift and no request tells the throw. The shadow is in the piece. With reduced motion the pictures change at once; nothing here moves.

**Behavior.** No bet is chosen on the first visit; after a round the last one stays. The gold and the rounds left change at the lift. Back under the cup asks nothing: the round stands. A lost answer is asked for again as the same round, never a second bet.

**Layout.** One column up to 30rem (and no wider than 112vh, so the gold-only line is on the first screen); from 63em wide and 5:4 the picture fills the window and the board, 24.5rem, stands 24px from the right. The sign's text lies on the drawn board and grows over it with larger text.

**How it works** is the app's `DialogPanel` (kicker "Dice with Abu Sami", button "Back", `settle`) with `.dice-info` inside. The numbers come from `content/core/dice.json`. The graph is a list: each column reads out as "6, under 7: 5 of 36 ways", and the bets differ by mark as well as color.

**The way in** is a station `dice`, "Abu Sami's dice", in the common room, as Pairs is in the Tower (#1913): by hand in `layout.ts`, for `common`:

| | Computer (1920 × 1080) | Phone (780 × 1688) |
|---|---|---|
| the sign's point, `dice` | 1030, 768 | 411, 934 |
| the tray's middle, `diceTray` | 1022, 702 | 412, 945 |
| the tray, `floor` in `table.json` | 200 wide | 140 wide |
| what you tap | the sign | 347, 888, 475, 980 |
| your figure, `you` | | 398, 1250 (was 398, 1112) |

The note under the title before the goal: "Opens at today's goal".

## To draw them again
`node src/shoot.cjs src <folder> [sizes] [states]` takes the pictures and names each cut word, sideways scroll, target under 44 px and gold-only line off the first screen. `src/sheet.py` lays them on a sheet.
