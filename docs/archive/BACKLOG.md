# Backlog (archived 2026-12-22)

The old work list, as it stood. What was live in it is now in Adam's asks, the GitHub issues labeled `ask`: the after-release jobs in [#1078](https://github.com/Adamzvulun/Liron/issues/1078), the new look in [#1080](https://github.com/Adamzvulun/Liron/issues/1080).


The orchestrator's short work list. **PLAN.md and the GitHub issues stay the source of truth** for the phases; this file points to them. "status" summarizes this file; "next" takes the top item of Next.

## In progress
- **The new look, everything Adam said go to** (2026-12-22, "Yes to all, continue building"; HANDOFF 253; so far HANDOFF 258). Build in this order, his open work, ahead of list 1: [the new look](../research/the-new-look-2026-12-22.md#the-one-build-order).
    1. Done 2026-12-22: #1034 a squashed button; #990 an open tab breaks at a release; #972 (approved) a false line on gems
    2. #987 a professional base, first part, in dark wood: #991 (PR #1061), #992 (a note: yes, see list 2), #993, #1038 (the colors, the board, Rakkas titles); #994 (one Button), #995 (one Panel, the core screens on it), #1051 to #1053 (the stations and the last cream boxes, PRs #1070 and #1071), #996 (one way back): all done
    3. #964 Settings (approved, ADR 0068): #965 and #966 done (PR #1073), then #967 to #970
    4. #1033 the new look (ADR 0071) with #988 the halls and the square (ADR 0070): #1036, #1037, #1019, #1054, #1020 to #1022, #1039 to #1041, #1055, #1042, #1002 to #1013, #1048, #1049
    5. #961 meet Nour first (approved): #962, #963
    6. #989 Your House (ADR 0069): #1014 to #1018, #1023 to #1029
    7. The other places: #1000, #1043 to #1047
    8. #971 the Guidebook (approved): #973 to #977
    9. #987, the rest: #997 to #999, #1001; then #1050 the old painters go
    10. #978 the full check (approved): #979 to #985 (#984 is Adam's, on his iPhone). His words: "run the full checks again making sure nothing is clutterd or messy"

- **Token audit** (2026-12-12): done, PRs #811 and #812; the next `/away` is the sonnet trial (HANDOFF 231).

## 1. Needs nothing from Adam: Claude does these now
Adam, 2026-12-10: work autonomously; a question that isn't major is decided as he would (CLAUDE.md, *Work autonomously*). Older work: it waits while his open work above is open, and after that only what he names.
- #844's leftover: time `api/admin.ts`'s 5 s invite timeout with one real Accept on dev.
- Maknuune: #820, #821 (example sentences), #947 (four cards' Latin), then epic #825 (#826–#829).
- #654, niche songs with no published lyrics: the free part is done; the issue is still open.
- #646, the flaky chest test: waits on its next failure, with a trace.
- #137 (the phone's speed; Adam's feel is the final check), #727 (development tools' advisories), and #719 (Lighthouse) after the release.

## 2. Claude thinks it needs Adam (one-word answers)
- **27 kB less to download before the square** (#992, 2026-12-22, [ADR 0072](../decisions/0072-the-database-library-in-parts.md)): list the database library's four parts in `package.json` instead of the whole. Same maker and version, no cost, no data shared: **yes** (then #1062 and #1063, about an hour each).
- **Retro 16 proposals** (2026-12-22, `.claude/improve/PROPOSALS.md`): #70 a subagent looks through many pictures, so a drawing session doesn't fill up: **yes** (`/improve 70`). #72 end the trial of running `/away` on sonnet, which showed no difference: **yes** (`/improve 72`).
- **Retro 15 proposals** (2026-12-21, `.claude/improve/PROPOSALS.md`): #64 `reviewer` fails a fix for a reported bug whose cause wasn't shown: **yes** (`/improve 64`). #65 builds done inline read `builder.md` first: **yes** (`/improve 65`). #67's hook comment (one stale line in `session-start.sh`): **yes**.
- **Retro 14 proposals** (2026-12-15, `.claude/improve/PROPOSALS.md`): #61 applied. #62 roll up the old CHANGELOG: **yes** (`/improve 62`). #63 delete `agent-architect`: **no for now**.
- Earlier: Adam, 2026-12-12, "Okay to all": #784 yes (the spike, queued), #564 stays no (recordings to Google need his outright yes), #342 nothing to do.

## 3. Only Adam can do these (workarounds tried)
- **The release** (#861): his go, best before step 4 of the build order. The keeper's room, built on dev, ships with it. No invites go out with it.
- **A separate keeper account on each site** (#922 dev, #923 live; replaces #845): dev done 2026-12-14 (only his `+admin` Gmail is in `admins`, read back). Live: after the release, the same steps on waymark-prod.
- **Listen on the live site after v1.18.0** (his go came without listening, 2026-12-12; his ear; Whisper can't judge these; steps in `docs/process/releases/v1.18.0.md`, For Adam): the eight forms to a woman (#783, #823: تفضّلي and بدِّك كيس؟ are new and on dev only), **لو سمحتي first** (Whisper hears it as لو سمحت, so it may sound masculine), and a few Maknuune word voices with ح and ع (#778). A clip he rejects is re-voiced or dropped.
- **The backups' restore drill** (#645): needs his age private key, which only he holds. One command: `scripts/backup-restore-check.sh`.
- **A first real friend** (#332, PLAN 3.7): after the release, accept a waiting request in `/admin` → Requests on waymarrk.com (two from 2026-12-11 wait on `waymark-prod`, counted 2026-12-14); Accept emails the invite. Gate 2.3: Adam tries FRIENDS.md once.
- **After the release:** delete the env vars `GEMINI_SONGS_API_KEY` and `SONGS_ANTHROPIC_API_KEY` from this environment's settings (environment settings are his). The `api.vercel.com` and `api.supabase.com` secrets are his new tokens (2026-12-14): keep them.

## Done
- **Resend** (#567 closed, 2026-12-14): done by #844 on the free plan. **The YouTube key** (#644) waits for the hint it serves, filed as #906; Adam's key step comes with that build.
- Older entries: see git history of this file.
