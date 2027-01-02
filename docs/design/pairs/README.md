# Pairs (#1913): how it looks

**Status:** the approved B2 (dark wood) on one more screen, for the builder. Nothing in the approved look changes. One small drawing is added to the tower's ground floor: four cards on the rug. [Beside the approved screens](0-beside-approved.jpg).

Pictures: [the sign, phone](1-sign-phone.jpg) and [computer](2-sign-computer.jpg); [start and result, phone](3-start-result-phone.jpg) and [computer](7-start-result-computer.jpg); [the table, phone](4-table-phone.jpg), [320 px and large text](5-table-320.jpg), [computer](6-table-computer.jpg).

[`mockup/pairs.css`](mockup/pairs.css) is written to be taken over, with `card-open.svg`, `card-found.svg` and `floor.svg`; the sizes below are in it. The screen's markup is in [`main.tsx`](mockup/main.tsx), on the app's own parts. To see it, run from the repo's root `npx vite --config docs/design/pairs/mockup/vite.config.ts docs/design/pairs/mockup`; the addresses are in `shot.cjs`.

## The sign

| | Wide picture (1920x1080) | Tall picture (780x1688) |
|---|---|---|
| Station point `pairs` | 960, 770 | 395, 1176 |
| Cards (`floor.svg`), center and width | 960, 722; 200 | 408, 1124; 140 |
| Phone's tap box, `BY_HAND.ground.taps.pairs` | | 356, 1092, 478, 1161 |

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
- Arabic has its own part, at the end.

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

## Arabic (#1914)

The same table in the Caravanserai, with its own dark red. Pictures: [beside the approved screens](arabic-0-beside-approved.jpg); [the sign](arabic-1-sign.jpg); [start and too few](arabic-2-start.jpg); [the table, phone](arabic-3-table-phone.jpg), [320 px and large text](arabic-4-table-320.jpg), [computer](arabic-5-table-computer.jpg). To see it: the same command, `/arabic.html`; the addresses are in `shot-arabic.cjs`.

**To take over:** [`mockup/arabic.css`](mockup/arabic.css) goes into `pairs.css` as one block before "The result", in place of its `.pairs__letter:lang(ar)` rule; `card-open-arabic.svg` goes to `src/core/art/` (`theme-colors`: `guild-arabic-ink`, `board-line`, `cream-pale`). Everything in it is for Arabic only, but `.pairs`, which puts the screen in a 760 px column in the courtyard as it is at the tower. It adds 8 card sizes to `design-scale`'s count for `pairs.css`, as Morse's do.

### The sign

| | Wide picture | Tall picture |
|---|---|---|
| Station point `pairs` | 1317, 770 | 400, 1181 |
| Station point `well`, its sign moved right, off its middle | 1650, 769 (was 1590, 769) | 655, 1090, as it is |
| Cards (`floor.svg`), center and width | none: `--cut: 0`, any point | 502, 1138; 116 |
| Phone's tap box, lower than its cards so its name tag clears your figure at 375x553 | | 430, 1106, 546, 1210 |

- Last in order, after the echo well, and beside it in both pictures. Icon, cards and locked look are Morse's. Of the other signs only the echo well's moves, 40 px at 1280x720, still on its well.
- On a computer no cards lie on the floor: the fountain's sign would cover them, and the sign is what is pressed. On a phone they are.
- Notes: "Match words to their sounds"; with letters only, "Match words to their first letters"; locked, the too-few line.
- At 1280x720 the sign is 8 px clear of the nearest milestone, 7 px of the echo well's sign, and its badge 2 px below the fountain's sign. At 1024x768 the badge overlaps the bottom of the fountain's sign by 13 px; no word is covered. `inn-rooms` doesn't check signs against signs at that size.
- **In the tests:** `boxOnScreen` in `tests/room-boxes.ts` works out a thing's box from its sign's point, so with the well's sign moved by hand it would measure the well 40 px off. It must place the box from the picture's own numbers; that changes nothing for any other thing.

### What a card shows

| State | Sound card | Word or letter card |
|---|---|---|
| Open | speaker; with writing on, or when it can't play, the romanization and under it the Hebrew letters | the word with its marks, or the letter, larger |
| Found | the same with the meaning under it; with writing on, the speaker moves to the top left, level with the tick | the word or letter, its meaning under it |

| Line | Type | 320 px | 390 px | 1280 px |
|---|---|---|---|---|
| Arabic word, open | `--font-arabic`, line 1.5 | 36 | 47 | 61 |
| Arabic letter, open | the same | 49 | 63 | 81 |
| Word or letter, found | the same, line 1.25 | 24 | 31 | 40 |
| Romanization and Hebrew, open | the app's font and `--font-hebrew`, 800, line 1.1 | 14 | 18 | 22 |
| The same, found | line 1.05 | 12 | 16 | 21 |
| Meaning | the app's font, 800, line 1.05 | 12 | 14 | 18 |

- These are the most; `FitWord` makes a wider word smaller. Word, romanization, Hebrew and a word's meaning each go in one. A letter doesn't: that is how the style knows it.
- **Open cards:** `#8F3524` (`--guild-arabic-ink`, the hall's own tabs and badges), cream `--cream-pale`: 7.2 to 1. Not `--red`, which passes too (5.5) but means a wrong answer in the lessons; `--guild-arabic` fails (4.0).

### In the code

- `Pair.sign` and `Pair.meaning` become `ReactNode`; the names a screen reader says stay strings. `.pairs__face` gets `data-lang={pair.lang}`.
- `written`: `<span class="pairs__said">` with `<span><FitWord>latin</FitWord></span>` and `<span lang="he" dir="rtl"><FitWord>hebrew</FitWord></span>`.
- **A word's meaning on the card:** split at ";", drop repeats, keep the first, and add more while all of it has at most 20 characters. A first one over 20 loses its bracketed note. `onCard` in `arabic.tsx` does it. Dictionary meanings run to 150 characters, which no card holds. Put `softHyphens` on it.
- **A letter's meaning:** `<ArabicText>` of "bāʾ, as in باب (door)", with a no-break space in "as in" and the word's first meaning only. `deal.ts` has the romanization there today.
