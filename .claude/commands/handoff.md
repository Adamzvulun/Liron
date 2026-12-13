---
description: Move the work to a fresh cloud session, so the context starts small again
---
Adam's OK to move (2026-12-12): Claude runs this itself when CLAUDE.md's *Fresh sessions* trigger is met, and tells him in one line. **Claude starts the new session itself by default (Adam, 2026-12-13), until Adam says he'll start one;** then do steps 1–2, write the prompt of step 3 into `docs/process/next-session-prompt.md` (with step (0): the session gets its own id from `get_session` with no id, then titles itself `W<N> · …` with `set_session_title` and tags itself with `set_session_tags`), push, and tell him it's ready to paste. Extra words, if any: $ARGUMENTS

1. Finish or park what is running: no merge-when-green or agent still going, the tree clean, and every commit pushed. Note the pushed sha.
2. Write the next HANDOFF item (this is the move Adam's HANDOFF rule waits for): what was done, open PRs, decisions (copy in any "Decisions while Adam was away" list still only in BACKLOG), what waits for Adam, and the exact next step. Bring STATUS and BACKLOG up to date, and point the "Latest" line at the top of HANDOFF.md (line 3) at the new item. Commit and push.
3. Call `create_session` (claude-code-remote; a scheduled task's session can't push, tried 2026-12-13) with:
   - `source_url` this repo's GitHub URL and `source_revision` the work branch;
   - `title` `W<N> · Waymark: <the next step in a few words>` and `tags` `["waymark", "W<N>"]`, N the HANDOFF item it will write (this item + 1) (Adam, 2026-12-13: he tracks sessions by id);
   - `model`: `sonnet` for an `/away` run Adam started (the trial he OK'd on 2026-12-12), otherwise this session's model;
   - `prompt`, in this order:
     (1) "Reply to Adam in at most 6 lines."
     (2) "Before anything else, check your setup: the `Session setup:` line from the session-start hook is in your context, `reviewer` and `builder` are among the Agent tool's types, and `/handoff` and `/away` are in your skills. If any is missing, say exactly what and do nothing else."
     (3) "In the repo (your working folder), run `git pull origin <branch>`; `git merge-base --is-ancestor <sha> HEAD` must succeed, else fetch and find it before asking Adam."
     (4) "Read `.claude/CLAUDE.md`, `docs/process/STATUS.md`, HANDOFF item <N> and `.claude/BACKLOG.md`, then: <the next step>."
   - **The next step is what Adam last asked for, in his words** (copied into the HANDOFF item), never work he didn't ask for (Adam, 2026-12-13: sessions that started on queue work he hadn't asked for burned the usage). For an `/away` run Adam started, it is "read `.claude/commands/away.md` and follow it, with all its limits, as his go". If his ask is done, the step is to report to him and wait.
4. **Check that it started** (Adam, 2026-12-12: he shouldn't be the one to find out): `send_later` 3 minutes, then read its first reply with `list_events` (kinds assistant and result). It must confirm the setup line, the team and the sha. **If its setup is missing, it lost a race:** a prewarmed container can start Claude before the repo is cloned, so it runs in `/home/user` without the repo's `.claude` (seen 3 times on 2026-12-13; a session that waited for the clone started in the repo with everything). It can't recover: rename it `W<N>x · failed start (unused)`, `send_message` it to stop, and start a new one with the same title and prompt, up to 3 tries, then tell Adam. If it is doing anything but the next step, `send_message` it to stop and tell Adam.
5. Tell Adam in two lines: the new session's title with its id, that it is in his Claude app's session list, and what it will do. This session then stops working; archive it only when Adam says so.
