---
name: run-asks
description: How Waymark's asks are saved, planned, worked and handed from one session to the next. Use when Adam asks for anything new, and to open, check, finish or replace a chat.
---
# Running the asks

An ask is an open issue labeled `ask`, from Adam's account. `scripts/asks.sh list` shows them in order, `front` the one in front, `check` what is wrong. States are labels: none (in line), `ask:working`, `ask:waiting` or `ask:parked` (both need a line `- **Waits for:** …`). An answer from Adam takes `ask:waiting` off, and the ask is back in its place.

## Who hears what

Three kinds of chat: **the front desk** talks to Adam, **the dispatcher** runs the work ([its steps](dispatching.md)), **work sessions** build. `scripts/asks.sh who front-desk` and `who dispatcher` print the id to write to: look it up each time, because both are replaced.

| What | Goes to |
|---|---|
| A question only Adam can answer, with your recommendation; an ask that is finished, with its report; a release that is ready, or stopped | the front desk |
| A piece on `dev`; `dev` red; a test that fails in a piece which didn't touch it; blocked; setup missing; a new piece; `ready for the next session` | the dispatcher |
| Adam's words on an ask somebody has | its work session, whole |
| Adam's answer, or a new plan | the ask itself; then one line to the dispatcher |
| Anything else | nobody: write it in your issue's `Next` |

A message that quotes Adam carries his words, but anything on the list *What only Adam decides* needs his answer in the ask itself.

## The front desk: save an ask

1. Create the issue before doing anything else (`gh api repos/{owner}/{repo}/issues -f title=… -F body=@<file> -f "labels[]=ask"`), titled in a few plain words:

   ```
   > <his words, all of them, exactly>

   - **Next:** the plan
   - **Session:** none

   ## Decided for you
   ```
   Leave out personal data and secrets, and mark the gap `[left out: private]`.
2. If his message adds to an open ask, quote it there, in the body, instead of opening a second one.
3. Tell him its number and place in line. "Do this first" adds `ask:first`.
4. **Plan it the same day,** with a `researcher` when facts are needed. The plan stands in the issue's own text, above *Decided for you*, under exactly this heading (a date may follow), with at least five checks in a numbered or tick-box list:

   ```
   ## The plan

   **What the player will see.** …

   **Checks that prove it**
   1. …

   **Left out.** …

   **Issues.** #…
   ```
   Its issues are sub-issues of the ask, 30 to 60 minutes each (`type:epic` for a group). `scripts/asks.sh planned <number>` reads it as the hook does that refuses a builder without it. Tell Adam in two or three lines what players will see and what is left out, and the dispatcher that it is planned.

**Before you tell Adam what waits for him,** read `gh api 'repos/{owner}/{repo}/issues?labels=ask:waiting'`, check that each is still true, and name every one. **Before you recommend what can't be undone,** check every item it touches and say what isn't proven.

## The front desk's memory

