# 0067 — The keeper's room: the admin dashboard inside the game, designed, with graphs, on a separate account

- **Status:** Proposed (2026-12-14, waiting for Adam's go).
- **Date:** 2026-12-14
- **Plan:** [keepers-room-2026-12-14.md](../research/keepers-room-2026-12-14.md).
- **Amends:** [0066](0066-the-admin-dashboard.md), Option 3 ("`/admin` in the same app") and its Decision's `/admin` line.

## Context
Adam tried the dashboard on dev (2026-12-14). His words: "design the admin tab properly and embed it into the dev environment (only seen for me) so it is not a different standalone tab". Asked what bothers him, he picked all of it: "not designed, no graphs. looks bad", not like the game, bad on his phone, hard to find things. He wants it on both sites, and a separate admin account on both, dev changed too (today his learning account is the admin on dev).

Today `/admin` is its own page: a title, seven tabs in two rows on a phone, and one bar chart with no axis or numbers on it (`docs/design/admin/stats-phone.png`). A player reaches it only by typing its address.

## Options considered
1. **Where it opens**
   - a. **A sheet over the city, opened from a button in the purse that only a listed admin sees** (chosen). It's part of the game; closing it puts you back where you were.
   - b. A new place in the city (a building). More art and walking for a tool used daily; it would also show the place to players unless hidden.
   - c. Keep the page and only restyle it. Not what Adam asked.
2. **Who sees the button:** `admin_listed()` (#841), already true only for an account in `admins`. Seeing it grants nothing: every read and act still needs `is_admin()` (listed and `aal2`), so the server rule of 0066 is unchanged.
3. **Sections:** seven tabs become four: **Home** (what needs you, the numbers, the graphs), **People** (requests, then players), **Health** (errors, usage against the caps), **Tools** (message, test, the log). A bottom bar on a phone, a side rail on a wide screen.
4. **Graphs:** hand-written SVG, as today's chart, with a few shared pieces (axis, line, bars, a tap to read a value, a hidden table). No chart library: the needs are four small charts, and a library adds weight for every player for a page only Adam opens.
5. **The account:** a second account per project, only for keeping and testing (0066's plan, which dev skipped). Adam's learning account leaves `admins` on dev once the new one works.

## Decision
1a, 2, 3, 4 and 5. The `/admin` address stays as a deep link: it opens the city with the sheet open, so old links and the email's path keep working. The two-factor step moves into the sheet unchanged.

## Consequences
- The purse gets one more button, for one account per project; players never see it.
- A new migration adds joins a day and errors a day to `admin_overview` (backward compatible: new fields only).
- A design mockup comes first and needs Adam's OK before the building issues start.
- On dev, until the new account is listed, Adam's learning account stays admin, so he is never locked out.
- The release (#861) waits for this work.
