# 0070 — Two rooms in each hall, and words that don't shrink with the painting

- **Status:** Accepted (2026-12-22). Adam: "Yes to all, continue building". Both halls are built (#1005, #1008).
- **Date:** 2026-12-21
- **Look:** [places-v1](../design/places-v1/README.md).
- **Changes:** how the halls and the square place their words. Keeps [0025](0025-city-painted-in-the-browser.md)'s painting in the browser.

## Context
Adam, 2026-12-21: "space out the caravanserai, the signal tower, and the lobby in general. Everything looks too cramped and messy. Split it as needed."

Two causes, both in the code:
- **Every word is part of the picture.** The painting is 1,920 wide and shrinks to fit, and the signs, the story and the rank shrink with it. At 1280 px the smallest sign reads 7.3 px ([audit](../process/reviews/2026-12-21-professional-audit.md), finding 2).
- **Everything is on one screen.** The Caravanserai has seven stations, the Tower five, and each adds a story card and a rank banner. On a phone nothing in the painting is named, so boxes repeat it below: nine in the Caravanserai and seven in the Tower, on pages 1,819 and 1,738 px tall.

## Options considered
1. **Tidy the one room.** Bigger signs, the story and the rank behind buttons. Cheapest. At a readable size seven signs still crowd the Caravanserai, and a phone still needs the list of boxes.
2. **A wider room to pan across.** Space for everything, and only one painting. Most of it is off screen at any moment, on desktop too, which is what makes the phone's version hard today.
3. **Two rooms in each hall** (recommended). At most four stations at a time, all on one screen on a phone. Costs two new paintings and one more tap to reach the other room.

## Decision
Option 3, with one rule everywhere: **the painting holds things, and the words sit on top at their real size.** Titles 15 px or more, second lines 14 px, nothing under 12.

- **Caravanserai:** the *Courtyard* (scribe's table, slate, fountain, echo well, the milestones and the gate) and the *Common room* (coffee corner, storyteller, innkeeper's table, singer's corner). The app already paints the inn behind words, chat and songs, so the split follows a line that exists.
- **Signal Tower:** the *Ground floor* (Lessons, Instant Recognition, the stair, its lamps and the trial's gate) and the *Lamp room* (Codebook, Sending, Radio Room).
- **One bar for the next step**, at the bottom of each hall and of the square, with **Go**. The chapter's name opens the story.
- **The rank** is a button that opens a panel.
- **A short screen or large text** (2026-12-23, #1005; an upright phone has its own answer, below): where the bars would cover the signs, the hall stops being one fixed screen. The same elements go into the page's flow and it scrolls, so nothing is covered or cut (WCAG 1.4.4, 1.4.10, 2.4.11). The threshold and its reasons are `FLOW` in `src/core/hall/layout.ts`.
- **An upright phone** (2026-12-24, #1295; narrower than 600 px): the room fills the screen with your own figure in it, and the things themselves are the buttons, each with a small name tag (gold and a mark for the next step, gray and a padlock when locked). Where the tags don't fit (larger text, or a window under about 360 px wide or 528 px high), a shelf under the room lists the stations with a small picture and name. It never becomes the scrolling list. The limits are `PHONE` and `SHELF` in `src/core/hall/layout.ts`.
- **The hall opens on the room with the next step**, and a dot marks it from the other room. A trial that waits opens its own room instead. Coming back from a station returns to that station's room.
- **The story opens by itself once** at a chapter's start, and at its end where the hall stays on that chapter (elsewhere the trial's own screen tells it) (#1009), so those aren't missed behind a tap. A start held back (something else in front), or one the hall never visited, opens on a later visit in the same chapter; a player who already knew the hall, mid-chapter with nothing remembered on the device, gets nothing until the next. The parts in between stay behind the chapter's name.
- **The square:** the Quests panel becomes the bar and a **Quests** button. On a phone the square settles on three stops. *Update (#1472):* the camera stands further back and the stops are gone.

## Consequences
- Every station keeps its address, its door and its progress. Nothing saved changes.
- The painted scroll and cloth banner leave the Tower's wall, and their code goes.
- New paintings: the common room, the lamp room, an oud, and more floor for the phone's courtyard. In browser SVG, no filters and no blend modes (0025).
- A phone gets one set of buttons instead of a hidden painted set and a list of boxes.
- One more tap to a station in the other room. **Go** and the dot keep the usual step at one tap.
- The specs that name the old signs, boxes and Quests panel change with the screens they test; none is dropped.
- A third subject's hall would use the same frame (switch, bar, panels).
- Taking it back is reverting its PRs.
