# The keeper's room: plan (2026-12-14)

**Adam's words** (TO-PLAN, 2026-12-14): "design the admin tab properly and embed it into the dev environment (only seen for me) so it is not a different standalone tab."

**His answers when asked** (2026-12-14):
- Where: on both sites, inside the game, only for him.
- What's wrong today: "not designed, no graphs. looks bad", not like the game, bad on his phone, hard to find things: all of it.
- Which account: "i forgot i wanted to make another seperate account for admin. we need to create a seperate one and also change that on dev".

**What's there now** (read 2026-12-14):
- `/admin` is a page of its own (`src/core/App.tsx`, `ADMIN_PATH`).
- It has seven tabs (`src/core/admin/gate.ts`), which wrap to two rows on a phone.
- It has one bar chart with no axis or values (`docs/design/admin/stats-phone.png`).
- On waymark-dev, `admins` holds Adam's learning account, with one verified authenticator.
- waymark-prod has no `admins` table until the release (#861). Two requests from 2026-12-11 wait in its `testing_requests`.
- The data for graphs: `admin_overview` gives active players and minutes a day for 30 days. Joins and errors a day are missing (#915).

**Decision:** [ADR 0067](../decisions/0067-the-keepers-room.md). The dashboard becomes a sheet over the city, opened from a purse button that only a listed admin sees. It has four sections, uses hand-written SVG graphs, and is reached from a separate account on each site.

## Epics and issues

Each issue is about 30–60 minutes; its *Depends on* gives the order.

- **#907 The keeper's room inside the game**
  - #910 The mockup, for Adam's OK (first; the building waits for it)
  - #911 The purse button and the sheet
  - #912 The two-factor step in the sheet
  - #913 Four sections
- **#908 Designed, with graphs**
  - #914 Chart pieces
  - #915 Joins and errors a day (migration)
  - #916 Home
  - #917 People
  - #918 A player's page
  - #919 Health
  - #920 Tools
  - #921 The phone and accessibility pass
- **#909 A separate keeper account**
  - #922 On dev (can start now; needs Adam's phone)
  - #923 On the live site (after the release)
- **#861 Release v1.19.0:** now waits for #907, #908 and #922.

## Not decided here
- Whether to send the invites for the two waiting live requests before the release. That is Adam's call: it emails people. It is asked in the report, not built.
