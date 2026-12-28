# Status: start here

Where Waymark stands, and the facts of the environment it is built in. One page: rewrite a line here, don't add a history. What is being worked on is in [the asks](https://github.com/Adamzvulun/Liron/issues?q=is%3Aissue+is%3Aopen+label%3Aask+sort%3Acreated-asc), oldest first (`scripts/asks.sh list`). How the work runs is in [CLAUDE.md](../../.claude/CLAUDE.md).

**Last updated:** 2026-12-28.

## Where we are

- **Live: v2.9.1** (2026-12-27), at waymarrk.com: the redrawn city of 2.0.0 with everything of 2.1.0 to 2.9.1 (there is no 2.4.0). Arabic is 297 steps in 126 chapters, Morse 75 steps in 10, each to its finale, with the city, Your House, the Market, the Notice Board, the Arena, friends and songs around them, choosing your stories, a speech bubble to write to Adam, What’s new, and the keeper's room (`/admin`). What each brought and what isn't proven: [releases](releases/).
- **New in 2.8.0 to 2.9.1:** a short test that starts a new Arabic player at their own level, Waymark’s own recordings at one loudness, a house that says when its roof can’t load, the same letters for both friends on the wire, and fewer presses by mistake ([notes](releases/v2.8.0.md)); then fixes only: a press on the square opens what is drawn there, better large text, plain words for a lost connection, an expired link and words that didn’t load, two small Morse faults mended, and in the Market a slow second tap on its sign buys nothing and a picture that can’t load is said ([notes](releases/v2.8.1.md)); then recording keeps the keyboard’s place at the coffee corner, in word lessons and at the inn, the milestone check no longer waits without end for its words, and a few small finds on the square, on Nour’s cards at large text and in Decorate are mended ([notes](releases/v2.8.2.md)); then a gold drawing of the square while Waymark opens, a round finished without a connection is kept on the device and saved later, and the keeper’s room says what failed ([notes](releases/v2.9.0.md)); then fixes only: a trial or a word lesson played by keyboard keeps its place, the message form is quiet in the halls, and the message about a round that isn’t saved yet says what really happens ([notes](releases/v2.9.1.md)). Only 2.9.0 changed the database: one migration, which only adds. What comes when: [the release plan](https://github.com/Adamzvulun/Liron/issues/1508).
- **On `dev`, not live: 2.9.2,** at Adam’s word of 2026-12-28: an emailed reset or invite link opens “Set your password”, speech checks are shared by priority, the Radio Room asks Groq alone, and keyboard, recording and monthly check fixes ([notes](releases/v2.9.2.md)). It changes the database: two migrations, which delete no players’ data.
- **Known on the live site:** an emailed reset or invite link can open the square and not “Set your password”; 2.9.2 mends it ([#1780](https://github.com/Adamzvulun/Liron/issues/1780)). With several rounds kept offline, a hall can take 14 to 33 seconds to open on a slow connection; nothing is lost ([#1743](https://github.com/Adamzvulun/Liron/issues/1743)). The card at the end of a word lesson loses the keyboard’s place; 2.9.2 mends it ([#1749](https://github.com/Adamzvulun/Liron/issues/1749)).
- **Kept for later, on purpose:** [LATER.md](LATER.md).

## Where things are

- **Code:** `src/core/` is the platform, `src/subjects/<id>/` one subject each, `api/` the server's few functions, `supabase/migrations/` the database. Content is data in `content/`. The [README](../../.github/README.md) has the map and every script.
- **Running it:** [RUNNING.md](RUNNING.md). Hosting and releasing: [DEPLOY.md](DEPLOY.md), [SUPABASE.md](SUPABASE.md), [release-checklist.md](release-checklist.md). Checks: [CI.md](CI.md).
- **Why it is so:** [decisions](../decisions/). How we got here: [the archive](../archive/).
- **Two sites, two databases:** `dev` is the dev site on `waymark-dev`, `main` the live site on `waymark-prod`. Migrations apply themselves on a merge; never run one by hand. Vercel's free plan allows 100 deploys a day, and `claude/` branches don't deploy ([ADR 0057](../decisions/0057-fewer-deploys.md)).

## Money and data already agreed

Free tiers only. The exception is paid Gemini and the Claude API for the songs (2026-11-23). Adam's voice is never sent for testing. The repo is public ([ADR 0054](../decisions/0054-the-repo-goes-public.md)): the licensed Lingualism deck and book live only in `sources/`, which git ignores, and behind login.

## The environment (cloud session)

- **GitHub:** only `gh api` REST works; `gh pr`, `gh issue`, GraphQL, `workflow_dispatch`, tags and releases are refused. The `Release tags` workflow makes tags on a push to `main`. `sort` and `--paginate` can stop early: page with `per_page=100&page=N`.
- **Network:** many websites are blocked. Reachable: GitHub, npm, `api.vercel.com`, `api.supabase.com`, `api.groq.com`, `generativelanguage.googleapis.com`.
- **Keys** are set in the environment, never asked for in chat: `GEMINI_API_KEY` (free), `GROQ_KEY` (that is its name here, not `GROQ_API_KEY`), and two for the songs test. The proxy adds Supabase's and Vercel's own tokens: send `Authorization: Bearer proxy-injected`. A new key loads only in a new session.
- **npm:** Node 22's npm crashes when it resolves vitest's optional peers. Installing from the lockfile works; to change a dependency run `npx -y npm@12.2.1 install …`. Versions are exact, and at least two weeks old.
- **Playwright** stays at the pre-installed version (1.63.0); never run `playwright install`.
- **Worktrees:** link `node_modules` from the main checkout, and give each its own `E2E_PORT`. When the lockfile differs, `rm node_modules` (the link) before `npm ci`: through the link it empties the main checkout's, for every worktree.
- **Free limits:** Gemini counts per project, not per key; `gemini-3.6-flash` gives 20 requests a day and answers 503 when busy. Its paid prices double on 2027-01-01. Groq gives 100 speech checks, one back per 14 min 24 s without a call, 10 a minute; the inn’s and radio’s models 100 requests each.
- **The deck's format** (`.apkg`, zstd inside): `sources/research/gemini-speech/prep.py`, where the sources are present.
