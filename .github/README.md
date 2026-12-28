<div align="center">

<img src="../docs/assets/readme/banner.webp" alt="Waymark: a wooden sign with the name, spelled in Morse code underneath, over the painted city square. The Arena, a house, the Signal Tower, the Caravanserai, the Notice Board and a market stand around a round plaza, where the player, Nour with a lantern and four friends are gathered" width="100%">

**Learn Morse code and spoken Palestinian Arabic by walking a painted city.**<br>
One road per subject, and the next step is always on screen.

[Live site](https://waymarrk.com) · [What’s in 2.0.0](../docs/process/releases/v2.0.0.md) · [Where things stand](../docs/process/STATUS.md)

</div>

---

Waymark is a learning hub that plays like a game, for one learner and a few friends. Each subject is a guild hall off the city square, with two rooms and a story you walk through one step at a time. You earn gold, gear and ranks by learning, and only the database hands them out.

## Two roads

<table>
<tr>
<td width="50%" valign="top">
<img src="../docs/assets/readme/tower.webp" alt="The ground floor of the Signal Tower: a stair hung with lit lamps climbs to a barred gate, above a desk with a brass key, a signal lamp and a teal rug, with the next step in a bar at the bottom">

### The Signal Tower · Morse code

**The Silent Beacon**, in 10 chapters and 75 steps.
- 41 characters by ear at full speed from day one, with the gaps closing as you improve.
- Instant Recognition, sending with your own hand, and whole words and call signs in the Codebook.
- Trials and ranks, and a Radio Room with six operators through noise and fading.
- The finale, **Forty Winters**: a message sent once at 20 words a minute.

</td>
<td width="50%" valign="top">
<img src="../docs/assets/readme/caravanserai.webp" alt="The Caravanserai courtyard: a path of milestones leads to the closed gate, between the scribe’s table, the slate, the fountain and the echo well, under strings of colored lanterns">

### The Caravanserai · Palestinian Arabic

**The Long Road In**, in 126 chapters and 297 steps.
- The script from nothing, written on the slate, with Hebrew as the bridge.
- The echo well for sounds Hebrew lacks, plus shadowing and survival phrases with recordings to copy.
- Thousands of words, reviewed just before you’d forget them.
- A written chat with the regulars, and the finale, **The Stranger at the Gate**.

</td>
</tr>
</table>

## Around the square

<img src="../docs/assets/readme/square.webp" alt="The Waymark city square: a tower, a domed caravanserai, a house, an arena, a notice board and a market around a round plaza with the player, Nour and four friends. The player’s level, gold, gems, streak and minutes run along the top, and a bar at the bottom gives the next step with a Go button" width="100%">

The square is home. Your level, gold, gems, streak and today’s minutes run along the top. A bar at the bottom always says what to do next: **Go** takes you there, and your quests are a tap away.

<table>
<tr>
<td width="33%"><img src="../docs/assets/readme/house.webp" alt="Your House seen from the corner: the player stands by the door of a room with a bed, a rug, a chest, a writing table, bookshelves and a wardrobe"></td>
<td width="33%"><img src="../docs/assets/readme/board.webp" alt="The Notice Board: today’s quests on parchment cards under a red awning, with the daily goal bar"></td>
<td width="33%"><img src="../docs/assets/readme/koch.webp" alt="A Morse lesson over a dimmed picture of the listening desk: Hear K and M, with a Begin button"></td>
</tr>
<tr>
<td valign="top"><b>Your House.</b> Seen from the corner, and you walk around in it. Arrange your furniture, dress in what you’ve earned, keep a pet, and read the ledger: what you’ve really learned, in numbers.</td>
<td valign="top"><b>The Notice Board.</b> Today’s contracts, your quests and the chests you’ve won. The Market sets out five wares a day for gold.</td>
<td valign="top"><b>A station.</b> Every lesson and drill has the picture of its own room behind it. Sounds answer what you do, and Settings can switch them off.</td>
</tr>
</table>

<table>
<tr>
<td width="30%"><img src="../docs/assets/readme/phone-square.webp" alt="The square on a phone held upright: the city fills the screen, with level, gold and streak at the top, the next step and a Go button below, and a row of buttons for the places at the bottom"></td>
<td width="30%"><img src="../docs/assets/readme/phone-tower.webp" alt="The Signal Tower on a phone: the ground floor fills the screen with the player in it, small name tags on the gate, the desk and the signal lamp, and the next step at the bottom"></td>
<td valign="top">

### On a phone

The same city, sized for a thumb. The next step stays at the foot of the screen. Held upright, a row of buttons opens each place, and in a hall you tap the things themselves.

**With friends:** swap friend codes, visit each other’s house, challenge a friend in the Arena, or key Morse to them live on the wire. Friends are invited by hand.

</td>
</tr>
</table>

## How it’s built

| Part | What it is |
|---|---|
| **App** | React 19, TypeScript and Vite. `src/core/` is the platform and `src/subjects/<id>/` holds one subject each, so a third hall plugs in ([guide](../docs/process/ADDING-A-SUBJECT.md)). |
| **Art** | The places are pictures, inked and colored from simple 3D models by our own scripts ([`art/`](../art/)). The people are SVG, dressed and moved by the app ([ADR 0071](../docs/decisions/0071-the-city-in-pictures.md)). |
| **Backend** | Supabase: Postgres with row-level security, where the database’s own functions give out every reward; Realtime for the wire. |
| **Learning** | FSRS spaced repetition (`ts-fsrs`), Koch-method Morse at Farnsworth spacing, and Glicko-style ratings per skill. |
| **Hosting** | Vercel: `main` is the live site, `dev` the dev site, and [`api/`](../api/) holds the server’s few functions. |
| **Tests** | Unit tests (Vitest), database tests on the real migrations (PGlite), and browser tests at desktop and phone sizes (Playwright). |
| **Decisions** | [Decision records](../docs/decisions/), one per choice. |

Content is data, not code. Letters, Morse characters, lessons and the road itself live in [`content/`](../content/). The licensed Arabic word deck is never committed (the repo is public, [ADR 0054](../docs/decisions/0054-the-repo-goes-public.md)) and never enters `content/` or the site’s bundle: it’s uploaded to the database, readable only by signed-in players, who join by invitation ([ADR 0050](../docs/decisions/0050-friends-learn-from-the-deck.md)).

## How it’s made

Adam says what to build and when it goes live. A team of AI agents plans it, builds it, checks it and tests it.

<a href="../docs/software-factory/README.md"><img src="../docs/software-factory/1-the-bigger-picture.png" alt="The software factory at a glance. From left to right: the owner’s idea, a plan, the build by a team of agents, the checks (tests, a review and a play), a script that asks if all of it passed, a test site, the owner’s decision to release, and the live site. What fails, or isn’t right, goes back to the build. Below: the owner talks to a front desk chat, a dispatcher chat opens the work chats, each with a lead and up to four agents; what keeps it good (a watcher script, outside auditors, blind judges and limits, some still being built); and what only the owner decides" width="100%"></a>

[Three more pictures](../docs/software-factory/README.md) show the way of one change, the team, and how it stays good and lean.

<details>
<summary><b>Run it locally</b></summary>

<br>

Needs Node 22.

```bash
npm install
npm run dev
```

Then open the address it prints (usually http://localhost:5173). For the login to work, first copy `.env.example` to `.env.local` and fill in the `waymark-dev` Supabase values ([SUPABASE](../docs/process/SUPABASE.md)).

| Script | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Type-check, then build the site into `dist/` |
| `npm run preview` | Serve the built `dist/` |
| `npm run lint` | ESLint, plus a Prettier formatting check |
| `npm run format` | Rewrite files with Prettier |
| `npm run typecheck` | TypeScript only |
| `npm test` | Unit tests (Vitest): `*.test.ts(x)` files in `src/`, `tests/` and `supabase/tests/` |
| `npm run test:watch` | The unit tests, rerun on every change |
| `npm run test:races` | Tests of calls that overlap (`supabase/races/`), on a real Postgres you can throw away: set `RACES_DATABASE_URL` to it, as a superuser ([CI](../docs/process/CI.md#races-two-calls-at-once-1091-adr-0075)) |
| `npm run coverage` | The unit tests with a coverage report (to read, not a gate; ADR 0030) |
| `npm run e2e` | Browser tests (Playwright, `tests/e2e/`) at desktop and phone sizes, against a production build with a fake Supabase (`tests/e2e/fake-supabase.ts`) |

`npm run e2e` needs a Chromium for Playwright. On your own machine, run `npx playwright install chromium` once. In the Claude cloud session it’s already installed, so don’t run that there.

Dependencies are pinned to exact versions (`.npmrc` has `save-exact=true`). `@playwright/test` is pinned to the same version as the Playwright pre-installed in the Claude cloud session (1.63.0), so its Chromium matches. Fonts are self-hosted from npm (`@fontsource/*`), so the site never calls Google Fonts.

</details>

<details>
<summary><b>Where things live</b></summary>

<br>

| Path | What |
|---|---|
| [`src/`](../src/) | The app. `src/core/` is the platform, `src/subjects/<id>/` holds one subject each (ADR 0003, contract in ADR 0019; start a new one from `src/subjects/example/`) |
| [`content/`](../content/) | Learning content as data (letters, words, Morse characters, lessons) |
| [`supabase/`](../supabase/) | Database migrations and their tests |
| [`api/`](../api/) | The server’s few functions, run by Vercel |
| [`art/`](../art/) | The scripts that draw the places and people ([GPL 3 or later](../art/LICENSE), for these scripts only) |
| [`welcome/`](../welcome/) | The front page for people who aren’t signed in |
| [`tests/`](../tests/) | Checks on content, docs and the API; the browser tests are in `tests/e2e/` |
| [`scripts/`](../scripts/) | Content builders and evals. Its `tsconfig.json` covers everything that runs in Node, and `src/tsconfig.json` covers the app |
| [`docs/process/`](../docs/process/) | Current status ([`STATUS.md`](../docs/process/STATUS.md)), what Adam asked for ([the asks](https://github.com/Adamzvulun/Liron/issues?q=is%3Aissue+is%3Aopen+label%3Aask+sort%3Acreated-asc)), what is parked ([`LATER.md`](../docs/process/LATER.md)), deploying and releasing ([`DEPLOY.md`](../docs/process/DEPLOY.md)), release notes ([`releases/`](../docs/process/releases/)), retros |
| [`docs/archive/`](../docs/archive/) | History: the old plan, roadmap, version map and handoffs |
| [`docs/vision.md`](../docs/vision.md) | North star: what we are building |
| [`docs/game/`](../docs/game/) | Game rules and numbers: [economy](../docs/game/economy.md), [the Road](../docs/game/the-road.md) (both stories, step by step) and [the tale](../docs/game/the-tale.md) |
| [`docs/decisions/`](../docs/decisions/) | Architecture and product decision records (ADRs) |
| [`docs/design/`](../docs/design/) | Visual concepts |
| [`docs/discovery/`](../docs/discovery/), [`docs/research/`](../docs/research/) | Brainstorms, research on methods, apps and sources, and the spikes that answered one question each |
| [`sources/`](../sources/) | What each raw source is (READMEs only): the files themselves are never committed |
| [`.claude/`](../.claude/CLAUDE.md) | The team charter (roles, conventions), and Claude Code’s skills and settings |

</details>

## Credits

Designed and directed by Adam, and built with [Claude Code](https://claude.com/claude-code). The Arabic words come from a Lingualism deck, used under its buyer’s license and shown only to signed-in, invited players. More words come from [Maknuune](https://sites.google.com/nyu.edu/palestine-lexicon), an open Palestinian Arabic dictionary ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/); [what was changed](../public/audio/words/README.md)); their recordings, and a few phrases’, are a generated voice. Fonts: Rakkas, Alegreya Sans, Noto Naskh Arabic and Noto Sans Hebrew (SIL Open Font License). Skills in `.claude/skills/` come from [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) (MIT) and [Graphify-Labs/graphify](https://github.com/Graphify-Labs/graphify) (Apache 2.0); `run-asks` is our own.
