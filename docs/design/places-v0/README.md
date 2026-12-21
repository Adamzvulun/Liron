# Your House, the halls and the square: as they are now (2026-12-21)

**Status:** the "before" pictures. The plans they led to: [the halls and the square](../places-v1/README.md) and [Your House](../home-v1/README.md). Adam finds Your House flat, small and "too 2D", and the Caravanserai, the Signal Tower and the lobby "too cramped and messy".

Taken from the production build with a made-up player, at 1280 × 720 and 412 × 839 (Pixel 7).

![The square, Your House, the Signal Tower and the Caravanserai on a wide screen](before-wide.jpg)
![The same four on a phone](before-phone.jpg)

## What the pictures show

| Place | Wide screen | Phone |
|---|---|---|
| The square | The Quests panel covers half of the Caravanserai and the Market's upper part. It repeats the daily goal that the top bar already shows. | The Signal Tower's sign and both signposts are cut off at the edges. The bottom bar breaks "CARAVAN / SERAI" in the middle of the word. |
| Your House | The room is a box with rounded corners in the page, 1,108 × 623 px, with its title above and eight buttons below; the page is 1,061 px tall. The blurred room behind it stops at a hard line, with wood below. | About 40% of the room's width shows at once. The rest of the page is a stack of buttons. |
| Signal Tower | Five signs share the bottom third. Instant Recognition's sign touches the Radio Room's, whose text is cut off by the screen's edge ("Trial: The Far Statio"). The rank banner's text is very small. | 1,738 px tall: the painting, then seven boxes in one column. |
| Caravanserai | A story card and seven signs over the painting. The Coffee Corner's sign covers the foot of the rank banner. | 1,819 px tall: the painting, then nine boxes in one column. |

**Not shown:** the walk in Your House. The key presses in this run didn't reach the room, so the avatar never moved. What the code does is in HANDOFF 245.

## Taking them again

A throwaway spec in `tests/e2e/` (delete it after): `signedIn(page, [], [], { unlocked: 12, met: [...'KMURESNAPTLW'], trials: [1] })`, then `/`, `/house`, `/signal-tower` and `/caravanserai`, with a full-page picture where the page is taller than the screen. To see the walk, focus the room (`getByRole('group', { name: /^Your room/ })`) before pressing the arrow keys, or click a cell as `tapCell` does in `home.spec.ts`.
