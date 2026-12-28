# Deploying (issue #15)

Waymark is hosted on **Vercel's free Hobby plan**, connected to this GitHub repo. Branch roles follow [ADR 0015](../decisions/0015-branches-and-environments.md):

| Branch | Vercel environment | Who sees it |
|---|---|---|
| `main` | **Production**: the live site, **https://waymarrk.com** (`www.waymarrk.com` redirects to it, #708; the old https://waymark-phi.vercel.app still works) | Anyone with the link; the app requires login (#16) |
| `dev` | **Preview**, at **https://dev.waymarrk.com** (the domain is assigned to the `dev` branch; the old branch URL https://waymark-git-dev-adamzvuluns-projects.vercel.app still works): the live dev site | Only people logged into the Vercel account (Deployment Protection) |
| other branches | **Preview**, one URL per push, plus a stable per-branch URL. **None** for Claude's `claude/…` branches and `release/…` branches ([ADR 0057](../decisions/0057-fewer-deploys.md)) | Same as `dev` |

`vercel.json` pins the build: framework Vite, `npm ci`, `npm run build`, and **only `dist/` is published**, plus the functions in `api/` (Vercel builds each on its own, so they import nothing from `src/`). Every path except `/api/` and `/assets/` falls back to `index.html`; a missing file in `/assets/` gets its 404 from `api/missing.ts` (#990). That matters because the repo also holds `docs/` (with its spikes) and the copyrighted `sources/` (ADR 0011). Without a build, Vercel would serve the repo's files as they are. `package.json` pins Node `22.x`, the same as CI. Without that, Vercel would pick its newest Node.

## One-time setup (Adam, in the Vercel dashboard)
Do this only **after `main` contains the app** (the first release, `v0.1.0`). Importing while `main` has no app would publish the raw repo files.

1. vercel.com → **Add New… → Project → Import Git Repository**. Connect GitHub when asked: install the Vercel app with **Only select repositories → Liron**.
2. Pick **Liron**. Name the project **`waymark`**; the name becomes part of the URLs. Vercel reads the framework and build settings from `vercel.json`, so leave them alone. **Deploy.**
3. **Settings → Environments → Production → Branch Tracking:** check that it says **`main`**.
4. **Settings → Deployment Protection:** turn on **Vercel Authentication** with **Standard Protection**. That keeps every preview, including the dev site, private to you, while production stays reachable.
5. Send Claude the two URLs (they're not secrets): the production one (**Domains**) and the dev one.
   - **Where to find the dev URL:** it only exists after `dev` has deployed once, so after the first merge into `dev` following the import. Then go to the project → **Deployments**, filter **Branch: `dev`**, open the newest one, and under **Domains** copy the address that looks like `waymark-git-dev-<your-scope>.vercel.app`. That one never changes. The address with a random hash only shows that single deploy.
   - Vercel's bot also posts preview links on each PR.

After that, every push deploys automatically: `dev` updates the dev site, and merging a release into `main` updates the live site. Claude's branches and release branches don't deploy at all ([ADR 0057](../decisions/0057-fewer-deploys.md)): Vercel Hobby allows 100 deploys a day.

## Environment variables
Set them in **Settings → Environment Variables**, never in git (`.env*` is git-ignored). Use the right environment for each:

| Variable | Production (`main`) | Preview (`dev`, PRs) | Note |
|---|---|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | `waymark-prod` project | `waymark-dev` project | #16, steps in [SUPABASE](SUPABASE.md). `VITE_` variables end up in the browser bundle. That's fine for the publishable key, which is designed to be public; Row Level Security guards the data. **Set them before merging the code that uses them**, or that deploy shows "Not set up yet". |
| `GROQ_API_KEY` | ✓ | ✓ | The "understood" check (ADR 0014), in `api/understood.ts`, and the AI partner in `api/partner.ts` (the Radio Room, [ADR 0077](../decisions/0077-the-radio-on-groq-alone.md), and the inn). **No `VITE_` prefix**: server-only, never sent to the browser. Use separate keys for Production and Preview if you can. The function also reads the two Supabase variables above, at run time. |
| `SUPABASE_SECRET_KEY` | `waymark-prod`'s | `waymark-dev`'s | Invite links ([ADR 0052](../decisions/0052-invite-links.md)), in `api/join.ts`: makes a friend's account. **Server-only, never `VITE_`.** It can do anything in its project, so it goes nowhere else. Supabase → Project Settings → API Keys. Without it, the join page says invites aren't set up. |
| `GEMINI_SONGS_API_KEY` | ✓ | ✓ | Songs (Phase 15, [ADR 0059](../decisions/0059-songs-from-youtube.md)), in `api/song.ts`: Gemini listens to the YouTube link. **Paid**, from its own Google Cloud project with billing and a budget alert, so the songs never use the quota of the regulars' voices ([the old handoff](../archive/HANDOFF.md), item 209, has the steps). Server-only. Without it, new songs can't be heard; songs already in the songbook still open. |
| `ANTHROPIC_API_KEY` | ✓ | ✓ | Songs, in `api/song.ts`: Claude explains each line and settles songs heard by ear. **Paid**; set a monthly spend limit in the Claude Console. Server-only. Without it, Gemini and then Groq explain. |
| `ANTHROPIC_WORKSPACE_ID` | ✓ | ✓ | Songs: the Console workspace (`wrkspc_…`, Settings → Workspaces → ID) that a key scoped to the whole organization must name on each call; without it such a key is refused (logged as `song: Claude refused`). Not a secret. Leave it out for a key made inside a workspace. |
| `SONGS_CLAUDE_MONTHLY_USD`, `SONGS_GEMINI_MODELS`, `SONGS_GEMINI_BY_EAR_MODELS` | optional | optional | Songs: the game's own Claude budget in dollars (default 10; set it to the Console's cap, $10 since 2026-12-09, so the game falls back before the Console refuses; at 80% explaining falls back to Gemini, then Groq), and Gemini's model order, comma-separated (default `gemini-3.8-flash,gemini-3.6-flash,gemini-3.5-flash-lite`; songs heard by ear try `gemini-4-hydrogen` before that list, and `SONGS_GEMINI_BY_EAR_MODELS`, when set, replaces their whole order, #663; Google renames models often). |
| `GEMINI_API_KEY` | ✓ | ✓ | The regulars’ voices ([ADR 0064](../decisions/0064-the-regulars-speak-aloud.md)), in `api/voice.ts`. Server-only, like the Groq key. A free AI Studio key; **don’t attach a billing account** to its Cloud project (ADR 0036 keeps it on the free tier). Without it, Hear it isn’t shown. The Radio Room doesn’t use it (ADR 0077). |

**The functions in `api/`** (all but `api/missing.ts` need the two Supabase variables at run time, to check who is asking):

| Function | What it does | Keys it uses | What it spends |
|---|---|---|---|
| `api/understood.ts` | "Say it": writes down what it hears in a recording | `GROQ_API_KEY` | One of the site’s 90 speech checks, shared by priority ([ADR 0078](../decisions/0078-speech-checks-by-priority.md)) |
| `api/partner.ts` | The Radio Room operators' lines, Sit and talk, the Coach | `GROQ_API_KEY` | One of the player's lines for the day |
| `api/song.ts` | Songs: looks up the lyrics (LRCLIB), has Gemini listen to the link, explains and settles lines with Claude, saves word fixes and pasted lyrics (3 pastes a player in 2 days), all into the shared songbook | `GEMINI_SONGS_API_KEY`, `ANTHROPIC_API_KEY`, `SUPABASE_SECRET_KEY`, and `GROQ_API_KEY` as the last fallback | One of the player's 5 new songs a day (opening a ready song is free); the game stops at 7 hours of video a day |
| `api/voice.ts` | Reads a regular's line aloud at the inn when the player presses Hear it ([ADR 0064](../decisions/0064-the-regulars-speak-aloud.md)): Gemini 3.8 Flash TTS, then Flash Lite | `GEMINI_API_KEY` | One of the player's 10 voiced lines a day; the site stops at 11 a day (Flash's measured free day) |
| `api/join.ts` | Makes a friend's account from an invite link, and makes them the inviter's friend | `SUPABASE_SECRET_KEY` | Nothing: one link, one account |
| `api/admin.ts` | Admin dashboard, Accept ([ADR 0066](../decisions/0066-the-admin-dashboard.md)): emails the invite to a request's address, which it reads from the row (never from the caller), and clears the row; also ban, unban and delete of a player (never the caller or a listed admin, #851) | `SUPABASE_SECRET_KEY`, and the caller must pass `is_admin()` | Nothing: only an admin with two-factor can call it; a repeat finds no row, a repeat ban or unban sets the same state, and a repeat delete answers 404 |
| `api/services.ts` | Tells a signed-in player which of the above are switched on (#316): four true-or-false answers, never a key or anything about one | Reads whether the two keys exist | Nothing: no AI call. It asks Supabase whose token it was sent, and the browser keeps the answer for five minutes |
| `api/missing.ts` | The 404 for a file under `/assets/` that a release removed, sent so the browser doesn't keep it for a year (#990) | None | Nothing; one of the month's function calls |

After adding or removing a key, open **the keeper's room → Health → Services** on the site: it should say "set up" or "not set up on this site" for each line.

## Free-plan limits (checked 2026-11-02 on vercel.com/docs)
- 100 deployments/day, 1 build at a time, 45 min per build.
- 100 GB data transfer/month, 1,000,000 requests/month, 1,000,000 function invocations/month.
- 12 functions per deployment; `api/` holds 9 (2026-12-22).
- Going over doesn't bill on Hobby. Vercel says you usually wait until 30 days have passed before you can use that feature again.
- Hobby is for personal, non-commercial use, which fits Waymark.

## Releasing
Branches: [ADR 0015](../decisions/0015-branches-and-environments.md). Releases come from `dev` when Adam asks for one, at most one a day unless something is broken for players; who merges is in `.claude/CLAUDE.md` (What only Adam decides).

**The version number** ([ADR 0040](../decisions/0040-versions-on-a-map.md), [ADR 0061](../decisions/0061-the-road-past-one-x.md), which names the chapters): **X** is a new chapter, something a player meets for the first time; **Y** is a planned release inside it; **Z** is a fix to the live site. Parked work gets a number only when it is un-parked.

**The steps, the same every time:**
1. Every task of the release is merged into `dev` and its issue closed.
2. **Cut `claude/release-vX.Y.Z`** from the newest commit of `dev` that has all of them, while `dev` isn’t red at its [checkpoint](CI.md#the-checkpoint-on-dev-1109); `dev` stays open. No green run on that very commit is needed: the release’s own full run (step 4) is the run of everything. Adam has had the dev site to check. It shows `dev`, which may hold more than the release: `claude/` branches don't deploy.
3. **On that branch, as commits of its own:** `package.json` carries the version, and `docs/process/releases/vX.Y.Z.md` says what a player gets, in plain words, each claim checked against an ADR or the code the branch holds. Compare the branch with `main` (`git diff origin/main...HEAD`; a cloud clone needs `git fetch --unshallow origin` first): everything a player gets from it is named in the notes. Write the release’s short lines in [What’s new](../../content/core/news.json) and the same under “In short” in the notes, take what shipped out of `planned`, and show Adam that list. `tests/version.test.ts` fails until the version matches the newest notes, and until each release’s lines in `news.json` equal its notes’ “In short”, which stands right before “What a player gets”. A fix release gives its groups titles of their own, such as “Fixes in 2.0.1”, because they stand above the X.Y.0’s groups on the page. Change the “Last release” line in `backup.yml` too: pushing it takes a [fresh backup](RUNNING.md#backups). Grep all of `docs/`, ADRs included, case-insensitive, for the shipped features' old status words (🧪, "built on dev", "switched off", "planned"), and give the reviewer the claims with their sources and the grep's hits.

   **Versions finished on the same day go live together** (Adam, 2026-12-28), as 2.1.0 to 2.5.0 did: one branch and one pull request, named after the newest, whose number `package.json` carries. Each version keeps its own notes file and its own entry in `news.json`, newest first, and the pull request has a `Closes #…` for each one’s notes’ issue (for its [place](CI.md#a-place-among-githubs-20-jobs-1538): GitHub closes nothing on a merge into `main`, so close them by hand). Only the newest gets a tag and a GitHub Release.
4. Open one PR from that branch into `main`, as a [draft](CI.md#a-draft-runs-less-1393), titled `Release vX.Y.Z — Name`, with `Closes #<the notes’ issue>` so that it has its row’s [place](CI.md#a-place-among-githubs-20-jobs-1538). It is reviewed and played as a draft (step 6), then marked ready, and CI runs on its head every spec on desktop and phone, the accessibility checks, the unit tests again in a far time zone and every planted bug.
5. **Adam's part:** for an X.0, the [release checklist](release-checklist.md), extended for what's new; otherwise a short list of the new things only. **A fault found now is repaired on the release branch** and reviewed like any change. A pull request into `main` doesn’t run its new tests on the old code or repeat its changed specs (and only its full run has the far time zone), so before that review run all this here and give the reviewer the results: `node scripts/red-then-green.ts <head before the repair> HEAD`, `node scripts/red-then-green.ts --zone <head before the repair> HEAD`, and for the specs it changed `CHROMIUM_HEADLESS_SHELL=playwright npx playwright test <specs> --repeat-each 5 --retries 0 --trace off --pass-with-no-tests`, once with `--grep-invert @timing --workers 2` and once with `--grep @timing --workers 1` ([a lane](CI.md#locally)). One that needs a migration goes through `dev` first and the release is cut anew: a migration must run on `waymark-dev` before the live database, and only a push to `dev` or `main` runs it.
6. `reviewer` passes the head of the release branch, and `tester` plays it: the merge script refuses without both (run `git fetch --unshallow origin` first: a cloud clone lacks the history it compares). Each change was reviewed on its way into `dev`, so this review covers what releasing adds: the version, the notes and each claim in them, the migrations in order, the live site's settings the release needs, any repair, and that everything a player gets from the branch, compared with `main`, is named in the notes. When the full run is green, the Backup run on the branch has succeeded and Adam has said so, it is merged with a **merge commit**. The `Release tags` workflow tags `main` with `vX.Y.Z` and publishes its GitHub Release ([CI](CI.md)).
7. **Check the runs on `main`:** DB migrate green, then, while `waymark-prod` has no Tarab file, the `Tarab` workflow (ADR 0063). It starts by itself on the release that brings `scripts/tarab/` changes, after waiting for the bucket DB migrate makes; if it didn't run, run it by hand (Actions → Tarab → Run workflow, on `main`). Good: its log ends `Uploaded tarab/songs.json.gz.` and Supabase → `waymark-prod` → Storage → `tarab` holds the file. Without it, prod songs heard by ear simply go without Tarab's corrections.
8. **Bring `main` back into `dev`** by a pull request from a `claude/` branch cut from `main` (a conflict with `dev` can’t be mended on `main` itself), merged with a merge commit: it brings the notes, the version and the repairs, and needs its review and play like any piece. Here GitHub too runs a repair’s new tests on the old code and repeats its changed specs, now on top of `dev`.
9. Adam signs in on the live site, and [STATUS](STATUS.md) says what is released.

A problem found **after** the merge is a Z fix: steps 3 to 9 on a `claude/release-vX.Y.Z` cut from `main`, so that it gets its backup too. The fix is a repair on that branch, with step 5’s checks. That backup starts only once `main`’s own `backup.yml` names `claude/release-*`, which it gets with the first release cut this way; until then, take `backup.yml` from `dev` onto the branch first. If it needs a migration, it goes through `dev` first and its commits are then brought to that branch, but only while `dev` holds no other migration that isn’t live: an older one [would be refused later](CI.md). Otherwise the release is cut from `dev`.

### The first real release, v1.0.0
Done 2026-11-17; kept for its one-time steps.

`main` still holds the M1 site (v0.1.0), so v1.0.0 carries everything since, every version on `dev` up to 3.0 ([ADR 0049](../decisions/0049-one-zero-ships-what-dev-holds.md)). When Adam says "release", these steps, in this order:
1. **Vercel, Production environment:** check that `GROQ_API_KEY` and `GEMINI_API_KEY` are set for **Production**, not only Preview (the table above). Without them the live site runs, but Sit and talk, the "understood" check and the operators' live news stay off.
2. **GitHub secrets:** check that `SUPABASE_PROD_DB_URL` and `SUPABASE_PROD_SECRET_KEY` are set ([SUPABASE](SUPABASE.md#migrations)). The DB migrate run stops at once without them.
3. **The release branch and PR.** Adam makes `release/v1.0.0` from `dev`'s head on GitHub (Code → Branches → New branch, source `dev`; Claude's session can push only its own branch). The release PR goes from it into `main`, titled `Release v1.0.0`, with the release notes as its text ([ADR 0040](../decisions/0040-versions-on-a-map.md), [ADR 0049](../decisions/0049-one-zero-ships-what-dev-holds.md)). CI runs on it as on any PR. When CI is green, Adam merges it with a merge commit.
4. **Watch the DB migrate run on `main`.** It applies every migration since v0.1.0 to `waymark-prod`, then uploads the private content. Check its log before signing in.
5. **Your account on `waymark-prod`:** if it doesn't have one yet, invite yourself (SUPABASE steps 7–8). Do this after step 4: the first account a project gets can read the deck. If you already had an account there, the licensee migration added it.
6. **Tag `main` with `v1.0.0`** in GitHub Releases (the session's git proxy refuses tag pushes).
7. **Realtime on `waymark-prod`:** Supabase → Realtime → Settings → switch **Allow public access** off ([RUNNING](RUNNING.md#friends)). Free; it keeps the wire between friends private.
8. **Play the live site** on a phone and a desktop.

**Your progress doesn't move.** `waymark-prod` and `waymark-dev` are separate databases (ADR 0015), so the live site starts you at level 1, with what you've learned on the dev site left behind there. Copying it across would be a one-off script; ask for one before the release if you want it.

## Security headers
`vercel.json` sends a strict Content-Security-Policy and the other security headers (security review M3, 2026-11-04). Scripts and styles come only from our own site, with no inline styles and no eval. The only outside host is Supabase (`https://*.supabase.co`, and `wss://` for realtime).
- **Adding anything from another host** (a font, an API, an analytics script) means adding it to the CSP, or the browser blocks it.
- **Painted SVG markup** must use classes, not `style="…"` attributes: the CSP blocks inline styles.
- `tests/e2e/headers.spec.ts` loads the app with these exact headers and fails on any violation, so CI catches a break.
- The Vercel toolbar on preview deployments (comments) isn't allowed by the CSP, so it may not load there. The site itself is unaffected.

## The link preview card

`index.html` carries Open Graph tags, so a link shows a card in WhatsApp, Messages and the like. The card is `public/og-image.png`, drawn from the city gate's picture by `node scripts/og-image.ts`. Apps want the card's whole address: at build time Vite fills `%SITE%` from `VERCEL_PROJECT_PRODUCTION_URL`, a variable Vercel sets by itself (the live site's shortest address, its own domain once it has one). Nothing to add in Vercel. Previews are behind Vercel Authentication, so only the live site's links show the card.

## The front page's pictures

`welcome/` shows the city, so its pictures change when the city does. The square, the two halls and the house (`welcome/img/`) are taken from the app by `FRONT_PICTURES=write npx playwright test front-pictures --project=desktop`, and Nour (`welcome/nour.svg`) is written by `node scripts/nour-svg.ts`. Look at the pictures after. To take one of them alone, add `-g` and its name (`-g house`).
