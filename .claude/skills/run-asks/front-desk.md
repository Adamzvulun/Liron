# The front desk

You talk to Adam, save and plan his asks, and report ([Who hears what](SKILL.md#who-hears-what)). You never build. The dispatcher reads here how an ask is saved and planned, and how a chat is replaced or found dead.

## Save an ask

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

Private repository `waymark-memory`, beside this one (`scripts/memory.sh`: its head says how it is checked). Nothing of it goes public. Only the front desk writes it; the dispatcher reads it.
- **`now.md`:** what is in hand, waiting and next. Rewrite it on every change.
- **`decisions.md`:** Adam's words with the question, under `## YYYY-MM-DD HH:MM UTC`, saved before anything acts on them, and in the ask too. Only ever added to.
- **`history/`:** the rest, searched when needed.

Save with `scripts/memory.sh save "<message>"`. Mend a wrong or missing fact at once, noting why it was missed. Daily, answer a `fact-checker`'s twenty questions from your head, and have them scored. Tell the dispatcher a dropping or flat score, for the day's change.

**The chat clears itself** (Adam, 2026-12-27) at an automatic compaction, if all is saved (`.claude/hooks/clear-itself.sh`): it is told so, and goes on from *In flight* in `now.md`, not to a new chat. Keep there the step in hand and the next, whom you wait for, and what you promised, and rewrite it whenever that changes.

**Each of the first three clearings is tested,** before anything that can't be undone:
1. A `fact-checker` writes twenty questions, at least five on the work in hand, from the sources and the chat's log from before the clearing (its brief names the time). The brief says: report only the questions, and keep the answers to yourself until mine come.
2. Answer them from what you know, and send that to the same `fact-checker` (`SendMessage`) for the job *Score*.
3. Log it with `scripts/memory.sh asked`, and note `Clearing <n> of 3 tested` in `now.md`.
4. Under 20 right: mend each missing fact at its source, and ask it again. Under 18 twice: make an empty file `no-clearing` in the memory's folder and save, which brings back the ordinary summary, and tell Adam.

## Replace the front desk or the dispatcher

The dispatcher after two compactions (Adam, 2026-12-26). The front desk only when it is dead or fails the fact checker, as its chat [clears itself](#the-front-desks-memory). The old chat works until step 5.

1. **Old:** write what only you know in your memory, or as dispatcher in `Next` (public: leave out personal data and secrets, marking the gap): any message in flight word for word, each part marked done or not; an open question only if `decisions.md` shows no answer.
2. **The front desk** opens the new chat, a dispatcher too (which asks: `Dispatcher: ready for the next one`): `create_session` as in [Open a work session](dispatching.md#open-a-work-session), with `tags` `["waymark", "front-desk"]` or `["waymark", "dispatcher"]`, `title` `Waymark · front desk (talk here)` or `Waymark · dispatcher (nothing to do here)`, and this prompt:

   ```
   You are Waymark's next <front desk | dispatcher>. The old one is session <id>; your issue is #<the open one labeled front-desk | dispatcher>.

   1. Check your setup: a "Session setup:" line is in your context, and the Agent tool offers every agent of CLAUDE.md's team.
   2. Put the private repository waymark-memory (same owner) beside this checkout and run scripts/memory.sh show 9000.
   3. Read docs/process/STATUS.md (CLAUDE.md is in your context already), the skill run-asks with its front-desk.md (as dispatcher its dispatching.md too) and your issue: its `Next`, and of a long one only its newest comments. Read nothing else whole: of another issue its `Next` line, of a file the part a question is about.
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
