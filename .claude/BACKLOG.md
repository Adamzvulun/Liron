# Backlog

The orchestrator's short work list. **PLAN.md and the GitHub issues stay the source of truth** for the phases; this file points to them. "status" summarizes this file; "next" takes the top item of Next.

## In progress
- **Planning only (2026-12-21, HANDOFF 250):** a look of the site's own, "less ai generated": Adam approved look A, from the corner, with an open plaza (`docs/design/redrawn-v0/`, A3), plan only. The four hall rooms are drawn (B1). The people of the city wait for his pick from three samples (W248 asks him). Next, without him: their signs and panels, the other screens in this look, all without people, ADR 0071, the plan, then more to improve like what he named. Epics and issues, no building.
- **Planned, not to be built until Adam says go** (2026-12-21; HANDOFF 247). The build order for everything: [the plan](../docs/research/home-places-quality-2026-12-21.md).
    1. #990 alone: an open tab breaks at a release; then #972 (approved): a false line on gems
    2. #987 a professional base, first part: #991 to #996
    3. #964 Settings, and one home for the daily goal (approved, ADR 0068): #965 to #970
    4. #988 the halls and the square (ADR 0070, proposed): #1002 to #1013
    5. #961 meet Nour first (approved): #962, #963
    6. #989 Your House (ADR 0069, proposed): #1014 to #1029
    7. #971 the Guidebook (approved): #973 to #977
    8. #987, the rest: #997 to #1001
    9. #978 the full check (approved): #979 to #985 (#984 is Adam's, on his iPhone)
