# The admin dashboard: research and plan (2026-12-13)

Adam, 2026-12-13: "I want an admin dashboard in the site that'll show me stats, allow me to accept people's accounts and grant them access to Waymark after they requested access through the form, and allow me to jump to any level in any minigame or practice in order to check it myself. I still want to have my learning default account and I want to have an admin account."

Decision record: [ADR 0066](../decisions/0066-the-admin-dashboard.md). Epics and issues: listed at the end.

## Adam's answers (2026-12-13)

| Question | Answer |
|---|---|
| How does an accepted person get in? | **Waymark emails them** (Resend as Supabase's mail, which ADR 0062 already chose for reset emails) |
| The admin account | **A second login that is admin and test player**: it opens the dashboard and plays the game with any step reachable; his learning account stays as it is |
| Stats in the first version | **All four:** players and activity; progress and drop-off; money and limits; errors |
| Extras | **Manage players** (see, switch access off, delete on request, reset progress), **message all players**, **gifts and fixes**. *Kill switches* go to the later list (below), not dropped |
| Where | A plain `/admin` page, not a building in the city |
| Sites | Both: dev and live each have their own dashboard and admin account |
| Two-factor login on the admin account | Yes |
| Unlock everything (2026-12-13, added) | A button that finishes both roads on the admin account, so every door and practice opens (#859) |
| Jump to a step | Puts the test account at that step with every earlier step done, plus "back to the start" |
| What an admin never sees | Private content (friends' notes, sung recordings, pasted lyrics); the admin sees counts and progress |

## What the code has today (checked 2026-12-13)

- **Requests:** the landing page form (`public/welcome-form.js`) posts to `api/testing.ts`, which writes `testing_requests` (name, email, learn, consent time; 50 a day; no player can read it). Adam reads it in the Supabase Table Editor and invites by hand (RUNNING.md, *People who ask to join*).
- **Ways in:** sign-ups are off (ADR 0016). Supabase's built-in mail reaches only the project team, 2 an hour. Invite links from Settings (`api/join.ts`, ADR 0052) make an account with the secret key.
- **No admin role exists.** The only special account is the content licensee (`content_licensees`, `is_content_licensee()`).
- **Progress:** `subject_progress(user_id, subject_id, xp, minutes, state jsonb)`; the road position is worked out in the browser: `walk()` (`src/core/road/road.ts`) takes the first step whose `done(step, p)` is false, with per-subject rules in `src/subjects/morse/road.ts` and `src/subjects/arabic/road.ts`. `save_subject_state(p_subject, p_state)` (security definer) writes the player's own state and checks only that it is an object, so a test account can be put anywhere with no server change.
- **Practices** open through each hall's `view` and a `?open=<door>` deep link (Tower Hall: koch, recognition, trial, sending, lamp, wire, words, watch, far, radio, beacon, rush; Caravanserai: lesson, listen, read, write, phrases, echo, gate, words, regular, chat, song, trial). None takes a level: the lesson or chapter comes from saved state.
- **Stats sources:** `daily_activity(user_id, day, minutes, xp)` (one row a local day; streaks come from it), `wallets(xp, gold, gems)`, `profiles`, `error_log` (20 a player a day, newest 2,000), `songs_budget(month, spent_micro)`, `speech_checks` (100 a day), `song_checks` (30 a day), `testing_requests`.
- **Deleting an account:** `delete_my_account()` deletes the `auth.users` row; every player table cascades.
- **No table for a message to everyone.** The notice wall on the square is painted decor.
- **Routing:** `src/core/router.ts` (History API); `src/core/App.tsx` switches on the path, unknown paths show `<Lost />`. `vercel.json` sends every non-`api/` path to the app, so `/admin` needs no rewrite.

## Outside facts (researched 2026-12-13)

Read from the pages linked, through a summarizing fetch tool; "not verified" marks what wasn't on a page we read.

- **Resend Free** ([pricing](https://resend.com/pricing)): 100 emails a day, 3,000 a month, 3 domains, 30-day retention, no restriction on transactional mail. SMTP for Supabase ([guide](https://resend.com/docs/send-with-supabase-smtp)): `smtp.resend.com`, port 465, user `resend`, password a Resend API key; the sender domain must be verified (Resend shows the DNS records when the domain is added; the exact records are *not verified* here). Data may be processed in the US ([privacy](https://resend.com/legal/privacy-policy)), as ADR 0062 already accepted. **Cost: none.**
- **Supabase custom SMTP** ([SMTP guide](https://supabase.com/docs/guides/auth/auth-smtp)): free; once set in the dashboard, auth mail goes from 2 to 30 an hour (set through the Management API it stays at 2 until `rate_limit_email_sent` is raised).
- **Invites** ([inviteUserByEmail](https://supabase.com/docs/reference/javascript/auth-admin-inviteuserbyemail)): secret key only; `redirectTo` must be on the project's Redirect URL list. From the [auth server source](https://github.com/supabase/auth/blob/master/internal/api/invite.go): a confirmed user answers 422 `email_exists`, an invited-but-unconfirmed user is sent the invite again. The invite path doesn't check the sign-ups switch (source and third parties; Supabase's docs are silent): **test on `waymark-dev` first** (issue A7). The template is *Authentication → Email Templates → Invite user*. Link expiry is not stated.
- **Two-factor (TOTP)** ([guide](https://supabase.com/docs/guides/auth/auth-mfa/totp)): free and on in every project. `auth.mfa.enroll({ factorType: 'totp' })` gives a QR code; `challenge` and `verify` check a code; `getAuthenticatorAssuranceLevel()` says whether a session still needs one. The database sees it as `auth.jwt()->>'aal' = 'aal2'` ([MFA guide](https://supabase.com/docs/guides/auth/auth-mfa)). There are no recovery codes for app users: enroll a second authenticator on another device; a server with the secret key can remove a factor (`auth.admin.mfa.deleteFactor`). The maximum number of factors is not stated.
- **Roles** ([managing user data](https://supabase.com/docs/guides/auth/managing-user-data), [RBAC](https://supabase.com/docs/guides/api/custom-claims-and-role-based-access-control-rbac)): never `user_metadata` (the player can edit it). Supabase's own pattern is a roles table with RLS and no policies, read by a `security definer` function (their example adds a token hook; whether the hook is on the Free plan is not verified, and we don't need it).
- **Database size** ([guide](https://supabase.com/docs/guides/platform/database-size)): `pg_database_size(current_database())`. Free plan ([pricing](https://supabase.com/pricing)): 500 MB database, 50,000 monthly users, 5 GB egress, 1 GB storage; read-only at 95% of the 2 GB disk.
- **Practice** ([OWASP Authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html), [OWASP Logging](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html)): an admin route in the same app is the usual low-cost choice when the server checks every admin request (hiding the UI is cosmetic); deny by default, least privilege; log every administrative action with who, what, whom and when, and never tokens or passwords.

## The design (summary; the ADR has the reasons)

1. **Who is admin:** an `admins` table (no policies), read by `is_admin()`, a `security definer` function that is true only for a listed user **whose session passed two-factor** (`aal2`). Every admin RPC and `api/admin.ts` call starts with it. Adam's admin account is a second login, e.g. his Gmail with `+admin`, which lands in the same inbox.
2. **Where:** `/admin` in the same app. A non-admin gets the usual "lost" page; the server refuses them anyway.
3. **Writes only through admin RPCs or `api/admin.ts`,** each writing a row to `admin_actions` (who, what, whom, when, a short note; never an email body or token).
4. **Accept** (`api/admin.ts`): checks the caller, calls `inviteUserByEmail(email, { redirectTo: the site })`, deletes the request row (the landing page promises this) and logs it. An email that already has an account is answered "already a player", and its row deleted. **Decline** deletes the row and logs it. Both need Resend on the project (Adam's setup, A7) and the right Site URL on `waymark-prod` (BACKLOG list 3).
5. **Stats** are read-only admin RPCs over the tables above. Progress and drop-off reuse `walk()` in the browser on each player's saved state, so the dashboard and the game can never disagree.
6. **Test player:** each road rule gets a `complete(step, p)` beside its `done`, and `seedTo(n)` builds a state with every step before `n` done. A test proves `walk(seedTo(n)).position === n` for every step of both roads, so a new step can't be added without it. Practices take a `level` in their deep link (a Koch lesson, a letter lesson, a words chapter, a trial), shown only to admins. Jumping writes only the admin's own state through `save_subject_state`.
7. **Never shown to an admin:** friends' notes, recordings, pasted lyrics, passwords. A privacy line on the landing page and in Settings says what the keeper can see.

## Later (ordered, not cut)

- **Kill switches** for songs and speech (Adam, 2026-12-13: not in the first version): #862, in [LATER](../process/LATER.md).

## Epics and issues

Filed 2026-12-13. Build order (ready first; each about 30–60 minutes):

- **Epic #836, the keeper's door and requests:** #839 admins and `is_admin()` → #840 the `/admin` page → #841 two-factor → #842 requests inbox → #843 Accept emails the invite; #860 docs and the privacy line; #861 release v1.19.0.
- **Epic #837, stats and player care:** #846 players and activity, #848 money and limits, #849 errors, #847 progress and drop-off, #850 players list, #852 reset and gifts, #851 access off and delete, #853 a message to all, #854 the log.
- **Epic #838, the test player:** #855 Morse `complete()`/`seedTo()` → #856 Arabic; #857 Morse practices at a level, #858 Arabic; #859 the Test tab.
- **Adam's (`needs:adam`, no money):** #844 Resend on both projects; #845 an admin account per site with an authenticator (list the account, then open `/admin` right away and enroll); and `waymark-prod`'s Site URL (BACKLOG list 3), which the invite's link needs.
