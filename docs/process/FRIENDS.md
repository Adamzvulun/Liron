# Friends: giving someone an account (task 2.3, #324)

For Adam. Waymark is invite-only (sign-ups are off in Supabase, [ADR 0016](../decisions/0016-invite-only-password-login.md)), so a friend gets in only through you: send them an invite link from the live site (below, [ADR 0052](../decisions/0052-invite-links.md)), and they make their own account. Making the account by hand in the Supabase dashboard of **`waymark-prod`** is the fallback.

**Why not an email invite for friends?** Supabase's built-in email only reaches members of the project's team (you), at most 2 an hour ([SUPABASE](SUPABASE.md)). Invite links need no email, so they stay. A forgotten password does need one: once Resend is set up as Supabase's mail server ([RUNNING](RUNNING.md#email), [ADR 0062](../decisions/0062-backups-and-mail.md)), a friend's "Send reset email" arrives by itself, and Resend sees their address and the email's text. Until then you reset a friend's password by hand. The reset screen covers both: "Didn't get it within a few minutes? Ask whoever invited you to reset your password." (People who ask on the landing page do get one: **Accept** on the dashboard's Requests tab emails it, [ADR 0066](../decisions/0066-the-admin-dashboard.md); Resend then sees that address and the invite's text.)

Every step below is **untested**: nobody has done it on the real projects yet. Each is on Adam's checklist in STATUS.md. Fix this page if a button has moved. Checked against the code on 2026-11-18 (v1.1.0): the login screen's line, Settings' password change, the friend code, the license trigger and the cascade on every table that names a player.

## Inviting a friend: send a link (ADR 0052)

1. **Once:** in Vercel → Settings → Environment Variables, add `SUPABASE_SECRET_KEY`: `waymark-prod`'s secret key (Supabase → Project Settings → API Keys) for **Production**, `waymark-dev`'s for **Preview**. Redeploy, or wait for the next release.
2. **Each friend:** on the site, **Settings → Invite a friend → Create invite link**, then **Share** (or **Copy link**) and send it.
3. They open it, choose their own email and password, and they're in: signed in, reading the deck, and already your friend in the Fellowship.

The page they open says who sent it (your name in the game, if you chose one), and the link shows a preview card in WhatsApp and Messages. Send links from the live site: the dev site is private to your Vercel account, so a friend can't open its links.

Only an **inviter** sees "Invite a friend". The release's migration makes the project's oldest account the inviter, which on `waymark-prod` should be yours. If Settings doesn't show it, make yourself one in Supabase → `waymark-prod` → **SQL Editor** (with your email):

```sql
insert into public.inviters (user_id)
select id from auth.users where email = 'you@example.com'
on conflict do nothing;
```

The same line, with a friend's email, lets that friend invite people too ([ADR 0052](../decisions/0052-invite-links.md) §5).

A link works once, for 7 days. If one expires, make another. The way below, by hand in the dashboard, still works, and is the fallback.

## Your first friend, in order (task 3.7)

