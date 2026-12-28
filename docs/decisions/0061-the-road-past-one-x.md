# 0061 — The road past 1.x: new chapters by what players meet

- **Status:** Accepted (2026-12-05). Claude proposed it at Adam's ask ("plan when we should move ahead to 2.0.0 and further"). Adam said "ok but switch 4 and 5". Amended 2026-12-24: 2.0.0 is the redrawn city (at the end).
- **Date:** 2026-12-05
- **Amends:** [ADR 0040](0040-versions-on-a-map.md)'s chapter examples (2.0 friends, 3.0 the endings, 4.0 a third guild).

## Context
ADR 0040 made X a new chapter of Waymark. But v1.0.0 shipped the whole of its planned 1.0 to 3.0 ([ADR 0049](0049-one-zero-ships-what-dev-holds.md)), so those chapter numbers were spent inside 1.x. Every release since has been 1.x (up to v1.15.0), and the map no longer said what 2.0.0 would be. What's left either waits on one decision of Adam's (LATER.md) or is the songs.

## Options
1. **Keep counting 1.x** until the vision is done. This is simple, but the number stops telling a player anything.
2. **Bump X on a schedule** (browser-style, ADR 0027's first rule). This contradicts ADR 0040, which replaced it.
3. **Keep ADR 0040's rule and give the remaining work new chapters**, each opening on the decision that unblocks it.

## Decision
Option 3. X still means something a player meets for the first time:

| Version | Chapter | Opens on |
|---|---|---|
| 1.16.0 | Songs (still 1.x: more of the same kind) | The songs' keys and the eval (#525) |
| 2.0.0 | The Fellowship opens: a real friend plays | Adam adds a first friend (3.7) |
| 3.0.0 | Voices: the city speaks and judges speech | Adam's yes on Azure (paid) |
| 4.0.0 | More road: the Arabic road past the deck, and the root explorer | Adam's call on a word source |
| 5.0.0 | A third guild | Adam's pick of subject |

- Chapters open in the order Adam unblocks them; one that opens early takes the next free X.
- Each chapter's Y releases and details are in [VERSIONS.md](../archive/VERSIONS.md), "The road ahead".

## Consequences
- The version number means something again. 2.0.0 marks the day Waymark stops being a game for one.
- Every parked item in LATER.md has a chapter, so nothing is dropped.
- Tags and GitHub Releases come from CI on each merge into `main` (`release-tags.yml`), so no release waits on a tag.

## Amendment (2026-12-24): 2.0.0 is the redrawn city
Adam asked for a release 2.0: "My main vision for 2.0 is the new 3D design, everything redesigned, everything working. Switched accounts fixed, fully operational, revamped site." ([#1328](https://github.com/Adamzvulun/Liron/issues/1328)). So the table above changes in two rows:

| Version | Chapter | Opens on |
|---|---|---|
| 2.0.0 | The city, redrawn: every place, and Your House, in the look Adam approved ([ADR 0071](0071-the-city-in-pictures.md)) | Adam's word, after he has looked at the dev site |
| The next free X | The Fellowship opens: a real friend plays | Adam adds a first friend (3.7, #332). Invites still wait for his word |

- **The rule holds.** X is still something a player meets for the first time: here, the whole city.
- **The first consequence above is replaced.** The day Waymark stops being a game for one is now the Fellowship's chapter, not 2.0.0.
- **v1.19.0 isn't released by itself.** The keeper's room, built for it, goes live in 2.0.0.
- **Voices, More road and A third guild keep their numbers** until a chapter opens before them.

## Amendment (2026-12-25): no third guild
Adam dropped the third guild ([#337](https://github.com/Adamzvulun/Liron/issues/337)), so the row 5.0.0 above no longer holds. What goes in which release, and in what order, is now [the release plan](https://github.com/Adamzvulun/Liron/issues/1508).
