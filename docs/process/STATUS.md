# Status: start here

**Read this first in every new session**, then the latest [handoff](HANDOFF.md). It says where we are and what comes next. Update it before a session ends.

- **Last updated:** 2026-12-22 (HANDOFF 258): **the new look is being built on `dev`**, down [one build order](../research/the-new-look-2026-12-22.md#the-one-build-order) that Adam gave the go to ("Yes to all, continue building"). Steps 1 and 2 are done, and so are #965 and #966 of step 3, Settings ([#1073](https://github.com/Adamzvulun/Liron/pull/1073)). Nothing of the new look is on the live site. Earlier sessions are in [HANDOFF.md](HANDOFF.md).
- **The team's tools** (2026-11-28): the code graph (graphify), ponytail and auto-compact load in every session (#549, HANDOFF 206); the team logs its work and improves through retros (#550–#552, HANDOFF 207).
- **The work order is [PLAN.md](PLAN.md)**, in the order of [VERSIONS.md](VERSIONS.md). How we got here is in [HISTORY.md](HISTORY.md).

## Where we are

**Waymark is live at v1.18.0**, new words and their roots (released 2026-12-12, #832, Adam's go: the Maknuune chapters 114–124, roots, six phrases to a woman, combos, sing it back; [notes](releases/v1.18.0.md)). Before it, **Waymark was live at v1.17.0**, the regulars speak (2026-12-10: *Hear it* at the inn, our own four phrases, songs heard by ear made better, [notes](releases/v1.17.0.md)); v1.16.0 was the songs (2026-12-09: the singer's corner, [notes](releases/v1.16.0.md)); v1.15.0 was hearing the street (2026-12-05: *Hear it*, the echo well's sentence listening); v1.14.0 was the front door (2026-11-29); every feature and its status is on one page in [FEATURE-MAP.md](FEATURE-MAP.md). Before it, v1.8.0 (safe for friends, faster Morse, the milestone check, Spell it); v1.7.0 was visiting together (v1.6.0 was the roof; v1.4.0 made a home of your own). Phases 1–16 of [PLAN.md](PLAN.md) are built (the new look and the epics around it come after them); Phase 11 (*Hear it*) is live in v1.15.0 ([notes](releases/v1.15.0.md)) and Phase 15 (the songs) in v1.16.0. Adam's own items are the first friends and the parked items in [LATER.md](LATER.md). Since v1.0.0: friends read the deck (v1.1), invite links (v1.2), the square on an iPhone (v1.2.x), and Nour the lamplighter's guide for new players (v1.3). Each release's notes are in [releases/](releases/) and the map in [VERSIONS.md](VERSIONS.md). The repo is public since 2026-11-22, with the deck's text out of its tree and its history ([ADR 0054](../decisions/0054-the-repo-goes-public.md)), so CI costs nothing.

| | State |
|---|---|
| **The city** | The square, Your House (avatar, wardrobe, ledger, Fellowship), the Market, the Notice Board (quests, contracts, chests, the party feed), the Arena |
| **Signal Tower (Morse)** | The whole road: 75 steps in 10 chapters, ending in the finale Forty Winters (the Morse capstone). Koch lessons for 41 characters, Instant Recognition, sending with a key, the Codebook's words, the callsign rush, three rank trials, the Radio Room with AI operators, and the wire to a friend |
| **Caravanserai (Arabic)** | The whole road: 297 steps in 126 chapters, ending in the finale The Stranger at the Gate (the Arabic capstone). The script and its marks, the slate, the echo well, survival phrases, 3,390 words in 113 chapters, each with a regular and a trial, then 323 Maknuune words in chapters 114–124 (v1.18.0), grammar cards, Sit and talk with the regulars, the Coach |
| **After the end** | The long evenings: master contracts, a station of the day, personal bests to beat ([ADR 0048](../decisions/0048-the-long-evenings.md)) |
| **Never lost** | One compass line says the next step everywhere: the square, both halls, every result screen. A first page greets a new player ([the Road](../game/the-road.md)) |
| **The look** | Live: painted in the browser, no blue backgrounds ([Grounds](../design/grounds.md)). On `dev`: dark wood and new lettering on the screens done so far; the places as pictures are not built yet ([ADR 0071](../decisions/0071-the-city-in-pictures.md)) |
| **Under it** | Login, saved progress, XP, levels, gold, gems, streaks, spaced repetition, ranks, achievements, friends, challenges, quests and gifts, the wire, two finales. Every decision is an ADR in `docs/decisions/`; unit and browser tests on every PR |

### What lives where, and how to run it
- **The code:** `src/core/` is the platform, `src/subjects/<id>/` one subject each; content is data in `content/`; the database is `supabase/migrations/`. The [README](../../.github/README.md) has the map and every script (`npm run dev`, `npm test`, `npm run e2e`).
- **Running the game day to day:** [RUNNING.md](RUNNING.md), the keeper's handbook (keys, allowances, friends, the keep-alive). Hosting: [DEPLOY.md](DEPLOY.md) and [SUPABASE.md](SUPABASE.md).
- **Releasing:** [release-checklist.md](release-checklist.md), then a PR from `dev` into `main`, merged with a merge commit once it is green.
- **Adding a subject:** [ADDING-A-SUBJECT.md](ADDING-A-SUBJECT.md). **What stays open on purpose:** [LATER.md](LATER.md).

## What comes next

**Now (2026-12-22):** the new look, everything Adam said go to. The order is [the one build order](../research/the-new-look-2026-12-22.md#the-one-build-order); the live list is [BACKLOG.md](../../.claude/BACKLOG.md).

- **Done:** step 1 (#1034, #990, #972), step 2 (#991 to #996, #1038, #1051 to #1053) and, in step 3, #965 and #966.
- **Being built now:** the rest of Settings (#967 to #970), the drawing scripts and the place shown as a picture (#1036, #1037), the house's grid and the saving of a bigger room (#1014, #1016), and three fixes (#998, #1000, #1001).
- **Then, in this order:** epic #964 (Settings) is finished; #1033 (the city in pictures) with the halls (#988); #961 (meet Nour first); #989 (Your House); the other places; #971 (the Guidebook); the rest of #987 and #1050; and the full check, #978.
- **Waiting for Adam:** the release [#861](https://github.com/Adamzvulun/Liron/issues/861) (v1.19.0, the keeper's dashboard), which the plan wants out before step 4; and #992's answer, 27 kB less to download ([ADR 0072](../decisions/0072-the-database-library-in-parts.md)).
- **Still open from before:** a first real friend (#332); niche songs' links (#654); the video's description as a lyrics hint (#906); the restore drill (#645).
- **Parked:** the third subject (#337), the release of the Fellowship (#332) and how the square feels on his phone (#137), in [LATER.md](LATER.md).

**Claude's:** fixes for whatever Adam or a friend finds, and keeping these docs true.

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

The table is the first build (M0–M3). Later epics are listed in [PLAN.md](PLAN.md); the newest are #961, #964, #971, #978, #987, #988, #989 and #1033.

## How the backlog is organised in GitHub
- **Milestones are labels** (`milestone:M0`, `milestone:M1`, `milestone:M2`), because the GitHub tools available to Claude can't create real milestones. Adam can convert them in the GitHub UI if he wants.
- **Epics** are issues labeled `type:epic`. Their tasks are GitHub **sub-issues**, so progress shows on the epic.
- **Other labels:** `type:feature|chore|content|design|research|bug`, `track:core|morse|arabic`, `prio:p0|p1|p2`, and `needs:adam` (blocked on something only Adam can do, like creating an account).
- **Gotcha:** creating an issue *with a parent* fails if one of its labels doesn't exist yet. Create the issue first, then attach it with the sub-issue tool. Issues without a parent create missing labels automatically.

## How to work (short version of [WORKFLOW](WORKFLOW.md) and [CLAUDE.md](../../.claude/CLAUDE.md))
- **Branches ([ADR 0015](../decisions/0015-branches-and-environments.md)):** `main` is the live site, and `dev` is the live dev site and the default branch.
  - Feature branches come from `dev`; PRs go into `dev` (`Closes #N`). Since [ADR 0057](../decisions/0057-fewer-deploys.md), Claude makes fewer, larger PRs: a phase's PR may close several issues.
  - Releases are PRs from `release/vX` into `main`, merged with a merge commit at Adam's go.
  - **When to release:** Adam decides; Claude merges a green release PR at his word. Nothing is released under `/away`.
  - **Version numbers ([ADR 0040](../decisions/0040-versions-on-a-map.md), [ADR 0061](../decisions/0061-the-road-past-one-x.md)):** X is a new chapter of Waymark, Y a planned release inside it, Z a fix. The release PR sets `package.json`'s version, and the tag and GitHub Release are made by the `Release tags` workflow (`.github/workflows/release-tags.yml`).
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
- **Adam's, standing:** words past Maknuune's first chapters need his call on a source (#565). Listed in [LATER.md](LATER.md).
- **Adam's, standing:** `GROQ_API_KEY` on the dev site (Claude can't reach the dev site to check). Settings → Services says whether it's on (task 1.8); the key must be ticked for **Preview** in Vercel. Also: try the Morse sound on an iPhone after a phone call or a locked screen (`resumeOnGesture`, §4ax).
- ~~**The words left out on purpose**~~ (report §4bc): Adam answered on 2026-11-15. The stepfamily and the national days are in (chapter 113); the adult, toilet and grim words are skipped for now.
- ~~**The inn's character sheets**~~ (report §4at): done on 2026-11-15 (§4bd).
- ~~**The M5 questions**~~: left to Claude, [ADR 0039](../decisions/0039-fellowship-answers.md). The regulars' voices are in v1.17.0 (released 2026-12-10), on Gemini's free TTS (#342, ADR 0064).
- ~~**E15 (the Radio Room operators' free text)**~~: Adam said yes to all six questions (2026-11-10, ADR 0036).
- ~~**The review's decisions**~~ (end of [the full review](reviews/2026-11-04-full-review.md)): all decided 2026-11-04.
- ~~In-app mic and data~~: decided 2026-11-04, the Groq check is approved, opt-in, through a server-side function.
- Decided 2026-11-01/02: free tiers only, no paid tier (since 2026-11-23, except paid Gemini and Claude for the songs, Phase 15); his voice is not sent for testing; no Azure (he will look again himself, 2026-11-16); nothing runs locally; hosted free APIs only. He wants one stable model rather than hopping between models.
- Decided 2026-11-02: git flow feature → dev → main with two live sites (ADR 0015). Vercel and Supabase accounts created.
