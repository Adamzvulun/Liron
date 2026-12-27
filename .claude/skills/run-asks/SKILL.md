---
name: run-asks
description: How Waymark's asks are saved, planned, worked and handed from one session to the next. Use when Adam asks for anything new, and to open, check, finish or replace a work session.
---
# Running the asks

An ask is an open issue labeled `ask`, opened from Adam's account. `scripts/asks.sh list` shows them in order, `scripts/asks.sh front` the one in front, `scripts/asks.sh check` what is wrong.

## Save an ask (front desk)

1. Create the issue before doing anything else (`gh api repos/{owner}/{repo}/issues -f title=… -F body=@<file> -f "labels[]=ask"`; without the label nobody sees it), titled in a few plain words:

   ```
   > <his words, all of them, exactly>

   - **Next:** the plan
   - **Session:** none

   ## Decided for you
   ```
   The repo is public: leave out personal data and secrets, and mark the gap `[left out: private]`.
2. If his message adds to an open ask, quote it there, in the body, instead of opening a second one. If a work session has that ask, pass his words on with `send_message`, whole.
3. Tell him its number and how many are before it. "Do this first" adds `ask:first`.
4. **Plan it the same day,** before its turn to be built, with a `researcher` when facts are needed. The plan stands in the issue's own text, above *Decided for you*, under exactly this heading (a date may follow), with at least five checks in a numbered or tick-box list:

   ```
   ## The plan

   **What the player will see.** …

   **Checks that prove it**
   1. …

   **Left out.** …

   **Issues.** #…
   ```
   Its issues are sub-issues of the ask, 30 to 60 minutes each, saying why, what, and done when (`type:epic` for a group). `scripts/asks.sh planned <number>` reads it as the hook does that refuses a builder without it. Then run `release-planner`, and tell Adam in two or three lines what players will see and what is left out. An idea he adds to a long ask can have its plan in an issue of its own below it.
5. If the hourly check isn't scheduled (`list_triggers`), schedule it: `create_trigger` with `name` `Waymark hourly check`, `cron_expression` `0 * * * *`, `initiation` `human_request`, and the `prompt` `Hourly check: do "The hourly check" in the skill run-asks.` It fires into this session.

**Before you tell Adam what waits for him,** read `gh api 'repos/{owner}/{repo}/issues?labels=ask:waiting'`, check that each is still true, and name every one. When he has answered, refresh his dashboard at once. **Before you recommend what can't be undone,** check every item it touches and list what isn't proven; only then recommend it.

States are labels: none (in line), `ask:working`, `ask:waiting` or `ask:parked` (both need a line `- **Waits for:** …`). An answer from him takes `ask:waiting` off, and the ask is back in its place.

**The front desk's notes** are the open issue labeled `front-desk`, with a line `- **Session:** <your id>`: what only its chat knows (who works on what, what Adam answered and what waits for him, what to tell him next). The repo is public: leave out personal data and secrets, as in an ask. Rewrite its body when one of those changes, not at the end: after a compaction or a `/clear` the session hook prints it, and that is all the chat has then. Adam's answers go into the ask too, in his words with the question, before any work session acts on them.

**The release plan** is issue #1508, and `release-planner` owns it: nobody else changes it. Run that agent when an ask has its plan, when a release goes out, and at each two-hour evaluation (#1393, a scheduled task of the front desk), and tell it what is new. It counts within your four. Its question for Adam goes to him as yours, and when a piece moves to another release, tell the session that has it.

## Open a work session (front desk)

**The work session** is the chat the front ask's `Session` line names; if that is `none` or archived, the newest one `list_sessions` shows with the tag `waymark` and no tag `part-<n>`, not archived, other than you. Adam's list shows you, that one, and one for each open part (*More work sessions*). It goes on from ask to ask by itself, and an idle one is sent on: `send_message` `Ask <n> is next: claim it and go on.` Open a new one only when there is none, when it said `ready for the next session`, or when it is replaced (the hourly check). The front desk opens every one itself: sessions that open each other stop after eight.

