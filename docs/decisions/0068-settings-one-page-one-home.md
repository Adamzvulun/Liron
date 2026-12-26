# 0068 — Settings stays a page, and each setting has one home

- **Status:** Accepted (2026-12-21, Adam: "Yes to all"; built, #965–#970; goes live in v2.0.0).
- **Date:** 2026-12-21
- **Plan:** [guide-settings-qa-2026-12-21.md](../research/guide-settings-qa-2026-12-21.md).

## Context
Settings was a panel over the square until #957 made it a page. Adam had asked for "its own tab, not an overlay" (2026-12-15), while we thought the panel was crashing his iPhone. The main cause we then measured was the square itself (#958), so a panel is possible again. On 2026-12-21 he asked why it opens its own page. He also called Settings "too cluttered" (2026-12-14) and noticed the daily goal can be set twice.

Today the page is 1,749 px tall on a phone, with ten sections and no groups. The goal's editor there opens about 1,400 px below the button that opens it.

## Options considered
1. **Page or panel**
   - a. **A page at `/settings`** (recommended). Back and links work, long parts have room, and it is what Adam asked for on 2026-12-15. A phone also doesn't keep the painted square behind it, a small gain rather than the crash's fix.
   - b. A panel over the square. It keeps the player in place, but needs scrolling inside a scrolling screen on a phone, and is easily closed by a stray tap.
   - c. A page of links to smaller pages. Clean, but one more tap to everything, for about a dozen rows.
2. **The daily goal**
   - a. **The hourglass in the top bar only** (recommended). It sits where the goal is shown.
   - b. Settings only. Two taps further from the number it changes.
   - c. Both, with Settings' row leading to the hourglass's panel. Still two doors to one thing, which is what Adam noticed.
3. **The Services list** ("set up", "not set up on this site")
   - a. **Move it to the keeper's room, Health** (recommended). It is for whoever runs the site.
   - b. Keep it. Players can't act on it, and each feature already says so when it isn't available.

## Decision
1a, 2a and 3a. The page has five headed groups of rows (You, Sound, Friends, Help, Account; the Sound group reads “Sound and movement” where the square moves). A long part opens in place under its row. From now on a setting has one home: anywhere else may show its value or link to it, never edit it.

## Consequences
- A player who looks for the goal in Settings won't find it. The Guidebook's goal page says where it is.
- Credits stay reachable from Settings, one tap in, which keeps the CC BY-SA credit in the app.
- Deleting an account keeps every step it has today.
- Undoing it: each part is its own PR and can be reverted alone. Nothing in the database changes.
- Since #1531 the Sound group holds four volume sliders where it had two switches ([sound.md](../design/sound.md)).
