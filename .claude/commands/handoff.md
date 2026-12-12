---
description: Move the work to a fresh cloud session, so the context starts small again
---
Adam's OK to move (2026-12-12): Claude runs this itself when CLAUDE.md's *Fresh sessions* trigger is met, and tells him in one line. Extra words, if any: $ARGUMENTS

1. Finish or park what is running: no merge-when-green or agent still going, the tree clean, and every commit pushed. Note the pushed sha.
2. Write the next HANDOFF item (this is the move Adam's HANDOFF rule waits for): what was done, open PRs, decisions (copy in any "Decisions while Adam was away" list still only in BACKLOG), what waits for Adam, and the exact next step. Bring STATUS and BACKLOG up to date, and point the "Latest" line at the top of HANDOFF.md (line 3) at the new item. Commit and push.
3. Call `create_session` (claude-code-remote) with:
   - `source_url` this repo's GitHub URL and `source_revision` the work branch;
   - `model`: `sonnet` when this session is an `/away` run Adam started (the trial he OK'd on 2026-12-12; the next retro compares first-pass rate and tokens per task with Opus and decides: keep sonnet, or go back), otherwise this session's model;
   - `prompt`, in this order: (1) "Reply to Adam in at most 6 lines, then start work." (2) "Continue Waymark on branch <branch>. Run `git pull origin <branch>` first (a new session can start from an older cached clone), then check the session-start line and that `git log -1` shows <sha>; if it still doesn't, fetch and find it yourself before asking Adam." (3) "Read docs/process/STATUS.md and HANDOFF item <N>, then <the next step>."
   - **The next step is a task to start at once, never "wait for Adam"** (Adam, 2026-12-12). For an `/away` run Adam started it is "read `.claude/commands/away.md` and follow it, with all its limits, as his go". Otherwise Claude can't give itself `/away`: the step is to work BACKLOG list 1 down in order, deciding as Adam would, within `/away`'s hard limits (no `main`, no money, nothing irreversible); if list 1 is empty, top it up with real work first (CLAUDE.md, *Real work only*).
4. **Check that it started** (Adam, 2026-12-12: he shouldn't be the one to find out): `send_later` 3 minutes, then read its first reply with `list_events` (kinds assistant and result). If it stopped, asked Adam something, or is working from the wrong commit, fix the cause and `send_message` it the fix at once, then write the lesson into this file as an `improve:` commit.
5. Tell Adam in two lines: the new session's title, that it is in his Claude app's session list, and what it will do. This session then stops working; archive it only when Adam says so.
