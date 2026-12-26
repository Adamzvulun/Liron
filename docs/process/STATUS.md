# Status: start here

Where Waymark stands, and the facts of the environment it is built in. One page: rewrite a line here, don't add a history. What is being worked on is in [the asks](https://github.com/Adamzvulun/Liron/issues?q=is%3Aissue+is%3Aopen+label%3Aask+sort%3Acreated-asc), oldest first (`scripts/asks.sh list`). How the work runs is in [CLAUDE.md](../../.claude/CLAUDE.md).

**Last updated:** 2026-12-26.

## Where we are

- **Live: v2.0.0** (2026-12-25), the redrawn city, at waymarrk.com. Arabic is 297 steps in 126 chapters, Morse 75 steps in 10, each to its finale, with the city, Your House, the Market, the Notice Board, the Arena, friends and songs around them, and the keeper's room (`/admin`). What it brought and what isn't proven: [its notes](releases/v2.0.0.md); each release: [releases](releases/).
- **On `dev`, not live: 2.1.0,** which waits for Adam’s word: choosing your stories, messages to Adam, the What’s new page, your journey, friends’ names on small screens, the combo in more activities, volume sliders, faster first loads, and switches for songs and speech ([notes](releases/v2.1.0.md)). **And 2.2.0:** gentler Morse lessons, a finished Signal Tower lesson played again, and one chapter name in the hall and the journey ([notes](releases/v2.2.0.md)). **And 2.3.0:** the Morse key in sight on a phone, a finished Caravanserai lesson played again, the Market counts down to its new wares, a press near the edge of a name or sign on the square opens it, and a player’s page in the keeper’s room ([notes](releases/v2.3.0.md)). **And 2.5.0** (there is no 2.4.0): a speech bubble to write to Adam from almost every screen, recording on an iPhone after Morse has sounded (not yet tried on a real one), a What’s new that tells everything new since a player last looked, and each hall’s subject under its name ([notes](releases/v2.5.0.md)). **And 2.6.0:** Morse you key is read at your own pace, a Market that clears yesterday’s words at midnight, and in the keeper’s room any lesson by its number and a player’s name, daily goal and stories ([notes](releases/v2.6.0.md)). **And 2.7.0:** a short test that starts a new Morse player at their own level, uneven keying in your own Morse news and on the wire read about as well as in 2.0.0 again, and a privacy text that also says what Adam can change and do ([notes](releases/v2.7.0.md)). In the live 2.0.0, your own figure still covers part of a friend’s name on a phone held sideways ([#1478](https://github.com/Adamzvulun/Liron/issues/1478)).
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
- **Free limits:** Gemini counts per project, not per key; `gemini-3.6-flash` gives 20 requests a day and answers 503 when busy. Its paid prices double on 2027-01-01. Groq gives 2,000 requests a day and 7,200 seconds of audio an hour.
- **The deck's format** (`.apkg`, zstd inside): `sources/research/gemini-speech/prep.py`, where the sources are present.