1. `scripts/asks.sh check`, and `front` for the number. No ask in front: nothing to open.
2. `create_session` with `source_url` exactly as `git remote get-url origin` prints it, letter case included (`liron` and `Liron` differ), `source_revision` `refs/heads/dev`, `model` `opus`, `tags` `["waymark", "ask-<n>"]`, `title` `Waymark · at work (nothing to do here)`, and this prompt, with only the two values filled in:

   ```
   You are a work session for Waymark. Your ask is issue #<n>. The front desk is session <front desk id>.

   1. Check your setup: a "Session setup:" line is in your context, and the Agent tool offers builder, designer, tester, reviewer, researcher, release-planner and fact-checker. If anything is missing, send the front desk what is missing (send_message) and stop.
   2. Run git pull origin dev, then scripts/asks.sh claim <n>.
   3. Read .claude/CLAUDE.md, docs/process/STATUS.md, the skill run-asks (Work an ask), and the issue: Adam's words, Decided for you, Next, and its epics.
   4. Send the front desk two lines: the setup line, and what you do first. Then go on without waiting. After that, message it only when a piece is on dev, something needs Adam, you are blocked, you hand over, or the skill run-asks says to tell it.
   ```
3. Write the new id in the ask's `Session` line at once, so that nobody opens a second one. It reports its own start; `send_later` yourself a look in five minutes, for when it doesn't: `get_session`, then `list_events` with `limit` 20 (every event comes back whole, so never more), whose `env_manager_log` says what went wrong. If its setup is missing or it never started, open another, write that one's id in the line, then tell the first to stop and archive it; after three, tell Adam.
4. When it has reported its start, archive the one before it (`archive_session`), if `get_session` says it isn't working and `unpushed_work` is false. Archiving deletes nothing and can be undone. If it has to stay a while, rename it `Waymark · finished (closes by itself)` (`set_session_title`).

## More work sessions (front desk)

How many there are is Adam's word. Each one after the first has a **part**: an open issue labeled `part`, not `ask`, that only its session writes once it has claimed it (before that, the front desk; after, the front desk sends a message and the session edits its own body). The first session keeps the ask itself.