- The admin dashboard's last issues (W237): PR #894 merged 2026-12-13; #843 merged (#895); #851 merged (#896); #860 merged (#897). Done; #861 waits for the keeper's room (Adam's b, 2026-12-14).

- **Token audit** (2026-12-12): done, PRs #811 and #812; the next `/away` is the sonnet trial (HANDOFF 231).

## 1. Needs nothing from Adam: Claude does these now
Adam, 2026-12-10: work autonomously; a question that isn't major is decided as he would (CLAUDE.md, *Work autonomously*). In this order:
0. **The keeper's room, Adam's open epic (#907–#909), Adam said go and approved the mockup on 2026-12-14** (planned 2026-12-14: `docs/research/keepers-room-2026-12-14.md`, ADR 0067): the admin dashboard inside the game on both sites, designed, with graphs, on a separate account. Done: #910 (mockup, his OK), #915 (graph data), #922 (dev keeper account), #911, #912, #913, #914, #917, #920 (W239), #916, #919, #918, #925 (one-tap switch), #921 (W240), #937 (W242: mark an error fixed, Happening or Quiet). The build is complete on dev: epics #907 and #908 closed 2026-12-15. What is left is only Adam's: he checks dev, then the release (#861) and the live keeper account (#923, epic #909); no invites. The dashboard's first build (#836–#838) is done; #861 waits for it (Adam, 2026-12-14: "Go, no invites yet", the plan's option b). Left from #844: time `api/admin.ts`'s 5 s invite timeout with one real Accept on dev.
1. **Odd song videos** (#757): done 2026-12-12, four videos, each failed as designed or played (song-karaoke.md).
2. **Niche songs, the free part** (#654): done 2026-12-10. LRCLIB has synced lyrics in Arabic script for 56 songs by niche Palestinian singers: Amal Murkus 20, Rim Banna 13, Haya Zaatry 12, Sanaa Moussa 8 and Kamilya Jubran 3. Those songs take the cheaper path, where Gemini is given LRCLIB's lines. DAM, Shadi Al Bourini, Mira Awad and Le Trio Joubran had none. The paid listen is question 1 in list 2.
3. **More Arabic words from an open dictionary** (#565): decided as Adam would: Maknuune (Palestinian, CC BY-SA), with its share-alike kept in its own content file and credited. Research note and ADR 0065 written; epic #774, issues #775–#781. #775 and #776 built (360 ranked words). Senses curated and the ranker fixed (#792); #777 (Latin), #778 (voices) and #779 (chapters 114–124) built; #780 (credit) and #781 (roots data) built; next #782 (the root screen).
4. **A root explorer** (#569): Maknuune gives each word's root, which un-parks it after #565: #781 (data) and #782 (screen) built, 2026-12-10.
5. **The forms to a woman** (#566): six built (#783, 2026-12-10), two more (#823, #824, 2026-12-13); "see you later" has no open source, parked; Adam listens on dev (list 3).
6. **Word-level timing in songs** (#784): spike done 2026-12-13, no-go (PR #889, `docs/research/word-times-2026-12-13.md`).
7. **Scoring your singing by what's heard** (#785): done (2026-12-12), PR into dev. Sign-in only, as the songs are (no licence): provisional.
8. **The phone's speed** (#137): measure the square under a throttled phone profile, measured 2026-12-10, no single safe fix (#786, docs/research/square-phone-perf-2026-12.md); the follow-up #806 is done (2026-12-12): the probe is kept, the startup is broken down, and the road after first draw gave no gain. Adam's feel on his phone stays the final check.
9. **A combo bonus inside activities** (#570): a small, reversible version, built (#787, 2026-12-10; +2 XP a combo, 3 a session, provisional).
10. **The flaky chest test** (#646): waits on its next failure with a trace (not reproduced in 70 runs).
11. **Tidy and release prep** (2026-12-12, fresh session): closed #565, #569, #570, #774–#777 and #792, all built on dev but left open; drafted the v1.18.0 notes (`docs/process/releases/v1.18.0.md`), with Adam's listening steps.
12. **The queue from Adam's 2026-12-12 "find yourself more work"** (plan: `docs/research/next-work-2026-12-12.md`), in this order:
    1. #814 Maknuune chapters: titles, themes and the regulars' arc (epic #813): done 2026-12-12 (#831)
    2. #815 (road:115–118) done 2026-12-12 (#834)
    3. #816 (road:119–122) done 2026-12-12; #817 (road:123–125) done 2026-12-13 (#886; its migration re-dated in #888)
    4. #822 combos in Instant Recognition: done 2026-12-13 (#887)
    5. #784 the word-times spike: done 2026-12-13, no-go (#889)
    6. #823, #824 phrases to a woman: two sourced and voiced (2026-12-13); "see you later" parked, no open source
    7. #818–#821 example sentences for the Maknuune words: #818 (words 1–81) done 2026-12-13 (#892); #891 found on the way (five cards' Latin didn't match the Arabic), done (#893); #819 done 2026-12-15 (PR into dev; found card-Latin bugs, issue #947)
    8. epic #825, Maknuune batch 2: #826–#829
13. **From 2026-12-21:** the dev tools' advisory fixes (#727). After the release: Lighthouse on the live site (#719).


## 2. Claude thinks it needs Adam (one-word answers)
- **The 2026-12-21 plan:** two rooms in each hall and the new square (ADR 0070): **yes**. Your House from the corner (ADR 0069): **yes**. The build order as written, or the house first: **as written**.
- **Retro 15 proposals** (2026-12-21, `.claude/improve/PROPOSALS.md`): #64 `reviewer` fails a fix for a reported bug whose cause wasn't shown: **yes** (`/improve 64`). #65 builds done inline read `builder.md` first: **yes** (`/improve 65`). #67's hook comment (one stale line in `session-start.sh`): **yes**.
- **Retro 14 proposals** (2026-12-15, `.claude/improve/PROPOSALS.md`): #61 applied. #62 roll up the old CHANGELOG: **yes** (`/improve 62`). #63 delete `agent-architect`: **no for now**.
- Earlier: Adam, 2026-12-12, "Okay to all": #784 yes (the spike, queued), #564 stays no (recordings to Google need his outright yes), #342 nothing to do.

## 3. Only Adam can do these (workarounds tried)
- **A separate keeper account on each site** (#922 dev, #923 live; replaces #845): dev done 2026-12-14 (only his `+admin` Gmail is in `admins`, read back). Live: after the release, the same steps on waymark-prod.
- **Listen on the live site after v1.18.0** (his go came without listening, 2026-12-12; his ear; Whisper can't judge these; steps in `docs/process/releases/v1.18.0.md`, For Adam): the eight forms to a woman (#783, #823: تفضّلي and بدِّك كيس؟ are new and on dev only), **لو سمحتي first** (Whisper hears it as لو سمحت, so it may sound masculine), and a few Maknuune word voices with ح and ع (#778). A clip he rejects is re-voiced or dropped.
- **The backups' restore drill** (#645): needs his age private key, which only he holds. One command: `scripts/backup-restore-check.sh`.
- **A first real friend** (#332, PLAN 3.7): after the release, accept a waiting request in `/admin` → Requests on waymarrk.com (two from 2026-12-11 wait on `waymark-prod`, counted 2026-12-14); Accept emails the invite. Gate 2.3: Adam tries FRIENDS.md once.
- **After the release:** delete the env vars `GEMINI_SONGS_API_KEY` and `SONGS_ANTHROPIC_API_KEY` from this environment's settings (environment settings are his). The `api.vercel.com` and `api.supabase.com` secrets are his new tokens (2026-12-14): keep them.

## Decisions while Adam was away (2026-12-12, /away)
- **#784 parked, #785 built first** (superseded 2026-12-13: Gemini listens by URL, so the spike ran without a download; no-go, #889).
- **#785's own cap: 30 sung checks a day**, a separate counter from Say it's 100, same Groq key (Groq's free tier is about 2,000 a day for the key). Provisional; one SQL function to change.
- **#785 needs sign-in, not a licence**, matching the songs (api/song.ts checks sign-in only); anonymous guests are refused. Provisional; undo: add the licence check from claim_speech_check to claim_song_check.
- **The two remaining niche songs** (Sanaa Moussa, Kamilya Jubran) ran on dev under Adam's 2026-12-10 OK: both heard, written and explained (about 20 s each). Five of five now.
- **#803 rode along in PR #807:** #807 (docs only) went red on a PGlite hook timeout, and the CI re-run API is refused from here, so the next reviewed commit gave it a fresh run. Undo: none needed; each issue is closed by name.
- **Retro 11 run** (10 tasks since retro 10).

## Decisions while Adam was away (2026-12-10)
- **Adam, 2026-12-10, "yes to all" on list 2** (except the subject, which stays out of lists): niche songs' paid listen, the release after #775 merges, retro #36, #37, #40, the bare domain, and gcloud once for the YouTube key. Read as yes to Claude's recommendation each time, so pronunciation scoring stays no for now: a yes there would send players' recordings to Google, which he must say outright. Undo: ask again.
- **Adam, 2026-12-10, second "Ok to all":** no separate FAQ page; close the parked issues as he would; plan more `/away` work. Closed: #722 (FAQ stays in Nour's window), #700 and #699 (not planned, reopenable), epic #597, epics #718, #720 and #721 (all done), #665 (he parked it; separation barely helps, the route left is paid), #516 (prod measured read-only at 27 MB; the monthly check calls for the ADR past 300 MB). Kept open, each needing him: #342 (since planned, ADR 0064), #563–#567, #569, #570 (his feel after playing), #337 (which subject), #332 (after the release), #137 (his phone report), #645, #654, #757. Undo: reopen the issue.
- **Adam, 2026-12-10: "Ok to all"** on that report. That covers: the #701 look, #700 not built and #699 skipped (confirmed, no longer provisional); running Lighthouse; #738 option B; #739 option A; retro proposals #31, #33 and #35 (applied); and Claude's view, option 2, on #729, #730 and #731 (merged to dev).
- **Where to log these:** here and in each PR, not in HANDOFF, since Adam said not to touch HANDOFF until a session move. Undo: copy this list to HANDOFF.
- **ذ said as d, ث as t?** Answered from data, not asked: on dev, the deck romanizes ث words with s or ŧ and ذ words with z or đ, never t or d. No change.
- **#701, Morse or Arabic?** Morse W ("for Waymark"): the Arabic recordings are the licensed private deck (ADR 0023), not for a public page. Look confirmed by Adam: a small outlined button under the Morse medallion. Undo: revert its PR.
- **#700 peek strip:** measured, not built (confirmed by Adam): no landing budget is written down, and it repeats the picture the viewer already shows. Undo: build it as #700 says.
- **#699 parallax:** skipped.
- **Two more audits added to epic #720** (#735 api paths, #736 account and sign-in): its goal is every area, and these guard money and players' data. #735 fixed timeouts and body caps. #736 found no bug; two product questions were filed (#738 what Download my data holds, #739 the invite's "email taken" answer).
- **Two more audits** (#741 private content, #742 achievements and milestones), for #720's goal. #742: a stored offer date that isn't a real date no longer breaks the milestone nudge for good; the rest is clean, and the offer stays "once, remembered on this device" per the spec.
- **#741:** the deck's rules are sound and tested; the upload now saves audio before the rows that make a new version live. Not changed: a re-recorded file under the same name isn't replaced (the script's design: files never change), and audio a pack no longer uses stays in the bucket (deleting stored data is Adam's call).
- **Not changed, by recorded decisions:** a model call that fails still spends the player's check or reply (ADR 0014, ADR 0036: "amend if outages ever eat a day's checks"). A `claim_invite` that times out leaves the link used: releasing it in the catch could free a link someone else just used. The epic adds it only "if the street still feels flat", which is Adam's judgment.

## Done
- **Resend** (#567 closed, 2026-12-14): done by #844 on the free plan. **The YouTube key** (#644) waits for the hint it serves, filed as #906; Adam's key step comes with that build.
- **The free email fix** (Adam, 2026-12-14): the three templates set on `waymark-dev` and `waymark-prod` through the Supabase API, every field read back; DMARC `v=DMARC1; p=none;` added in Vercel DNS, read back from Vercel and dns.google. Done with Adam's new tokens (Supabase: auth writes; Vercel: team-wide).
- **A picture beside our emails** (Adam, 2026-12-14): researched (`docs/research/email-sender-picture-2026-12-14.md`); Adam chose the free fix; templates in `docs/process/email-templates.md`. Paid BIMI not recommended.
- **The sender name** (#844, Adam, 2026-12-14): Adam changed it to `Waymark`; read back from both `waymark-dev` and `waymark-prod`: `smtp_sender_name` Waymark, from `no-reply@waymarrk.com`.
- **Resend read back** (#844, 2026-12-14): `waymark-dev` and `waymark-prod` both send via `smtp.resend.com:465` as `no-reply@waymarrk.com`. The "no requests waiting" on dev's /admin is expected: Friday's two requests are in `waymark-prod` (counted, 2026-12-11 the newest), and prod gets the dashboard with the release (#861).
- **The bare domain and the sign-in addresses** (#708, Adam, 2026-12-14): waymarrk.com is Vercel's primary (`www` answers 308 to it, checked with curl). Read back from both projects: `waymark-prod` Site URL `https://waymarrk.com`, redirects localhost, `waymarrk.com/**`, `www.waymarrk.com/**`; `waymark-dev` Site URL `https://dev.waymarrk.com`, redirects localhost and `dev.waymarrk.com`.
- Older entries: see git history of this file.
