# Running Waymark: the keeper's handbook (task 4.7, #339)

How to look after Waymark without Claude. Each procedure says whether it has been done once for real. **Untested** means nobody has followed it yet, with the reason.

Where things live:

- **Code:** GitHub, `Adamzvulun/Liron`.
- **Site:** Vercel, project `waymark`. Production is `main`; the dev site is `dev` ([DEPLOY](DEPLOY.md)).
- **Data:** Supabase, projects `waymark-prod` and `waymark-dev` ([SUPABASE](SUPABASE.md)).
- **AI keys:** Groq and Google AI Studio, set in Vercel.

## Each month (about 20 minutes)

Open an issue from the **Monthly check** template (GitHub → Issues → New issue). It holds this list as checkboxes.

1. **The keep-alive.** GitHub → Actions → **Keep alive**. The last runs should be green. If one is red, see [When the keep-alive fails](#when-the-keep-alive-fails). *Untested: the schedule only starts once v1.0.0 is on `main`.*
2. **The usage pages.** Look at each, and note anything near its limit in the issue:
   - **Supabase:** each project → **Usage** (database size, storage, egress).
   - **The data budget** (`waymark-prod` only): **SQL Editor** → paste [`supabase/reports/size-report.sql`](../../supabase/reports/size-report.sql) → **Run**. It only reads. Copy the whole-database line and the five growing tables (`review_log`, `rating_log`, `subject_events`, `saved_sessions`, `chat_lines`) into the issue. The free database holds 500 MB; anything past 300 MB, tell Claude, and we'll write the retention ADR (#516). Claude can also read it with the Supabase Management API (first run 2026-12-10: 27 MB).
   - **Vercel:** the team → **Usage**. Going over doesn't bill on Hobby; the feature stops until the 30 days are up ([DEPLOY](DEPLOY.md#free-plan-limits-checked-2026-11-02-on-vercelcomdocs)).
   - **GitHub Actions:** nothing to check. The repo is public, so its runs are free ([CI](CI.md#cost)).
   - **Groq:** console.groq.com → **Usage**. **Google AI Studio:** aistudio.google.com → your key's project → usage.

   *Untested: Claude can't reach these dashboards. The page names were current on 2026-11-17; they move.*
3. **The keeper's room → Health → Services** on the live site. All four lines should say what you expect ("set up", or "not set up on this site" for a key you removed). *Untested until the release.*
4. **Play for ten minutes** on the live site. A broken thing goes in a **Bug** issue.

## Each year

1. **Dependency updates.** The steps are in the next section. Do them at least once a year, and sooner when GitHub shows a security alert (repo → **Security**). *Untested by Adam; Claude has done every update so far.*
2. **Rotate the keys** (see [Rotating a key](#rotating-a-key)): the Groq key, the Gemini key, and the two Supabase secret keys. *Untested.*
3. **Read the free tiers again.** Vercel, Supabase, GitHub, Groq and Google change their plans. Check that the numbers in DEPLOY.md and CI.md are still true, and fix the docs if not. *Untested.*

## Are the work chats working?

While Claude builds, `scripts/pulse.sh report` says for each work chat how many of its four agents work, and if not all, why (`FINISHED`, `WAITING`, `FORGOT`, `STUCK`, `SILENT`, `UNKNOWN`). `scripts/pulse.sh watch` waits, and ends when something new is wrong with a chat on two sends in a row, when `dev` is red, or when it can’t look; `STUCK`, `SILENT`, `FORGOT`, `OVER` and a red `dev` again each hour they last. It also says how often each chat was compacted: more than twice is `OVER`, hand over now. Each chat sends its numbers with `pulse.sh send`, and when its lead last took a step and whether an API error ended it: `STUCK` covers a lead that stopped while its loop goes on. The report ends each chat with one line for the lead and for every agent of the session, finished ones too: tokens (input, cache read, cache write, output), time and waiting, or `unknown`. Waiting is the time in calls known to wait (a command with a `sleep` or a `gh … watch` in it, even if it also works; `merge-when-green.sh` in the foreground; a wait tool), so it is an estimate: other scripts that poll aren’t seen. It only reports ([what the dispatcher does](../../.claude/skills/run-asks/dispatching.md#the-hourly-check)). *Untested: the chats start sending once their backup loop has the new line.*

`node scripts/why-lost.ts [YYYY-MM-DD | hours]` says why a day (or the last 24 hours) lost time: red hours of `dev` with their causes, each piece’s CI runs and reviews, and the minutes waited for a place; it also lists the faults somebody wrote down with the piece that brought each: issues with a line `Brought by: #N`, and in the text of a red checkpoint’s repair. It also says how long merged pieces were open, the middle one and the slowest tenth. The dashboard’s refresh reads a finished day’s numbers from it once, for the workflow’s scorecard (#1739). For each release’s notes merged in that time it says how long they were open and how long finished pieces stood still meanwhile (merged pieces only, so far; #1750). It only reads GitHub, `claude/places` and `claude/verdicts` (one line a review or play, noted on the chat’s machine and sent by `scripts/backup-work.sh`), and needs `gh`.

**To have `judge` compare two days blind** (#1720): `node scripts/blind-records.ts <before-day> <after-day> --out <folder> --key <file> [--extra <before-file> <after-file>]` runs the report above for two whole, finished UTC days and writes them as `A.md` and `B.md`, by a coin toss, into `judge-1`, `judge-2` and `judge-3` under `--out`. `--extra` adds a private file to each day, such as its usage numbers, both made the same way with the same headings. The extra files, the folders and the key stay in the scratchpad, never in a checkout. Each judge’s brief names only its own folder, and the key is opened when all three verdicts are in. The judge starts without CLAUDE.md (`omitClaudeMd`), which describes today’s way of working and so hints at the later day. The script removes how long each run took, clock times, dates, numbers and the names of tests and scripts, lists pieces, red times and the tests of a failure in no order of time, names no piece in a red time or a fault (only how many), and leaves out of both records what one of them lacks; what still shows is the counts, the sizes, the lengths of red times and waits, how long merged pieces were open, and how CI ran then (a day before draft runs has none, and a job or check added later is named only after it). For two days side by side: a red time that crosses midnight is cut there and stands in both, a merged piece’s average counts its runs of the day before, and a piece open at one day’s end may be merged in the next; labels differ between the records, but a judge who matches such a thing by its failures or counts may guess the order. It refuses a day with a run still running. It refuses days before 2026-12-25: before the browser tests’ second try (2026-12-24, 22:36 UTC) the report calls their failures “cause unknown”.

## Is the front desk’s memory right?

Where there is a memory (a checkout of its private repository at `WAYMARK_MEMORY`, else `waymark-memory` beside this one), a chat is shown it at every start (the dispatcher not after a compaction or a `/clear`, when it gets its own issue instead), and at the end of a turn of any chat but the dispatcher it is looked at when the last look is two hours old: a fault, or a push that didn’t go up, keeps the chat going once. The front desk is also held once when its chat is at 70% of `autoCompactWindow`, to write under `## In flight` in `now.md` the step in hand and the next, whom it waits for and what it promised, and to keep it current until it is cleared. The look and the clearing read only the last 100 MB of a chat’s log. By hand: `scripts/memory.sh check` names the faults, `scripts/memory.sh save "<message>"` checks, commits and pushes, and the scores are in its `history/scores.tsv`. The script’s head says the rest.

## Updating dependencies

Versions are pinned exactly in `package.json`, and a new version should be at least two weeks old before you take it (STATUS.md, "Pinning").

1. On your computer: `git checkout dev && git pull`, then `git checkout -b chore/deps-YYYY-MM`.
2. `npm outdated` lists what is behind. Take one package, or a few related ones, at a time: `npm install name@x.y.z --save-exact`.
3. Run the checks: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, then `npm run e2e`. The first e2e run on a computer needs `npx playwright install chromium`.
4. All green: commit, push, and open a PR into `dev`. CI runs the same checks. Merge it when CI is green, check the dev site, then release as usual ([DEPLOY](DEPLOY.md#releasing)).
5. Red: undo that package (`git checkout package.json package-lock.json && npm ci`) and leave it for later, writing in an issue what failed.

**When CI's `npm audit` step fails** (#707): a production dependency has a high or critical advisory. Take the fixed version the advisory names; a security fix may skip the two-week wait, after a look at its release notes. If no fix exists yet, open an issue and decide with Claude whether the advisory touches how Waymark uses the package. If it failed on a network error instead (the registry didn't answer), re-run the job. Dev-only tools aren't gated in CI: their advisories are read at the yearly update, or sooner when one is critical.

A **major** version (the first number changes, e.g. React 19 → 20) usually needs code changes. Leave those for a session with Claude.

## Rotating a key

Rotate a key once a year, or **at once** if it may have leaked (pasted in a chat, shown on screen, committed). Make the new key first, then delete the old one, so the site never runs without one. *All untested.*

| Key | Where to make a new one | Where it goes |
|---|---|---|
| `GROQ_API_KEY` | console.groq.com → **API Keys** → Create | Vercel → **Settings → Environment Variables**, for Production and Preview. Then **redeploy** both (Deployments → the latest → Redeploy): variables only apply to new builds. |
| `GEMINI_API_KEY` | aistudio.google.com → **Get API key**. Keep it in the same Cloud project, and never attach billing (ADR 0036). | The same as Groq. |
| `SUPABASE_PROD_SECRET_KEY`, `SUPABASE_DEV_SECRET_KEY` | Supabase → the project → **Project Settings → API Keys** → a new secret key | GitHub → repo → **Settings → Secrets and variables → Actions**, the secret of that name |
| The database password (inside `SUPABASE_*_DB_URL`) | Supabase → **Project Settings → Database → Reset database password** | Rebuild the connection string ([SUPABASE](SUPABASE.md#migrations), steps 1–3) and replace the GitHub secret |

After a rotation:

1. Open **the keeper's room → Health → Services** on the site for the AI keys.
2. Run **Actions → Keep alive → Run workflow** for the database secrets.
3. Delete the old key at its provider.

## When the keep-alive fails

GitHub emails you. The steps are in [SUPABASE](SUPABASE.md#keep-alive):

1. Restore a paused project.
2. Fix a missing or changed secret.
3. Run the workflow again by hand.

## A paused project

The site shows its login screen but can't sign in, or the keep-alive fails. In Supabase, open the project. If it says **Paused**, press **Restore project** and wait a few minutes; the data is kept. Then run Keep alive by hand to check. *Untested: no project has been paused yet.*

## Friends

Waymark is invite-only: sign-ups are switched off in Supabase.

- **To add a friend, or reset their password:** [FRIENDS.md](FRIENDS.md). Send an invite link from **Settings → Invite a friend** on the live site, and they make their own account ([ADR 0052](../decisions/0052-invite-links.md)). Making the account by hand and handing over a password is the fallback; they change it in **Settings → Password**. Friends get the deck ([ADR 0050](../decisions/0050-friends-learn-from-the-deck.md)): since v1.1.0 every new account is a licensee by itself. *Untested.*
- **Before friends key to each other on the wire (v2.4):** in the Supabase dashboard, for each project (dev and live), open **Realtime → Settings** and switch **Allow public access** off. It's free. Waymark always asks for a private channel, which only the two friends may join ([ADR 0046](../decisions/0046-the-wire.md)); this setting stops anyone from opening a public channel instead. *Untested.*
- **To remove a friend:** the same page → their row → **Delete user**. Everything of theirs goes with the account: progress, wallet and reviews are deleted with it (`on delete cascade`). *Untested.*
- **When a friend asks to leave or to have their data:** they do it themselves in **Settings**, under **Account** (**Download my data**, **Delete my account**); see [FRIENDS.md](FRIENDS.md#a-friend-wants-to-leave). Nothing to do on your side, and no way to undo it. *Untested on a live project.*

## Backups

Every Sunday (and whenever `backup.yml` itself changes on `dev`), the **Backup** workflow dumps `waymark-prod` (accounts and everything in `public`), encrypts it with your `age` public key, and keeps it 90 days as the run's artifact ([ADR 0062](../decisions/0062-backups-and-mail.md)). Each release's notes change the “Last release” line in `backup.yml`, so their merge into `dev` takes a fresh backup before the release. The file is public, like every artifact of a public repo, so it is only ever stored encrypted.

**The key** (2026-12-06): Claude made the pair in its session, put the public key (`age1snc5e8aqxreenzq3cvswpqpafg3a2jf63cal5c2emgx2t9jvsafqrfnmzr`) in `AGE_RECIPIENT` in `.github/workflows/backup.yml`, and sent Adam the private key, `waymark-backup.key`, as a file in the Claude app. The private key passed through that session once; to rule that out, make a new pair yourself and swap the public key:
1. Install `age` (`brew install age`, or `winget install FiloSottile.age`).
2. `age-keygen -o waymark-backup.key`. It prints `Public key: age1…`.
3. Keep `waymark-backup.key` safe and offline (a password manager's file attachment, plus a USB stick). **If it's lost, every backup is unreadable; if it leaks, delete the artifacts, make a new pair, and have every player reset their password (the backups hold emails and password hashes).** Never put it in GitHub.
4. Put the `age1…` public key into `AGE_RECIPIENT` in `.github/workflows/backup.yml` (or give it to Claude; it's safe to paste anywhere). Keep the old private key until the backups made with it expire (90 days): they stay locked to it.

**Check a backup restores** (the drill, #645; do it once, then after any change to `backup.yml`): download the newest artifact from the Backup run, unzip it, and run

```bash
scripts/backup-restore-check.sh waymark-prod-<date>.dump.age waymark-backup.key
```

It needs `age` and a running Docker (on Windows, Docker Desktop with WSL or Git Bash; only Linux has been tried so far). If prod has moved past Postgres 17, add its major version as a third argument (the Backup run's log says it). It decrypts the file, restores it into a throwaway Postgres container with no network and its data in memory, and prints each table's rows in the archive and after the restore. Good: it ends `PASS: every table restored with all its rows`. A few `pg_restore` errors are expected and fine (for example `schema "public" already exists`, and Supabase's own admin objects), because the check is the row counts. Nothing leaves your machine; the container, its data and the decrypted copy are deleted at the end. A first FAIL on a real backup may be Supabase's own `auth` objects not restoring here: Claude checks the error lines before blaming the backup. If it says FAIL, or can't decrypt, tell Claude. *Proven 2026-12-10 (#758) on a test backup made the way the weekly run makes one (Postgres 17, the migrations, seeded rows): a pass, plus a wrong key, a damaged file, a file that isn't a dump, a dump with no rows, and a skipped restore each fail, and a run leaves no container or volume behind. Not yet run on a real backup: that's #645.*

**To restore for real** (into a new Supabase project, never tried): `age -d -i waymark-backup.key waymark-prod-<date>.dump.age > prod.dump`. In the new project, apply our migrations first (`supabase db push`), then `pg_restore --data-only --no-owner -d "<the new project's connection string>" prod.dump`, with a `pg_restore` at least as new as the dump's Postgres.

## Email

Supabase's own mail reaches only you, so a friend's "Send reset email" never arrives. With Resend as Supabase's mail server it does ([ADR 0062](../decisions/0062-backups-and-mail.md)). Free up to 100 emails a day; Resend sees each address and email it sends. Friends' invites stay links; accepting a request in the keeper’s room emails one ([ADR 0066](../decisions/0066-the-admin-dashboard.md), below).

**Once, to switch it on:**
1. Make a free account at resend.com. **Domains → Add domain:** `waymarrk.com`.
2. Add the DNS records Resend shows (SPF and DKIM, a few TXT and MX lines) at the domain's registrar, then press **Verify** in Resend.
3. **API Keys → Create:** sending access only, for that domain.
4. In Supabase, for **`waymark-prod`** (and `waymark-dev` if you like): **Authentication → Emails → SMTP Settings → Enable custom SMTP**. Sender `no-reply@waymarrk.com`, name `Waymark`, host `smtp.resend.com`, port `465`, username `resend`, password the API key.
5. Try it: on the live site's sign-in, **Forgot your password?** with your own email.
6. **The templates:** our three (reset, invite, change email) from [email-templates.md](email-templates.md), in both projects. Claude sets them through the Supabase API and reads them back (done 2026-12-14).
7. **DMARC** (free; helps mail reach inboxes, and comes first for any logo in the inbox list later): a Vercel DNS record, name `_dmarc`, type `TXT`, value `v=DMARC1; p=none;`. Claude added it through the Vercel API with Adam's Vercel token (team scope, all projects) and read it back from Vercel and public DNS (2026-12-14).

## Reading the error log

When a friend says something crashed: open the keeper's room, **Health** (below): the same rows, grouped by message. In the Supabase dashboard, **Table Editor → `error_log`** still shows the raw rows, newest first. Each row has the message, the first 10 stack lines, the route, the app version, the browser and the time. No form or page content is read, and quoted text in an error is blanked out. A player writes at most 20 rows a day, the same message once a day, and the newest 2,000 rows are kept; no player can read the table ([ADR 0058](../decisions/0058-our-own-error-log.md)). *Untested on a live project.*

## The keeper's room

Your own room inside the game, for you only ([ADR 0066](../decisions/0066-the-admin-dashboard.md), moved into the game by [ADR 0067](../decisions/0067-the-keepers-room.md)). **To open it:** sign in with the keeper account and tap the key button at the top right, beside the settings gear (it's named "Keeper’s room"). A full-screen sheet opens over the city; **×** or Escape closes it and puts you back where you were, as the browser’s Back does (from a player, Back goes to the list first). With a message or gift half-written, it asks before dropping it. Players never see the button, and a player who types `/admin` sees the lost page. If the room can’t check who you are, it shows **Try again** and nothing else; a list or number that didn’t load has its own **Try again**. For the keeper account, `/admin` opens the same sheet.

The first time, and after each sign-in, the sheet asks for your authenticator's 6-digit code before it shows anything. Every act is refused by the server to anyone else and logged. A bar along the bottom (a rail at the side on a wide screen) has four sections:
- **Home:** what needs you right now (a tap jumps to the section), the numbers with their change, and four graphs of the last 30 days.
- **People:** first the requests of people who asked to join on the landing page ([ADR 0060](../decisions/0060-a-landing-page.md)): name, email, what they'd like to learn, when they agreed. The first two show, with every card whose Accept is on its way or answered (**Show fewer** puts the finished ones away), and **Show all** opens the rest. **Accept** emails them a Supabase invite (through Resend, so it needs the Email setup above, and the project's Site URL) and deletes the row; the card says whether it was sent, couldn’t be, or has had no answer yet (after 15 seconds; pressing again can’t make a second account, but may send a second email). **Decline** deletes the row. Do one of the two once a person is invited or turned down, or when they ask: the page promises this. At most 50 new requests a day get in. Under the requests, **Messages** holds what players sent from Settings, open ones first: **Close** with an optional answer (500 characters) that the player reads in Settings, or **Delete**, which takes it from the player too; a copy stays in the locked weekly backup for up to 90 days. Closed ones sit under **Show closed**. The words are a player’s own: **never copy them into GitHub**. Whoever files a bug from one writes it in their own words, with no name. Below: search, then a player's page, which takes the whole screen (**‹ People** goes back): a bar for each road, **reset a road**, a gift (at most 1,000 gold and 50 gems, with a note), **Switch off** (it asks first) or **Switch on** their access, whichever applies, and **Delete account** (you type their name first). Never an admin or yourself.
- **Health:** the error log, grouped (see *Reading the error log*), what the game spends against its limits, and **Services**: which have a key, and a switch each for **Songs**, **Say it** and **Sing it back**. Off rests it for every player, with no deploy: nothing new is asked of the AI and no daily check is used. Finished songs still open.
- **Tools:** a plain-text message to all (280 characters, it expires; the one that is up shows above the box, and Post asks before replacing it), **Back to the start**, **Put me here** and **Unlock everything** on your own account (each asks first, as it replaces your saved progress for good; it saves onto the keeper account's progress, so that account also plays), and the log of everything you did here. Every step has a number (M3.4) and **Find a step** searches both stories; **Open** beside a step plays it and saves nothing (a chat’s replies, the spoken lines and “Did it understand you?” checks used there still count toward your day’s and the site’s). **Unlock everything** also shows sample friends, challenges, notes, a house to visit, a quest and a league (only while no real friend is in yours), each marked “Sample”, so the Arena, the Fellowship, the square and the Notice Board can be seen without a friend. They are on this device and for this account only, nothing about them is sent to the server, nothing is paid, and **Take the samples away** (same tab) removes them. The sample quest and gift pay and give nothing, and your own row in the sample league shows 0 XP whatever you earned. It also shows every achievement as earned, every title, and all gear and dyes (rank gear too), to try on in the Wardrobe: what you try on stays in that browser and is never saved, so friends see only what the account really has. It also offers every piece of furniture, wallpaper and floor, and the roof, without paying: they stay in that browser, a save sends only your own pieces, the Market keeps its prices, and they don’t count for coziness. It does not give ranks.

**Setting up the keeper account** (once per project, in this order; use a separate account from the one you learn on, per ADR 0067):
1. The account must exist (an invite link).
2. In the Supabase SQL editor of that project, list it: `insert into public.admins (user_id) select id from auth.users where email = '<the email>';` It should say `INSERT 0 1`. (To retire an old keeper, delete its row from `admins` the same way.)
3. Sign in with that account, or reload the page if it is already signed in (the key button shows only once the account is listed, and an open page asked before step 2). Tap the key button, then scan the code with your authenticator, ideally on two devices, and enter its 6-digit code. Until it's enrolled, a password alone could enroll its own factor, so don't wait. Afterward `auth.admin.mfa.listFactors({ userId })` (below) should show it verified.

**Switching accounts (#925).** On a device where you've used both your learning account and the keeper account, Settings shows **Switch to <name>** and **Forget <name>**. The first time, tap **Another account**, then **Sign in to another account** (it keeps this account on the device without signing it out), then sign in as the other. **Sign out** ends only the account you're in; **Forget** removes the kept tokens from the device. With progress not yet saved, in this tab or another open one, Sign out, Switch and Sign in to another account say so first and wait for a second press (#1244, #1376). An emailed reset or invite link for a different account than the one signed in asks too, before it signs anyone in, when another tab holds unsaved progress or a Koch or script lesson is under way there: it goes on by itself once that is saved, or at **Open the link anyway**. A link the service refuses then says it has expired and offers **Stay signed in**; with no connection, also **Try again** (#1431). Other kinds of round aren’t noticed while under way. Sign out keeps the other account for the next switch, but any account other than the pair (the kept one and the one it was kept beside) signing in on that device clears it, so a third person never gets a Switch button. A switch that fails on the network or by an error keeps both accounts and says "Couldn’t switch right now. Try again." A kept account that can’t refresh is dropped with "<name> needs to sign in again. Choose Another account to sign in."

**Does a switch keep the code (aal2)?** Read from the source (`@supabase/auth-js` 2.119.0, `src/GoTrueClient.ts`), not tried live. The level is the `aal` claim inside the access token (`_getAuthenticatorAssuranceLevel`, line ~6151, reads `payload.aal`). `setSession` (`_setSession`, ~3614) keeps a still-valid access token as it is, so a kept aal2 token stays aal2 until it expires; an expired one is refreshed (`_callRefreshToken`, ~5050) by the server, and the client takes whatever token comes back. Whether the server's new token keeps aal2 is the server's side-session behavior and isn't in this repo. If it comes back aal1, nothing breaks: `/admin` and the purse sheet already ask for the code when the level is aal1 (`adminStep` in `src/core/admin/mfa.ts`).

**Lost phone.** There are no recovery codes. If you enrolled a second authenticator, use it. If not, run this once with the project's secret key (`@supabase/supabase-js`, a client made with the secret key; the factor calls are marked experimental): `auth.admin.mfa.listFactors({ userId })` gives the factor's `id`, then `auth.admin.mfa.deleteFactor({ id, userId })` removes it. Deleting a verified factor signs the account out everywhere. Sign in, tap the key button and enroll again at once: until you do, a password alone could enroll its own factor (ADR 0066, Consequences). *Untested on a live project.*

## Testing sign-ups (Phase 16.7)

Requests are read, accepted and declined at the top of the keeper's room, **People** (above). Nothing leaves the table by itself: **Decline or Accept deletes the row**, as the page promises. No player can read the table.

## Songs (Phase 15)

*Live since v1.16.0 (2026-12-09).* **How a song is made:** the singer's corner calls `api/song.ts` one step at a time ([ADR 0059](../decisions/0059-songs-from-youtube.md); each call fits Vercel's 60 s):
1. **`lookup`:** YouTube's oEmbed gives the title (and refuses private or unembeddable videos); the song's row is claimed (this is where the daily limits count); LRCLIB's timed lines, if any, come back as a rough first view.
2. **`listen`** (the corner repeats it with a rising `attempt` until the song is ready or fails): one listen game-wide holds the lease. Gemini watches the YouTube link. With LRCLIB's lyrics as the hint, it times them (source `lrclib`); without, it hears the words itself, Hydrogen first (source `heard`), and Tarab may replace those words with a matching song's (source `tarab`, below). A busy or timed-out Gemini only gives the lease back; an unusable answer counts toward `unheard`.
3. **`settle`** (songs heard by ear only, once per song): a second listen by another model, then Claude picks each line's words. Lines holding a player's fix keep them; a paste meanwhile wins. A busy second listen gives the settle back for later.
4. **`explain`:** Claude (Gemini, then Groq, past the budget or on failure) explains each line once, for everyone.
5. **`fix`, `undo`, `paste`:** players' word fixes and pasted lyrics; a fix makes its line be explained again.

What the server allows, and where to look:
- **Limits.** 5 new songs a day per player (opening a song someone already opened is free), 7 hours of video a day game-wide (each song counted at no more than 10 minutes), 20 word fixes a day per player, 3 pasted lyrics (`song_pastes`) per player in 2 days. Claude's spend is counted in `songs_budget` (millionths of a dollar a month; a call in flight counts as the most it could cost, at least $0.72, and so does one that timed out); at 80% of `SONGS_CLAUDE_MONTHLY_USD` explaining falls back to Gemini, then Groq. Adam's Claude Console limit is the hard stop; Google's budget only warns.
- **Songs stuck in *listening*.** Table Editor → `songs`, filtered on `state = listening`. One is normal while Gemini is busy; the corner retries on its own. `lease_until` in the future means a listen is running (at most one game-wide). After 4 answers that couldn't be used (paid answers, or a 400/403 or blocked answer from Gemini for that video, #653), a song fails as `unheard` so no one pays for it again; to give one another chance, set `state` back to `listening` and `paid_tries` to 0. Each refusal is logged in Vercel as `song: Gemini refused`; errors about our key, project or model (a bad key, a retired model's 404) are logged but not counted. If many songs fail as `unheard` at once, read that log first, then reopen them the same way.
- **A bad word fix.** Any player can undo it in the corner. The history is in `song_fixes`.
- **The real cost per song** (the eval, 2026-12-09, 8 songs of 2½ to 5 minutes, the run that passed #525): a listen on `gemini-3.8-flash` costs **$0.027** on average ($0.020–0.032; about 14–28K video tokens in, 2–4K out with its thinking), and Claude's explaining **$0.096 a song**. So a new song costs about **$0.12**, once (about $0.03 when explaining falls back to Gemini). Flash's price doubles on 2027-01-01 (about $0.15 a song then). Gemini's monthly cap is $5 (AI Studio → Spend) and Claude's $10 (the Console, raised 2026-12-09): about 100 new songs a month before Claude's cap, after which explaining falls back to Gemini.
- **Songs heard by ear** (no LRCLIB lyrics; the eval with `SONG_EVAL_BY_EAR=1`, 2026-12-09, #642): about 12–17% of words differ (song by song 4–25%; two songs score 35% because their lyrics write English words in Latin letters), median start 0.41 s, 79% of lines within 1 s. The settle (a second listen, then Claude) barely moved it on the two songs measured both ways (10.7% → 10.2%, 35.3% → 36.8%). With LRCLIB's lyrics it's 0.9% and 94–96%, so pasted lyrics (#643, the `paste` op of `api/song.ts`) are the way to fix a song LRCLIB lacks.
- **Running the eval** (`scripts/song-eval.ts`): the 8 songs' ids are kept out of git; the last list is in the session report of item 228 in [the old handoff](../archive/HANDOFF.md). A song belongs in the set only if LRCLIB's timing fits its upload: pick an upload whose YouTube title matches LRCLIB's record, and drop one whose lines are all off by the same amount or drift (that's the reference, not the listen). `SONG_EVAL_OUT=<file>` keeps the listens to replay the scoring for free. A run with Claude costs about $1.
- **Claude refusing.** Vercel → the project → Logs, search `song: Claude refused`: the status and the API's reason. Explaining still works meanwhile, on Gemini. "Not scoped to a workspace" means `ANTHROPIC_WORKSPACE_ID` is missing ([DEPLOY](DEPLOY.md)).

## Tarab (ADR 0063)

Tarab's 34,240 songs correct songs heard by ear. They sit in one gzipped file, `songs.json.gz`, in the private `tarab` bucket (Storage; only the server reads it). Built from [drelhaj/Tarab](https://huggingface.co/datasets/drelhaj/Tarab) at the pinned revision `7a7792a` by `scripts/tarab/pack.ts` (its `--dry-run` checks the count).
- **Upload or re-upload:** the `Tarab` workflow (Actions, Run workflow, on `dev` or `main`; it also runs when `scripts/tarab/**` changes). It waits up to 10 minutes for the bucket, which DB migrate makes. A new dataset revision means changing `REVISION` in the script and running it again.
- **Remove it:** Supabase → Storage → `tarab`, delete `songs.json.gz`. Songs already corrected keep their lines; heard songs fall back to the plain by-ear lines.
- **Downloads:** counted a month in `songs_tarab_downloads`; the server stops at 300.
- **Attribution ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)):** *Tarab: A Multi-Dialect Corpus of Arabic Lyrics and Poetry*, by Mo El-Haj (AbjadNLP 2026, EACL 2026), https://huggingface.co/datasets/drelhaj/Tarab. A song matched to Tarab shows this credit under its lyrics.

## Releasing

The steps are in [DEPLOY](DEPLOY.md#releasing), and what Adam looks at first, for an X.0, is in [the checklist](release-checklist.md).

## Claude's session tools (graphify)

Every Claude session, local or cloud, sets itself up from files in the repo. Nothing is kept from one session to the next.
- **What runs:** `.claude/hooks/session-start.sh`, registered under `hooks.SessionStart` in `.claude/settings.json`. In order, it:
  - after a compaction of the chat's own (not a helper's), counts it, and from the second says to move to a fresh session (the dispatcher: to replace itself; the front desk never, and where its chat cleared itself, below, it is told so and to go on);
  - where there is [a memory](#is-the-front-desks-memory-right), prints it at every start of the chat (`scripts/memory.sh show`); elsewhere, and for the dispatcher even with a memory, after such a compaction or a `/clear`, prints the bodies of the open `ask`, `part`, `dispatcher` and `front-desk` issues whose `Session` line names the chat (`scripts/asks.sh facts`, 9,000 characters at most, fewer when the ponytail rules are printed too: Claude Code keeps only a preview of a hook's output over 10,000; the front-desk notes keep their newest end when cut);
  - installs `uv` if it's missing;
  - installs graphify (the PyPI package `graphifyy[sql]`, pinned in the script) with `uv tool install`;
  - installs graphify's git hooks;
  - updates or builds the code graph in `graphify-out/` (about 15 s from nothing; gitignored);
  - prints one line: graphify's version, the graph's age, whether ponytail is on, the open asks (counts and the one in front, `scripts/asks.sh`) and `autoCompactWindow`;

  A failed step is logged to `graphify-out/session-start.log` and the session goes on.
- **The front desk clears itself:** `.claude/hooks/clear-itself.sh`, registered under `hooks.PreCompact`. At an automatic compaction of the front desk’s own chat (never a `/compact` by hand), if *In flight* was written since [that hold](#is-the-front-desks-memory-right), `now.md` and `decisions.md` of [the memory](#is-the-front-desks-memory-right) are committed and pushed and none of Adam’s messages in the chat’s log is missing from `decisions.md` (`scripts/memory.sh saved <log> <mark>`), it asks for a summary of two lines: that the chat was cleared on purpose, and Adam’s last unanswered ask. Otherwise, and with a file `no-clearing` in the memory’s folder (the switch: it works at once), when the last 100 MB of the log don’t reach back to the last compaction, when anything can’t be read, the repository can’t be reached or the check passes 20 seconds, it prints nothing on stdout (one line on stderr says why) and the summary is the ordinary one. It never blocks a compaction. *Untested in a live chat.*
- **Asks and guards** (tested by `tests/asks.test.ts`, `tests/parts.test.ts`, `tests/backup-work.test.ts`, `tests/pulse.test.ts`, `tests/project-settings.test.ts`, `tests/lead-guard.test.ts`, `tests/memory.test.ts` and `tests/tidy.test.ts`): Adam's asks are GitHub issues labeled `ask`, read by `scripts/asks.sh` (`list`, `front`, `part`, `who front-desk|dispatcher`, `check`, `planned <n>…`, `claim <n>`, `facts`). The repository, labels, branches and checkpoint names that these scripts, `pulse.sh`, `dashboard.sh` and `backup-work.sh` use are this repo’s unless `.claude/dashboard.json` names others (the keys are listed at the top of `scripts/dashboard.sh`); the merge gate reads none of them. `scripts/hourly.sh` runs the hourly check’s looks and prints only what is new or gone (`tests/hourly.test.ts`). Of these, `scripts/tidy.sh` only reads, and names forgotten bookkeeping: finished issues still open, pull requests and branches with no issue, and quiet `Session` lines. A further work chat has a part instead (an issue labeled `part`); `scripts/parts.sh` (`check`, `overlap`, `progress`) says who owns which piece and which are still, `scripts/pulse.sh` why a chat has fewer than four agents at work, and `scripts/backup-work.sh` copies every worktree’s unfinished work to `claude/backup-<name>` (and sends the review verdicts). `.claude/hooks/lead-guard.sh` keeps the main session's edits to docs and the team's own files, refuses stand-in agent types, refuses a builder whose issue has no plan (`scripts/asks.sh planned`; its brief names it on a line `Issue: #<number>`), and refuses every agent a merge or a push to `dev` or `main` outside `scripts/merge-when-green.sh`, and refuses every agent the start of [the old branches’ delete](CI.md), which is the owner’s alone; `.claude/hooks/keep-going.sh` stops a session from ending its turn while the ask in front, or its own part, has work it should do or hand on (for an ask nobody has: the dispatcher, a work session, a chat that has claimed nothing, or the front desk while no issue is labeled `dispatcher`), and while a dispatcher compacted twice still holds its issue (once a turn). Both are registered in `.claude/settings.json`. A work chat that waits for another may stop: its ask or part says it `Rests until` a time at most 55 minutes ahead, and what for. While that holds, `scripts/pulse.sh` doesn’t call its lead quiet or stopped; an API error and a stuck agent it still tells.
- **Also from graphify:**
  - its skill in `.claude/skills/graphify/`;
  - two PreToolUse hooks and a compact-time SessionStart hook (`graphify hook-guard`) in `.claude/settings.json`, which nudge Claude to ask the graph before grepping;
  - `.gitattributes` (a merge rule for the graph file).
- **Compaction:** `"autoCompactWindow": 300000` in `.claude/settings.json`. Lowered from 450000 on 2026-12-12 (Adam): the main session re-sent a median 244k tokens a step, about 70% of all usage; 300000 compacts sooner without forgetting as often as 200000 would.
- **Agents' history:** `"subagentPromptCacheTtl": "1h"` in `.claude/settings.json` (Adam, 2026-12-24). An agent's history stays cached for an hour, not five minutes. On three machines, 47 to 72% of what agents wrote to the cache was their own history again after a pause over five minutes. The estimated saving is up to 33% of the agents' cost (24% and 33% on the two machines whose cost is known); an hour's write costs more, so measure again before keeping it for good.
- **Tools left out:** `permissions.deny` in `.claude/settings.json` names 20 tools our chats never use, so that a chat starts with less to read (Adam, 2026-12-27, [#1722](https://github.com/Adamzvulun/Liron/issues/1722)). A chat here can’t change its cloud environment or ask for a key by a form: Adam does that in the environment’s settings. To have one back (Adam decides), take its line out; it needs a new chat.
- **Upgrading graphify:** change the version in the script. It must be at least two weeks old (ADR 0030).
- **Removing it:**
  1. Delete the `.claude/hooks/session-start.sh` entry and the three `hook-guard` entries from `.claude/settings.json`.
  2. Delete the script, `.claude/skills/graphify/`, the `.gitattributes` line, the graph section in `.claude/CLAUDE.md` and the graph lines in the agents.
  3. Run `graphify hook uninstall` and `uv tool uninstall graphifyy` in any session that had it.
