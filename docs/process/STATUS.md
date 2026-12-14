# Status: start here

**Read this first in every new session**, then the latest [handoff](HANDOFF.md). It says where we are and what comes next. Update it before a session ends.

- **Last updated:** 2026-12-14 (HANDOFF 238): the keeper's room (ADR 0067) is being built on dev: mockup approved (#910), graph data merged (#915), dev's keeper is a separate account (#922); #911 next; the release (#861) waits on Adam. Before that (HANDOFF 237): Resend sends Supabase's mail on both projects, waymarrk.com is the primary address, Adam's drop-off list is `TO-PLAN.md`. The admin dashboard’s docs and privacy line are done (#860: RUNNING.md’s dashboard section and lost-phone step, the landing page and Settings say the keeper sees progress and activity, never private content, ADR 0066 Accepted); Adam tried /admin on dev (2026-12-14) and asked for it inside the game, designed, with graphs, on a separate account: planned as ADR 0067, epics #907–#909; whether the release (#861) goes first is his call. Before that, 2026-12-13 (HANDOFF 236): the session handoff fixed (each session checks its setup first; PR #894), then the admin dashboard's last issues #843 → #851 → #860. Before that, (HANDOFF 235): on dev, our own sentences for Maknuune words 1–81 (#818), five cards' Latin corrected (#891), two more phrases to a woman (#823, #824), combos in Instant Recognition (#822), regulars road:123–125 (#817); Gemini's word times tried and dropped (#784). Before that, (HANDOFF 234): the admin dashboard (ADR 0066) is built on dev except accept-by-email, ban and delete, and docs (#843, #851, #860: buildable now and first in list 1, corrected 2026-12-13) and the release (#861, after Adam tries /admin); its migrations are on waymark-dev. Before that, 2026-12-12 (HANDOFF 232): a new work queue (epics #813, #825; plan `docs/research/next-work-2026-12-12.md`) and an `/away` run on it; the v1.18.0 notes are drafted. Before that (/away, then the token audit, HANDOFF 231): **on dev, not released** since v1.17.0: the Maknuune word chapters 114–124 with their voices, credit and roots (#775–#782, #792), six phrases to a woman (#783), a combo bonus (#787), singing a kept line back, heard or not heard (#785, 30 a day, sign-in only), the square's phone startup broken down with a kept probe (#786, #806), retro 11. Adam listens on dev before the next release (BACKLOG list 3). Before that, 2026-12-10, night: **v1.17.0 released** (#791: the regulars speak, our own phrases, songs heard by ear; live site checked). Before that, evening (/away on epic #760): the paste limit's message now says 3 in 2 days, and every song failure is specified and tested (#653, #756); a backup restore-check script, so the drill (#645) is one command for Adam (#758); Gemini's free TTS tried for the regulars' voices, waiting on Adam's ear (#759); #644 was already answered; the flaky chest test (#646) didn't reproduce in 70 runs. Before that, late: Adam's tidy-up closed 9 settled issues (the landing extras, three finished epics, the download experiment #665, the data budget #516 measured at 27 MB), and epic #760 queues the next `/away` work, waiting on his go. Before that (/away, after Adam's "Ok to all"): signed-out visitors go to the landing page before the app loads (#748); the Lighthouse baseline is recorded (#708: mobile 86, desktop 95); the data download reads `my_records()` (#738); practice minutes stop at 300 a day (#731); the together quest counts only friends made before the week (#729), and switching sharing off deletes the shared feed rows (#730); the invite keeps its email answer (#739). Applied proposals #31, #33 and #35 to CLAUDE.md. Earlier that day: audits on `dev` for every area that guards data or money (#702–#706, #735, #736, #741, #742): time limits on the api paths, the deck's audio uploaded before its rows, Listen never offers a choice said with the word's own sound, and a bad stored milestone date no longer breaks the nudge. On the landing page, a Morse letter plays on tap (#701, look provisional); the square strip is measured and not built (#700, Adam's call). Retro 8 applied #32 and #34. Before that: the songs facts checked against the code (#714). 2026-12-09 (late night): **v1.16.0, the songs, is released** (HANDOFF 230), with word error 0.9% (HANDOFF 229). Before that: **the songs eval passes** (#525, HANDOFF 228): 8 songs, median 0.31 s, 96% of lines within 1 s, word error 9.4%, then 0.9% once heard lines take the lyrics' words (HANDOFF 229), Latin 100%, with `gemini-3.8-flash` listening. A song costs about $0.12. Earlier that day: **the songs' keys are in** (Vercel project `waymark`, Production and Preview, each with a $5 monthly cap); next is the eval (#525), then the songs release. Adam deleted a stray second Vercel project, `liron`. Backups run weekly (first run green, #633). HANDOFF 225. Before that, 2026-12-06 (evening): 2.0.0's backups and reset emails are built ([ADR 0062](../decisions/0062-backups-and-mail.md); HANDOFF 224); each waits on one setup step of Adam's. Before that: stale facts fixed in the code's comments (#628), and the Signal Tower shows the sending key uncovered and padlocks the Radio Room only while locked (#629; HANDOFF 223). Earlier that day: **the weekly league (2.2) is built on `dev`**, with last week's place paying gold by bracket (top 3, next 5, next 5; #623, #625, HANDOFF 222), ahead of 2.0.0's first friend. Adam confirmed its choices. Before it, **v1.15.0 is live** (#613): *Hear it*, the echo well's sentence listening, renumbered from v1.9.0 because versions only go up (HANDOFF 220). Tags and GitHub Releases now come from the `Release tags` workflow (`.github/workflows/release-tags.yml`) on every push to `main`.
- **The team's tools** (2026-11-28): the code graph (graphify), ponytail and auto-compact load in every session (#549, HANDOFF 206); the team logs its work and improves through retros (#550–#552, HANDOFF 207).
- **The work order is [PLAN.md](PLAN.md)**, in the order of [VERSIONS.md](VERSIONS.md). How we got here is in [HISTORY.md](HISTORY.md).

## Where we are

**Waymark is live at v1.18.0**, new words and their roots (released 2026-12-12, #832, Adam's go: the Maknuune chapters 114–124, roots, six phrases to a woman, combos, sing it back; [notes](releases/v1.18.0.md)). Before it, **Waymark was live at v1.17.0**, the regulars speak (2026-12-10: *Hear it* at the inn, our own four phrases, songs heard by ear made better, [notes](releases/v1.17.0.md)); v1.16.0 was the songs (2026-12-09: the singer's corner, [notes](releases/v1.16.0.md)); v1.15.0 was hearing the street (2026-12-05: *Hear it*, the echo well's sentence listening); v1.14.0 was the front door (2026-11-29); every feature and its status is on one page in [FEATURE-MAP.md](FEATURE-MAP.md). Before it, v1.8.0 (safe for friends, faster Morse, the milestone check, Spell it); v1.7.0 was visiting together (v1.6.0 was the roof; v1.4.0 made a home of your own). Phases 1–16 of [PLAN.md](PLAN.md) are built; Phase 11 (*Hear it*) is live in v1.15.0 ([notes](releases/v1.15.0.md)) and Phase 15 (the songs) in v1.16.0. Adam's own items are the first friends and the parked items in [LATER.md](LATER.md). Since v1.0.0: friends read the deck (v1.1), invite links (v1.2), the square on an iPhone (v1.2.x), and Nour the lamplighter's guide for new players (v1.3). Each release's notes are in [releases/](releases/) and the map in [VERSIONS.md](VERSIONS.md). The repo is public since 2026-11-22, with the deck's text out of its tree and its history ([ADR 0054](../decisions/0054-the-repo-goes-public.md)), so CI costs nothing.

| | State |
|---|---|
| **The city** | The square, Your House (avatar, wardrobe, ledger, Fellowship), the Market, the Notice Board (quests, contracts, chests, the party feed), the Arena |
| **Signal Tower (Morse)** | The whole road: 75 steps in 10 chapters, ending in the finale Forty Winters (the Morse capstone). Koch lessons for 41 characters, Instant Recognition, sending with a key, the Codebook's words, the callsign rush, three rank trials, the Radio Room with AI operators, and the wire to a friend |
| **Caravanserai (Arabic)** | The whole road: 297 steps in 126 chapters, ending in the finale The Stranger at the Gate (the Arabic capstone). The script and its marks, the slate, the echo well, survival phrases, 3,390 words in 113 chapters, each with a regular and a trial, then 323 Maknuune words in chapters 114–124 (v1.18.0), grammar cards, Sit and talk with the regulars, the Coach |
| **After the end** | The long evenings: master contracts, a station of the day, personal bests to beat ([ADR 0048](../decisions/0048-the-long-evenings.md)) |
| **Never lost** | One compass line says the next step everywhere: the square, both halls, every result screen. A first page greets a new player ([the Road](../game/the-road.md)) |
| **The look** | Painted in the browser; no screen stands on a blue background ([Grounds](../design/grounds.md)) |
| **Under it** | Login, saved progress, XP, levels, gold, gems, streaks, spaced repetition, ranks, achievements, friends, challenges, quests and gifts, the wire, two finales. Every decision is an ADR in `docs/decisions/`; unit and browser tests on every PR |

### What lives where, and how to run it
- **The code:** `src/core/` is the platform, `src/subjects/<id>/` one subject each; content is data in `content/`; the database is `supabase/migrations/`. The [README](../../.github/README.md) has the map and every script (`npm run dev`, `npm test`, `npm run e2e`).
- **Running the game day to day:** [RUNNING.md](RUNNING.md), the keeper's handbook (keys, allowances, friends, the keep-alive). Hosting: [DEPLOY.md](DEPLOY.md) and [SUPABASE.md](SUPABASE.md).
- **Releasing:** [release-checklist.md](release-checklist.md), then a PR from `dev` into `main`, merged with a merge commit once it is green.
- **Adding a subject:** [ADDING-A-SUBJECT.md](ADDING-A-SUBJECT.md). **What stays open on purpose:** [LATER.md](LATER.md).

## What comes next

**Now (2026-12-06):** the road is [ADR 0061](../decisions/0061-the-road-past-one-x.md) (1.16.0 songs, 2.0.0 the Fellowship opens, 3.0.0 voices, 4.0.0 more road, 5.0.0 a third guild). The live list is [BACKLOG.md](../../.claude/BACKLOG.md). Everything left waits on Adam:
- the songs: released as v1.16.0 (2026-12-09, HANDOFF 230), with word error 0.9% (HANDOFF 229). Since then, in v1.17.0 (released 2026-12-10): songs heard by ear were measured (#642), players can paste lyrics (#643), Tarab's lyrics correct songs heard by ear (ADR 0063), and Gemini Hydrogen listens first by ear (#663). More lyrics sources are researched (#644): the one cheap win is the video's YouTube description as a hint, filed to build as #906 (Adam OK'd its free key); niche songs wait on Adam's links (#654). `SONGS_CLAUDE_MONTHLY_USD` can stay unset (its default, 10, matches the Console cap);
- 2.0.0: a first real friend. Resend is Supabase's mail on both projects (#844, 2026-12-14), so reset emails reach friends ([ADR 0062](../decisions/0062-backups-and-mail.md)); the backups' `age` key is in place (Adam keeps its private key).

**Adam's:** on 2026-11-23 he approved the guide's words and Nour's look, found the newcomer walk-through fine, deleted the `v1.0.0` tag, and visited a friend's room both ways. The ruleset that makes GitHub refuse a red PR stays off for now ("maybe later").

1. **Parked:** the third subject (#337), the release of the Fellowship (#332), and how the square feels on his phone (#137). All are in [LATER.md](LATER.md).

**Built: v1.4.0, a home of your own** (Phase 7, epic [#435](https://github.com/Adamzvulun/Liron/issues/435), [the-home.md](../game/the-home.md)). Your House becomes a room you walk in, decorate and invite friends into. 7.2, the room's rules, is merged ([#449](https://github.com/Adamzvulun/Liron/pull/449): grid, footprints, caps, paths, and the starter layout fitted to the painting). 7.1, the room drawn as pieces on the grid, is merged and Adam approved the look ([home-v0](../design/home-v0/README.md)). 7.3 is merged ([#451](https://github.com/Adamzvulun/Liron/pull/451): `homes`, `save_home`, `my_home`, `home_of`). 7.4, the furniture and the wallpapers and floors, is painted. 7.5, the room you walk in, is built at the top of Your House: tap or use the arrow keys to walk, and your pet follows. In 7.6 the cupboard, the shelf, the desk and the letterbox open the wardrobe, the trophies, the ledger and the Fellowship over the room, the lantern puts its light out, and you can sit on the bed, a chair or the bench. 7.7, Decorate, is built: tap a piece, then a cell (or drag, or the arrows and Enter), with a tray of what you own, Store, Done and Cancel. 7.8's first part puts the 8 painted pieces in the economy: one a day at the Market (shown in a small room picture) and in chests. Its second part paints a stove, a kilim, a window seat, a harbor picture and a banner per guild (given by the first rank). Its third part sells the wallpapers and floors, chosen in Decorate. 7.9: a friend's house is their real room, as they arranged it, with them standing by the window; you walk, sit, light their lamp for yourself and see their shelf, and change nothing. 7.10: Nour points at Decorate once you own something for your room, and the Guidebook's house page covers walking, decorating, the caps and visits. 7.11: Claude walked the home on a phone and a laptop and fixed the friend's shelf panel; the v1.4.0 notes are written ([releases/v1.4.0.md](releases/v1.4.0.md)). v1.4.0 is live (2026-11-23, [#466](https://github.com/Adamzvulun/Liron/pull/466)). Adam visited a friend both ways and Phase 7 is closed. **Now: Phase 8, the home lived in** (epic [#468](https://github.com/Adamzvulun/Liron/issues/468)): 8.1 notes at the letterbox, 8.2 coziness and 8.3 four facings went out as v1.5.0 (2026-11-23, [#478](https://github.com/Adamzvulun/Liron/pull/478), [releases/v1.5.0.md](releases/v1.5.0.md)). 8.4, the roof, a second room for 15 gems, went out as v1.6.0 (2026-11-23, [#480](https://github.com/Adamzvulun/Liron/pull/480), [releases/v1.6.0.md](releases/v1.6.0.md)). Phase 8 is done. **Phase 9, visiting together live** ([#482](https://github.com/Adamzvulun/Liron/issues/482), the-home.md §17, ADR 0056): friends in one house see each other walk, on the wire's Realtime; merged ([#483](https://github.com/Adamzvulun/Liron/pull/483)) and going out as v1.7.0 with 9.3, words read aloud ([#487](https://github.com/Adamzvulun/Liron/issues/487)), 9.4, pattern badges ([#489](https://github.com/Adamzvulun/Liron/issues/489)), and 9.5, the regulars' tales ([#491](https://github.com/Adamzvulun/Liron/issues/491)) ([releases/v1.7.0.md](releases/v1.7.0.md)). New players now start with a random Arabic name ([#453](https://github.com/Adamzvulun/Liron/pull/453)).

**Planned 2026-11-23, all built since:** six phases in [PLAN.md](PLAN.md). Phases 10–14 come from a gap audit ([next-work-2026-11-23.md](../research/next-work-2026-11-23.md)), and Phase 15 from Adam's songs idea ([song-karaoke-2026-11-23.md](../research/song-karaoke-2026-11-23.md)). The planning docs are on PR [#512](https://github.com/Adamzvulun/Liron/pull/512), into `dev`:
- **Phase 10, safe for friends** (#495, v1.8.0): our own error log (ADR 0058), take your data and leave, a dependency refresh, a tidy backlog.
- **Phase 11, hearing the street** (#496, planned v1.9.0, ships as v1.15.0): sentence listening in the echo well.
- **Phase 12, faster than thought** (#497, v1.10.0): Morse past 20 wpm, as ADR 0009 promised.
- **Phase 13, true and lasting** (#513, v1.11.0): our Arabic checked against its Latin, the data budget, the milestone check.
- **Phase 14, writing words** (#514, v1.12.0): *Spell it* at the slate.
- **Phase 15, songs** (#522, planned v1.13.0, ships as the next free number): paste a YouTube link and learn the song, karaoke style.
  - Gemini (paid, about $0.03 a listen) hears the public link and writes the timed lyrics, with LRCLIB's lyrics as a hint.
  - Claude (paid, about $0.10 a song) explains each line.
  - Songs are shared between friends, so each is paid for once.
  - Nothing is asked of the player but the link.
  - ADR 0059 is Accepted. The plan was tested: line timing is a median 0.16 s off. It's ordered after Phase 14.
  - When 15.3 starts, Adam sets up a Google Cloud project for songs with billing (`GEMINI_SONGS_API_KEY`) and a Claude key (`ANTHROPIC_API_KEY`), both in Vercel, with spend limits.

Adam answered on 2026-11-23:
- our own log;
- friends may delete their own account, with the proper conventions;
- the order 10 → 11 → 12 → 13 → 14 → 15;
- songs: the link only, songs shared between friends, paid Gemini and Claude.

**Claude's:** fixes for whatever Adam or a friend finds, gap hunts between them ([report §4ek](reports/2026-11-09.md)), and keeping these docs true.

**Releasing** is the same every time ([VERSIONS.md](VERSIONS.md#the-release-steps-the-same-every-time)): a `release/vX` branch from `dev`, a PR into `main` with notes, and a merge commit once CI and axe are green. Claude merges green release PRs at Adam's word (2026-11-19). Vercel Hobby allows 100 deploys a day, so never push many branches at once (HANDOFF 157); since [ADR 0057](../decisions/0057-fewer-deploys.md) Claude's and release branches don't deploy at all, and Claude makes fewer, larger PRs.

## Backlog map
| Milestone | Epic | Issues |
|---|---|---|
| M0 | Speech spike (Gemini, then Groq) | #1 ✅ closed |
| M1 | E1 Project setup | #2 → #12 #13 #14 #15 |
| M1 | E2 Platform core | #3 → #16 #17 #18 #19 #20 |
| M1 | E3 Learning engine | #4 → #21 #22 #23 |
| M1 | E4 City v0 | #5 → #24 #25 #26 #27 |
| M1 | E5 Avatar v0 | #6 → #28 #29 |
| M2 | E6 Signal Tower: receive | #7 → #30 #31 #32 #33 #34 |
| M2 | E7 Signal Tower: send | #8 → #35 #36 #37 |
| M2 | E8 Caravanserai: script | #9 → #38 #39 #40 #41 #42 #43 |
| M2 | E9 Survival phrases | #10 → #44 #45 |
| M2 | E10 Quests & rewards | #11 → #46 #47 #48 #49 |
| M2 | The Silent Beacon III–V | #147 |
| M3 | E12 Morse words & head copy | #149 → #153 #154 #155 #156 |
| M3 | E11 Arabic core words | #150 → #159 #160 #161 #162 #163 #164 #205 |
| M3 | E13 Ranks, trials & achievements | #151 → #174 #175 #176 #177 #178 #179 #180 |
| M3 | E14 Mic practice | #152 → #193 #194 #195 #196 #197 |

M3 is in GitHub (2026-11-09). M4–M6 (E15–E20) stay in the [roadmap](ROADMAP.md) as docs until M3 is nearly done.

## How the backlog is organised in GitHub
- **Milestones are labels** (`milestone:M0`, `milestone:M1`, `milestone:M2`), because the GitHub tools available to Claude can't create real milestones. Adam can convert them in the GitHub UI if he wants.
- **Epics** are issues labeled `type:epic`. Their tasks are GitHub **sub-issues**, so progress shows on the epic.
- **Other labels:** `type:feature|chore|content|design|research|bug`, `track:core|morse|arabic`, `prio:p0|p1|p2`, and `needs:adam` (blocked on something only Adam can do, like creating an account).
- **Gotcha:** creating an issue *with a parent* fails if one of its labels doesn't exist yet. Create the issue first, then attach it with the sub-issue tool. Issues without a parent create missing labels automatically.

## How to work (short version of [WORKFLOW](WORKFLOW.md) and [CLAUDE.md](../../.claude/CLAUDE.md))
- **Branches ([ADR 0015](../decisions/0015-branches-and-environments.md)):** `main` is the live site, and `dev` is the live dev site and the default branch.
  - Feature branches come from `dev`; PRs go into `dev` (`Closes #N`). Since [ADR 0057](../decisions/0057-fewer-deploys.md), Claude makes fewer, larger PRs: a phase's PR may close several issues.
  - Releases are PRs from `release/vX` into `main`, merged with a merge commit at Adam's go.
  - **When to release (Adam, 2026-11-03):** only when the game has a real base, meaning something the user can learn. Decor and styling alone are not a release. The first candidate is once M2 has lessons (e.g. E6 hearing Morse, E8 Arabic letters); Adam decides.
  - **Version numbers ([ADR 0027](../decisions/0027-release-versioning.md)):** each release to `main` is a new X in X.Y.Z. **The first playable release is v1.0.0.** Y is a rare small addition between releases, and Z is a hotfix. 0.y.z means nothing is playable yet. The release PR sets `package.json`'s version, and the tag and GitHub Release are made by the `Release tags` workflow (`.github/workflows/release-tags.yml`).
  - **Never merge a PR with a red CI check** (process rule, [CI](CI.md)).
  - **Always watch the PRs you open** (Adam, 2026-11-02): subscribe to PR activity right after creating a PR, fix red CI and answer review comments. Claude may merge its own PRs into `dev` once CI is green and it has checked the work (Adam, 2026-11-04). Release PRs into `main` too: Claude merges them (merge commit) once every check passes and the work checks out (Adam, 2026-11-21: "if all checks pass and everything is working - merge yourself").
  - Claude's session branch (`claude/…`) is the feature branch. If it doesn't start from `dev`, rebase it onto `dev` first.
- **Rules from Adam:**
  - Research before suggesting.
  - Disclose anything that costs money, shares data, or locks us in, as an explicit question.
  - Never quietly drop features.
  - Don't over-engineer.
  - No more purchases. The one exception: Adam approved paid Gemini (about $0.03 a song) and the Claude API (about $0.10 a song) for Phase 15's songs, on 2026-11-23.
  - **Planning means planning:** when Adam asks for research or a plan, write the docs and issues, then wait for his go before building.
  - **Decide the in-game and creative details yourself** (Adam, 2026-11-23: "stop asking me silly questions"). If you don't know, research it, find workarounds and alternatives, and test them. Only money, data sharing and lock-in come to him.
- **Copyright:** the repo is **public** (ADR 0054). The deck must never be committed again. Copyrighted material (the Lingualism deck and book) lives only in `sources/` and later in Supabase behind login. It never goes into the public site bundle (ADR 0011).
- **Visual work:** screenshot everything you draw with `docs/design/concept-v0/tools/render.js` and look at it before showing Adam.

## Environment facts (cloud session)
- **Network:** many domains are blocked. `api.groq.com`, Azure speech and Cloudflare API hosts answer (checked 2026-11-01).
  - Reachable (checked 2026-11-01): GitHub, `generativelanguage.googleapis.com` (Gemini), `registry.npmjs.org`, `supabase.com`, `api.vercel.com`.
  - Blocked: `openrouter.ai` and most websites. Use web search for research, and say when a fact comes only from search snippets.
- **Secrets (2026-12-09):** environment variables `GEMINI_API_KEY` (free), `GROQ_KEY`, and, for the songs eval only, `GEMINI_SONGS_API_KEY` and `SONGS_ANTHROPIC_API_KEY` (pass the latter as `ANTHROPIC_API_KEY` to one command; Adam deletes both after the eval). A network secret for `api.supabase.com` (Adam's Supabase access token; the proxy adds it, so send `Authorization: Bearer proxy-injected`): it lists both projects and is for Resend's SMTP setup. Environment variables load only when a session starts. Earlier: `GEMINI_API_KEY` (added 2026-11-01) and the Groq key (added 2026-11-02). **The Groq secret is actually named `GROQ_KEY`**, not `GROQ_API_KEY`; `groq.mjs` reads either. Rename it in the environment settings if you want them to match. Never ask for keys in chat; Adam adds them in the environment settings, and a new session picks them up.
- **GitHub access (seen 2026-12-05):** only `gh api` REST works. GraphQL is refused, so `gh pr`, `gh issue` and `gh release` fail, and the GitHub MCP tools are retired. A `workflow_dispatch` is refused (403), so a workflow that must run on demand gets a path-filtered `push` trigger (as `backup.yml` and `db-migrate.yml` have). Open a PR with `gh api repos/Adamzvulun/Liron/pulls -f head=… -f base=dev`, read checks with `…/commits/<sha>/check-runs`, and merge with `scripts/merge-when-green.sh` ([CI](CI.md)). Actions are free: the repo is public ([ADR 0054](../decisions/0054-the-repo-goes-public.md)), so small PRs are fine.
- **Git tags:** the session's proxy refuses tags and releases (API and `git push`), so the `Release tags` workflow (`.github/workflows/release-tags.yml`) makes them on every push to `main`: past releases from `scripts/tag-releases.sh`'s list, the current one from `package.json`.
- **Adam's working rule (2026-11-02):** automate everything. Hand steps only where it's truly impossible otherwise (account creation, secrets, approvals). Say why each time.
- **npm gotcha:** npm 10 (Node 22's npm) crashes (`reading 'edgesOut'`) when it resolves vitest's optional peers from scratch. Installing from the lockfile works. To add or upgrade dependencies, run `npx -y npm@12.2.1 install …`, which updates the lockfile.
- **Pinning:** exact versions, using releases at least two weeks old. `@playwright/test` stays at the pre-installed Playwright version (1.63.0) so it finds `/opt/pw-browsers`.
- **Tools present:** Node 22, Python 3, `ffmpeg`, Playwright with a pre-installed Chromium (don't run `playwright install`). The `zstd` CLI is **not always present** (missing on 2026-11-01, and `apt` failed). `prep.py` falls back to Node 22's built-in `zlib.zstdDecompressSync`, so it works either way.
- **Deck format:** `.apkg` is a zip. `collection.anki21b` and `media` are zstd-compressed (SQLite plus the media map), and SQLite needs a `unicase` collation registered. **Each media file is also zstd-compressed**, and the media map is protobuf with a font entry in it, so parse it; don't regex the mp3 names. See `sources/research/gemini-speech/prep.py`.
- **Groq free tier (seen 2026-11-02):** response headers show 2,000 requests/day and 7,200 audio-s/hour. `whisper-large-v3` handled 80 calls at ~17/min with no 429s. Audio models listed: `whisper-large-v3`, `whisper-large-v3-turbo`, `canopylabs/orpheus-arabic-saudi` (TTS, untested).
- **Gemini, seen 2026-11-23:**
  - Limits are **per Google Cloud project**, not per key.
  - The free tier of `gemini-3.6-flash` is 20 requests a day, and `gemini-3.5-flash-lite` took about 60 video requests in a day.
  - The free tier answers 503 "high demand" often, more for long requests.
  - A public YouTube URL works as `file_data.file_uri`, and `video_metadata.end_offset` clips it.
  - Paid prices: 3.6 Flash is $0.75 in and $3.75 out per million tokens (doubling on 2027-01-01).
  - `gemini-2.5-flash` is gone for new users.
  - There's no Claude API key in this environment (only `ANTHROPIC_BASE_URL`), so Claude calls can't be tested here.
- **Gemini free tier (seen 2026-11-01):** quota is per model per day. `gemini-3.5-flash` (served as 3.6) and `gemini-3-flash-preview` allow 20/day. `gemini-3.5-flash-lite` took about 270 calls with no cap hit and answers in under 1 s. `gemini-3.8-flash` was overloaded (~130 s per call). `gemini-2.5-*` is closed to new users. Gemma 4 takes no audio. TTS models (`gemini-3.8-flash-lite-tts`, `3.8-flash-tts`, `3.1-flash-tts-preview`) work but allow about 10 calls/day each.

## Open questions for Adam
Emptied on 2026-11-17 (task 5.1): each is answered, or marked as his to settle. Answered ones are kept, struck, for the record.
- ~~**The live site's progress**~~: Adam chose a fresh start (2026-11-16). Your dev-site progress stays on the dev site ([DEPLOY](DEPLOY.md#the-first-real-release-v100)).
- **Adam's, new (2026-11-22): require a green CI to merge?** Now that the repo is public, GitHub Free can protect `dev` and `main` for free (Settings → Rules → Rulesets, requiring the CI checks), so GitHub itself blocks a red PR. **Claude recommends yes** (Adam, 2026-11-22: "Do what you think is best"): Settings → Rules → Rulesets → New branch ruleset, target `dev` and `main`, tick *Require status checks to pass* and add `check`, `browser (1 of 3)`, `browser (2 of 3)`, `browser (3 of 3)` and `browser (timing)`. Claude has no tool that changes repo settings. Until then the process rule stands: nothing red gets merged ([CI](CI.md#a-red-check-blocks-merging)). Every CI job reports on every PR, docs-only ones too, so all four can be required.
- **Adam's, standing:** check *Settings → Billing → Budgets*, so Actions can never bill you. Public repos' runs are free, so this matters only if the repo goes private again.
- **Adam's, standing:** more words need a new source. Maknuune is free but CC BY-SA 4.0. Listed in [LATER.md](LATER.md).
- **Adam's, standing:** `GROQ_API_KEY` on the dev site (Claude can't reach the dev site to check). Settings → Services says whether it's on (task 1.8); the key must be ticked for **Preview** in Vercel. Also: try the Morse sound on an iPhone after a phone call or a locked screen (`resumeOnGesture`, §4ax).
- ~~**The words left out on purpose**~~ (report §4bc): Adam answered on 2026-11-15. The stepfamily and the national days are in (chapter 113); the adult, toilet and grim words are skipped for now.
- ~~**The inn's character sheets**~~ (report §4at): done on 2026-11-15 (§4bd).
- ~~**The M5 questions**~~: left to Claude, [ADR 0039](../decisions/0039-fellowship-answers.md). The regulars' voices are in v1.17.0 (released 2026-12-10), on Gemini's free TTS (#342, ADR 0064).
- ~~**E15 (the Radio Room operators' free text)**~~: Adam said yes to all six questions (2026-11-10, ADR 0036).
- ~~**The review's decisions**~~ (end of [the full review](reviews/2026-11-04-full-review.md)): all decided 2026-11-04.
- ~~In-app mic and data~~: decided 2026-11-04, the Groq check is approved, opt-in, through a server-side function.
- Decided 2026-11-01/02: free tiers only, no paid tier (since 2026-11-23, except paid Gemini and Claude for the songs, Phase 15); his voice is not sent for testing; no Azure (he will look again himself, 2026-11-16); nothing runs locally; hosted free APIs only. He wants one stable model rather than hopping between models.
- Decided 2026-11-02: git flow feature → dev → main with two live sites (ADR 0015). Vercel and Supabase accounts created.
