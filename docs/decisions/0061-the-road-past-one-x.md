# 0061 — The road past 1.x: new chapters by what players meet

- **Status:** Accepted (2026-12-05). Claude proposed it at Adam's ask ("plan when we should move ahead to 2.0.0 and further"). Adam said "ok but switch 4 and 5".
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
- Each chapter's Y releases and details are in [VERSIONS.md](../process/VERSIONS.md), "The road ahead".

## Consequences
- The version number means something again. 2.0.0 marks the day Waymark stops being a game for one.
- Every parked item in LATER.md has a chapter, so nothing is dropped.
- Tags and GitHub Releases come from CI on each merge into `main` (`release-tags.yml`), so no release waits on a tag.
