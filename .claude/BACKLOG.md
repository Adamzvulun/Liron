# Backlog

The orchestrator's short work list. **PLAN.md and the GitHub issues stay the source of truth** for the phases; this file points to them. "status" summarizes this file; "next" takes the top item of Next.

## In progress
- Nothing.

## Next
Adam, 2026-12-10: a plan ends in epics and issues, topped up as [WORKFLOW](../docs/process/WORKFLOW.md#from-a-plan-to-a-queue) says. Take them in this order:
1. **Before the next release:** Adam's 2-minute check of Tarab on the dev site (the dev site is behind Vercel's protection, so Claude can't call it): paste the song Claude gives him; good: the Tarab credit under the lyrics.
2. **Speed and dependencies** (epic #719): a Lighthouse baseline (#708, feeds #137; running it needs Adam's OK, since the permission check refused it; the dev site is protected, so the live landing page plus a local build of the square); from 2026-12-21, the dev tools' advisory fixes (#727).
3. **Ponytail audits** (epic #720): done (#705 clean; #706 fixed a Listen choice said with the word's own sound). For Adam: #729, #730, #731. (Whether ذ is said as d and ث as t: no, the deck's own romanization never starts them with d or t, so `saidAs` is right.)
4. **Landing extras** (epic #597): a sound on tap is built (#701, look provisional); hero parallax (#699) waits on Adam feeling the street is flat; a FAQ page (#722) is his call.
- Waiting on their next failure or Adam: the flaky chest test (#646); YouTube descriptions (#644, needs the key); niche songs (#654, needs his links).

## Waiting for Adam
- **Landing extras:** confirm #701's look; the square strip (#700: 13.0 KB of painter against 2.1 KB of page script, not built); parallax (#699, if the street feels flat); a FAQ page (#722). **Lighthouse (#708):** his OK to run it. **Product calls:** #729, #730, #731, #738, #739.
- **Download experiment** ([#665](https://github.com/Adamzvulun/Liron/issues/665)): **parked by Adam, 2026-12-10.** Remote Control can't serve a folder to cloud sessions on his Windows app; from the cloud, every yt-dlp mode and a PO token still get 403 (the data-center address is blocked). The route left is a home-network proxy (about $1/GB, $5 top-up) run from a GitHub job; likely, not certain.
- **The backups' restore drill** ([#645](https://github.com/Adamzvulun/Liron/issues/645)): needs his age private key.
- **2.0.0's setup steps** ([ADR 0062](../docs/decisions/0062-backups-and-mail.md), [RUNNING](../docs/process/RUNNING.md#backups)): Resend as Supabase's mail: Adam signs up; then Claude asks for a Resend API key by the secure form, adds the domain, sets both projects' SMTP through the Supabase token, and gives Adam the DNS lines to paste in Vercel → Domains. The backups run: the first, 2026-12-06, dumped 608 KB from Postgres 17, encrypted (#633). A restore drill is owed.
- **A first real friend** (2.0.0, #332): only Adam can invite one.
- **After the release:** Adam deletes the env vars `GEMINI_SONGS_API_KEY` and `SONGS_ANTHROPIC_API_KEY` from the environment, and the `api.vercel.com` network secret if it's still there.

## Decisions while Adam was away (2026-12-10)
- **Where to log these:** here and in each PR, not in HANDOFF, since Adam said not to touch HANDOFF until a session move. Undo: copy this list to HANDOFF.
- **ذ said as d, ث as t?** Answered from data, not asked: on dev, the deck romanizes ث words with s or ŧ and ذ words with z or đ, never t or d. No change.
- **#701, Morse or Arabic?** Morse W ("for Waymark"): the Arabic recordings are the licensed private deck (ADR 0023), not for a public page. Look **provisional**: a small outlined button under the Morse medallion. Undo: revert its PR.
- **#700 peek strip:** measured, not built, **provisional**: no landing budget is written down, and it repeats the picture the viewer already shows. Undo: build it as #700 says.
- **#699 parallax:** skipped.
- **Two more audits added to epic #720** (#735 api paths, #736 account and sign-in): its goal is every area, and these guard money and players' data. #735 fixed timeouts and body caps. #736 found no bug; two product questions were filed (#738 what Download my data holds, #739 the invite's "email taken" answer).
- **Two more audits** (#741 private content, #742 achievements and milestones), for #720's goal. #742: a stored offer date that isn't a real date no longer breaks the milestone nudge for good; the rest is clean, and the offer stays "once, remembered on this device" per the spec.
- **#741:** the deck's rules are sound and tested; the upload now saves audio before the rows that make a new version live. Not changed: a re-recorded file under the same name isn't replaced (the script's design: files never change), and audio a pack no longer uses stays in the bucket (deleting stored data is Adam's call).
- **Not changed, by recorded decisions:** a model call that fails still spends the player's check or reply (ADR 0014, ADR 0036: "amend if outages ever eat a day's checks"). A `claim_invite` that times out leaves the link used: releasing it in the catch could free a link someone else just used. The epic adds it only "if the street still feels flat", which is Adam's judgment.

## Blocked
- **13.2's retention ADR** ([#516](https://github.com/Adamzvulun/Liron/issues/516)): it needs production numbers that Claude can't read. The size report is in the monthly check; it's needed only if the database grows.
- **Parked by Adam** ([LATER.md](../docs/process/LATER.md), epic [#308](https://github.com/Adamzvulun/Liron/issues/308)): the third subject (#337), the regulars' voices (#342), the Fellowship's release (#332), the square on his phone (#137), and #563–#571.

## Done
- **Audits, batch 4** (2026-12-10): fellowship (#702: five unanswered asks no longer lock a player out), home (#703: a room that failed to load can't be saved over the real one), economy (#704: a missed day takes one shield; a paid contract is never re-picked). Three product questions filed for Adam.
- **Batch 3** (2026-12-10): #692 and #693 (axe now checks every Caravanserai view with its content; the old checks of four of them saw only the no-deck message), #707 (`npm audit` on what ships, in CI; it found 10 dev-tool advisories, #727).
- **Batch 2** (2026-12-10): #694 (the Tarab credit's e2e), #714 (STATUS and FEATURE-MAP fixed: v1.16.0 live, the songs work on dev, a Tarab row). Checked and closed as not real work: #698 (no songs live, so no shortcut's trigger can have fired), #681 (the in-memory test store) and 11 more test issues already covered end to end; epic #656 closed.
- **Retro 7's #27 and #29 applied** (Adam's OK, 2026-12-10): one checklist for paid or time-limited `api/` work; `tester` deleted, its check list in CI.md (Locally). New rules: *A correction becomes a rule*, *Real work only*.
- **The queue checked for busywork** (Adam, 2026-12-10: "actual, real work"): 11 issues closed as not needed (#674, #676, #680, #684, #685, #709, #710–#713, #716); #707 reopened narrowed, after the reviewer caught a wrong reason, each with its reason.
- **Small issues, batch 1** (2026-12-10): #695 (Tarab upload checked after a release), #696 (how a song is made, in RUNNING), #697 (review cards read in pages; Spell counts every word), #691 (WCAG 2.2 AA in axe; the road button's target size). Retro 7 ran: #28 and #30 applied.
- **Work split into 41 small issues** (#674–#714, Adam 2026-12-10); the Karaoke effect split merged (#715).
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
