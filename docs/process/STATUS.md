# Status: start here

Where Waymark stands, and the facts of the environment it is built in. One page: rewrite a line here, don't add a history. What is being worked on is in [the asks](https://github.com/Adamzvulun/Liron/issues?q=is%3Aissue+is%3Aopen+label%3Aask+sort%3Acreated-asc), oldest first (`scripts/asks.sh list`). How the work runs is in [CLAUDE.md](../../.claude/CLAUDE.md).

**Last updated:** 2027-01-02.

## Where we are

- **Live: v2.11.0** (2026-12-29), at waymarrk.com: the redrawn city of 2.0.0 with everything of 2.1.0 to 2.11.0 (there is no 2.4.0). Arabic is 297 steps in 126 chapters, Morse 75 steps in 10, each to its finale, with the city, Your House, the Market, the Notice Board, the Arena, friends and songs around them, choosing your stories, a speech bubble to write to Adam, What’s new, and the keeper's room (`/admin`). What each brought and what isn't proven: [releases](releases/).
- **New in 2.8.0 to 2.11.0:** a short test that starts a new Arabic player at their own level, Waymark’s own recordings at one loudness, a house that says when its roof can’t load, the same letters for both friends on the wire, and fewer presses by mistake ([notes](releases/v2.8.0.md)); then fixes only: a press on the square opens what is drawn there, better large text, plain words for a lost connection, an expired link and words that didn’t load, two small Morse faults mended, and in the Market a slow second tap on its sign buys nothing and a picture that can’t load is said ([notes](releases/v2.8.1.md)); then recording keeps the keyboard’s place at the coffee corner, in word lessons and at the inn, the milestone check no longer waits without end for its words, and a few small finds on the square, on Nour’s cards at large text and in Decorate are mended ([notes](releases/v2.8.2.md)); then a gold drawing of the square while Waymark opens, a round finished without a connection is kept on the device and saved later, and the keeper’s room says what failed ([notes](releases/v2.9.0.md)); then fixes only: a trial or a word lesson played by keyboard keeps its place, the message form is quiet in the halls, and the message about a round that isn’t saved yet says what really happens ([notes](releases/v2.9.1.md)); then an emailed reset or invite link opens “Set your password”, speech checks are shared by priority, the Radio Room asks Groq alone, and keyboard, recording and monthly check fixes ([notes](releases/v2.9.2.md)); then a “Say it” card asks once whether recordings may go to Groq, with a switch in Settings, and after a yes feedback comes each time you stop; a result says which daily contract it paid; larger text in the house and on Nour’s cards; and plain words when a save or an answer is lost ([notes](releases/v2.10.0.md)); then at the coffee corner each word is marked heard or not caught, also when you meet a phrase, and silence isn’t sent; true words when the shared speech checks run out; kept rounds hold up a hall for 4 seconds at most; and “Set your password” stays until one is set ([notes](releases/v2.11.0.md)). The database changed in 2.9.0 (one migration), in 2.9.2 (three), in 2.10.0 (two) and in 2.11.0 (one); none deletes players’ data. What comes when: [the release plan](https://github.com/Adamzvulun/Liron/issues/1508).
- **Known on the live site:** no speech check has been made there since 2.9.2 changed how they are counted; the notes have the steps to try one. [2.11.1](releases/v2.11.1.md), which goes live at Adam’s word, mends one more: after a password link, pressing Back shows its sign-in token in the address again ([#1894](https://github.com/Adamzvulun/Liron/issues/1894)). [2.12.0](releases/v2.12.0.md), at his word too, lets “Say it yourself” in the word lessons say whether you were heard.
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
