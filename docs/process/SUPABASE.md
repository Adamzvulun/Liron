# Supabase setup (issue #16)

Two free projects ([ADR 0015](../decisions/0015-branches-and-environments.md)): **`waymark-prod`** for the live site (`main`) and **`waymark-dev`** for the dev site and PR previews. Login works as described in [ADR 0016](../decisions/0016-invite-only-password-login.md).

Facts checked on supabase.com on 2026-11-02:
- The free plan has 2 active projects, a 500 MB database and 50,000 monthly active users. **Projects pause after 1 week without activity**; you restore them in the dashboard and the data is kept.
- The **publishable key** (`sb_publishable_…`) is made for browsers: "safe to expose", and Row Level Security decides what it can reach. The older `anon` key is being phased out by the end of 2026, so we use the publishable one.
- Supabase's **built-in email** only sends to members of the project's team, at most **2 emails per hour**, and is "not meant for production". That's fine while Adam is the only user, since he owns the projects. Friends (M5, E18) will need a custom SMTP server; that's a decision for then.

## Steps for Adam (do both projects)
1. supabase.com → **New project**.
   - Name: `waymark-prod`, then again for `waymark-dev`.
   - Region: the one closest to you, e.g. Central EU (Frankfurt).
   - Database password: save it in your password manager. Waymark itself never needs it.
2. **Authentication → Sign In / Providers:**
   - **Email** on.
   - **Allow new users to sign up: off.** That's what makes it invite-only.
   - Leave "Confirm email" on.
3. **Authentication → URL Configuration → Site URL:**
   - `waymark-prod`: `https://waymarrk.com` (the bare domain is the primary since #708, 2026-12-14). Under **Redirect URLs**, add `https://waymarrk.com/**` and `https://www.waymarrk.com/**` (and the old `https://waymark-phi.vercel.app/**`).
   - `waymark-dev`: `https://dev.waymarrk.com`. Under **Redirect URLs**, add `https://dev.waymarrk.com/**` (and the old `https://waymark-git-dev-adamzvuluns-projects.vercel.app/**`).
   - Under **Redirect URLs**, also add `http://localhost:5173` for running it locally.

   Emailed links send you back here.
4. **Connect** (top of the project page): copy the **Project URL** and the **publishable key**. They aren't secret, but they go in Vercel, not in git.
5. In **Vercel → waymark → Settings → Environment Variables**, add both variables. Uncheck "Development".
   - ⚠️ The names must start with **`VITE_`**. Supabase's Connect dialog suggests `NEXT_PUBLIC_…` names (that's for Next.js). Vite ignores those, and the site then says "Not set up yet". This happened on 2026-11-02. After renaming, **redeploy**, because variables only apply to new builds.
   - `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` with the **`waymark-prod`** values, environment **Production** only.
   - The same two names with the **`waymark-dev`** values, environment **Preview** only.
6. After Claude's #16 PR is merged into `dev`, the dev site shows the login screen.
7. In **`waymark-dev`**: **Authentication → Users → Add user → Send invitation**, with your email. Open the link in the email and choose a password on the screen it opens.
   - If the invite refuses because sign-ups are off (Supabase's official docs don't say; third-party guides say an admin invite still works), switch sign-ups on, send the invite, and switch them off again. Since v1.1.0 an account made that way reads the deck like any other ([ADR 0050](../decisions/0050-friends-learn-from-the-deck.md)).
   - If the link lands on the login screen instead, type your email there and use **"Forgot your password?"** → **"Send reset email"**.
8. At the next release, do step 7 in **`waymark-prod`** too.

### Adding a licensee
Only accounts listed in `content_licensees` can read the Lingualism deck ([ADR 0029](../decisions/0029-database-is-the-only-writer-of-rewards.md)). **Since v1.1.0 every account is one** ([ADR 0050](../decisions/0050-friends-learn-from-the-deck.md)): `20270107000000_every_account_reads_the_deck.sql` added every account that existed, and a trigger adds each new one as it's made. You only need this by hand if a row was deleted (the game then tells that player to ask you). In that project's **SQL editor** (this is data, not a schema change, so it's fine to run by hand):

```sql
insert into public.content_licensees (user_id)
select id from auth.users where email = 'their@email';
```

## Migrations
Database changes are SQL files in [`supabase/migrations/`](../../supabase/migrations/), applied in name order. Never edit one that's already applied; add a new file instead. Schema: [ADR 0017](../decisions/0017-player-data-schema.md). (The first migration's header still says "Apply with the Supabase SQL editor": that predates ADR 0018 and is wrong, but the file stays as it was applied.)

