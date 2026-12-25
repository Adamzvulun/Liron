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
    - **Adam's OK, 2026-12-14** ("Build this look"): the mockups are in `docs/design/keepers-room/`. They draw Home, People, a player's page and Health; Tools is left to #920. In the account-switch mockup, the "Switch to Keeper" row in the learning account's Settings must show only on a device that has signed in to the keeper account, so other players never see it (#925 builds it).
  - #911 The purse button and the sheet (after #910)
  - #912 The two-factor step in the sheet (after #911)
  - #913 Four sections (after #911)
- **#908 Designed, with graphs**
  - #914 Chart pieces (after #910)
  - #915 Joins and errors a day (migration; no dependency)
  - #916 Home (after #913, #914, #915)
  - #917 People (after #913)
  - #918 A player's page (after #917)
  - #919 Health (after #913, #914)
  - #920 Tools (after #913)
  - #921 The phone and accessibility pass, the docs and the cleanup (last: after #912, #916–#920)
- **#909 A separate keeper account**
  - #922 On dev (done 2026-12-14)
  - #923 On the live site (after the release)
- **#861 Release v1.19.0:** waits for #907, #908 and #922: Adam picked b ("Go, no invites yet", 2026-12-14).

## Adam's call: the release and the two waiting requests
Two people have waited on waymark-prod since 2026-12-11, and the live site has no dashboard until a release. Two ways:
- **a. Release v1.19.0 now with today's `/admin`** (recommended), then ship the keeper's room as the next release. His friend gets in this week, through Accept, and the old page lives a few weeks. The live admin account is the separate one from the start (#923 runs right after the release).
- **b. Wait for the keeper's room** (about 14 issues), then release. Inviting the two now would then mean Claude sending Supabase invites by API with the secret key (the same email Accept sends), outside the dashboard and its log.
