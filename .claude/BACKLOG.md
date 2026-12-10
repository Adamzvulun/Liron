# Backlog

The orchestrator's short work list. **PLAN.md and the GitHub issues stay the source of truth** for the phases; this file points to them. "status" summarizes this file; "next" takes the top item of Next.

## In progress
- Nothing.

## Next
Adam, 2026-12-10: a plan ends in epics and issues, topped up as [WORKFLOW](../docs/process/WORKFLOW.md#from-a-plan-to-a-queue) says. Take them in this order:
1. **Before the next release:** Adam's 2-minute check of Tarab on the dev site (the dev site is behind Vercel's protection, so Claude can't call it): paste the song Claude gives him; good: the Tarab credit under the lyrics.
2. **Clear the parked and loose work** (epic #760), Adam's go 2026-12-10 ("Ok to all"). #646 the flaky chest test: not reproduced in 70 runs (40 under 8 workers, 30 more at 12× CPU throttling), so it waits on its next failure with a trace; no fix without a failing test. #653 and #756 together: every error code the song function can send has its row in the spec's table and an e2e case; the paste limit's message now says 3 in 2 days, not "tomorrow". The corner's own lines (held paste, review cards) stay covered by their requirements, not this table. #644 was already answered by yesterday's note (now with a dated update); closed by this PR, and the YouTube key added to Waiting for Adam. #758: `scripts/backup-restore-check.sh` restores a backup into a throwaway Postgres in Docker and checks every table's rows; proven on a test backup, so #645 is one command for Adam. #759: Gemini's free TTS kept our Palestinian wording in 3 of 5 clips (Whisper's check), with no Palestinian voice listed; the clips and three questions wait on Adam ([note](../docs/research/gemini-tts-voices-2026-12.md)). Epic #760's ready work is done.
3. **The regulars speak aloud** (epic #342, [ADR 0064](../docs/decisions/0064-the-regulars-speak-aloud.md)): #765–#768 built on `dev` (Hear it at the inn). Left: Adam's look on the dev site (how often the button shows, and the voice), then #769 our own four phrases voiced once (his ear check before the files are committed).
4. **Speed and dependencies** (epic #719): the Lighthouse baseline is recorded (#708: mobile 86, desktop 95); signed-out visitors now go to the landing page before the app loads (#748; Lighthouse is run again on the live site after the next release); from 2026-12-21, the dev tools' advisory fixes (#727).

## Waiting for Adam
- **Retro 9's proposals that need his OK** ([PROPOSALS](improve/PROPOSALS.md)): #36 the reviewer's base sha from a command, and the checkout holds still until the verdict; #37 reviews run on sonnet, docs included; #40 delete `scout` (0 calls in 93 rows). Type `/improve <n>` for each he wants. #38 and #39 were small and are applied.
- **The regulars' voices on the dev site** (#342): sit with a regular, press Hear it on a later line: how the voice sounds, and how often the button shows (the name guard hides on purpose). Then #769.
- **The bare domain** (#708): the address without `www` redirects first, 0.9 s of a phone's load; changing it is in Vercel → Domains. **The release PR** `dev` → `main`: everything on `dev` since v1.16.0.
- **The backups' restore drill** ([#645](https://github.com/Adamzvulun/Liron/issues/645)): needs his age private key: one command, `scripts/backup-restore-check.sh`, with Docker and age (RUNNING, Backups).
- **Live tries of odd song videos** (#757): his OK on about $0.12.
- **Niche songs** (#654): his song links.
- **The YouTube key** ([lyrics-sources](../docs/research/lyrics-sources-2026-12-09.md), question 1): a free Google API key, so a video's description can be a lyrics hint. It sends the looked-up video ids to YouTube.
- **2.0.0's setup steps** ([ADR 0062](../docs/decisions/0062-backups-and-mail.md), [RUNNING](../docs/process/RUNNING.md#backups)): Resend as Supabase's mail: Adam signs up; then Claude asks for a Resend API key by the secure form, adds the domain, sets both projects' SMTP through the Supabase token, and gives Adam the DNS lines to paste in Vercel → Domains. The backups run: the first, 2026-12-06, dumped 608 KB from Postgres 17, encrypted (#633). A restore drill is owed.
- **A first real friend** (2.0.0, #332): only Adam can invite one.
- **After the release:** Adam deletes the env vars `GEMINI_SONGS_API_KEY` and `SONGS_ANTHROPIC_API_KEY` from the environment, and the `api.vercel.com` network secret if it's still there.

## Decisions while Adam was away (2026-12-10)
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

## Blocked
- **Parked by Adam** ([LATER.md](../docs/process/LATER.md), epic [#308](https://github.com/Adamzvulun/Liron/issues/308)): the third subject (#337), the Fellowship's release (#332), the square on his phone (#137), and #563–#567, #569, #570.

## Done
- **/away audits, 2026-12-10:** #706 (Listen distractors), #735 (api time limits), #736 (account, clean), #741 (deck upload order), #742 (milestone date); #701 sound on tap; #700 measured. Retro 8 with #32, #34 applied.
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
- Older entries: see git history of this file.
