# The site against professional practice (2026-12-21)

**Status:** audit done, nothing fixed. Adam: "find things that are not up to conventional best practices. Plan also research and plan how to fix them. I want the site to be built professionally and look professional."

**How it was checked:** the production build of `dev` (b4e1e90) with a made-up player, 27 screens and states at Pixel 7 size and at 1280 × 720 (54 runs), each looked at and run through axe; high contrast on the main screens; the startup size; `npm audit`; the live site's headers, signed out. The code was read, not changed.

**Not in here:** what the [full check](2026-12-21-full-check-plan.md) (#978) will walk, and what #137 (speed), #719 (Lighthouse), #727 (dev tools' advisories) and #646 already cover. The size and crowding of the halls' signs (finding 2) and Your House are planned with their own redesigns.

**In short:** the base is sound. The site looks less professional than it is mainly because every screen draws its own buttons, sizes and back links. One finding is a real bug on the live site.

## Findings, most important first

| # | Finding | Evidence | Planned fix |
|---|---|---|---|
| 1 | **After a release, an open tab breaks.** Opening a hall says "This place couldn't open". | Made to happen on the phone size. The server answers a missing `/assets/…js` with the front page, status 200, cached for a year: `vercel.json` rewrites everything but `/api/`. Checked on the live site too. | Leave `assets/` out of the rewrite, so a missing file is a 404. On `vite:preloadError`, reload once, guarded by a time stamp so it can't loop, and never during a lesson with unsaved answers. [Vite's own advice][vite-build]. |
| 2 | **Text too small to read.** | Desktop signs: Caravanserai 7.3–11.3 px, Tower 8.5–11.3 px, square 8.5–11.1 px. 21 and 16 pieces of text under 12 px in the two halls. | In the halls' and the square's redesign: nothing under 12 px, body text 14 px or more. Our own floor; WCAG sets no minimum size. |
| 3 | **No room left in the startup script.** | 197.6 kB gzipped of our 199 kB limit; 172.9 kB on 2026-11-16. The next feature turns CI red. | First list what is in the startup script, then load what the square doesn't need later. Lower the limit to the new size plus a little. |
| 4 | **No shared design system.** | 61 font sizes, about 20 corner radii, 231 hex colors, 13+ screen-width breakpoints, about 10 button classes. Up to 10 looks of button on one page. `theme.css` has colors and one radius, no type or spacing scale. | A type, spacing and radius scale in `theme.css`; one `Button` and one `Panel`. Moved over a screen at a time, with a test that stops new one-off sizes. |
| 5 | **The way back differs on every screen.** | An underlined link, a pill or a rectangle; five files write their own. Stations show two back links side by side, in two shapes. | One `BackLink`, in one place on the screen, going one step up. [WCAG 3.2.4][consistent] asks for the same thing to be named the same way. |
| 6 | **High contrast mode hides what is on.** | With Windows high contrast colors: a switch looks the same on and off, the daily goal's bar has no fill, the current letter isn't marked. | A few `@media (forced-colors: active)` rules ([MDN][forced]), and a browser test. |
| 7 | **Small tap targets.** | Arena sign 76–89 × 19–22 px; "Step N · the road so far" 120 × 16; "Next: …" 218 × 19; the front page's mail link 175 × 17; the lost page's link 131 × 18. | 44 px where it stands alone. [WCAG 2.5.8][target] asks for 24 × 24, with exceptions that may cover some of these. |
| 8 | **Red means three things.** | Notes are red in the Caravanserai and teal in the Tower; red also means "not enough gold" and danger. | Ink for notes, red only for problems. |
| 9 | **Spacing slips.** | Sending's three buttons touch on the phone. Morse stations sit left on desktop with an empty right half; Arabic ones are centered. The Market's fifth ware sits alone on a row. | Fix with the `Panel` and spacing scale of finding 4. |
| 10 | **The Arena's empty state is a dead end.** | One sentence on an empty page, no button. | Say what the Arena is, with one button that starts it. |
| 11 | **Page titles.** | Settings and sign in are both just "Waymark" in the browser tab. | A title each ([WCAG 2.4.2][titled]). Settings' goes with #964. |
| 12 | **One accessibility error on the front page.** | axe: `aria-allowed-role` on `#pane-square`. The only one in the 54 runs. | Use an element that allows the role. |
| 13 | **An emoji as an icon.** | 📖 in `WordDrill.tsx` looks different on each device. | Draw it like the other icons. |

[vite-build]: https://vite.dev/guide/build
[target]: https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html
[titled]: https://www.w3.org/WAI/WCAG22/Understanding/page-titled.html
[forced]: https://developer.mozilla.org/en-US/docs/Web/CSS/@media/forced-colors
[consistent]: https://www.w3.org/WAI/WCAG22/Understanding/consistent-identification.html

## Good already
- No security advisory in what players download. `npm audit` lists 11, all in development tools (#727); one, `semver`, isn't named there yet.
- The security headers are in place.
- No screen scrolls sideways, each has one main heading, and loading and error states have words.

## Seen, and not worth fixing alone
- **Long files:** `api/song.ts` 1,458 lines, `arabic.css` 1,201, `avatar/paint.ts` 1,122, `player.css` and `admin.css` 1,100 each, `api/partner.ts` 1,005, `WordLessons.tsx` 998, `App.tsx` 976. Split one when an epic works in it. Length alone breaks nothing.
- **Unknown pages answer 200, not 404.** Harmless while the site asks not to be indexed.

## Order
1 first and on its own: it hits real players at every release, the coming one included. Then 3, because every later epic needs the room. Then 4 and 5, before the Settings, Guidebook, halls and house epics draw new screens. 6 to 13 after, except where one of those epics rebuilds the same screen.
