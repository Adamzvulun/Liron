# The keying desk on one screen (#1557)

**Status:** built (`send.css` under `src/subjects/morse/send/` holds the layout). The look and the pieces are the approved ones (dark wood, B2 in [redrawn-v0](../redrawn-v0/README.md)); only sizes, spacing, the buttons’ order and how a long text moves are new.

On a phone the station fills the screen exactly, so there is nothing to scroll. All above the key has one height from the start, and the key takes what is left.

![Phones, before and after](phones.jpg)
![Sideways](sideways.jpg)
![200% text at 320 x 568](large-text.jpg)
![A long text moving along](moving.jpg)
![On a computer, the Lamp Signal](computer.jpg)

## The layout

| Where | Query | Layout |
|---|---|---|
| Phone, and any short screen | `(max-width: 640px), (max-height: 500px)` | the page is a column, at least `100svh`; the key grows into the rest, never under 112 px |
| Tall phone | `min-height: 701px` | the key is 200 px and the desk stops growing |
| Sideways | `(max-height: 500px) and (orientation: landscape)` | words and buttons left (6 parts), key right (5 parts), the sentence beside the way back |
| 320 wide | `max-width: 359px` | 8 px at the sides, so three buttons keep one row |
| Large text | `@container (max-width: 11rem)` | about 150% text and up at 320 px |

**Rows of letters in sight:** 2. In the drills, Lamp Signal and wherever no sentence stands right above the desk: 3 from 620 px high, 4 from 760. In the radio rooms: 3 from 760. On a computer: 2.

**“There is more”:** on a computer, and on a phone from 701 px high, the tops of the next letters show under the window (24 px, when the text is longer than it). On shorter phones and sideways that room would come off the key, so only a thin strip is left, too thin to show a letter.

## How a long text moves

1. The window shows whole rows. The row being keyed is on top, with the next one under it. Where three or more rows show, it is the second, so the row just keyed stays with its marks.
2. When the letter to key changes, the window waits 300 ms and then glides, so the last letter's mark is seen. If the new letter is out of sight, it moves at once.
3. Start over glides back to the first row. Turning the phone puts the row back in place.
4. The glide is CSS (`scroll-behavior: smooth`); with reduced motion it jumps.
5. A finger, or the arrow keys once it has the focus, can look ahead; the next letter brings it back.

What the tower reads is one line. Its end stays in sight and older letters leave on the left. A finger, the mouse wheel or the arrow keys look back along it, and the next letter brings the end back.

## What keeps the key still

- The reading, the strip and the window have fixed heights.
- The wire's line has room for two lines whatever it says (four at large text). A very long name ends in "…".
- At the second try in Far Station and the radio room, a long missed reading is cut to its start and “…” inside its quotes on a phone, so Done stays on the screen. All of it is still read out. On a computer it wraps.
- A failed save is said inside the desk, between the timing strip and the key (sideways, in the left column above the buttons), small, and the text window gives it the room, so no key moves (#1413). “Key this” is out of sight meanwhile, except sideways. Sideways, in Sending where the row is wide enough, it stands in the top row, between the way back and the message icon (#1737). Where the window can’t make room, it goes under the desk instead: at very large text, and in the upright radio rooms at 320 px wide (and about 600) at normal text too, where on a 320 × 568 phone it is below the screen. On a 375 × 667 phone one Far Station turn (a one-row line) also has it below the screen. A replay’s own warning, a turn with no line to copy and the wire keep it outside the desk.

## What gives, and where

- **Start over is now first, then Hear it, then Done.** The middle button is right under the thumb: a slip there now plays the text instead of wiping it. Done is at least 16 px from the key.
- **Where the three don’t fit one row** (larger text), Hear it takes the first row alone and Start over and Done stand under it, so a slip off the key never wipes the line. The row is measured, not guessed from a width, and Tab follows what is seen. Your own news (Start over, Done) and the wire (Clear) have no third button: there the buttons keep to the two ends of the row, and the middle is empty (#1598).
- **"Turn 4 of 8…"** is out of sight up to 620 px high, sideways and at large text. It is still read out.
- **“Playing again: your road stays where it is.”** (a Lamp Signal or Far Station played again) goes the same way on the same screens: out of sight while the desk is there, still read out, and seen on the cards before and after.
- **"Key this"** goes where the sentence above already says so. The finale's sentence no longer repeats the reply the desk shows; it is still read out.
- **200% text at 320 x 568:** drills, words and Lamp Signal fit whole. In the other places the desk fits one screen, but the sentence above it doesn't fit with it: the player scrolls past the sentence, and Done can be under the edge until then (seen on the second try, and on your own news). **On your own news this is chosen** (#1675): at 320 x 568 and 393 x 659 the sentence, which says before you key that it goes to an AI, and a key at its full size leave no room for Done. Shrinking the key or moving that sentence under it would cost more than one scroll, after which Done is whole with the key and what was read. The strip is thin, the wire’s “Basma keys” takes two lines, and the letters to key don't grow, as today.
- **200% text sideways** wasn't asked: the letter and the key are side by side, and the page scrolls a little.

## Measured in the real app

Chromium, touch, key width x height in px. Everything fits with no scroll, Skip and Hang up too, and at 360 x 740 and 390 x 844 as well (not in the table).

| | 320 x 568 | 375 x 548 | 393 x 659 | 667 x 331 | 844 x 340 |
|---|---|---|---|---|---|
| Drill, words, Lamp Signal | 268 x 193 | 307 x 173 | 325 x 232 | 265 x 233 | 315 x 242 |
| Far Station, radio room | 268 x 178 | 307 x 158 | 325 x 213 to 233 | 265 x 233 | 315 x 242 |
| Your own news | 268 x 158 | 307 x 138 | 325 x 213 | 265 x 157 | 315 x 166 |
| Radio room, second try | 268 x 158 | 307 x 138 | 325 x 193 | 265 x 233 | 315 x 242 |
| Finale | 268 x 158 | 307 x 158 | 325 x 269 | 265 x 233 | 315 x 242 |
| Wire | 268 x 146 | 307 x 126 | 325 x 237 | 265 x 113 | 315 x 122 |

Ten words keyed at about 17 and 27 wpm: the key's box never changed, and the letter to key was in sight in every frame, at 320, 393, sideways and 200%.
