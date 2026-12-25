# 0062 — Weekly encrypted backups, and real mail through Resend

- **Status:** Accepted (2026-12-06). Adam: "Do everything yourself … full permission and freedom of decision", answering 2.0.0's questions 1–4 ([research](../research/fellowship-2-0-2026-12-05.md)).
- **Date:** 2026-12-06
- **Issues:** #568 (backups), #567 (email)

## Context
Friends are about to join (2.0.0). Supabase Free keeps no backup we can download, so a mistake or a lost project would lose every friend's account and progress. And Supabase's built-in mail reaches only the project's team, so a friend who forgets their password gets no reset email; today Adam resets it by hand.

## Options
**Backups**
1. **An encrypted dump in a private backups repo** (the research's pick). It needs Adam to make the repo and a fine-grained token, three secrets in all.
2. **An encrypted dump kept as a workflow artifact** in this public repo for 90 days. Anyone can download the file, but it's encrypted with `age` to Adam's public key; only his offline private key opens it. One step for Adam: make the key pair.
3. **By hand** now and then. Easy to forget.
4. **Supabase Pro** (daily backups). $25 a month: no more purchases.

**Mail**
1. **Resend** as Supabase's custom SMTP: free for 100 emails a day on the domain we own (waymarrk.com). Resend sees each address it sends to.
2. **Brevo**: 300 a day free, the same data trade. The fallback.
3. **Stay as now:** Adam resets passwords by hand.

## Decision
- **Backups: option 2.** It needs the least from Adam and no token with write access anywhere. `age` with an X25519 public key is a standard, audited tool; public ciphertext under it is safe as long as the private key is. `.github/workflows/backup.yml` runs on Sundays: `pg_dump` of `public` and `auth` through the same `SUPABASE_PROD_DB_URL` keep-alive uses, from the Postgres image matching the server, then `age`, then a 90-day artifact. If the private key ever leaks, delete the artifacts, make a new key pair, and treat those backups as exposed (emails and password hashes): have every player reset their password.
- **Mail: Resend** as custom SMTP on both Supabase projects. No code changes: the app already sends reset emails (`resetPasswordForEmail`); they now arrive. **Invites stay links** ([ADR 0052](0052-invite-links.md)): a link in a chat already works, needs no address, and email adds nothing to it. *Amended by [0066](0066-the-admin-dashboard.md) (2026-12-13): accepting a landing-page request in the admin dashboard emails a Supabase invite through Resend; friends' links stay links.*

## Consequences
- The `age` key pair: Claude made it (2026-12-06, Adam: "You sure you cant do that?") and sent Adam the private key in the Claude app; the public key is in `backup.yml`. Adam keeps the private key safe (losing it makes every backup unreadable) and may swap in a pair of his own.
- Adam's step (RUNNING.md, "Email"): set up Resend, its DNS records and the SMTP fields.
- Data: Resend sees the address and the text of each reset email; FRIENDS.md says so.
- A downloaded backup can't be taken back: its safety rests on the private key for as long as anyone keeps a copy. X25519 is not post-quantum. A fair trade for a few friends' accounts.
- A failed run (no key, no secret, a paused database) fails loudly and GitHub emails Adam.
- A restore drill into a scratch project is still owed: restoring `auth` is untested.
- Undo: delete `backup.yml` and its artifacts; clear the SMTP fields in Supabase.
