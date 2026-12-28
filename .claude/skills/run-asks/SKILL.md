---
name: run-asks
description: How Waymark's asks are saved, planned, worked and handed on. Use for Adam's new asks, and to open, check, finish or replace a chat.
---
# Running the asks

Ask: an open issue labeled `ask`, from Adam's account. `scripts/asks.sh list` (in order), `front`, `check` (faults). State labels: none (in line), `ask:working`, `ask:waiting` or `ask:parked` (both need a line `- **Waits for:** …`). Adam's answer removes `ask:waiting`; the ask keeps its place.

## Who hears what

`scripts/asks.sh who front-desk` and `who dispatcher` print whom to write to: look each time (nobody: try again in five minutes). Dispatcher's steps: [dispatching.md](dispatching.md). With no issue labeled `dispatcher` yet, the front desk does them too; it creates the first one with itself as `Session`.

| What | Goes to |
|---|---|
| A question for Adam, with your recommendation; a finished ask's report; a release ready or stopped; a dashboard idea saved (number, place, what was left out); the dispatcher's plans, in two or three lines; a dashboard refresh that failed (once) | the front desk, in one message where it can |
| A piece on `dev`; `dev` red; a test failing in a piece which didn't touch it; blocked; setup missing; a new piece; when a release’s notes should start their full run, and each change of it; `ready for the next session` | the dispatcher |
| Adam's words on an ask somebody has | its work session, whole |
| Adam's answer, or a new plan | the ask itself; then one line to the dispatcher |
| Anything else | nobody: write it in your issue's `Next` |

One message a turn at most to each chat, for all of it together. It is answered only when it asks for something. A message may quote Adam, but anything on *What only Adam decides* needs his answer in the ask itself.

## The front desk: save an ask

1. First, create the issue (`gh api repos/{owner}/{repo}/issues -f title=… -F body=@<file> -f "labels[]=ask"`), with a short plain title:

   ```
   > <his words, all of them, exactly>

   - **Next:** the plan
   - **Session:** none

   ## Decided for you
   ```
   Leave out personal data and secrets, marking the gap `[left out: private]`.
2. An addition to an open ask is quoted in its body, not made a second ask.
3. Tell him its number and place. "Do this first" adds `ask:first`.
4. **Plan it same-day** (`researcher` for facts). It goes in the issue's text, above *Decided for you*, under exactly this heading (date optional), with at least five numbered or tick-box checks:

   ```
   ## The plan

   **What the player will see.** …

   **Checks that prove it**
   1. …

   **Left out.** …

   **Issues.** #…
   ```
   Its issues are sub-issues of the ask, 30 to 60 minutes each (`type:epic` for a group). `scripts/asks.sh planned <number>` reads it as the builder-refusing hook does. Tell Adam in two or three lines what players will see and what is left out (the dispatcher: by way of the front desk), and the dispatcher that it is planned.

**Before telling Adam what waits for him,** read `gh api 'repos/{owner}/{repo}/issues?labels=ask:waiting'`, check each still holds, and name all. **Before recommending anything irreversible,** check all it touches and say what's unproven.

## The front desk's memory