**They apply themselves** ([ADR 0018](../decisions/0018-automatic-db-migrations.md)), and the [private content](#private-content) uploads right after: merging into `dev` updates `waymark-dev`, and a release to `main` updates `waymark-prod`, through `.github/workflows/db-migrate.yml`. **Never paste a migration into the SQL editor.** The migration history wouldn't know about it, and the next automatic run would fail.

**One-time setup (Adam), for each project:**
1. Supabase → the project → **Connect** → **Session pooler**, and copy the connection string. It looks like `postgresql://postgres.<ref>:[YOUR-PASSWORD]@aws-…pooler.supabase.com:5432/postgres`.
   - Use the session pooler, not "Direct connection": GitHub's runners only have IPv4, and the direct connection is IPv6-only on the free plan.
2. Replace `[YOUR-PASSWORD]` with the project's database password, the one from project creation.
   - Forgotten it? Use **Project Settings → Database → Reset database password**.
   - If the password contains symbols such as `@ : / ? # %`, they must be percent-encoded (e.g. `@` → `%40`). A letters-and-digits password avoids this.
3. GitHub → Liron → **Settings → Secrets and variables → Actions → New repository secret**:
   - `SUPABASE_DEV_DB_URL` = the `waymark-dev` string
   - `SUPABASE_PROD_DB_URL` = the `waymark-prod` string

   Never paste these into chat; they contain the password.

If a run fails because a secret is missing, add it and start the workflow again: **Actions → DB migrate → Run workflow** on the right branch, or ask Claude, who can start it.

## Keep-alive

A free project is paused when it has had too little database activity for about a week (Supabase's words, checked on supabase.com on 2026-11-16: "sufficient user database activity over the past week"; they give no number). A paused project takes its site down until it is restored by hand. Adam is the only player, so a week away would do it.

`.github/workflows/keep-alive.yml` prevents that. Every Monday and Thursday at 05:17 UTC it runs one small real query against each project (a count of the `subjects` table) with the database secrets the migrations already use. It prints only that number, takes a few seconds, and costs about two minutes of the Actions allowance a month. Twice a week, not once, so a late run never leaves a full week's gap.

- **GitHub only runs schedules from `main`.** The workflow starts working with the first release that carries it (v1.0.0). Until then, and at any time, it can be started by hand: **Actions → Keep alive → Run workflow**.
- **GitHub switches a schedule off after 60 days without any commit to the repo**, and emails first. If that happens, press **Enable workflow** on the same page.
- **If a run fails,** GitHub emails the repo's owner, and the log names the project that didn't answer.
  1. Open supabase.com → the project. If it says **Paused**, press **Restore project** and wait a few minutes. The data is kept (a paused project can be restored for a long time; Supabase says a year).
  2. If it isn't paused, look at the log: "No database URL secret" means the secret was removed or renamed (see Migrations above); otherwise the database password may have changed, so update the secret.
  3. Start the workflow again by hand and check it's green.
- **`waymark-prod` had paused before v1.0.0.** Nothing had used it since it was made, and Keep alive (added 2026-11-17, Tuesday) wasn't due to run until the Thursday. GitHub runs a scheduled workflow from the default branch, which is `dev`. The first DB migrate run on `main` failed with "tenant/user … not found", the pooler's answer for a paused project (or a wrong connection string); the fix is Restore project, then a new run.
- **No promise:** Supabase doesn't publish how much activity is "sufficient". One real query twice a week is what their staff describe as enough. If a project is ever paused while this workflow is green, that is the first thing to tell Claude.

## Private content
Copyrighted content (the Lingualism deck) is uploaded to each project automatically, right after migrations ([ADR 0023](../decisions/0023-content-format-and-private-pipeline.md)). Only licensees can read it, and since v1.1.0 every account is one (see above). The workflow needs each project's **secret key**.

**One-time setup (Adam), for each project:**
1. Supabase → the project → **Project Settings → API Keys** → **Secret keys** → copy the default secret key (`sb_secret_…`), or create one named `github-actions`.
2. GitHub → Liron → **Settings → Secrets and variables → Actions → New repository secret**:
   - `SUPABASE_DEV_SECRET_KEY` = the `waymark-dev` key
   - `SUPABASE_PROD_SECRET_KEY` = the `waymark-prod` key

   Never paste these into chat. A secret key bypasses row-level security and gives full access to the project.

If the content job fails because a key is missing, add it, then **Actions → DB migrate → Run workflow** on the right branch, or ask Claude to start it.

The private `tarab` bucket (one file, `songs.json.gz`, 20 MB limit; ADR 0063) is filled by the `Tarab` workflow with the same two secret keys; see [RUNNING](RUNNING.md#tarab-adr-0063).

**Since the repo went public ([ADR 0054](../decisions/0054-the-repo-goes-public.md)), CI has no deck to upload.** The deck is licensed, so its files stay out of git, and the content job finds no deck and says so in a notice instead of failing (it failed on every release from v1.3.1 until this was found, 2026-11-23). What is already in `waymark-dev` and `waymark-prod` stays. The deck's content only changes if the deck file or `scripts/content/` changes. If that ever happens, upload it from a machine that holds the deck: `SUPABASE_URL=… SUPABASE_SECRET_KEY=… node scripts/content/upload-private.ts`, with the project's URL and secret key typed into your own terminal (never into chat).

## Running it locally
Create `.env.local` (git-ignored) from [`.env.example`](../../.env.example) with the `waymark-dev` values. Without it, the app shows a "Not set up yet" screen that names what's missing.

## Tests
`supabase/tests/schema.test.ts` runs the migrations in PGlite (Postgres in WebAssembly, inside Vitest) and checks row-level security as a signed-in user, another user and a logged-out visitor.

Our test databases don’t load `safeupdate`; Supabase does for every call through its web API, so each `update` and `delete` needs its own `where`, inside functions too. `supabase/tests/where.test.ts` checks the functions (not dynamic SQL).

The tests never touch a real project. The e2e build points at a fake address, and `tests/e2e/fake-supabase.ts` answers the auth calls (login, logout, reset, set password). So CI needs no Supabase secrets.
