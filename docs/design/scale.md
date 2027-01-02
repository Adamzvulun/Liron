# The scale: text sizes, spaces, corners and colors

- **Status:** in use since 2026-12-22 (#993). The values are tokens in `src/core/theme.css`.
- **Why:** the site had grown 61 text sizes, about 20 corners and 13 screen widths ([audit](../process/reviews/2026-12-21-professional-audit.md), finding 4), so no two screens matched.

New code takes every size from here. A screen that is rebuilt moves to it, and nothing is restyled only for the scale.

## Text

| Token | Size | Use it for |
|---|---|---|
| `--text-xs` | 12 px | a small count or label beside something larger, never a sentence |
| `--text-sm` | 14 px | a note under a row, a caption |
| `--text-md` | 16 px | buttons, rows, text in a tight place |
| `--text-lg` | 18 px | reading text; what a page has if you set nothing |
| `--text-xl` | 22 px | a panel's or a group's title |
| `--text-2xl` | 28 px | a page's title on a phone |
| `--text-3xl` | 36 px | a page's title on a computer |

- The sizes are in `rem` and the root is `112.5%`, so words grow when a reader sets a larger text size in the browser. At the usual setting that is 18 px. Don't set the root in px: it stops all of them from growing.
- Arabic is never under 22 px (`:lang(ar)` in `theme.css`), whatever is around it.
- A letter or word that *is* the exercise (a big Arabic letter, a Morse sign) may have a size of its own. It stays in the test's list.
- Arabic letters and words have named sizes of their own, `--arabic-*` in `src/subjects/arabic/arabic.css` (#997). They stay in the test's list too.

## Space

| Token | Size | Use it for |
|---|---|---|
| `--space-1` | 4 px | a mark and its word |
| `--space-2` | 8 px | between small things in a row |
| `--space-3` | 12 px | between buttons, inside a small box |
| `--space-4` | 16 px | inside a panel, the edge of the page on a phone |
| `--space-5` | 24 px | between groups |
| `--space-6` | 32 px | between parts of a page |

## Corners
- `--radius-small`, 8 px: a field, a small box inside a panel.
- `--radius-card`, 14 px: the cards there are today. The new look's boards have cut corners instead (`.wood-board`, below).
- No pills. The ones left go when their screen changes. A circle (`50%`) is fine.

## Titles
Inside a hall's station the hall's name is one small line (`--text-lg`) on a computer, so the lesson is on the first screen (#997); on a phone it is left to screen readers.

Titles are in `var(--font-display)`: Rakkas, which has one weight. It is declared for every weight, so a browser never fakes a bold. Its digits and curly quotes come from Alegreya Sans, because Rakkas' own 11 reads as "ll" and its 0 as an O. An Arabic title stays in Noto Naskh Arabic (`lang="ar"`).

In a lesson station, titles, and every button on an Arabic start or result card, have a ceiling that follows the screen’s width (`--title-fit` in `src/core/theme.css`, then `--title-3xl`, `--title-2xl`, `--title-xl` and `--title-button`), so a long word stands whole; only large text on a small phone reaches it (#1186). A `DialogPanel`’s title takes the same ceiling (#1217).

A long Arabic word shrinks to fit its place: `FitWord` (`src/subjects/arabic/ArabicText.tsx`) measures it, and it gets smaller only where it would not fit (#1208).

## Colors and the dark wood board
The look Adam approved ([ADR 0071](../decisions/0071-the-city-in-pictures.md)), as tokens since #1038. New and rebuilt screens use these; the older colors go when their screen changes.

| Ground | Token | Words that may stand on it |
|---|---|---|
| Under the page | `--ground` | `--cream`, `--cream-soft`, `--cream-pale`, `--gold`, `--coral` |
| Bars and panels | `--board` | the same |
| A hollow in a board: a meter, a table | `--board-deep` | the same |
| Buttons and signs | `--plank` | `--cream`, `--cream-soft`, `--cream-pale` |
| A button that is off, a closed place | `--plank-off` | `--cream`, `--cream-soft` |
| What to do next, and nothing else | `--gold` | `--gold-ink` |
| Subjects and marks | `--teal`, `--red`, `--violet` | `--cream-pale` |
| A right answer, a wrong one | `--green`, `--red` | `--cream-pale` |

- `--cream-soft` is for second lines. `--coral` says that something is wrong or missing, on dark wood only.
- `--board-line`, `--board-edge`, `--board-dash`, `--plank-edge` and `--plank-off-edge` are for lines, never words.
- `.wood-board` draws the board: cut corners, a dark line and a lighter one inside it (`src/core/art/board.svg`, nine slices).
- A wrong answer is marked by more than its color: a ✕, or words beside it.
- `tests/dark-wood.test.ts` fails on a light background in the folders that have changed (#1051). What may stay light is on its list, with the reason.
- `tests/theme-colors.test.ts` holds every pair in the table to 4.5 to 1. Add a pair there before using it.

## Buttons
Every new button is `Button` in `src/core/ui/Button.tsx`, or `ButtonLink` when it leads to another screen (#994). It is flat, 46 px high, with the look's cut corners.

| Kind | Looks like | Use it for |
|---|---|---|
| `main` (if you say nothing) | gold | what to do next, once on a screen |
| `plain` | lighter wood | everything else |
| `quiet` | only underlined words | leaving, skipping, a small extra |
| `danger` | light red words on the dark board | deleting; on dark wood only |

- **The way back** is `BackLink` (`src/core/ui/BackLink.tsx`, #996): a small `plain` sign, top left, and only one on a screen. It leads to the screen you came from, as the browser’s Back does, or one level up when you came from none in Waymark (#1678; Settings, What’s new and the Guidebook so far). `PlaceScreen` draws it; a hall's station puts `StepBack` inside, and the way back to the hall takes its place.
- `busy` is for a button that waits for an answer: it refuses presses, says so to a screen reader and keeps the keyboard's place. `disabled` is for one that can't be used yet.
- After a session's "Next: …" button, a `main` one steps back to wood by itself (`road.css`).

## Panels
Every new panel is `Panel` in `src/core/ui/Panel.tsx` (#995): the `.wood-board`, its title in cream and the scale's spaces. `as` sets the heading's level, and `aside` puts something across from the title, such as your gold.

| Inside it | Use it for |
|---|---|
| `panel__rows` | things one under the other, with a dashed line between them |
| `panel__note` | a second line, or a word to the reader |
| `panel__input` | a field to type in |

`DialogPanel` is the same board opened over the page, with one gold button: a chest, a level, a rank, the daily goal. The focus goes to its button and back again (to the page's title when the button that opened it is gone), and Escape closes it. It opens at its title, and the button stays in sight at the foot while a long text scrolls behind it; a dark edge above the button (a line in high contrast) shows while more lies below, where the browser can tell. `rays` is the turning light behind a celebration.

What is pinned to the Notice Board, or left as a note in a house, stays cream paper with ink words.

## Screen widths
A media query can't read a token, so these two are written out:
- **phone:** `(max-width: 599px)`
- **wide:** `(min-width: 900px)`

Between them a page uses its plain layout.

## The test
`tests/design-scale.test.ts` counts, in every style sheet under `src/`, the text sizes and corners that skip the scale, against a list. A count that goes up fails. One that goes down fails too, until the list is lowered to match, so it can't creep back. A new file starts at 0. Spaces and widths aren't counted.
