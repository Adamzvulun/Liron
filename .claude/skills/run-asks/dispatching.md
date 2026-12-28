# The dispatcher

You run the work, never build ([Who hears what](SKILL.md#who-hears-what)). Handle messages together, except a red `dev`, a release and a question for Adam. Keep what only you know current in your issue's `Next`.

**The release plan** is issue #1508, and `release-planner` owns it: nobody else changes it. Run it, with what is new in one message, after a plan lands, after a release, and when a piece must change release. Its question for Adam goes to him by way of the front desk. Tell a session when its piece changes release.

**Beside a release’s notes** (#1750), pieces players don’t see do their full runs and merge together while the notes are written, reviewed and played: GitHub’s places are free then, and one checkpoint covers them all. Only with every verdict in, and none that changes `ci.yml`. The notes’ writer sends you the time their full run should start: pass it on to each session with such a piece. In the last 25 minutes before it none starts a full run or merges; the rest wait until the notes are merged. The repair of a red `dev` never waits.

**Changes to our own workflow go in as one batch a week** (Adam, 2026-12-28; from the day the list of #1815 is in), each naming the number it should move; the next week's numbers decide if it stays. Only a red `dev`, a broken guard or a safety fault goes before. One that loosens a rule or a check waits for Adam.

**At least four of five pieces merged in a week are for players** (Adam, 2026-12-28): count the week's merged pull requests into `dev` by whether a player sees the change or gets its repair, and send the front desk the number with the batch, for Adam. Under four of five, our own tools wait, but for the three exceptions above. It counts from the same day.

## Open a work session

**The work session** is named in the front ask's `Session` line; if `none` or archived, the newest one `list_sessions` shows with the tag `waymark`, any `ask-` tag and no `part-` tag, not archived. Send an idle one on: `Ask <n> is next: claim it and go on.` Open another only when there is none, it said `ready for the next session`, or the regular check replaces it.

1. Number: `scripts/asks.sh front`.
2. `create_session` with `source_url` exactly as `git remote get-url origin` prints it, case included (`liron` is not `Liron`), `source_revision` `refs/heads/dev`, `model` `opus`, `tags` `["waymark", "ask-<n>"]`, `title` `Waymark · at work (nothing to do here)`, and this prompt:

   ```
   You are a work session for Waymark. Your ask is issue #<n>.

   1. Check your setup: a "Session setup:" line is in your context, and the Agent tool offers every agent of CLAUDE.md's team. If anything is missing, send_message what is missing to the id scripts/asks.sh who dispatcher prints, and stop.
   2. Run git pull origin dev, then scripts/asks.sh claim <n>.
   3. Read docs/process/STATUS.md (CLAUDE.md is in your context already), the skill run-asks (Who hears what; Work an ask), and the issue: Adam's words, Decided for you, Next, and its epics.
   4. Send the dispatcher two lines: the setup line, and what you do first. Then go on without waiting. After that, message only as Who hears what says.
   ```
3. Put the new id in the ask's `Session` line at once. If it hasn't reported in five minutes (`send_later`), look: `get_session`, then `list_events` with `limit` 20 at most, its `env_manager_log` says why. Setup missing or never started: open another, record its id, then stop the first; after three, tell the front desk.
4. After its start report, archive the previous one once idle with nothing unpushed (`get_session`; `unpushed_work` true can be a clean checkout without a branch: ask that chat for `git status -sb` and `git log origin/dev..HEAD`). If it has to stay a while, or archiving is refused, rename it `Waymark · finished (nothing to do here)` (`set_session_title`), but only once idle, and go on.

## More work sessions

Each extra one has a **part**: an open issue labeled `part`, not `ask`, written only by its session once claimed.

1. **Is it worth it?** The front desk first tells Adam if one of these fails: enough pieces that share no files with what is in hand (`scripts/parts.sh overlap`; without a pull request, ask its session); merges that don't queue; usage that lasts the week.
2. **Deal the pieces,** by files, one owner each: the `Pieces` line of a part, or of the ask for the first session. The line reads `#1160, #1003 claude/1003-tower-rooms`: a pull request, or an issue with its branch until it has one. A merged piece stays on it for a day. A started piece changes hands only pushed, its pull request commented with what is done, found, unproven and waited for. Pieces sharing a file go to one session, else both parts name which goes first.
3. Create the part, titled `Part <k>: <what it covers>`, with this body, and make it a sub-issue of the ask:

   ```
   - **Ask:** #<ask>
   - **Pieces:** #<pull request or issue>, …
   - **Next:** <where each piece stands, and what waits for what>
   - **Session:** none

   ## Decided for you
   ```
4. Open the session as above, with `tags` `["waymark", "ask-<ask>", "part-<part>"]`, `title` `Waymark · at work <k> (nothing to do here)`, `Your ask is issue #<ask>. Your part is issue #<part>: only its pieces are yours.` in place of the prompt's second sentence, and `claim <part>` in place of `claim <n>`. Its id goes in the part's `Session` line. An open part with `Session` `none` is yours to move on: open it a session, or after Adam's answer send its old one `claim <part>`.

## The regular check

The watcher (below) finds a stopped chat while it runs; this check, every four hours by a schedule, looks at what it can't see, and is what finds you or your watcher stopped: up to four hours late. So on every wake see first that the watcher runs. If `list_triggers` shows none active with your id in `persistent_session_id`, ask the front desk for [one](front-desk.md#the-dispatchers-schedules). On each wake:

1. `scripts/hourly.sh` runs every look (`asks.sh check` and `front`, `tidy.sh`, `pulse.sh report`, `parts.sh check` and `overlap`) and prints what is new or gone; the rest is in the file it names, read only for a line you act on. One line, every chat fine: look at the front desk (2), do 5 and 6, and end. No work session: open one. Plan each ask it names without a plan, the oldest first ([Save an ask](front-desk.md#save-an-ask), 4), and send the front desk the plan's two or three lines. A line of `tidy.sh`: put it right, or give it to the session whose piece it is. A finished issue is closed with its proof in a comment, never deleted: that loses its history.
2. Is it alive, whatever its `Session` line says? On a wake, open a chat only when the script names it: `STUCK`, `SILENT`, `lead: last step unknown`, `lead quiet for`, or no report of a chat an ask names; and always before you act on one. The front desk and the dispatcher send no report: `get_session` each time. Opening is `get_session`, and `list_events` with `limit` 1 for its newest event. It is dead when failed (`status_bucket`), stopped (`session_status` is `IDLE`, and `turn` has `stopped_by` or the newest event is a `result` with `is_error` true), or that event is over an hour old, even if it says working. But mere silence isn't death when no agent works there and `scripts/pulse.sh report` shows a piece of it as `PAUSED`: it stands in line for GitHub. Nor when it is idle, neither failed nor stopped, and what its pieces wait for has not happened yet. Nor while its ask or part says it `Rests until` a time that hasn’t passed, at most two hours ahead, and what for; after that, the hour counts again. A dead one: tell it to go on from `Next`. If `stopped_by` isn't `session`, it may be Adam: the front desk asks first. Still dead 15 minutes or more later (`send_later`), with no work done since: open another, write that id in the `Session` line, and only then tell the old one to stop. A living one: treat every reason as *The watcher* does. The front desk is dead only when failed or errored: its silence is normal, and it is never told to go on from a `Next`. See [A chat that is dead](front-desk.md#a-chat-that-is-dead).
3. With parts open, do 2 for each session, and put the faults of `parts.sh` right at once. Trust GitHub, never a chat's word. Daily, record in the ask per session: pieces on `dev` (`parts.sh progress`), how often review sent one back, red checkpoints, and usage per finished piece (`get_session`). A day worse than with one session: close the newest part, and tell the front desk.
4. In any ask, a `Session` line naming a chat other than the living one is old: set `none`. Nobody on the front ask: send the session there. Session on a later one: have it finish the step in hand, push, write `Next`, give that ask up (`Session` `none`, `ask:working` off) and claim the front one.
5. Archive idle, fully pushed `waymark` chats named in no open ask's or part's `Session` line or `on the old machine` mark; never one tagged `front-desk` or `dispatcher`.
6. On every wake, the watcher's too, whatever else is in hand, read Adam's new ideas ([below](#adams-dashboard), step 1's `db_query`) and save each. Refresh his dashboard only when something he would see has changed since the last time, and after his answers.
7. No ask open: do 1, 5 and 6.

**The watcher:** `scripts/pulse.sh watch` in the background (`timeout` 7200000), restarted whenever gone. Look at the chat before acting (`get_session`, newest event); a free place is no reason to start something. `FINISHED`: check that, then deal new pieces in the plan's order, or close the part. `WAITING`: see that what it waits for moves. `FORGOT`: ask what holds the piece, naming the missing step. `STUCK` lead: an idle chat is told to go on from `Next`, without waiting out the hour. `STUCK` agent or piece: ask what the agent did since; still so next look: have it stopped, its work pushed, and a fresh agent start the piece. `SILENT`: step 2; a live chat restarts its loop. `OVER` (compacted more than twice): tell it to do step 3 of *Work an ask* now, and open the next when it says it is ready; on a chat just opened it is the old chat's count. `NOCHAT`: work is begun and no chat has it: send a session there or open one, unless a new one is just taking over. `UNKNOWN`: find out why.

Merged changes to `.claude/` or `scripts/` need a checkout: once yours is clean, check out `origin/dev`, restart the watcher, and ask each running chat, the front desk too, to do the same.

## Adam's dashboard

Private: the newest `Team dashboard` that `list_artifacts` shows as `mine`. Its data, costs, tokens, link and other projects' names never reach GitHub. A step fails: stop there, say so in `Next`, and tell the front desk.

1. Together: `list_sessions` (`limit` 20), `list_files` of the page, and `db_query` of its collection `ideas` where `status` is `received`. Then `read_file` with all its paths: they land in one folder, `<page>`.
2. `scripts/dashboard-refresh.sh which <page>` names the chats to read. If its `note:` says so, list again once (`limit` 100).
3. Together: `get_session` of each, and a file in the scratchpad: `{"summary": {"done": "…", "now": "…", "stuck": "…", "next": "…", "you": "…"}}`, a plain sentence or two each, for Adam, without issue numbers; omit empty lines. New verdict from the judges: add `"judges": "…"`, one line.
4. `scripts/dashboard-refresh.sh run <page> --words <file>` (in the background) prints what to publish and what to remove. Name what it prints as `not read` in `Next`.
5. A new version interrupts a writer: first `db_get` the page's `writing/now`: if its `at` is under 10 minutes old, leave this refresh out. Otherwise `publish_files` with exactly that, and the version from step 1 as `base_version`. Refused: start again at 1, once.

**His ideas,** whatever failed: each one from step 1 is an ask in his words, which you save and plan ([Save an ask](front-desk.md#save-an-ask)). An ask is public: put `[left out: private]` in place of any cost, token count, link to the page or other project's name, in the title too. First check no ask already quotes it. Then `db_write` `update` with its `ifVersion`: `status` `saved`, `issue` (a number) and `title`; leave `text` and `at` as they are. Send the front desk its number, place in line and what was left out.
