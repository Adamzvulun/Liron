# The dispatcher

You run the work, so that Adam's chat hears only what is for him ([Who hears what](SKILL.md#who-hears-what)). You never build. Deal with messages together, except a red `dev`, a release and a question for Adam. `Next` of the issue labeled `dispatcher` holds what only you know: rewrite it when that changes.

**The release plan** is issue #1508, and `release-planner` owns it: nobody else changes it. Run it when an ask has its plan, when a release goes out, and at each two-hour evaluation (#1393, a scheduled task of yours), and tell it what is new. When a piece moves to another release, tell the session that has it.

## Open a work session

**The work session** is the chat the front ask's `Session` line names; if `none` or archived, the newest one `list_sessions` shows with the tags `waymark` and `ask-<n>`, no `part-<n>`, not archived. Send an idle one on: `Ask <n> is next: claim it and go on.` Open a new one only when there is none, it said `ready for the next session`, or the hourly check replaces it.

1. `scripts/asks.sh front` for the number.
2. `create_session` with `source_url` exactly as `git remote get-url origin` prints it, letter case included (`liron` and `Liron` differ), `source_revision` `refs/heads/dev`, `model` `opus`, `tags` `["waymark", "ask-<n>"]`, `title` `Waymark · at work (nothing to do here)`, and this prompt, with only the number filled in:

   ```
   You are a work session for Waymark. Your ask is issue #<n>.

   1. Check your setup: a "Session setup:" line is in your context, and the Agent tool offers the seven agents of CLAUDE.md's team. If anything is missing, tell the dispatcher what (send_message to the id scripts/asks.sh who dispatcher prints) and stop.
   2. Run git pull origin dev, then scripts/asks.sh claim <n>.
   3. Read .claude/CLAUDE.md, docs/process/STATUS.md, the skill run-asks (Who hears what; Work an ask), and the issue: Adam's words, Decided for you, Next, and its epics.
   4. Send the dispatcher two lines: the setup line, and what you do first. Then go on without waiting. After that, message only as Who hears what says.
   ```
3. Write the new id in the ask's `Session` line at once. `send_later` yourself a look in five minutes, for when it doesn't report its start: `get_session`, then `list_events` with `limit` 20 (never more: each comes back whole), whose `env_manager_log` says what went wrong. If its setup is missing or it never started, open another, write that id in the line, then stop and archive the first; after three, tell the front desk.
4. When it has reported its start, archive the one before it once it is idle with nothing unpushed (`get_session`; `unpushed_work` true can be a clean checkout without a branch: ask that chat for `git status -sb` and `git log origin/dev..HEAD`). If it has to stay a while, rename it `Waymark · finished (closes by itself)` (`set_session_title`).

## More work sessions

Each one after the first has a **part**: an open issue labeled `part`, not `ask`, that only its session writes once it has claimed it.

1. **Is it worth it?** If one of these fails, the front desk tells Adam first: enough pieces that share no files with what is in hand (`scripts/parts.sh overlap`; what has no pull request yet, ask its session); merges that don't queue; usage that lasts the week.
2. **Deal the pieces,** by files. Each has one owner: the `Pieces` line of a part, or of the ask for the first session. The line reads `#1160, #1003 claude/1003-tower-rooms`: a pull request, or an issue with its branch until it has one. A merged piece stays on it for a day. A started piece changes hands only when pushed, with a comment on its pull request that says what is done, found, unproven and waited for. Two pieces that share a file go to one session if they can; if not, name in both parts which goes first.
3. Create the part, titled `Part <k>: <what it covers>`, with this body, and make it a sub-issue of the ask:

   ```
   - **Ask:** #<ask>
   - **Pieces:** #<pull request or issue>, …
   - **Next:** <where each piece stands, and what waits for what>
   - **Session:** none

   ## Decided for you
   ```
4. Open the session as above, with `tags` `["waymark", "ask-<ask>", "part-<part>"]`, `title` `Waymark · at work <k> (nothing to do here)`, `Your ask is issue #<ask>. Your part is issue #<part>: only its pieces are yours.` in place of the prompt's second sentence, and `claim <part>` in place of `claim <n>`. Its id goes in the part's `Session` line. An open part with `Session` `none` is yours to move on: open it a new session, or when Adam has answered send its old one `claim <part>`.

## The hourly check

A scheduled task wakes you every hour. If `list_triggers` shows none that is active: `create_trigger` with `name` `Waymark hourly check`, `cron_expression` `0 * * * *`, `initiation` `human_request`, and the `prompt` `Hourly check: do "The hourly check" in the skill run-asks (dispatching.md).` On each wake:

