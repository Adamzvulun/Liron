---
name: run-asks
description: How Waymark's asks are saved, planned, worked and handed on. Use for Adam's new asks, and to open, check, finish or replace a chat.
---
# Running the asks

Ask: an open issue labeled `ask`, from Adam's account. `scripts/asks.sh list` (in order), `front`, `check` (faults). State labels: none (in line), `ask:working`, `ask:waiting` or `ask:parked` (both need a line `- **Waits for:** …`). Adam's answer removes `ask:waiting`; the ask keeps its place.

**The front desk** also reads [front-desk.md](front-desk.md) (*Save an ask*, *The front desk's memory*, *Replace the front desk or the dispatcher*, *A chat that is dead*, *The dispatcher's schedules*); **the dispatcher,** [dispatching.md](dispatching.md), *Save an ask* and those last three. A work session needs only this page, and *Save an ask* to plan one.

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

## Work an ask (work session)

With a part, steps 1 to 3 concern its `Next`, `Session`, *Decided for you* and `Part <n>: ready for the next session`. You never write the ask's body, and steps 4 to 6 aren't yours: a piece only Adam can move goes to the front desk as a question, and you do the others. When every piece left waits for him, write what for in `Next` and set `Session` to `none`; when none is left, close the part. Then tell the dispatcher and stop.

Keep your `Pieces` line true. From claim to giving it up, keep this running in the background (`run_in_background`, `timeout` 7200000), restarting it when it ends: `while true; do scripts/backup-work.sh; scripts/pulse.sh send; sleep 300; done`. It copies unfinished work to `claude/backup-<name>`. Everything git doesn't ignore becomes public there: keep dumps, keys and notes in the scratchpad. Run it again after each commit and push, and before stopping the loop.

Taking over a piece, look for `claude/backup-<name>` first. If the branch lacks its work: `git merge <copy>^` if the copy stands on commits the branch lacks, then `git cherry-pick -n <copy>`. Then run the `echo` line `backup-work.sh` prints; until then that worktree isn't copied.

1. Begin at `Next`. An ask or added idea without a plan gets it first ([Save an ask](front-desk.md#save-an-ask), 4).
2. Build as `.claude/CLAUDE.md` says. An idea of your own for the workflow waits for [the weekly batch](dispatching.md); what Adam corrects doesn't. A piece without [a place](../../../docs/process/CI.md#a-place-among-githubs-20-jobs-1538) at GitHub is paused: push it with `scripts/places.sh push <pr>`; run that, `ready.sh` and `merge-when-green.sh` in the background (`timeout` 7200000), each in its piece's worktree. Do other ready work, else end your turn: no agent stays open for GitHub, nobody looks in between. Read its last line on waking, and restart one the time limit stopped. While `scripts/places.sh list` shows one waiting, only finish pieces being built. After each merge, and when a piece starts or is reported built, rewrite `Next` (one line: only that is read) for a session with no memory: each piece in hand with step and branch, any unstarted and why, what was tried, what is unproven, what waits for what (`#1158 after #1164`: the monitor reads that). Add each choice you made to *Decided for you*.
3. **After the second compaction,** not before, hand over at once: push (no place yet: don't wait, name the commit and its `claude/backup-<name>` in `Next`), write `Next`, set `Session` to `none`, stop `pulse.sh send` (`backup-work.sh` runs while an agent there still works), send the dispatcher `Ask <n>: ready for the next session`. Keep only pieces with an agent on them, or a PASS recorded only on this machine, marked in `Next` as `on the old machine (<your session id>), don't take it unless a comment there hands it over`. Finish those only, and take each mark out when its piece is merged or handed over; once a new session has the ask, only it writes the body, so tell it. Then stop. Never open the next one yourself.
4. **If only Adam can move it on,** do every part that doesn't need him, then label it `ask:waiting` with its *Waits for* line, set its `Session` to `none`, and take the next ask (6). The front desk gets the question.
5. **When it is done,** its parts too, prove each of his words, and close its issues and the ask, each with its proof (never delete an issue: its history goes with it). Report: what changed, how to try it, what was decided for him, what was skipped, and a link to each pull request’s CI run.
6. **The next ask:** compacted twice, do 3. Otherwise `scripts/asks.sh front`, `claim <n>`, and only then tell the dispatcher. Refused: another session has it, so stop.
7. **Writing a release’s notes:** write them beside the last pieces, on a branch without a pull request. Then open the draft with the new version: from then on `merge-when-green.sh` holds [pieces for players](../../../docs/process/CI.md#a-red-check-blocks-merging), but for those on a line `Lands before: #…` in its text. Only now, with the door closed, compare the notes with `dev` and that line: nothing in the release goes unnamed. Tell the dispatcher when their full run should start. Have them reviewed as a draft, mend all findings in one push, have that commit passed and played, and give it one full run. A small release of fixes: [its notes go with the last fix](../../../docs/process/DEPLOY.md#releasing).

**Waiting for another chat:** when every piece left does, write `- **Rests until:** YYYY-MM-DD HH:MM UTC, for <what>` in your ask or part, at most two hours ahead, set your check-in for that same time (`send_later`) and stop. Still waiting then, write a new time and set a new one; take the line out when you go on.

**`dev` is red:** nobody merges. The session with the first merge in the red checkpoint repairs it within [the 30 minutes](../../../docs/process/CI.md#the-checkpoint-on-dev-1109) and at once tells the dispatcher, which tells the others.