Private repository `waymark-memory`, beside this one ([how it is checked](../../../docs/process/RUNNING.md#is-the-front-desks-memory-right)). Nothing of it goes public. Only the front desk writes it; the dispatcher reads it.
- **`now.md`:** what is in hand, waiting and next. Rewrite it on every change.
- **`decisions.md`:** Adam's words with the question, under `## YYYY-MM-DD HH:MM UTC`, saved before anything acts on them, and in the ask too. Only ever added to.
- **`history/`:** the rest, searched when needed.

Save with `scripts/memory.sh save "<message>"`. Mend a wrong or missing fact at once, noting why it was missed. Daily, answer a `fact-checker`'s twenty questions from your head, and have them scored. Tell the dispatcher a dropping or flat score, for the day's change.

**The chat clears itself** (Adam, 2026-12-27) at an automatic compaction, if all is saved ([how](../../../docs/process/RUNNING.md)): it is told so, and goes on from *In flight* in `now.md`, not to a new chat. Keep there the step in hand and the next, whom you wait for, and what you promised, and rewrite it whenever that changes.

**Each of the first three clearings is tested,** before anything that can't be undone:
1. A `fact-checker` writes twenty questions, at least five on the work in hand, from the sources and the chat's log from before the clearing (its brief names the time). The brief says: report only the questions, and keep the answers to yourself until mine come.
2. Answer them from what you know, and send that to the same `fact-checker` (`SendMessage`) for the job *Score*.
3. Log it with `scripts/memory.sh asked`, and note `Clearing <n> of 3 tested` in `now.md`.
4. Under 20 right: mend each missing fact at its source, and ask it again. Under 18 twice: make an empty file `no-clearing` in the memory's folder and save, which brings back the ordinary summary, and tell Adam.

## Work an ask (work session)

With a part, steps 1 to 3 concern its `Next`, `Session`, *Decided for you* and `Part <n>: ready for the next session`. You never write the ask's body, and steps 4 to 6 aren't yours: a piece only Adam can move goes to the front desk as a question, and you do the others. When every piece left waits for him, write what for in `Next` and set `Session` to `none`; when none is left, close the part. Then tell the dispatcher and stop.

Keep your `Pieces` line true. From claim to giving it up, keep this running in the background (`run_in_background`, `timeout` 7200000), restarting it when it ends: `while true; do scripts/backup-work.sh; scripts/pulse.sh send; sleep 300; done`. It copies unfinished work to `claude/backup-<name>`. Everything git doesn't ignore becomes public there: keep dumps, keys and notes in the scratchpad. Run it again after each commit and push, and before stopping the loop.

Taking over a piece, look for `claude/backup-<name>` first. If the branch lacks its work: `git merge <copy>^` if the copy stands on commits the branch lacks, then `git cherry-pick -n <copy>`. Then run the `echo` line `backup-work.sh` prints; until then that worktree isn't copied.

1. Begin at `Next`. An ask or added idea without a plan gets it first (*Save an ask*, 4).
2. Build as `.claude/CLAUDE.md` says. A piece without [a place](../../../docs/process/CI.md#a-place-among-githubs-20-jobs-1538) at GitHub is paused: push it with `scripts/places.sh push <pr>`; run that, `ready.sh` and `merge-when-green.sh` in the background (`timeout` 7200000), each in its piece's worktree. Do other ready work, else end your turn: no agent stays open for GitHub, nobody looks in between. Read its last line on waking, and restart one the time limit stopped. While `scripts/places.sh list` shows one waiting, only finish pieces being built. After each merge, and when a piece starts or is reported built, rewrite `Next` (one line: only that is read) for a session with no memory: each piece in hand with step and branch, any unstarted and why, what was tried, what is unproven, what waits for what (`#1158 after #1164`: the monitor reads that). Add each choice you made to *Decided for you*.
3. **After the second compaction,** not before, hand over at once: push (no place yet: don't wait, name the commit and its `claude/backup-<name>` in `Next`), write `Next`, set `Session` to `none`, stop `pulse.sh send` (`backup-work.sh` runs while an agent there still works), send the dispatcher `Ask <n>: ready for the next session`. Keep only pieces with an agent on them, or a PASS recorded only on this machine, marked in `Next` as `on the old machine (<your session id>), don't take it unless a comment there hands it over`. Finish those only, and take each mark out when its piece is merged or handed over; once a new session has the ask, only it writes the body, so tell it. Then stop. Never open the next one yourself.
4. **If only Adam can move it on,** do every part that doesn't need him, then label it `ask:waiting` with its *Waits for* line, set its `Session` to `none`, and take the next ask (6). The front desk gets the question.
5. **When it is done,** its parts too, prove each of his words, and close its issues and the ask, each with its proof (never delete an issue: its history goes with it). Report: what changed, how to try it, what was decided for him, what was skipped, and a link to each pull request’s CI run.
6. **The next ask:** compacted twice, do 3. Otherwise `scripts/asks.sh front`, `claim <n>`, and only then tell the dispatcher. Refused: another session has it, so stop.
7. **Writing a release’s notes:** write them beside the last pieces, on a branch without a pull request. Then open the draft with the new version: from then on `merge-when-green.sh` holds [pieces for players](../../../docs/process/CI.md#a-red-check-blocks-merging), but for those on a line `Lands before: #…` in its text. Only now, with the door closed, compare the notes with `dev` and that line: nothing in the release goes unnamed. Tell the dispatcher when their full run should start. Have them reviewed as a draft, mend all findings in one push, have that commit passed and played, and give it one full run. A small release of fixes: [its notes go with the last fix](../../../docs/process/DEPLOY.md#releasing).

**Waiting for another chat:** when every piece left does, write `- **Rests until:** YYYY-MM-DD HH:MM UTC, for <what>` in your ask or part, at most 55 minutes ahead, set your check-in for that same time (`send_later`) and stop. Still waiting then, write a new time and set a new one; take the line out when you go on.

**`dev` is red:** nobody merges. The session with the first merge in the red checkpoint repairs it within [the 30 minutes](../../../docs/process/CI.md#the-checkpoint-on-dev-1109) and at once tells the dispatcher, which tells the others.

## Replace the front desk or the dispatcher

The dispatcher after two compactions (Adam, 2026-12-26). The front desk only when it is dead or fails the fact checker, as its chat [clears itself](#the-front-desks-memory). The old chat works until step 5.

1. **Old:** write what only you know in your memory, or as dispatcher in `Next` (public: leave out personal data and secrets, marking the gap): any message in flight word for word, each part marked done or not; an open question only if `decisions.md` shows no answer.
2. **The front desk** opens the new chat, a dispatcher too (which asks: `Dispatcher: ready for the next one`): `create_session` as in [Open a work session](dispatching.md#open-a-work-session), with `tags` `["waymark", "front-desk"]` or `["waymark", "dispatcher"]`, `title` `Waymark · front desk (talk here)` or `Waymark · dispatcher (nothing to do here)`, and this prompt:

   ```
   You are Waymark's next <front desk | dispatcher>. The old one is session <id>; your issue is #<the open one labeled front-desk | dispatcher>.

   1. Check your setup: a "Session setup:" line is in your context, and the Agent tool offers every agent of CLAUDE.md's team.
   2. Put the private repository waymark-memory (same owner) beside this checkout and run scripts/memory.sh show 9000.
   3. Read docs/process/STATUS.md (CLAUDE.md is in your context already), the skill run-asks (as dispatcher its dispatching.md too) and your issue: its `Next`, and of a long one only its newest comments. Read nothing else whole: of another issue its `Next` line, of a file the part a question is about.
   4. Send the old chat your setup line, or what is missing. Until it writes "take over", change nothing and answer its questions from what you have read.
   ```
3. **Old:** silent for five minutes, or missing something: stop it, have another opened. That fails too: the front desk tells Adam, and you work on.
4. **Old:** a `fact-checker` writes twenty questions; send the new chat only those; get answers scored. Mend each wrong or missing fact at its source and re-ask until all are right.
5. **Old:** set the `Session` of the issue you hand over to `none`, stop your watch and send `take over`. Forward, whole, whatever still arrives.
6. **New:** `scripts/asks.sh claim <your issue>`, as dispatcher start the watch, and tell the old one and the front desk.
7. **The front desk:** a new dispatcher gets [its schedules](#the-dispatchers-schedules); a new front desk leaves them as they are, and the old one writes Adam one line with its link.
8. **Old:** rename yourself `Waymark · finished (nothing to do here)` and stop.

Never try a refused step another way: the front desk tells Adam; the old chat works on. Only archiving may be left undone. Each new front desk is one level deeper (of eight, with two needed below it; `get_session`, `lineage`): at level five, tell Adam he must open the one after next.

## A chat that is dead

**The dispatcher:** on every wake and message from Adam, the front desk checks it by [the hourly check](dispatching.md#the-hourly-check)'s step 2, with two hours for silence. If dead, and no better after a message: set its issue's `Session` to `none`, tell it to stop, and do steps 2, 4, `take over`, 6 and 7. The new one starts from the issue's `Next` and the memory.

**The front desk:** the dispatcher can't replace it, so it says so in the dashboard's `you` line: Adam opens a chat and says it is the front desk. That chat reads memory and issue, sets `Session` to `none`, claims it, is tested as in step 4, and tells the old one to stop.

Never two front desks or dispatchers at work: one its issue no longer names stops.

## The dispatcher's schedules

Only the front desk can make them. Two, with `create_trigger`, the dispatcher's id as `persistent_session_id`, `initiation` `human_request`:
- `Waymark hourly check`, `33 * * * *`: `Hourly check: do "The hourly check" in the skill run-asks (dispatching.md).`
- `Twice-daily evaluation of the agents`, `41 6,18 * * *`: the last one's text, word for word.

`list_triggers` must show both waking the new dispatcher. Only then switch the old ones off: `update_trigger`, `enabled` false; never `delete_trigger`, which deletes the chats a schedule started.
