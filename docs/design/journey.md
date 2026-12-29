# The journey: a hall's road as a screen

- **Status:** layout for #1532, with the replay's words for #1533 and #1534 (2026-12-25). Built in the approved look ([scale](scale.md), [ADR 0071](../decisions/0071-the-city-in-pictures.md)): no new parts, colors or pictures.
- **Replaces** the book "the road so far" (`RoadSoFar` in `RoadLine.tsx`, and its `road__veil`, `road__book`, `road__head`, `road__title`, `road__tally`, `road__walked`).

## The way in and back
- `road__count` in the story panel stays as it is; its words become "Step 14 of 75 · **your journey**". A press closes the panel and opens the station `journey` (`useStation`).
- After “Visit again” the way back, then “← Your journey”, leads to the journey, with the same rows open and the focus on that button; the next one leads to the hall. “Go” is Next: Back from its room leads to the hall.
- A reload inside a visited room, or a step played again, shows the journey, its rows as they were left (a skipped trial, #1548, stays); a reload of the journey shows the hall. The row holding the step you left from is open even if a visit finished its chapter.
- The screen: `StationPicture` (Tower `desk`, Caravanserai `court`), `StepBack` ("← Tower hall", "← Caravanserai"), then one `Panel`, `className="settings journey"`, title "Your journey" (`h2`; the hall's name stays the `h1`).
- Back in the hall the focus goes to the chapter's name in the bar (`hall-next__chapter`): the panel that held the line is gone, and doesn't open again.
- Under the title, a `panel__note`: "The Silent Beacon · step 14 of 75 · chapter 2 of 10". Finished: "The Silent Beacon · All 75 steps walked", the panel's words.

## The chapters
Settings' open-in-place row (`settings__row`, `__press`, `__note`, `__arrow`, `is-open`, `settings__part`), first chapter at the top. The button sits in an `h3`; it has `aria-expanded`, and the note describes it. Several can be open. The note is plain text here, not `role="status"`.

| Chapter | Title | Note | At first |
|---|---|---|---|
| Finished | Chapter 1: Embers | ✓ All 10 steps done (the ✓ is `aria-hidden`) | closed |
| The one you stand in | Chapter 2: The Upper Stair | 3 of 11 steps done · you are here | open |
| Ahead, with steps done early | Chapter 4: The Clockmender's Count | 1 of 4 steps done early | closed |
| Ahead, nothing done | not in the list: the count under "Ahead" stands for it | | |

- **A finished chapter of one** says “The one step done”, never “All 1 steps done”.
- **Long roads fold by tens.** On a road of over 20 chapters, each full ten before the ten you stand in is one row, "Chapters 1 to 10", "✓ All 55 steps done". It opens to its ten chapters (`h4`) in place. So 126 chapters are never more than 21 rows. On a finished road, "the ten you stand in" is the last chapter's.
- **It opens where you stand:** if the "You are here" step isn't in sight, scroll it to the middle, without motion. A finished road opens at the top, all closed, and ends with a `panel__note`: "You have walked the whole road."

## The steps
An `ol` with real numbers (`<li value={14}>`), so a gap shows what was skipped.

- **Done:** title (`road__step`), story (`road__beat`, through `text`), then a `plain` `Button`. "Play again" goes through the guard. "Visit again" opens a room that keeps its own rules (chat, radio, finale, sending), because there things do count. Each button's name ends with the step (": Lamp P"). A rank has no button and no word about it.
- The slate is “Visit again”. “A Few Letters” is a letters lesson: “Play again”. The innkeeper’s table and the two steps that count words are “Visit again”.
- **You are here** (`aria-current="step"`): the `road-next__done` box with kicker "You are here", the title, the invite and the screen's one gold button, "Go". For a rank, Go leads to the hall, where the rank is taken.
- **While that step waits:** the waiting line takes the invite's place ("The road goes on tomorrow: Milestone 1."), and the button is "Next: ⟨what the hall's bar says⟩".
- **Ahead** (`road__part`, `h3`), after the last chapter: the next three steps not done, after yours, by number and title, then `road__more`: "and 58 more steps" ("1 more step"). Left out when nothing is ahead.
- **Loading and failed:** the hall's own line ("Lighting the lamps…") and `FailedCard`.

## New CSS (nothing else)
- `.journey`: `container-type: inline-size`. In it `road__part` and `road-next__kicker` are `--text-sm`, `road-next__title` is `--text-xl` (today px, which don't grow).
- The list: `padding-left: 2.4em`, `--space-4` between steps (4 px under Ahead); `::marker` 800, `--cream-soft`, `lining-nums`. At `@container (max-width: 12em)`: no padding, `list-style-position: inside`, so at 200% text the number stands over its step.
- A step's button: `--text-md`, `--space-2` above it. At `@container (min-width: 30em)` it stands right of the words: grid `minmax(0, 1fr) auto`, gap `--space-5`, aligned to the top.
- A ten, opened: `border-left: 2px solid var(--board-dash)`, `padding: 0 0 var(--space-3) var(--space-3)`.
- `.playing-again`: centered, `fit-content`, `--board`, `--cream`, `--radius-small`, padding `--space-1` `--space-3`, `--text-sm` 700, `--space-3` below.

## A player placed further on (#1548, #1550)
- A step before the start that was never done (`skipped`) shows no story, and its button says “Play” or “Visit”, without “again”; played, the line reads “Practice: your road stays where it is.” and the end offers “Play once more”.
- The first skipped trial has “Face the trial”, taken for real; the later ones have no button yet.
- A chapter with such steps says “Before your start”, or “3 of 11 steps done · the rest before your start”, never “All … done”; a finished road then says it has reached its end, not that you walked it all.

## Playing again
- `StepBack` says "← Your journey". Under it, over the card, from the first screen to the end: "Playing again: your road stays where it is." The core draws it, not each lesson.
- **Left in mid-round** it asks first, as any round does (#1416): its minutes would be lost. The keeper’s Open saves nothing, so it doesn’t.
- **The end** keeps the lesson's own card: "Session done", the score, a line, what was missed (a copy run always shows its letters). The line is the one practice rounds have: "Sharp. Those letters are settling in." from 90%, else "Good practice. The letters you missed are below." Phrases, word chapters and a regular's trial say "Those words", sound pairs "Those sounds"; a contact "Sharp. That contact went well." Under 90% these say "Good practice. What you missed is below." The line turns on the percent as printed. A copy run with extra letters also shows "N of M right · K extra" under its score, and with every letter right but under 90%: "Good practice. You typed more letters than were sent."
- Then `lesson__actions`: "Back to your journey" (gold, the way on), "Play again" (`plain`). No `NextStep`, no XP line.
- The journey comes back with the same rows open, scrolled to that step, the focus on its button.

## The keeper's Open (#1554)
The Test tab's **Open** plays any step, finished or not, at `<hall>?step=<step id>`, in place of the hall and in the same frame as Playing again (`core/road/Playing.tsx`). The way back says "← Keeper’s room" and the line "Opened from the keeper’s room: nothing here is saved." Start screens show as a first meeting; ends are a replay's, with "Back to the keeper’s room", and show no XP or pass. A step the account can't use says why instead. Nothing is saved, minutes included (`openedApi`); the AI partner is the real one.

## Don't
- List chapters not reached, or show their titles, stories or a lock.
- Draw a second gold button, a progress bar, a search or a picture per chapter.
- Say "Play again" where something counts, or "passed", "opened", "earned" or a number still to reach at a replay's end.
- Make the panel scroll inside itself: the page scrolls.
