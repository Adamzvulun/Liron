# Backlog

The orchestrator's short work list. **PLAN.md and the GitHub issues stay the source of truth** for the phases; this file points to them. "status" summarizes this file; "next" takes the top item of Next.

## In progress
- **The new look, everything Adam said go to** (2026-12-22, "Yes to all, continue building"; HANDOFF 253; so far HANDOFF 257). Build in this order, his open work, ahead of list 1: [the new look](../docs/research/the-new-look-2026-12-22.md#the-one-build-order).
    1. Done 2026-12-22: #1034 a squashed button; #990 an open tab breaks at a release; #972 (approved) a false line on gems
    2. #987 a professional base, first part, in dark wood: #991 (PR #1061), #992 (a note: yes, see list 2), #993, #1038 (the colors, the board, Rakkas titles); #994 (one Button), #995 (one Panel, the core screens on it), #1051 (the Morse stations); next #1052, #1053, #996
    3. #964 Settings (approved, ADR 0068): #965 to #970
    4. #1033 the new look (ADR 0071) with #988 the halls and the square (ADR 0070): #1036, #1037, #1019, #1054, #1020 to #1022, #1039 to #1041, #1055, #1042, #1002 to #1013, #1048, #1049
    5. #961 meet Nour first (approved): #962, #963
    6. #989 Your House (ADR 0069): #1014 to #1018, #1023 to #1029
    7. The other places: #1000, #1043 to #1047
    8. #971 the Guidebook (approved): #973 to #977
    9. #987, the rest: #997 to #999, #1001; then #1050 the old painters go
    10. #978 the full check (approved): #979 to #985 (#984 is Adam's, on his iPhone). His words: "run the full checks again making sure nothing is clutterd or messy"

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
- **27 kB less to download before the square** (#992, 2026-12-22, [ADR 0072](../docs/decisions/0072-the-database-library-in-parts.md)): list the database library's four parts in `package.json` instead of the whole. Same maker and version, no cost, no data shared: **yes** (then #1062 and #1063, about an hour each).
- **Retro 16 proposals** (2026-12-22, `.claude/improve/PROPOSALS.md`): #70 a subagent looks through many pictures, so a drawing session doesn't fill up: **yes** (`/improve 70`). #72 end the trial of running `/away` on sonnet, which showed no difference: **yes** (`/improve 72`).
- **Retro 15 proposals** (2026-12-21, `.claude/improve/PROPOSALS.md`): #64 `reviewer` fails a fix for a reported bug whose cause wasn't shown: **yes** (`/improve 64`). #65 builds done inline read `builder.md` first: **yes** (`/improve 65`). #67's hook comment (one stale line in `session-start.sh`): **yes**.
- **Retro 14 proposals** (2026-12-15, `.claude/improve/PROPOSALS.md`): #61 applied. #62 roll up the old CHANGELOG: **yes** (`/improve 62`). #63 delete `agent-architect`: **no for now**.
- Earlier: Adam, 2026-12-12, "Okay to all": #784 yes (the spike, queued), #564 stays no (recordings to Google need his outright yes), #342 nothing to do.

## 3. Only Adam can do these (workarounds tried)
- **A separate keeper account on each site** (#922 dev, #923 live; replaces #845): dev done 2026-12-14 (only his `+admin` Gmail is in `admins`, read back). Live: after the release, the same steps on waymark-prod.
- **Listen on the live site after v1.18.0** (his go came without listening, 2026-12-12; his ear; Whisper can't judge these; steps in `docs/process/releases/v1.18.0.md`, For Adam): the eight forms to a woman (#783, #823: تفضّلي and بدِّك كيس؟ are new and on dev only), **لو سمحتي first** (Whisper hears it as لو سمحت, so it may sound masculine), and a few Maknuune word voices with ح and ع (#778). A clip he rejects is re-voiced or dropped.
- **The backups' restore drill** (#645): needs his age private key, which only he holds. One command: `scripts/backup-restore-check.sh`.
- **A first real friend** (#332, PLAN 3.7): after the release, accept a waiting request in `/admin` → Requests on waymarrk.com (two from 2026-12-11 wait on `waymark-prod`, counted 2026-12-14); Accept emails the invite. Gate 2.3: Adam tries FRIENDS.md once.
- **After the release:** delete the env vars `GEMINI_SONGS_API_KEY` and `SONGS_ANTHROPIC_API_KEY` from this environment's settings (environment settings are his). The `api.vercel.com` and `api.supabase.com` secrets are his new tokens (2026-12-14): keep them.

## Done
- **Resend** (#567 closed, 2026-12-14): done by #844 on the free plan. **The YouTube key** (#644) waits for the hint it serves, filed as #906; Adam's key step comes with that build.
- **The free email fix** (Adam, 2026-12-14): the three templates set on `waymark-dev` and `waymark-prod` through the Supabase API, every field read back; DMARC `v=DMARC1; p=none;` added in Vercel DNS, read back from Vercel and dns.google. Done with Adam's new tokens (Supabase: auth writes; Vercel: team-wide).
- **A picture beside our emails** (Adam, 2026-12-14): researched (`docs/research/email-sender-picture-2026-12-14.md`); Adam chose the free fix; templates in `docs/process/email-templates.md`. Paid BIMI not recommended.
- **The sender name** (#844, Adam, 2026-12-14): Adam changed it to `Waymark`; read back from both `waymark-dev` and `waymark-prod`: `smtp_sender_name` Waymark, from `no-reply@waymarrk.com`.
- **Resend read back** (#844, 2026-12-14): `waymark-dev` and `waymark-prod` both send via `smtp.resend.com:465` as `no-reply@waymarrk.com`. The "no requests waiting" on dev's /admin is expected: Friday's two requests are in `waymark-prod` (counted, 2026-12-11 the newest), and prod gets the dashboard with the release (#861).
- **The bare domain and the sign-in addresses** (#708, Adam, 2026-12-14): waymarrk.com is Vercel's primary (`www` answers 308 to it, checked with curl). Read back from both projects: `waymark-prod` Site URL `https://waymarrk.com`, redirects localhost, `waymarrk.com/**`, `www.waymarrk.com/**`; `waymark-dev` Site URL `https://dev.waymarrk.com`, redirects localhost and `dev.waymarrk.com`.
- Older entries: see git history of this file.
