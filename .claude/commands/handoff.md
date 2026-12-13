---
description: Move the work to a fresh cloud session, so the context starts small again
---
Adam's OK to move (2026-12-12): Claude runs this itself when CLAUDE.md's *Fresh sessions* trigger is met, and tells him in one line. Extra words, if any: $ARGUMENTS

1. Finish or park what is running: no merge-when-green or agent still going, the tree clean, and every commit pushed. Note the pushed sha.
2. Write the next HANDOFF item (this is the move Adam's HANDOFF rule waits for): what was done, open PRs, decisions (copy in any "Decisions while Adam was away" list still only in BACKLOG), what waits for Adam, and the exact next step. Bring STATUS and BACKLOG up to date, and point the "Latest" line at the top of HANDOFF.md (line 3) at the new item. Commit and push.
3. Call `create_session` (claude-code-remote; a scheduled task's session can't push, tried 2026-12-13) with:
   - `source_url` this repo's GitHub URL and `source_revision` the work branch;
   - `title` `W<N> · Waymark: <the next step in a few words>` and `tags` `["waymark", "W<N>"]`, N the HANDOFF item it will write (this item + 1) (Adam, 2026-12-13: he tracks sessions by id);
   - `model`: `sonnet` for an `/away` run Adam started (the trial he OK'd on 2026-12-12), otherwise this session's model;
   - `prompt`, in this order:
     (1) "Reply to Adam in at most 6 lines."
     (2) "Before anything else, check your setup: the `Session setup:` line from the session-start hook is in your context, `reviewer` is among the Agent tool's types, and `/handoff` is in your skills. If any is missing, the session didn't start with the repo's `.claude` (the environment's setup script links `/home/user/.claude` to `/home/user/liron/.claude`): tell Adam exactly what is missing and do nothing else."
     (3) "Run `git -C /home/user/liron pull origin <branch>`; `git log -1` must show <sha>, else fetch and find it before asking Adam."
     (4) "Read `.claude/CLAUDE.md`, `docs/process/STATUS.md`, HANDOFF item <N> and `.claude/BACKLOG.md`, then: <the next step>."
   - **The next step is what Adam last asked for, in his words** (copied into the HANDOFF item), never work he didn't ask for (Adam, 2026-12-13: sessions that started on queue work he hadn't asked for burned the usage). For an `/away` run Adam started, it is "read `.claude/commands/away.md` and follow it, with all its limits, as his go". If his ask is done, the step is to report to him and wait.
4. **Check that it started** (Adam, 2026-12-12: he shouldn't be the one to find out): `send_later` 3 minutes, then read its first reply with `list_events` (kinds assistant and result). It must confirm the setup line, `reviewer` and the sha. If anything is missing or it is doing something else, fix the cause, `send_message` it the fix, and write the lesson into this file as an `improve:` commit.
5. Tell Adam in two lines: the new session's title with its id, that it is in his Claude app's session list, and what it will do. This session then stops working; archive it only when Adam says so.
