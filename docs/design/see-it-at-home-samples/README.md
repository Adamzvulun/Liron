# See it at home: three samples for wallpaper (2026-12-27)

**Status:** waiting for Adam to choose (#1418, find 113). Nothing here is in the app.

**The fault:** in the Market, "See it at home" shows your whole room in a small card. The paper on the wall is 27 px high on a phone and 33 px on a computer, too little to judge a pattern. It is still so on `dev` at 8fe02413. A floor fills most of the same picture and reads well, so A and B leave floors exactly as they are.

**What stays in all three:** the approved room, colors and dark wood, the words, and buying in one place: you go back to the wares and press the price there, as today.

![On a phone: today, A, B and C](phone.jpg)
![On a computer: today, A, B and C](computer.jpg)

| | What you see | Paper's height, phone / computer | To build | Risk |
|---|---|---|---|---|
| **A. A closer look** | The same card. The picture steps up to the corner by the window, and you stand there. | 69 / 84 px | Smallest: one new view for wallpaper, and its test. | Low. You no longer see the room's far end. |
| **B. The pattern beside it** | The room as today, and a piece of the wall seen straight on: under it on a phone, beside it on a computer. | 125 / 284 px | Medium: a second picture, a wider card on a computer, and layouts for large text and a phone on its side. No new art. | Medium. The card is taller: at 320 × 640 the last line is partly under the button until you scroll. On its side, a phone needs its own layout. The big piece is a little soft on a computer. |
| **C. Your whole room** | The full screen is your room, with your own furniture. A small board has the name and price. | 84 / 117 px | Largest: a new screen with its own loading, failure and large-text states, and sliding by finger on a phone. | Highest. Furniture can hide the paper, most of all the zellige band. The wares are out of sight. Floors would open this way too, and furniture should follow. |

**Recommendation: A.** The paper is two and a half times as high, all three patterns can be read, and nothing else changes. It is also how the card already shows furniture: close, with you beside it. B shows the pattern best, but as a piece of paper more than as your room. C is the truest to your own room, and the one to take if you want to see the paper with your things.

## The other two wallpapers, and a floor

![Zellige tiles and sea-wash in A, B and C, on a phone](other-patterns.jpg)
![Terracotta floor on a phone](floors.jpg)
![Terracotta floor on a computer](floors-computer.jpg)

## How the pictures were made

The real app at 8fe02413 with made-up player data, at 390 × 844 and 1440 × 900, twice as sharp. The code was changed only for the pictures, then put back. The single shots are beside this page (`today-phone.webp`, `A-phone.webp` and so on).

- **A:** for a wallpaper, `WarePicture.tsx` shows the stage from 596, 0, 700 wide and 525 high, with you on square 3, 1.
- **B:** a second drawing of the same wall picture, from 1276 across, turned flat: 440 × 192 on a phone, 256 × 192 on a computer. From 900 px the card is 860 px wide, in two equal columns.
- **C:** the saved room with the new wallpaper, drawn as Your House draws it. On a phone it fills the space between the way back and the board. In the picture it doesn't slide yet.

The Market's own code didn't change, so the choice doesn't depend on #1630. Whichever is chosen, build it after that lands.

**Not checked:** Safari, a real phone, a screen reader, and the loading and failure states of B and C.
