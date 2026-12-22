---
description: Move the work to a fresh cloud session, so the context starts small again
---
Adam's OK to move (2026-12-12): Claude runs this itself when CLAUDE.md's *Fresh sessions* trigger is met, and tells him in one line. **Claude starts the new session itself by default (Adam, 2026-12-13), until Adam says he'll start one;** then do steps 1–2, write the prompt (*The prompt*, below) into `docs/process/next-session-prompt.md` (with one more item at the top of its *Before anything else* list: the session gets its own id from `get_session` with no id, then titles itself `W<N> · …` with `set_session_title` and tags itself with `set_session_tags`), push, and tell him it's ready to paste. Extra words, if any: $ARGUMENTS

1. Finish or park what is running: no merge-when-green or agent still going, the tree clean, and every commit pushed. Note the pushed sha.
2. Write the next HANDOFF item (this is the move Adam's HANDOFF rule waits for): what was done, open PRs, decisions (copy in any "Decisions while Adam was away" list still only in BACKLOG), what waits for Adam, and the exact next step. Bring STATUS and BACKLOG up to date, and point the "Latest" line at the top of HANDOFF.md (line 3) at the new item. Commit and push.
3. Call `create_session` (claude-code-remote; a scheduled task's session can't push, tried 2026-12-13) with:
   - `source_url` **exactly what `git remote get-url origin` prints here, letter case included** (`liron` and `Liron` are different folders to a saved container, and the wrong one starts without the repo; 2026-12-21), and `source_revision` the work branch;
   - `title` `W<N> · Waymark: <the next step in a few words>` and `tags` `["waymark", "W<N>"]`, N the HANDOFF item it will write (this item + 1) (Adam, 2026-12-13: he tracks sessions by id);
   - `model`: `sonnet` for an `/away` run Adam started (the trial he OK'd on 2026-12-12), otherwise this session's model;
   - `prompt`: *The prompt*, below, filled in.
   - **What's next is what Adam last asked for, in his words** (copied into the HANDOFF item), never work he didn't ask for (Adam, 2026-12-13: sessions that started on queue work he hadn't asked for burned the usage). For an `/away` run Adam started, it is "read `.claude/commands/away.md` and follow it, with all its limits, as his go". If his ask is done, the step is to report to him and wait.
   - **Adam's message in flight goes along word for word** (Adam, 2026-12-14: a prompt that came just before the compaction that set off the move was dropped by the new session). Any message of his not yet fully done, above all the one that triggered the handoff, is copied whole into the HANDOFF item and into the prompt's *My last message*, each part marked done or not done. If a compaction left only its summary, copy that and mark it "from the summary, not verbatim".
   - **A question goes along only if Adam hasn't answered it** (Adam, 2026-12-14: "Go, no invites yet" picked the release plan's option b, and W239 asked again). Before carrying an open question, match each of his messages to its options and record an answer in BACKLOG, the plan and STATUS.
   - **A chain is at most 8 sessions,** each started by the one before (HANDOFF 256). The 8th doesn't call `create_session`: it writes *The prompt* into `docs/process/next-session-prompt.md`, pushes and tells Adam to paste it, as in the pasted start above, with its title-and-tags item. Each HANDOFF item says its place in the chain.
4. **Check that it started** (Adam, 2026-12-12: he shouldn't be the one to find out): `send_later` 1 minute (a failed start shows within 15 seconds; Adam found the last one before the check did), then read its first reply with `list_events` (kinds assistant and result). It must confirm the setup line, the team and the sha. **If its setup is missing,** Claude started in `/home/user` without the repo's `.claude`. Read its `env_manager_log` events first: `stat /home/user/<name>: no such file or directory` means the saved container holds the repo under another letter case, so use the other case in `source_url` (this, not a race, was also W237a's log line on 2026-12-13). It can't recover: rename it `W<N>x · failed start (unused)`, `send_message` it to stop, and start a new one with the same title and prompt, up to 3 tries, then tell Adam. If it is doing anything but the next step, `send_message` it to stop and tell Adam.
5. Tell Adam in two lines: the new session's title with its id, that it is in his Claude app's session list, and what it will do. This session then stops working; archive it only when Adam says so.

## The prompt

One format whoever starts the session (Adam, 2026-12-21: the one he pasted by hand). Written in his voice, complete enough to act on without this chat; an empty *My last message* or *Waiting for me* is left out, and if his ask is done, *What's next* says to report to him and wait. The repo is public and the prompt may be saved in it: no secrets or personal data.

```
We're continuing work on Waymark, my learning hub for Arabic and Morse (repo: Liron), as session W<N>. <Where it stands, 2–4 sentences: what is live, what was just merged into dev, what is open or unverified.> Reply to me in at most 6 lines before you start.

Before anything else:
1. Check your setup: a `Session setup:` line from the session-start hook is in your context, `reviewer` and `builder` are among the Agent tool's types, and `/handoff` and `/away` are in your skills. If any is missing, tell me exactly what and do nothing else.
2. In the repo (your working folder), run `git pull origin <branch>`; `git merge-base --is-ancestor <sha> HEAD` must succeed, else fetch and find it before asking me.
3. Read `.claude/CLAUDE.md`, then `docs/process/STATUS.md` (including its environment facts), then `docs/process/HANDOFF.md` item <N-1>, then `.claude/BACKLOG.md`. Follow them.

My last message, word for word:
> <the message; each part marked done or not done>

What's next, in order, and nothing else:
1. **<Task>.** <What I asked for, what is already known or tried, the files, issue or PR, and what done looks like.>
2. ...

Waiting for me (don't do these; don't ask again what I've answered):
- <item, and what it needs from me>

Rules:
- <The limits I set that still hold, such as "Don't release; send no invites".>
- You plan, brief, check and merge; `builder` builds every issue, and issues that don't depend on each other run at the same time (CLAUDE.md, *You plan, the agents build*). Name the agent for each task in *What's next*.
- Branch from `dev`, PRs into `dev`; merge once the reviewer passes and CI is green, never on a red check. Local checks before every PR: `docs/process/CI.md`, Locally.
- Ask me before anything that costs money, shares data or locks us in. If an action is refused, follow CLAUDE.md's refusal rule.
- Keep STATUS, HANDOFF and BACKLOG current. When it's time for a new session, start it yourself with `/handoff`.
```
