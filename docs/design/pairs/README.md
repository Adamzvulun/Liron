# Pairs (#1913): how it looks

**Status:** the approved B2 (dark wood) on one more screen, for the builder. Nothing in the approved look changes. One small drawing is added to the tower's ground floor: four cards on the rug. [Beside the approved screens](0-beside-approved.jpg).

Pictures: [the sign, phone](1-sign-phone.jpg) and [computer](2-sign-computer.jpg); [start and result, phone](3-start-result-phone.jpg) and [computer](7-start-result-computer.jpg); [the table, phone](4-table-phone.jpg), [320 px and large text](5-table-320.jpg), [computer](6-table-computer.jpg).

[`mockup/pairs.css`](mockup/pairs.css) is written to be taken over, with `card-open.svg`, `card-found.svg` and `floor.svg`; the sizes below are in it. The screen's markup is in [`main.tsx`](mockup/main.tsx), on the app's own parts. To see it, run from the repo's root `npx vite --config docs/design/pairs/mockup/vite.config.ts docs/design/pairs/mockup`; the addresses are in `shot.cjs`.

## The sign

| | Wide picture (1920x1080) | Tall picture (780x1688) |
|---|---|---|
| Station point `pairs` | 960, 770 | 395, 1176 |
| Cards (`floor.svg`), center and width | 960, 722; 200 | 408, 1124; 140 |
| Phone's tap box, `BY_HAND.ground.taps.pairs` | | 361, 1092, 455, 1161 |

- Signs in order: the gate when there is a trial, Lessons, Pairs, Instant Recognition. The cards are laid after the lamps, as `hall-cut` with `hall-spot` in it.
- Both points, `pairs` and `pairsCards`, are in `BY_HAND.ground.points` of `src/core/hall/layout.ts`, beside the tap box: the cards are laid in code, so no art script draws them. `tests/places-tower.test.ts` lists the points.
- Icon, two cards, on the 24 box of `ICONS`, stroke 2.5, round joins: `M2.5 6h8v13h-8zM13.5 6h8v13h-8zM6.5 12.5h.01M17.5 11v3`.
- Not open yet: the existing gray sign with the padlock, and the note "Pairs needs 4 letters. Learn 2 more in Lessons."

## The table

Cards stand in a `lesson__card wood-board`, with no heading in sight (keep one for screen readers). Gap `--space-3`; under 500 px wide, or low and wide, `--space-2`.

| Screen | 12 cards | 10 | 8 | Card with 12 |
|---|---|---|---|---|
| 500 px wide or more | 4x3 | 5x2 | 4x2 | 168x165 at 1280x720 |
| under 500 px wide | 3x4 | 2x5 | 2x4 | 79x98 at 320x568 (all in view), 102x128 at 390x844 |
| 500 px or more wide, under 600 high | 6x2 | 5x2 | 4x2 | 77x96 at 568x320 |
| under 15em wide (text 200% on a phone) | 2x6 | 2x5 | 2x4 | 122x153 at 320, scrolls down |

A card is 4:5, at least 72 px high, and no higher than lets every row fit. What is in it is sized by the card (`cqi`, `cqb`), so text in a card grows with the card and never leaves it.

| State | Ground and inner line | Besides color |
|---|---|---|
| Closed | `button-plain.svg`, the app's wood | one diamond (`--board`, line `--cream-soft`); every closed card is the same HTML |
| Open, a letter | `--teal`, `--cream-pale` | the letter, Rakkas, `--cream-pale` |
| Open, a sound | the same | a speaker; its two waves only while it sounds; with writing on, dots and dashes under it |
| Sound can't play | the same | the speaker with an x, and the writing even when the switch is off |
| Found | `--board-deep`, `--board-edge` | a tick in a `--green` circle, 22 px, 5 px in from the corner; the sound card shows its letter too |
| Two that don't match | as open | nothing: no red, no mark; they turn back |
| Keyboard focus | the app's ring | the ring itself |
| High contrast | closed 2 px line, open 5 px, found dashed | the same signs as above |

- Contrast: `--cream-pale` on `--teal` 4.5 to 1; `--cream` on `--board-deep` 14 to 1.
- `.` `,` `?` `/` `=` have their name under them ("the comma"), open and found.
- Writing: a dot is 1 unit, a dash 2.5, a gap 1. The longest sign, 17 units, fits at 320 px.
- Arabic (#1914): the word in `--font-arabic` with room for the marks, smaller over 7 characters, and the meaning under a found pair, on two lines if need be. Open cards there take a red copy of `card-open.svg`.

## Motion

| What | How |
|---|---|
| A card opens or turns back | the button holds still, the face comes round: `rotateY(90deg)` to 0, 180 ms, `cubic-bezier(.2,.7,.3,1)`. A card that is open and becomes found doesn't turn again |
| A found pair | both change at once when the second opens; the tick grows from .4 in 200 ms, after 180 ms. The sound plays to its end |
| Waves | 600 ms loop, the second 150 ms behind |
| Two that don't match | turn back at the later of 1200 ms after the second opened and 800 ms after the last sound ended |
| A second sound | stops the first |
| The result | at the later of 900 ms after the last pair and 400 ms after its sound ended |
| Dealing | none: the cards are there |
| Reduced motion | faces and tick change at once, the waves stand still; the waits stay the same |

## Start and result

- **Start:** two sample cards (64x80, a sound and a K), title, text, Settings' switch row between dashed lines, one gold button. The writing shows on the sample as soon as the switch is on.
- **Too few letters:** the samples, the title and the sentence; no button. The way back is at the top.
- **Result:** title; the turns in `--text-xl`, 800; the gold's line in a `role="status"` 3.2rem high, so "Play again" holds still; gold "Play again". No effects.
- **The gold's line:** paid, `CoinIcon` and the words in bold. Nothing this time, `lesson__note`. Lost, `lesson__warning not-saved` with a plain "Ask again", `busy` while it asks; this one is taller and moves the button down. On its way, "Checking your gold…" (**new words, not settled yet**).

## What the repo's tests will ask

`design-scale`: `.pairs__letter` is a letter that is the exercise. `theme-colors`: add the two card pictures. In `pairs.css`, mend the address of `button-plain.svg`.
