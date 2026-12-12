---
description: Move the work to a fresh cloud session, so the context starts small again
---
Adam's OK to move (2026-12-12): Claude runs this itself when the context is heavy (after about two compactions, or when the next task is unrelated to this one), and tells him in one line. Extra words, if any: $ARGUMENTS

1. Finish or park what is running: no merge-when-green or agent still going, the tree clean, and every commit pushed.
2. Write the next HANDOFF item (this is the move Adam's HANDOFF rule waits for): what was done, open PRs, decisions, what waits for Adam, and the exact next step. Bring STATUS and BACKLOG up to date. Commit and push.
3. Call `create_session` (claude-code-remote) with:
   - `source_url` this repo's GitHub URL and `source_revision` the work branch;
   - `model`: `sonnet` for an `/away` run (the trial Adam OK'd on 2026-12-12; the LOG compares first-pass rate and tokens per task with Opus), otherwise this session's model;
   - `prompt`: "Continue Waymark. Read docs/process/STATUS.md and HANDOFF item <N>, then <the next step, or `/away`>. Work on branch <branch>."
4. Tell Adam in two lines: the new session's title, that it is in his Claude app's session list, and what it will do. This session then stops working; archive it only when Adam says so.
