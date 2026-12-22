# The audit's fixes, the halls and the square, and Your House: plan (2026-12-21)

**Status:** proposed. Nothing is built, and nothing gets built until Adam says go.

**Adam's words** (2026-12-21):
> I want you, as the lead project manager, to go over, find things to improve, find things that are not up to conventional best practices. Plan also research and plan how to fix them. I want the site to be built professionally and look professional. Then, after that, I also want to rework the home, since it looks flat and I don't like how it looks right now. It needs to be bigger, and rework the movement. […] Also, space out the caravanserai, the signal tower, and the lobby in general. Everything looks too cramped and messy. Split it as needed.

| Part | What is proposed | Look | Decision |
|---|---|---|---|
| The audit | 13 findings, each with a fix | [the audit](../process/reviews/2026-12-21-professional-audit.md) | None needed |
| The halls and the square | Two rooms in each hall; words at their real size; one bar for the next step | [places-v1](../design/places-v1/README.md) | [ADR 0070](../decisions/0070-two-rooms-in-each-hall.md), proposed |
| Your House | Seen from the corner, 14 × 10 squares, a figure that walks | [home-v1](../design/home-v1/README.md) | [ADR 0069](../decisions/0069-your-house-seen-from-the-corner.md), proposed |

## Build order, with the four epics already approved

**Replaced on 2026-12-22** by [the one build order](the-new-look-2026-12-22.md#the-one-build-order), which adds the new look. The list below is how it stood; the issues' own *Depends on* lines are the current ones.

1. **#990** alone: an open tab breaks at every release, the next one included. Then **#972** (approved), out of its epic's turn: the Guidebook tells players something false about gems today.
2. **#991 to #996:** room in the startup script, then the sizes, the button, the panel and the way back. Every screen after this is built from them, so none is built twice.
3. **#964, Settings** (approved): #965 to #970.
4. **#988, the halls and the square:** #1002 to #1013.
5. **#961, meet Nour first** (approved): #962, #963. Nour points at the line that says what to do next, and #1010 moves that line.
6. **#989, Your House:** #1014 to #1029.
7. **#971, the Guidebook** (approved): #973 to #977. It describes and pictures the places, so it comes after them.
8. **The rest of #987:** #997 to #1001.
9. **#978, the full check** (approved): it walks the finished site.

Your House is the largest part, 16 of the 40 issues, and depends on nothing else here except #990 to #996. It can move ahead of the halls if Adam prefers.

## The epics and issues

Each issue is one PR of about 30–60 minutes, says when it is done, and names what it waits for.

- **#987 a professional base (the audit's fixes)**
  - #990 An open tab survives a release
  - #991 The startup script: load later what the square doesn't need (after #990)
  - #992 Research: can the database library's unused parts load later? (after #991)
  - #993 One scale for type, spacing and corners (after #990)
  - #994 One Button (after #993)
  - #995 One Panel, and the rest of the buttons (after #994)
  - #996 One way back (after #994)
  - #997 The Morse and Arabic stations on the scale (after #995, #996)
  - #998 High contrast mode shows what is on (after #995)
  - #999 Red only for problems (after #997)
  - #1000 The Arena's empty page says what to do (after #995)
  - #1001 Small slips: titles, small tap areas, one role and an emoji (after #996)
- **#988 the halls and the square, with room to breathe**
  - #1002 The hall's frame: rooms, signs, the Next bar and panels (after #995, #996)
  - #1003 The Tower's ground floor, repainted (after #1002)
  - #1004 The Tower's lamp room, painted (after #1003)
  - #1005 The Signal Tower in two rooms (after #1004)
  - #1006 The Caravanserai's courtyard, repainted (after #1002)
  - #1007 The Caravanserai's common room, painted (after #1006)
  - #1008 The Caravanserai in two rooms (after #1005, #1007)
  - #1009 A new part of the story opens by itself, once (after #1008)
  - #1010 The square's Next bar (after #1002)
  - #1011 The square's signs at a readable size (after #1010)
  - #1012 The square on a phone: three stops, a shorter top and pictures below (after #1011)
  - #1013 The halls and the square: the last pass (after #1008, #1009, #1012)
- **#989 Your House, seen from the corner, with a figure that walks**
  - #1014 The corner view's grid
  - #1015 The new room: floor, two walls, and a view that follows (after #1014)
  - #1016 Saving a bigger room (after #1014)
  - #1017 The furniture you start with, from the corner (after #1015)
  - #1018 The Market's furniture, from the corner (after #1017)
  - #1019 The figure in two views, in parts that move (after #1015)
  - #1020 Clothes from both sides: body, legs and feet (after #1019)
  - #1021 Clothes from both sides: head and back (after #1020)
  - #1022 Things from both sides: hands and pets (after #1021)
  - #1023 The walk (after #1019, #1017)
  - #1024 Sitting, lighting, and what the button says (after #1023, #1018)
  - #1025 Decorating in the new room (after #1024, #1016)
  - #1026 Visiting friends in the new room (after #1024)
  - #1027 The roof, from the corner (after #1024)
  - #1028 The new room on a phone, and for everyone (after #1022, #1025, #1026, #1027)
  - #1029 Your House changes to the new room (after #1028)

Five approved issues got one added line each, marked "Added 2026-12-21", so the two plans fit together: #962, #966, #967, #975 and #979.

**Duplicates:** the open issues were searched first. #137 (speed), #719 (Lighthouse), #727 (development tools' advisories) and #646 (a flaky test) stay as they are; nothing here repeats them.

## What is in the startup script

Measured on 2026-12-21 from a build's source map, before compression. The whole is 671 kB, 197.1 kB gzipped; the limit is 199.

| Part | kB | Needed to draw the square? |
|---|---|---|
| React's DOM library | 207 | Yes |
| Supabase: signing in | 100 | Yes |
| Supabase: live connections | 58 | No: only once friends are there (#992 finds out if it can wait) |
| Supabase: files | 28 | No: only for media (#992, the same) |
| Supabase: the rest | 30 | Yes, mostly |
| The city's painter | 38 | Yes |
| The figure's painter and looks | 44 | Yes |
| The top bar and Settings | 19 | About half (#966) |
| Sign-in screens | 13 | Only signed out (#991) |
| `App.tsx` | 15 | Yes |

## Your House: how it is built without a half-finished house on dev

The new view is built beside today's and shows only at `/house?view=corner`. The last issue (#1029) changes the room, the roof and friends' houses in one PR. Until then `dev` can be released at any time.

## Risks
- **iPhone memory.** The square crashed a tab once (#958). #1005, #1008, #1012, #1015 and #1028 each measure layers and memory, and must not go above today's numbers. A real iPhone is checked in #984.
- **Drawing takes longer than planned.** 49 things to wear and 23 pieces of furniture are each looked at by eye. They are split by kind, so a slow one doesn't hold the others.
- **Players know where things are.** The two rooms move three stations in each hall out of sight. The dot, **Go** and the switch's names answer that, and the full check watches for it.

## Adam's calls

| Choice | Recommendation |
|---|---|
| Two rooms in each hall, and the new square (ADR 0070)? | Yes |
| Your House from the corner (ADR 0069)? | Yes |
| The build order above, or the house first? | As above |
