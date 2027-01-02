# Haggle's screen (#1962)

**Status:** layouts for the builder, not a new look. What stays: the Market's picture, the dark-wood board, and the app's own parts (`PlaceScreen`, `Panel`, `Button`, `StepBack`, `WareThing`, `PlaceWait`, the Settings switch, the leaving line). New: five small marks, a speaker on "Hear again", a field for the number, and the box that says right or not. The merchant is not drawn: that would be a new picture, which Adam chooses.

| Sheet | Shows |
|---|---|
| [stall-390](stall-390.jpg), [stall-large](stall-large.jpg) | the stall before and after a haggle; text at 200% |
| [play-390](play-390.jpg) | the start and the five prices |
| [end-390](end-390.jpg) | the end, refusals, too few numbers, loading, failed |
| [number-keys](number-keys.jpg) | the field and its button over a phone's number keys |
| [all-320](all-320.jpg), [large-320](large-320.jpg), [large-390](large-390.jpg), [computer-1280](computer-1280.jpg) | other widths, and text at 200% |

`src/haggle.css` can be taken whole. `src/main.tsx` holds the markup it expects. The Arabic word and its spelling in Latin letters are stand-ins for the deck's own, and the gray keys on the sheet are a stand-in for the phone's.

## The stall

- Under each price, in `.market__price`: quiet underlined **Haggle** (`market__haggle`, 44 px tall, `data-ware`), read out as "Haggle over Scholar's robe". Also where gold is short. Not on a ware that is yours.
- The line over the wares: "Five wares a day. Gold only, earned by learning. You can haggle over one of them each day."
- After today's haggle, no ware has Haggle, and the line ends: "You haggled over one today: Scholar's robe. You can haggle again tomorrow."
- Won: the button says 144, with "Was 180" under it (`market__was`). Lost: 180, as before.
- Pressed: that Haggle is busy while the stall is read again.
- Said on the ware (`.market__said`): `price changed`, "Nothing was bought: the price is 180 gold again." Haggled elsewhere: "You already haggled today, in another window."

## Every haggle board

Title left; the ware's name, a coin and its price right (no price when won). The way back is "← Market". In this order:

1. **Loading:** the ware, "Reading the merchant's prices…" **Failed:** "The merchant's prices couldn't be read. Check your connection." **Try again**
2. **Start:** the ware; "The merchant says five prices, one at a time. Type each one as a number. Catch 3, and you pay 144 gold for it today, not 180."; small: "One haggle a day. Leaving before the end doesn't use it up."; if both are learned, "He says them in" Arabic / Morse code, remembered; the switch "Show it in writing"; **Start**
3. **A price:** "Price 3 of 5" and the marks; "Hear again"; the switch; the writing, if on; "Which price did he say?"; the field and **Answer**. While the recording loads the button is busy and says "One moment…". Nothing typed: "Type the price as a number first."
4. **Can't play:** "The recording couldn't play, so here it is in writing.", the writing, the field. No "Hear again", no switch.
5. **Right:** green box, a tick, "Right: 50", the writing. **Not right:** cream-lined box, "Not 15. He said 50.", the writing. "Hear again" stays, the switch goes. **Next price**; after the fifth, **See your price**.
6. **Back in the middle:** the app's own line, "This round isn't finished. Keep playing, or go back again to leave without it."
7. **The last answer on its way:** title "4 of 5 caught", the marks, the ware, "Settling the price…" **Lost on the way:** "No answer came, so the price isn't settled yet. Check your connection and ask again. This haggle still counts only once." **Ask again** (the same key)
8. **Won:** "4 of 5 caught", the marks, the ware, 180 struck through and a large 144, "That's 36 gold less. The price holds today, for one purchase." **Back to the stall**
9. **Lost:** "2 of 5 caught", the marks, the ware, "It takes 3 to bring a price down, so this one stays at 180 gold. You can haggle again tomorrow." **Back to the stall**
10. **Refused:** title "No new price", the ware, one line, **Back to the stall**
    - `haggled today`: "You already haggled today, in another window, so the price stays at 180 gold."
    - `not for sale today`: "It's a new day, and this is no longer on the stall. This haggle didn't count: you can haggle over one of today's wares."
    - `already owned`: "This is already yours. This haggle didn't count: you can haggle over another ware."
11. **Too few numbers:** the ware; "The merchant says prices, and you type the number. First you need a few numbers:"; then each subject the player learns:
    - "**In Arabic, 5 numbers.** You have met 2. One to ten are under "Counting", at the coffee corner." **To the Caravanserai**
    - "**In Morse, 2 digits.** You know the 5. The 9 comes in Lesson 26." **To the Signal Tower** (brown when it is the second)

The Market knows no subject: each hands over its sentence, its link and the writing of a price. The Arabic sentence must name a place that raises the count. If only words from the word path count as met, point to the innkeeper's table instead. Morse digits come in this order: 5 (Lesson 23), 9 (26), 2 (27), 3 (29), 8 (30), 4 (33), 7 (34), 1 (36), 6 (38), 0 (39).

## Sizes and colors

- Board: 34rem wide at most, centered. On a phone it starts right under the way back, higher than the stall's, to leave room for the keys. From 900 px wide and 600 high it stands `min(12svh, 8rem)` lower.
- Marks: 28 px, 8 px apart, growing with the text. To come: dashed ring, `--board-dash`. Now: 3 px ring, `--cream`. Caught: tick on `--green`. Missed: dash on `--board-deep`. Each has hidden words, so color never says it alone.
- Writing: `--board-deep`, `--text-xl`; Arabic 36 px. A Morse digit's five marks never split; digits wrap.
- Field and **Answer** share a row. In a board under 8em wide (320 px with text at 200%) the button goes under the field, so that 800 shows whole.

## Behavior

- The number is nowhere in the page before the answer, not in a label or attribute either, unless the writing is on.
- The field: `type="text"`, `inputmode="numeric"`, three figures at most, a real form, so Enter answers.
- **Start** and **Next price** put the focus in the field within the same press: a phone opens its keys only then. After an answer the focus goes to **Next price**; at the end, to the title; back at the stall, to that ware.
- The box that says right or not takes the form's place. With the writing on, **Next price** can land where **Answer** was: let it take no press for the first 300 ms, so a double tap doesn't skip the verdict.
- The speaker's waves move while it sounds, and stand still with reduced motion.
- No clock, no "only today", no "so close".

## Look again

From the repo's root:

```
npx vite --config docs/design/haggle-v0/src/vite.config.ts docs/design/haggle-v0/src
node docs/design/haggle-v0/src/shot.cjs <out> [sizes] [states]
```

`shot.cjs` takes each state at 320, 390, 1280, and with `L` at 200% text (also 360, 768, 844, 1920), and reports cut words, sideways scrolling, targets under 44 px, and a field or button behind the keys. `sheet.py` puts pictures on one sheet.