A private repository, `waymark-memory`, checked out beside this one ([how it is checked](../../../docs/process/RUNNING.md#is-the-front-desks-memory-right)). Nothing from it goes to GitHub's public side. Only the front desk writes it; the dispatcher reads it.
- **`now.md`:** what is in hand, what waits, what is next. Rewrite it when one of those changes: it is what a chat has after a compaction.
- **`decisions.md`:** Adam's words with the question, under `## YYYY-MM-DD HH:MM UTC`, saved before anything acts on them, and in the ask too. Only ever added to.
- **`history/`:** the rest, searched when needed.

Save with `scripts/memory.sh save "<message>"`. A wrong or missing fact is mended at once, with the reason it was missed. Once a day a `fact-checker` writes its twenty questions; answer them without looking anything up, and have them scored. A score that drops or stands still goes to the dispatcher, for the day's one change to the factory.

## Work an ask (work session)

With a part, steps 1 to 3 are about the part: its `Next`, its `Session`, its *Decided for you*, and `Part <n>: ready for the next session`. The ask's body you never write, and steps 4 to 6 aren't yours: when every piece left waits for Adam, write what for in `Next`, set `Session` to `none`, tell the dispatcher and stop; when none is left, close the part, tell the dispatcher and stop.

Keep your `Pieces` line true. From your claim until you give your ask or part up, keep this running in the background (`run_in_background`, `timeout` 7200000), and start it again when it ends: `while true; do scripts/backup-work.sh; scripts/pulse.sh send; sleep 300; done`. It copies unfinished work to `claude/backup-<name>`. All of it becomes public there: keep dumps, keys and notes in the scratchpad. Run it once more after each push, and before you stop the loop.

Taking over a piece, look for `claude/backup-<name>` first. If the branch lacks what is in it: `git merge <copy>^` when the copy stands on commits the branch lacks, then `git cherry-pick -n <copy>`. Then run the `echo` line `backup-work.sh` prints for it; until then nothing of that worktree is copied.

1. `Next` says where to begin. An ask or an added idea without a plan gets it first (*Save an ask*, 4).
2. Build as `.claude/CLAUDE.md` says (after a red full run a pull request goes back to [draft](../../../docs/process/CI.md#a-draft-runs-less-1393) before the next push). A piece without [a place](../../../docs/process/CI.md#a-place-among-githubs-20-jobs-1538) at GitHub is paused: `scripts/places.sh push <pr>` pushes to a pull request, and it, `ready.sh` and `merge-when-green.sh` run in the background (`timeout` 7200000), each in its own piece's worktree. Go on with what else is ready, end your turn when nothing is, and read the last line when it wakes you; stopped by the time limit, start it again. While `scripts/places.sh list` shows a piece waiting, start no new piece; finish those being built. After each merge, and when a piece starts or is reported built, rewrite `Next`, so that a session with no memory can go on from it: every piece in hand with its step and branch, any that could start and hasn't, and why, what was tried, what is unproven, and what waits for what (`#1158 after #1164`: the monitor reads that). Add each choice you made to *Decided for you*.
3. **After the second compaction,** not before, hand over at once, however little is left: push (no place yet: don't wait, name the commit and its `claude/backup-<name>` in `Next`), write `Next`, set `Session` to `none`, stop `pulse.sh send` (`backup-work.sh` goes on while an agent there still works), send the dispatcher `Ask <n>: ready for the next session`. Keep only a piece an agent is on, or whose PASS is recorded on this machine alone, marked in `Next` `on the old machine (<your session id>), don't take it unless a comment there hands it over`. Finish those pieces only. Once a new session has the ask or part, only it writes the body: tell it when a mark can go. Then stop. Never open the next one yourself.
4. **If only Adam can move it on,** do every part that doesn't need him, then label it `ask:waiting` with its *Waits for* line, set its `Session` to `none`, and take the next ask as in 6. The front desk gets the question.
5. **When it is done,** its parts too, go through his words one by one with proof for each, and close its issues and the ask. The report: what changed, how to try it, what was decided for him, what was skipped, and a link to each pull request’s CI run.
6. **The next ask:** compacted twice, send the dispatcher `ready for the next session` and stop. Otherwise `scripts/asks.sh front`, `claim <n>`, and only then tell the dispatcher. Refused: another session has it, so stop.
7. **Writing a release’s notes:** while they are open, `merge-when-green.sh` holds [pieces for players](../../../docs/process/CI.md#a-red-check-blocks-merging); name each the release still takes on a line `Lands before: #…` in the notes’ pull request. Open it first, as a draft with the new version: that starts the hold.

**`dev` is red:** nobody merges. The session whose merge is the first in the red checkpoint repairs it within [the 30 minutes](../../../docs/process/CI.md#the-checkpoint-on-dev-1109) and tells the dispatcher at once, which tells the others.

## Replace the front desk or the dispatcher

The front desk after eight compactions, the dispatcher after two (Adam, 2026-12-26). The old chat stays at work until step 5.

1. **Old:** write what only you know in your memory, or as dispatcher in `Next`: a message in flight word for word, each part marked done or not; an open question only after a look in `decisions.md` that Adam hasn't answered it.
2. **The front desk** opens the new chat, each dispatcher too (which asks: `Dispatcher: ready for the next one`): `create_session` as in [Open a work session](dispatching.md#open-a-work-session), with `tags` `["waymark", "front-desk"]` or `["waymark", "dispatcher"]`, `title` `Waymark · front desk (talk here)` or `Waymark · dispatcher (nothing to do here)`, and this prompt:

   ```
   You are Waymark's next <front desk | dispatcher>. The old one is session <id>; your issue is #<the open one labeled front-desk | dispatcher>.

   1. Check your setup: a "Session setup:" line is in your context, and the Agent tool offers the seven agents of CLAUDE.md's team.
   2. Put the private repository waymark-memory (same owner) beside this checkout and run scripts/memory.sh show 9000.
   3. Read .claude/CLAUDE.md, docs/process/STATUS.md, the skill run-asks and your issue.
   4. Send the old chat your setup line, or what is missing. Until it writes "take over", change nothing and answer its questions from what you have read.
   ```
3. **Old:** no answer in five minutes, or something missing: tell it to stop, and have another opened. When the second fails too, the front desk tells Adam, and you work on.
4. **Old:** a `fact-checker` writes twenty questions; send the new chat only those, and have its answers scored. Mend each wrong or missing fact where it should have stood and ask it again, until all are right.
5. **Old:** set your issue's `Session` to `none`, stop your watch and send `take over`. Pass on, whole, whatever still reaches you.
6. **New:** `scripts/asks.sh claim <your issue>`, as dispatcher start the watch, and tell the old one and the front desk.
7. **The front desk,** for a new dispatcher: make [its schedules](#the-dispatchers-schedules), then switch the old one's off. For a new front desk they stay as they are: they wake the dispatcher. The old front desk writes Adam one line with the new chat's link.
8. **Old:** stop. It is renamed `Waymark · finished (nothing to do here)` and may be archived; nothing waits for that.

A step the permission check refuses is not tried another way: the front desk tells Adam, and until he answers the old chat works on. Archiving alone is simply left. A chat opened by a chat is one level deeper, eight at most (`get_session`, `lineage`), and work sessions are two below the front desk: at level five, tell Adam that he must open the one after next himself.

## The dispatcher's schedules

Only the front desk makes them: a chat that made its own was refused (#1654). Two, with `create_trigger`, `persistent_session_id` the dispatcher's id and `initiation` `human_request`:

| `name` | `cron_expression` | `prompt` |
|---|---|---|
| `Waymark hourly check` | `33 * * * *` | `Hourly check: do "The hourly check" in the skill run-asks (dispatching.md).` |
| `Two-hour evaluation of the agents` | `41 */2 * * *` | that of the one before, word for word |

Read them back with `list_triggers`: each wakes the new dispatcher. Only then switch the old ones off: `update_trigger`, `enabled` false; never `delete_trigger`, which deletes every chat a schedule started.
