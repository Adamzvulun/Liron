# 0066 — The admin dashboard: a second account, two-factor, and every admin act checked and logged by the server

- **Status:** Accepted (2026-12-13: Adam gave the go; built, #836–#860; goes live in v2.0.0). Amended by [0067](0067-the-keepers-room.md) (accepted): inside the game, a separate account on both sites.
- **Date:** 2026-12-13
- **Research:** [admin-dashboard-2026-12-13.md](../research/admin-dashboard-2026-12-13.md) (Adam's answers, what the code has, the outside facts).
- **Builds on:** [0016](0016-invite-only-password-login.md) (sign-ups off), [0052](0052-invite-links.md) (invite links), [0058](0058-our-own-error-log.md) (the error log), [0060](0060-a-landing-page.md) (the request form), [0062](0062-backups-and-mail.md) (Resend as Supabase's mail). **Amends 0062:** "invites stay links" becomes "links from friends, and an email when the keeper accepts a request" (Adam, 2026-12-13).

## Context
Adam runs Waymark from the Supabase dashboard: he reads `testing_requests` in the Table Editor and invites by hand, reads `error_log` there, and has no view of how players are doing. To check a step himself he has to reach it on his own learning account. He asked for an admin dashboard with stats, accepting requests (which then email the person), and jumping to any step, from a separate admin account that also plays.

The repo is public and the publishable key is in every browser, so anything the dashboard can do must be refused by the server to anyone else.

## Options considered
1. **Where the admin powers live**
   - a. **An `admins` table read by a `security definer` `is_admin()`** (chosen). Supabase's own pattern; takes effect at once; the player can't touch it.
   - b. A flag in `app_metadata`, read from the token. Also safe, but changes only at the next token refresh, and checking it in SQL and in `api/` is two code paths.
   - c. A Custom Access Token Hook. More moving parts; its Free plan availability isn't confirmed; not needed for one admin.
2. **Two-factor**
   - a. **Required for every admin act: `is_admin()` is false unless the session is `aal2`** (chosen). One check, in one place. Free.
   - b. Optional. Rejected: this account can delete players and email strangers.
3. **Where the dashboard lives**
   - a. **`/admin` in the same app** (chosen; Adam). Reuses sign-in, the design system and the deploy.
   - b. A separate app. A second deploy and login for no gain; the server does the checking either way.
4. **How an accepted person gets in**
   - a. **`inviteUserByEmail` through Resend** (chosen; Adam). Supabase sends its own invite, which opens the existing "Choose a password" screen.
   - b. `generateLink` and Adam sends the link. Free of Resend, but Adam asked for the email.
5. **Jumping to a step**
   - a. **A `complete(step, p)` beside every road rule's `done`, and `seedTo(n)`** (chosen). The account really is a player at step `n`, so what Adam checks is what a player sees. A test walks every step of both roads.
   - b. An "everything open" switch that skips the road's rules. Less code, but a skipped rule is a state no player is ever in, so it tests something else.
   - **Unlock everything** (Adam, 2026-12-13): a button that runs `seedTo(the end)` on both roads, so the admin account is a player who has finished everything and every door opens. It is 5a's last step, a real state, not 5b's skip.

## Decision
- **Admins:** `admins(user_id)` with RLS on, no policies, and `revoke all` from `anon` and `authenticated` (as `testing_requests`); `is_admin()` (`security definer`, `stable`) is true only for a listed user whose `auth.jwt()->>'aal'` is `aal2`. Being listed is set by SQL on each project, never from the app; the account enrolls its authenticator right away (see Consequences). `is_admin()` and every admin RPC follow `is_content_licensee()`'s hardening: `set search_path = ''`, `revoke execute` from `public` and `anon`, `grant` to `authenticated`.
- **Every admin read and write** is an RPC that begins `if not is_admin() then raise` (or `api/admin.ts`, which checks the caller's token and calls `is_admin()` as them before using the secret key). Each write adds a row to `admin_actions(at, admin_id, action, target_id, note)`: plain uuid columns with no foreign key, so deleting a player keeps the record of it; append-only (no update or delete grant); no email or token stored. No admin RPC returns friends' notes, recordings, pasted lyrics or anything from `auth` but the email and dates.
- **`/admin`** is a route in `src/core/App.tsx`. A signed-in session that isn't `aal2` is asked for its code; a non-admin sees the usual lost page.
- **Guards on what changes another player,** each enforced by the server and tested red with the guard off: an admin can't switch off, delete or reset themselves or any listed admin; switching access off (Supabase's ban) and deleting go through `api/admin.ts` with the secret key; gifts are a `security definer` RPC capped at 1,000 gold and 50 gems a call with a required note (a logged exception to [ADR 0029](0029-database-is-the-only-writer-of-rewards.md)'s "the database is the only writer of rewards": the database still writes it, on the keeper's word); the message to all is plain text, at most 280 characters, and expires.
- **Accept** takes a request id, never an address: the server reads the email from the `testing_requests` row, and caps the body and the time like `api/join.ts`. It emails the invite and deletes the request row; **Decline** deletes it. Each is logged. "Already a player" (422 `email_exists`) deletes the row and says so.
- **Unlock everything** on the Test tab seeds both roads to their end for the admin's own account (Adam, 2026-12-13). It also switches on sample friends and challenges for that account in that browser (#1216, `src/core/fellowship/samples.ts`): shown only where `admin_listed()` is true, held in memory, and no call naming a sample reaches the server. The same switch shows every achievement, title and piece of gear (`sampleGear.ts`): what is tried on is kept in that browser only, and a save carries only what the account really has. So for furniture, wallpapers, floors and the roof (#1249): a room's samples are kept in that browser beside the saved room, a save is sent without them, and a sample roof is never opened or saved on the server.
- **The admin account plays,** and is a content licensee like every account (a trigger adds each new one, [ADR 0050](0050-friends-learn-from-the-deck.md)), so the deck's steps and the licensee-only practices open for it. The Test tab writes only its own `subject_progress` through the existing `save_subject_state`, so no server change is needed to jump; practices take an admin-only `level` in their deep link.
- **Steps have numbers, and the keeper can open any of them** (#1554): M3.4 is the story's letter, the chapter and the place in it (`src/core/road/number.ts`), found by one search on the Test tab. **Open** plays the step on a guard that saves nothing (`openedApi`), after `is_admin` says yes; the page's word is never trusted, and saving nothing is what makes that safe. No database change.
- **Adam's learning account is untouched** and isn't an admin.

## Consequences
- **Adam's setup** (no money): a Resend account, its DNS records on `waymarrk.com`, the SMTP fields on both Supabase projects, the invite template's words; an admin account per project with an authenticator app (list the account in `admins`, then open `/admin` right away and enroll, ideally on two devices); `waymark-prod`'s Site URL (BACKLOG list 3).
- **Data:** each accepted person's email address and the invite text pass through Resend (US), as ADR 0062 accepted for reset emails. The landing page and Settings say that the keeper sees progress and activity, never private content.
- **The enrolling window:** only a listed account is offered enrollment (`admin_listed`, #841), so between listing the account and enrolling, a password-only login to it could enroll its own factor. Keep the window short, and afterward check the factor list (Supabase dashboard → the user's MFA factors).
- **What the keeper sees:** each player's name, email, join date, level, gold, gems, each road's step and last-active day; on a player's page their minutes and XP for each of the last 30 days, their streak, days and minutes in all, on how many of those 30 days they met the daily goal, and a dated list of chests (trials among them), achievements and what the keeper did to them (#1552, `admin_player_history`); usage and error counts; error messages, routes and browsers, and on each error the names of up to five players who met it (#1415); and the messages players send him from Settings (#1516): kind, words, name, date, and the place, version, browser and window size that went along, with no email. Never notes, recordings or pasted lyrics: the dashboard shows none of those. This is a promise, since as the Supabase owner he could read any table.
- **What the keeper may change in a player’s settings** (#1553): the shown name, the daily goal and the stories followed, through `admin_set_player`, with the limits the player has; never an admin’s. Each real change is logged with what it was and became; the history says a name changed without the names, and deleting the account empties the log’s name notes (the rows stay).
- **Lost phone:** no recovery codes for app users. Enroll a second authenticator; failing that, a factor is removed with the secret key (`auth.admin.mfa.deleteFactor`), a step for RUNNING.md.
- **Resting a paid service (#862):** Songs, Say it and Sing it back each have a switch under Health → Services, kept in `service_switches` and logged. A resting one is refused before any AI call and before the daily count; a finished song still opens. An unreadable switch refuses songs; a switch table that isn’t there yet (a release’s site up before its migration) counts as on.
- **Every new road step needs a `complete`,** or the walk-every-step test fails. That is the point.
- **The message to all** shows on the square on a player’s next load; a post or a clear doesn’t reach a page already open.
- **Undoing it:** drop the `/admin` route and the admin RPCs; `admins` and `admin_actions` can stay empty. Invites fall back to links. In the game, [0067](0067-the-keepers-room.md)'s *Undoing it* applies first: it removes the purse button and the sheet.
