# The scale: text sizes, spaces and corners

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
- `--radius-card`, 14 px: the cards there are today. The new look's boards have cut corners instead (#1038).
- No pills. The ones left go when their screen changes. A circle (`50%`) is fine.

## Screen widths
A media query can't read a token, so these two are written out:
- **phone:** `(max-width: 599px)`
- **wide:** `(min-width: 900px)`

Between them a page uses its plain layout.

## The test
`tests/design-scale.test.ts` counts, in every style sheet under `src/`, the text sizes and corners that skip the scale, against a list. A count that goes up fails. One that goes down fails too, until the list is lowered to match, so it can't creep back. A new file starts at 0. Spaces and widths aren't counted.
