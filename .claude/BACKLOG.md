# Backlog

The orchestrator's short work list. **PLAN.md and the GitHub issues stay the source of truth** for the phases; this file points to them. "status" summarizes this file; "next" takes the top item of Next.

## In progress
- Nothing.

## Next
Adam, 2026-12-09: "Ok to all else" (Tarab, the #648 refactors, #653's live tries); Hydrogen left to Claude:
1. **Tarab for songs heard by ear** ([ADR 0063](../docs/decisions/0063-tarab-for-heard-songs.md), #652): built; after the merge, the `Tarab` workflow uploads the file to dev (it waits for the bucket). Check its run, then try a by-ear song Tarab holds on the dev site.
2. **#653's live tries:** 3–4 odd real videos on the dev site, about $0.03 a listen with lyrics, $0.07 by ear; watch `song: Gemini busy` in the logs too.
3. **Songs refactors** (the #648 audit, on the issue): all approved, none urgent.
4. **Test-coverage gaps in risky code** ([#656](https://github.com/Adamzvulun/Liron/issues/656)): the progress store is done; the next areas follow.
5. **The flaky chest test on the phone** ([#646](https://github.com/Adamzvulun/Liron/issues/646)): not reproduced in 24 loaded runs; waits for its next failure with a trace.
6. **YouTube descriptions as lyrics** ([#644](https://github.com/Adamzvulun/Liron/issues/644), research done): measure 30+ videos once Adam gives the key.
7. **Niche songs** ([#654](https://github.com/Adamzvulun/Liron/issues/654)): needs Adam's song links.

## Waiting for Adam
- **Download experiment** ([#665](https://github.com/Adamzvulun/Liron/issues/665)): **parked by Adam, 2026-12-10.** Remote Control can't serve a folder to cloud sessions on his Windows app; from the cloud, every yt-dlp mode and a PO token still get 403 (the data-center address is blocked). The route left is a home-network proxy (about $1/GB, $5 top-up) run from a GitHub job; likely, not certain.
- **The backups' restore drill** ([#645](https://github.com/Adamzvulun/Liron/issues/645)): needs his age private key.
- **2.0.0's setup steps** ([ADR 0062](../docs/decisions/0062-backups-and-mail.md), [RUNNING](../docs/process/RUNNING.md#backups)): Resend as Supabase's mail: Adam signs up; then Claude asks for a Resend API key by the secure form, adds the domain, sets both projects' SMTP through the Supabase token, and gives Adam the DNS lines to paste in Vercel → Domains. The backups run: the first, 2026-12-06, dumped 608 KB from Postgres 17, encrypted (#633). A restore drill is owed.
- **A first real friend** (2.0.0, #332): only Adam can invite one.
- **After the release:** Adam deletes the env vars `GEMINI_SONGS_API_KEY` and `SONGS_ANTHROPIC_API_KEY` from the environment, and the `api.vercel.com` network secret if it's still there.

## Blocked
- **13.2's retention ADR** ([#516](https://github.com/Adamzvulun/Liron/issues/516)): it needs production numbers that Claude can't read. The size report is in the monthly check; it's needed only if the database grows.
- **Parked by Adam** ([LATER.md](../docs/process/LATER.md), epic [#308](https://github.com/Adamzvulun/Liron/issues/308)): the third subject (#337), the regulars' voices (#342), the Fellowship's release (#332), the square on his phone (#137), and #563–#571.

## Done
- **Hydrogen first by ear** (#663, Adam left it to Claude): fewer wrong words on niche songs and better timing; Flash on a 429; the lyrics path stays on Flash.
- **#663 measured** (about $1.70): audio-only not adopted; Hydrogen better on niche songs (Adam's call).
- **A busy second listen gives the settle back** (#668): `release_settle`, only when Gemini was busy or timed out.
- **#648 audit** (report on the issue); the paste-length mismatch fixed; #668 filed. **#662:** title context gave no gain, not adopted.
- **Niche songs measured** (#661, #660, about $0.91): Gemini refused 9 of 17 uploads; the rest about 41% wrong; doubts catch one wrong word in five. NFKC fix for presentation-form lyrics.
- **Honest by-ear words** (#659): a warning line, "(unsure)" for screen readers, and doubted words never drilled.
- **Other lyric datasets** (#664): Habibi is inside Tarab; the Egyptian set adds about 2,600 songs without lines; the rest are ruled out (ADR 0063).
- **A refused listen fails clearly** (#653): a 400/403 or blocked Gemini answer counts as an unusable try, not "busy"; key and model faults stay busy; every failure message has an e2e test.
- **Tarab ADR** (#655): ADR 0063, Accepted by Adam 2026-12-09.
- **Paste the lyrics** (#643, 2026-12-09): a heard song takes a player's pasted lyrics for everyone; 3 pastes in 2 days; never sent to LRCLIB.
- **Songs heard by ear measured** (#642): about 12–17% of words wrong; the second listen barely helps, so the paste box is the fix.
- **Gap hunt: the halls' fallback texts** (#647): the dead texts are gone.
- v1.16.0 released (2026-12-09, #641): the songs; tag and GitHub Release by CI. Its migrations reached `waymark-prod` after DB migrate got a CLI retry (#649, #650).
- **The songs eval passes** (#525, 2026-12-09, HANDOFF 228): 3.8 Flash listens; 96% of lines within 1 s on 8 songs.
- **Songs: Claude's workspace, split lines, the 8-song set** (#525, 2026-12-09, HANDOFF 227); **retro 6's #23 and #24** (scribe deleted).
- **The songs eval, first run** (#525, 2026-12-09, HANDOFF 226): failed; causes found; the eval now takes the app's path and aligns lines in order; Claude errors are logged.
- **2.0.0's backups and reset emails** (ADR 0062, #568, #567, 2026-12-06, HANDOFF 224): built; each waits on one setup step of Adam's (Waiting for Adam).
- **Stale facts in the code** (#628) and **the Signal Tower's key and padlock** (#629), 2026-12-06, HANDOFF 223.
- **The league's rewards by bracket** (#571, 2026-12-05, Adam: "first 3, next five, next 5"; HANDOFF 222): 30, 20 and 10 gold, the week after.
- **2.2, the weekly league** (#571, 2026-12-05, `/away`, HANDOFF 222): built on `dev` ahead of the first friend, shown only to a player with one.
- **Retro 5** (2026-12-05, `/away`): 4 proposals; small #20 and #22 applied; #19 and #21 applied with Adam's "ok to all".
- **v1.15.0 released** (#612, #613, 2026-12-05): Hear it, renumbered from v1.9.0; DB migrate green; #506 and #496 closed.
- **Retro 4's #14, #16 and #17 applied; 11 finished issues closed** (2026-12-05, Adam: "you decide everything").
- **The factory kit** (Adamzvulun/setup #1, 2026-11-30): this setup as a reusable kit and plugin, merged into `main` there.
- **Landing page wording and the waymarrk.com docs** (#604, 2026-11-29, HANDOFF 217).
- **Landing page round 3, the trail** (2026-11-29, `/away`, HANDOFF 214): Adam's chosen design built into `welcome/`; round 2's scene retired.
- **Landing page round 2** (2026-11-29, HANDOFF 213): the street scene, places, a real FAQ and draft 2's words (#591–#594).
- **`/away` run 2026-11-29** (HANDOFF 211): Phase 16 built (#585, #586, #587), #579 (#588), 15.7 (#589), and retro 3 with proposals #9–#13 applied.
- **Landing page research** (2026-11-29, `/away`, HANDOFF 210): the research doc, epic #573 with #574–#578 and #580, and the side find #579.
- **Adam's answers** (2026-11-29): provisional decisions confirmed; retro 2's #5 and #6 applied; the open issues closed except the songs' (HANDOFF 209). Later that day every unfinished item got an issue again, and #308 became the parked epic.
- **15.5, *Keep this line*** (#560, 2026-11-28, `/away`).
- **Retro 2** (#559, 2026-11-28, `/away`): proposals #4, #7 and #8 applied; #5 and #6 applied 2026-11-29 with Adam's OK.
- **15.4, the singer's corner** (#558, 2026-11-28, `/away`).
- **15.3b, `api/song.ts`** (#557, 2026-11-28, `/away`). #525 stays open for the eval (Adam's keys).
- **15.3a, the songs' database** (#556, 2026-11-28, `/away`).
- **The memory write guards work** (#555, 2026-11-28, HANDOFF 208): moved from agent frontmatter, which cloud sessions skip, to a `settings.json` hook keyed on `agent_type`. Seen blocking live.
- **Read-only agents can write their memory** (2026-11-28, HANDOFF 208): Write/Edit added to scout, reviewer, cleanup, researcher.
- **Self-improvement loops** (#550, 2026-11-28): the task log, agent memory with write guards, the retro agent, /retro, /improve, /scoreboard, the guardrails. Retro 1 ran; proposals 1–3 applied.
- **graphify, ponytail and auto-compact in every session** (#549, 2026-11-28): the session-start hook, the code graph, the agents query it (HANDOFF 206).
- (Newest first. Trim to the last ~10.)
- **v1.7.0 and v1.8.0 released** (#485, #547, 2026-11-28). v1.8.0 carries Phases 10 and 12–14. Built issues closed.
- **/away run** (2026-11-26 to 2026-11-27): PRs #533–#544 into `dev` (HANDOFF 203).
- **Agent factory** (PR #531, 2026-11-26): agents, roster, backlog, commands, the orchestrator section. Test run: the two tale fixes (#495) with a regression test; reviewer PASS.