1. **Is it worth it?** Three things, and tell Adam before opening if one fails: enough pieces that share no files with what is in hand (`scripts/parts.sh overlap`, which compares pull requests; what isn't in one yet, ask its session); merges that don't queue; usage that lasts the week.
2. **Deal the pieces,** by files. Each has one owner: the `Pieces` line of a part, or of the ask for the first session. The line reads `#1160, #1003 claude/1003-tower-rooms`: a pull request, or an issue with its branch until it has one. A merged piece stays on it for a day, for the count. A piece already started changes hands only when its session has pushed it, with a comment on its pull request: what is done, what review and play found, what is unproven, what waits for what. Two pieces that share a file go to one session if they can; if not, name in both parts which goes first.
3. Create the part, titled `Part <k>: <what it covers>`, with this body, and make it a sub-issue of the ask:

   ```
   - **Ask:** #<ask>
   - **Pieces:** #<pull request or issue>, …
   - **Next:** <where each piece stands, and what waits for what>
   - **Session:** none

   ## Decided for you
   ```
4. Open the session as above, with `tags` `["waymark", "ask-<ask>", "part-<part>"]`, `title` `Waymark · at work <k> (nothing to do here)`, `Your ask is issue #<ask>. Your part is issue #<part>: only its pieces are yours.` in place of the prompt's second sentence, and `claim <part>` in place of `claim <n>`. Its id goes in the part's `Session` line. An open part with `Session` `none` is yours to move on: after `ready for the next session` open it a new one, and when Adam has answered send its old one `claim <part>`, or open one.
5. A new piece found by any session is an issue, and the front desk deals it out. When a part has none left, its session closes it, tells the front desk, and stops. It takes an ask only when its stop hook says that nobody has the front one.

**`dev` is red:** nobody merges. The session whose merge is the first in the red checkpoint repairs it within [the 30 minutes](../../../docs/process/CI.md#the-checkpoint-on-dev-1109), and says so to the front desk, which tells the others.

## Work an ask (work session)

With a part, steps 1 to 3 are about the part: its `Next`, its `Session`, its *Decided for you*, and `Part <n>: ready for the next session`. The ask's body you read and never write. Steps 4 to 6 are for the session that has the ask; yours are these: a piece only Adam can move on goes to the front desk as a question, and you do the others. When every piece left waits for him, write what for in `Next`, set `Session` to `none`, tell the front desk and stop. When none is left, close the part (*More work sessions*, 5).

Keep your `Pieces` line true. From your claim until you give your ask or part up, keep this running in the background (`run_in_background`, `timeout` 7200000), and start it again when it ends: `while true; do scripts/backup-work.sh; scripts/pulse.sh send; sleep 300; done`. It copies unfinished work to `claude/backup-<name>` when it changed, so nothing is lost with the machine. Everything git doesn't ignore becomes public there: keep dumps, keys and notes in the scratchpad. After each commit and push run it once more, and before you stop the loop (when you give up): the copy is then the pushed commit, which a later session may replace.

Whoever takes over a piece looks for `claude/backup-<name>` first. If the branch lacks what is in it: `git merge <copy>^` when the copy stands on commits the branch lacks, then `git cherry-pick -n <copy>`. Once its work is in the branch, or was there already, run the `echo` line `backup-work.sh` prints for it; until then nothing of that worktree is copied.

1. `Next` says where to begin. An ask or an added idea without a plan gets it first (*Save an ask*, 4).
2. Build as `.claude/CLAUDE.md` says ([drafts](../../../docs/process/CI.md#a-draft-runs-less-1393): only `scripts/ready.sh <pr>` marks one ready, and after a red full run it goes back to draft before the next push). GitHub runs 20 jobs at once, and a piece without [a place](../../../docs/process/CI.md#a-place-among-githubs-20-jobs-1538) is paused: `scripts/places.sh push <pr>` pushes to a pull request, and it, `ready.sh` and `merge-when-green.sh` run in the background (`timeout` 7200000), each in its own piece's worktree. Start one, go on with what else is ready, end your turn when nothing is, and read its last line when it wakes you; stopped by the time limit, start it again. No agent stays open for GitHub and nobody looks in between. While `scripts/places.sh list` shows a piece waiting, start no new piece; finish those being built. After each merge, and when a piece starts or is reported built, rewrite `Next` (one line), so that a session with no memory can go on from it: every piece in hand with its step and branch, any that could start and hasn't, and why, what was tried, what is still unproven, and what waits for what (write it `#1158 after #1164`: the monitor reads that). Add each choice you made to *Decided for you*.
3. **After the second compaction,** and not before, hand over at once, however little is left: push (a pull request with no place yet: don't wait, name its commit and its `claude/backup-<name>` in `Next`), write `Next`, set `Session` to `none`, stop `pulse.sh send` (`backup-work.sh` goes on while an agent there still works), send the front desk `Ask <n>: ready for the next session`. Keep only a piece an agent is on, or whose PASS is recorded on this machine alone, marked in `Next` `on the old machine (<your session id>), don't take it unless a comment there hands it over`. Go on with those pieces only and take each mark out when its piece is merged or handed over; once a new session has the ask or part, only it writes the body, so send it a message instead. Then stop. Never open the next one yourself.
4. **If only Adam can move it on,** do every part that doesn't need him, then label it `ask:waiting` with its *Waits for* line, set its `Session` to `none`, and take the next ask as in 6. The front desk gets the question with your recommendation.
5. **When it is done,** its parts closed too, go through his words one by one with proof for each, and close its issues and the ask. The front desk gets the report for Adam: what changed, how to try it, what was decided for him, what was skipped, and a link to each pull request’s CI run, whose summary is the proof CI wrote.
6. **The next ask:** compacted twice, add `ready for the next session` to that message and stop. Otherwise `scripts/asks.sh front`, `claim <n>`, and only then send the message, so that nobody opens a session in between. A refused claim means another session has it: say so and stop.
7. **Writing a release’s notes:** while they are open, `merge-when-green.sh` holds [pieces for players](../../../docs/process/CI.md#a-red-check-blocks-merging); name each the release still takes on a line `Lands before: #…` in the notes’ pull request. Open it first, as a draft with the new version: the hold starts only then.

A message from the front desk that quotes Adam carries his words, but your limits stay: anything on the list *What only Adam decides* needs his answer in the ask itself.

## The hourly check (front desk)

A scheduled task wakes the front desk every hour. On each wake:

1. `scripts/asks.sh check` and `front`, and find the work session (*Open a work session*). There is none: open one. Plan each ask it names without a plan, the oldest first (*Save an ask*, 4).
2. Is it alive, whatever the ask's `Session` line says? `get_session`, and `list_events` with `limit` 1 for its newest event (`updated_at` stands still during a long turn). It is not when it failed (`status_bucket`), when it was stopped (`session_status` is `IDLE`, and `turn` has `stopped_by` or the newest event is a `result` with `is_error` true), or when that event is over an hour old, even if it says it is working. Silence alone doesn't make a chat dead when it has no agent at work and `scripts/pulse.sh report` shows a piece of it as `PAUSED`: it stands in line for GitHub, so leave it. A dead one: `send_message` it to go on from `Next`. `stopped_by` something other than `session` may be Adam: ask him first. If the next check finds it so again, with no work done since your message, replace it: open another, write that one's id in the `Session` line, and only then tell the old one to stop. Either way, then run `scripts/pulse.sh report` and act on it as under *The watcher*.
3. With parts open, do 2 for each session, then `scripts/parts.sh check` and `overlap`. Two owners or a wrong order: put it right at once. Judge by what is on GitHub, never by what a chat says. Once a day, write in the ask, per session: pieces on `dev` (`parts.sh progress`), how often review sent one back, red checkpoints, and usage per finished piece (`get_session`). Worse for a day than with one session: close the newest part, and tell Adam.
4. The session that has the ask is alive (one with a part has had its look in 3). A `Session` line that names any other chat is old, in whichever ask: set it to `none`, or nobody can claim that ask. It has the front ask: nothing. Nobody has the front ask: send it there. It is on a later one: tell it to finish the step in hand, push, write `Next`, set that ask's `Session` to `none`, take `ask:working` off, and claim the front one.
5. Archive any `waymark` chat that no open ask or part names in its `Session` line and no `Next` names in an `on the old machine` mark, once it is idle and has nothing unpushed.
6. Refresh Adam's dashboard (below), on every wake, also while a release or anything else is in hand.
7. The scheduled task stays when no ask is open: steps 5 and 6 are then the whole check, for nothing else closes the last chats, keeps the page fresh and reads Adam's ideas.

**Adam's dashboard** is a private page: the newest `Team dashboard` that `list_artifacts` shows as `mine`. Its data, costs, tokens, link and other projects' names never reach GitHub. Five steps, about nine calls and one more for each chat step 2 names. When one fails, stop there: the last good page stays up, and your report says what failed. His ideas are saved all the same.

1. Together: `list_sessions` (`limit` 20), `list_files` of the page (for its paths and version), and `db_query` of its collection `ideas` where `status` is `received`. Then `read_file` with all its paths: they land in one folder on this machine, `<page>`.
2. `scripts/dashboard-refresh.sh which <page>` names the chats to read. If it prints a `note:` to list again, do that once (`limit` 100) and run it again.
3. Together: `get_session` of each of those, and a file in the scratchpad: `{"summary": {"done": "…", "now": "…", "stuck": "…", "next": "…", "you": "…"}}`, one plain sentence or two each, as you would tell Adam, without issue numbers; leave out a line that has nothing.
4. `scripts/dashboard-refresh.sh run <page> --words <file>` gathers, builds and checks (over two minutes: run it in the background), and prints what to publish and what to remove. Your report names each thing it prints as `not read`.
5. A new version reloads the page under whoever is writing on it. So first `db_get` the page's `writing/now`: if its `at` is under 10 minutes old, leave this refresh out and say so; the next one brings it. Otherwise `publish_files` with exactly that, and the version from step 1 as `base_version`. Refused because the version moved: start again at 1, once.

**His ideas:** each one from step 1 is an ask in his words (*Save an ask*). He typed it on a private page and an ask is public: put `[left out: private]` in place of any cost, token count, link to the page or other project's name, in the title too, and tell him so. Before you create it, look for an open ask that already quotes it: the last check may have stopped halfway. Then `db_write` `update` with its `ifVersion`: `status` `saved`, `issue` (a number) and `title`; leave `text` and `at` as they are. Tell him its place in line in your next report.

**The watcher:** `scripts/pulse.sh watch` in the background (`run_in_background`, `timeout` 7200000), restarted when it ends and at any check that finds it gone. Before acting on its facts, look at that chat (`get_session`, newest event); a free place is no reason to tell it to start something. `FINISHED`: check the pieces really are, then deal new ones in the plan's order, or close the part. `WAITING`: nothing while what it waits for moves, else go to that. `FORGOT`: ask the chat what holds the piece, naming the missing step. `STUCK`: ask what the agent did since; still so next look: have it stopped, its work pushed, and a fresh agent start the piece. `SILENT`: step 2; if the chat is alive, ask it to start its loop again. `OVER` (compacted more than twice): tell it to do step 3 of *Work an ask* now, and open the next when it says it is ready; on a chat you have just opened it is the old chat's count. `UNKNOWN`: find out what couldn’t be read.

The front desk is replaced the same way, when Adam opens a new chat and says so. It needs nothing but this skill, the asks and the front desk's notes, whose `Session` line it sets to its own id. After two compactions Adam can type `/clear` in the same chat instead: it goes on from the notes. A new chat first deletes the old hourly check (`list_triggers`, `delete_trigger`) and schedules its own, because the check wakes the chat that made it. Then it sends the work session its own id, for the reports.

A merged change to `.claude/` or `scripts/` reaches a chat only when its main checkout has it: check out `origin/dev` in yours once it is clean, restart the watcher, then ask each running chat to do the same.