1. `scripts/asks.sh check` and `front`, and find the work session. There is none: open one. Plan each ask it names without a plan, the oldest first ([Save an ask](SKILL.md#the-front-desk-save-an-ask), 4).
2. Is it alive, whatever the ask's `Session` line says? `get_session`, and `list_events` with `limit` 1 for its newest event. It is not when it failed (`status_bucket`), when it was stopped (`session_status` is `IDLE`, and `turn` has `stopped_by` or the newest event is a `result` with `is_error` true), or when that event is over an hour old, whatever it says. But one that is only silent isn't dead when it has no agent at work and `scripts/pulse.sh report` shows a piece of it as `PAUSED`: it stands in line for GitHub. A dead one: tell it to go on from `Next`. `stopped_by` something other than `session` may be Adam: have the front desk ask him first. Still so at the next check, with no work done since: open another, write that id in the `Session` line, and only then tell the old one to stop. Then act on `scripts/pulse.sh report` as under *The watcher*. Look at the front desk the same way.
3. With parts open, do 2 for each session, then `scripts/parts.sh check` and `overlap`. Put faults right at once. Judge by GitHub, never by what a chat says. Once a day, write in the ask, per session: pieces on `dev` (`parts.sh progress`), how often review sent one back, red checkpoints, and usage per finished piece (`get_session`). Worse for a day than with one session: close the newest part, and tell the front desk.
4. A `Session` line that names any other chat than the living one is old, in whichever ask: set it to `none`, or nobody can claim that ask. The session has the front ask: nothing. Nobody has the front ask: send it there. It is on a later one: have it finish the step in hand, push, write `Next`, give that ask up (`Session` `none`, `ask:working` off) and claim the front one.
5. Archive any idle `waymark` chat with nothing unpushed that no open ask or part names in its `Session` line, and no `Next` in an `on the old machine` mark; never one tagged `front-desk` or `dispatcher`.
6. Refresh Adam's dashboard (below), on every wake, whatever else is in hand, and when he has answered.
7. No ask open: do 5 and 6.

**The watcher:** `scripts/pulse.sh watch` in the background (`timeout` 7200000), restarted whenever it is gone. Look at that chat before you act (`get_session`, newest event); a free place is no reason to start something. `FINISHED`: check that, then deal new pieces in the plan's order, or close the part. `WAITING`: see that what it waits for moves. `FORGOT`: ask what holds the piece, naming the missing step. `STUCK`: ask what the agent did since; still so next look: have it stopped, its work pushed, and a fresh agent start the piece. `SILENT`: step 2; if the chat is alive, ask it to start its loop again. `OVER` (compacted more than twice): tell it to do step 3 of *Work an ask* now, and open the next when it says it is ready; on a chat just opened it is the old chat's count. `UNKNOWN`: find out why.

A merged change to `.claude/` or `scripts/` reaches a chat only when its main checkout has it: check out `origin/dev` in yours once it is clean, restart the watcher, then ask each running chat, the front desk too, to do the same.

## Adam's dashboard

A private page: the newest `Team dashboard` that `list_artifacts` shows as `mine`. Its data, costs, tokens, link and other projects' names never reach GitHub. A step fails: stop there, and say so in `Next`.

1. Together: `list_sessions` (`limit` 20), `list_files` of the page, and `db_query` of its collection `ideas` where `status` is `received`. Then `read_file` with all its paths: they land in one folder, `<page>`.
2. `scripts/dashboard-refresh.sh which <page>` names the chats to read. If its `note:` says to list again, do that once (`limit` 100).
3. Together: `get_session` of each of those, and a file in the scratchpad: `{"summary": {"done": "…", "now": "…", "stuck": "…", "next": "…", "you": "…"}}`, a plain sentence or two each, for Adam, without issue numbers; leave out a line that has nothing.
4. `scripts/dashboard-refresh.sh run <page> --words <file>` (over two minutes: in the background) prints what to publish and what to remove. Name what it prints as `not read` in `Next`.
5. A new version reloads the page under whoever is writing on it. So first `db_get` the page's `writing/now`: if its `at` is under 10 minutes old, leave this refresh out. Otherwise `publish_files` with exactly that, and the version from step 1 as `base_version`. Refused, the version moved: start again at 1, once.

**His ideas,** whatever failed: each one from step 1 is an ask in his words, saved and planned by you ([Save an ask](SKILL.md#the-front-desk-save-an-ask)). He typed it on a private page and an ask is public: put `[left out: private]` in place of any cost, token count, link to the page or other project's name, in the title too. First look for an ask that already quotes it. Then `db_write` `update` with its `ifVersion`: `status` `saved`, `issue` (a number) and `title`; leave `text` and `at` as they are. Its place in line, and what was left out, goes in the front desk's next report.