1. **v1.1.0 is live:** you merged its release PR and the **DB migrate** run on `main` is green. That run makes every account a licensee.
2. **Realtime:** on both projects, **Realtime → Settings → Allow public access** is off ([RUNNING](RUNNING.md#friends)). Check it once; it stays off.
3. **Their account:** send them an invite link (above). Without the secret key in Vercel, "Make a friend's account" below. Either way the deck opens for them by itself.
   - **To check, if you like:** Supabase → `waymark-prod` → **SQL Editor**, run `select email from auth.users where id not in (select user_id from public.content_licensees);`. No rows means every account reads the deck. It only reads; it changes nothing.
4. **Become friends in the game:** with an invite link, you already are. Otherwise you both open **Your House → Fellowship**; one of you types the other's friend code, and the other accepts.
   - **What a friend sees of you:** your card (name, look, level, title, streak, ranks and achievements) and, since v1.4, how your room is arranged: which pieces stand where, the wallpaper and the floor. Not what you own but haven't placed, except what they could trade for: what you own, they don't, and could go now (#1947). What they own themselves is left out of their list of what to offer you, so they can also tell which of their things you have too, even a stored one. Since v1.5 they also see your room's coziness: how many different pieces, wallpapers and floors it has ever held, as a number and its name, never the list. Since v1.6, once you open your roof, they see how it's arranged too, and your coziness counts both rooms. A visit itself sends you nothing; since v1.5 a friend can choose to leave you a note at your letterbox, one from a fixed set (no free text), at most one a day. Only the two of you ever see it: you in your letterbox and on your Notice Board ("Basma stopped by your room"), they when they open your letterbox that day. Notes from someone who is no longer your friend are hidden, and every note is deleted after 60 days. Since v1.7, while you're in a house, yours or a friend's, a friend in that same house sees where you walk and sit, live, and that you're home. Their browser also gets the time you last did something in the house, which isn't shown. None of this is stored, and friends elsewhere are shown nothing. On the wire, what is said on coming into a house (whose house, which room and your square) also reaches the browser of a friend who is at home elsewhere; nothing of it appears on their screen. Tell a friend this before they join.
5. **Try the wire, on two devices:** both open the Signal Tower's **Sending** and press **Key to a friend**, pick each other, and key a few letters. Then tell Claude what you heard and saw.

## Make a friend's account

1. Supabase → `waymark-prod` → **Authentication → Users → Add user → Create new user**.
2. Their email, and a password you make up (at least 8 characters; a password manager's generator is fine). Tick **Auto Confirm User**, so no email is needed.
3. Send them the address of the site, their email and the password, in a private message or in person, never in a group.
4. Tell them: sign in, then **Settings → Password**. From then on only they know it.

**Friends get the deck** ([ADR 0050](../decisions/0050-friends-learn-from-the-deck.md)). Since v1.1.0, every account becomes a licensee the moment it's made (`20270107000000_every_account_reads_the_deck.sql`), so there's nothing more to do.

## A friend forgot their password

The emailed link won't reach them, so you set a new one and tell them, as when you made the account.

- **Dashboard:** **Authentication → Users** → their row. If it offers a way to set a password, use it.
- **If it doesn't:** **SQL Editor**, then run (with their email and a new password):

  ```sql
  update auth.users
  set encrypted_password = extensions.crypt('the new password', extensions.gen_salt('bf'))
  where email = 'friend@example.com';
  ```

  Supabase keeps passwords as bcrypt hashes from `pgcrypto`, which this uses. Check it worked by signing in with it yourself in a private window, then sign out.

Then they change it again in Settings.

## You forgot yours

Your own "Forgot your password?" → "Send reset email" works, because you own the project. If it doesn't arrive, do the same as for a friend.

## A friend says the Arabic lessons are closed to them

The Caravanserai says "This account can't read the deck yet: ask whoever invited you." That only happens if their row in `content_licensees` was deleted by hand (or v1.1.0's migration hasn't run on that project). Add it back with the SQL in [SUPABASE](SUPABASE.md#adding-a-licensee); they reload the page. The rest of the city works for them meanwhile.

## Remove a friend, and everything of theirs

**Authentication → Users** → their row → **Delete user**. Their progress, wallet, reviews, chats, chests and allowances go with the account (`on delete cascade` on every player table), and so does a request to join the testing made with their email, and the messages they sent you (one you delete yourself goes from them too). A copy of a message stays in the locked weekly backup for up to 90 days. What stays: songs they added, and their fixes and pasted lyrics, in the shared songs without their name; and their account id in the keeper’s log, if the keeper ever acted on their account.

## A friend wants to leave

They don't need you. **Settings**, under **Account**, on the live site has **Download my data** (one JSON file of their own rows: progress, reviews, room, notes, their friends' names, what friends sent them, their trade offers, and their messages to you with your answers) and **Delete my account**. Deleting asks for their password again and the word DELETE, then calls the `delete_my_account()` function, which removes their login; `on delete cascade` removes their own rows (their messages to you among them; a copy stays in the locked weekly backup for up to 90 days) ([task 10.2](https://github.com/Adamzvulun/Liron/issues/500), `supabase/tests/delete-account.test.ts` checks that every table follows). It is final: there is no undo. Their friends keep their own accounts and rooms and just lose the pair; the invite links they made stop working, and a link they used keeps its row. Songs they added, and their fixes and pasted lyrics, stay in the shared songs without their name. If the keeper ever acted on their account, the keeper’s log keeps its id. A trigger also deletes a request to join the testing (name and email) made with the account’s email. Whole chats aren’t saved, so they aren’t in the file. Some of their words are saved and are in it: their names and town, the last 3 things they said to each regular at the inn, the last 3 pieces of news they keyed to each operator in the Radio Room, their line in each Coach’s tip kept for practice, and song words they fixed. Lyrics they pasted are part of the shared song, not of the file. Also left out: the error log (nothing they typed). **Accepted risk:** the password is asked for in the browser only; the function trusts the login, so someone holding a stolen session could delete the account without it. They see a goodbye page after.
