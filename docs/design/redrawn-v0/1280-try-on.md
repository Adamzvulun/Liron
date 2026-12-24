# Try a ware on, or see it at home, before buying (#1280)

The look is [redrawn-v0](README.md) and its Market, unchanged. This page settles what opens after the tap, the way back, and where the button sits. The pictures are the real app on 2026-12-24, with a trial change that isn't committed. The code is the builder's, after #1288.

**In short:** the tap opens the app's own dialog over the Market. In it is the Wardrobe's mirror with your traveler in the ware, or a room with your own wallpaper and floor and the piece in it. One button goes back.

![On a phone](build/1280-phone.jpg)
![On a computer](build/1280-computer.jpg)
![On a phone on its side](build/1280-sideways.jpg)

## The words

| Ware | Button on the board | Its full name | Small line | Picture's description |
|---|---|---|---|---|
| Gear | Try it on | Try it on: Red tarboosh | Trying on | Your traveler wearing: Red tarboosh |
| Dye | Try it on | Try it on: Indigo dye | Trying on | Your traveler's tunic in: Indigo dye |
| Companion | See it with you | See it with you: Camel calf | Beside you | Your traveler with: Camel calf |
| Furniture, wallpaper, floor | See it at home | See it at home: Chair | At home | A room with your wallpaper and floor, and: Chair |
| Streak shield | none | | | |

A wallpaper or floor is described as "A room with: Dark oak floor". The title is the ware's name. Under the picture: **Only you see this. Nothing is bought or saved.** The button: **Back to the wares**. While the picture loads: **Getting it ready…**

## What opens, and how it closes

- `DialogPanel` with `settle`: the focus goes to "Back to the wares", Tab stays inside, and the button or Escape closes it. A tap beside it does nothing, as in the app's other dialogs.
- The focus returns to the button that opened it. Safari doesn't focus a button on a tap, so the button focuses itself (`e.currentTarget.focus()`) before it opens the dialog.
- A screen reader should hear the promise too: `DialogPanel` gets an optional `aria-describedby`, pointing at that line.
- Put the dialog **beside** the Market's `Panel`, not in it: `.market` is a container (`container-type`), which in some browsers holds a `position: fixed` child inside the board, and an Escape in it would also reach #1288's friends list.
- It is offered whatever is in the purse. What you own has no such button: after a buy, "Try it on at your house" or "Place it in your room" takes its place, above "Give to a friend".

## Where the button sits

- **From 900 px wide:** under the price and "… more gold", above "Give to a friend", as approved. The five wares share their rows (`grid-template-rows: subgrid`, each ware `span 4`: picture, words, price, the rest). So the price buttons are level whatever wraps.
- **Below 900 px:** both in one line under the words and the price (`grid-column: 2 / -1`, wrapping, 16 px apart), as in the approved phone. What is said after a buy, and the open friends list, each take a whole line.
- `kind="quiet"`, sized like `.gift__open`. Both are 46 px high below 900 px, and 36 px from there (4 px above and below the words), so the board stays on the screen.

| Window | Picture's row | Board starts at | "New wares at dawn" ends at |
|---|---|---|---|
| 1280 × 720 | 116 px (was 128) | 225 | 710 |
| 1280 × 800 | 116 px | 250 | 735 |
| 1600 × 880 | 160 px (was 192), art 144, room 192 × 144 | 224 (was 275): `min(31lvh, 100svh - 658px)` | 837; about 870 after a buy |
| 1920 × 1080 | 192 px from 1000 px high, as today | 337 | 982 |

![Beside the approved picture](build/1280-beside-approved.jpg)

## Sizes in the dialog

- **Mirror:** 280 px wide, top corners 140 px, padding 20 10 8. The figure's height is `max(24vh, min(40vh, 72vh - 12rem, 360px))`, so large text still leaves it on the screen.
- **Room:** the board's width, 4 by 3, 2 px `--plank-edge`, `--radius-small`, on `--ground` as under the corner room. Since #1365 it is the corner room (`WarePicture.tsx`): a piece by a wall with your figure beside it, at least 640 stage px across; a wallpaper or floor is the whole room.
- **On its side** (`max-height: 32em`, landscape): two equal columns, the picture on the left, the words and the button on the right. Mirror 230 px, figure `100dvh - 118px`.

![Small phone, large text, loading, a companion](build/1280-small-and-large-text.jpg)

## What loads when

| When | What | Gzipped |
|---|---|---|
| First visit | one more prop in `App.tsx` | about 0.01 kB |
| Opening the Market | the new code, in `placeViews` | about 1 kB (0.6 script, 0.4 styles) |
| Try it on, coming from the square | nothing: your traveler is already there | 0 |
| Try it on, on a page opened at the Market | your traveler's shapes | 27 to 34 kB in two looks tried |
| A dye, when you don't wear the tunic | the tunic | 7.5 kB |
| Opening a Market with a ware for the house | your room (`my_home`), its walls and floor and each such piece | about 80 kB with one piece |

## What the builder reuses

- **As they are:** `Avatar`, `.wardrobe__mirror` and `.wardrobe__room`, `parseLayout`, `wareName`, `PlaceWait`.
- **The picture waits for its files.** “See it at home” waits for the walls, the floor and the piece, but not for your figure, which steps in when its shapes arrive (and is left out if they can’t). The try-on mirror waits for every shape (`useShapes`, `shapes.ready`), as `Avatar` alone would show you without a ware that failed to load. A file that fails is said at once, "The picture couldn’t be loaded. Check your connection.", and "Try again" asks for it again with the window open. A slow one keeps waiting, with `PlaceWait`’s "Try again" after 10 seconds.
- **On the board,** a picture for the house that can't load is said once, above the wares, with "Try again".
- **If your room can't be read,** the pictures have the starting walls and floor, the board and the window say so with "Try again", and the description says "A room with: Chair". A read with no answer after 10 seconds counts as one; an answer that comes late is still used.
- **Nothing is written:** the look is a copy in the dialog's props, and the only request is the read above.

## Choices, with reasons

- **A dialog, not the house or the Wardrobe:** you keep your place among the wares, and nothing there can save by mistake.
- **No price or Buy in it:** the approved picture has one place to buy. It can be added later.
- **Your walls and floor, not your whole room:** in a full room there may be no free place, and on a phone a chair would be about 20 px wide. A close view also works at any room size.
- **A dye puts the tunic on,** because it colors only the tunic; the rest of the look stays.

![The trial for the corner room, before #1365 built it](build/1280-corner-room.jpg)

**Not checked:** Safari, a real phone, a screen reader, high contrast, and #1288's Cancel button in place. At 200% text the promise is partly under the button until you scroll.
