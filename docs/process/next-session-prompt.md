# Prompt for the next Claude session (rewritten 2026-12-13, HANDOFF 236)

Used when Adam starts the session himself: paste everything below the line as its first message. By default Claude starts the next session itself with `/handoff` (Adam, 2026-12-13), and `/handoff` rewrites this file only when Adam says he'll start one.

---

Continue Waymark (repo Liron) as session **W237**.

1. First, title this session: get your own session id from `get_session` (claude-code-remote, called with no session id), then call `set_session_title` with that id and `W237 · Waymark: admin dashboard #843 → #851 → #860`, and `set_session_tags` (`session_ids` [that id], `add` `["waymark", "W237"]`). If those tools aren't there, tell me and I'll name it.
2. Check your setup before anything else. All three must be true: a `Session setup:` line from the session-start hook is in your context; `reviewer` and `builder` are among the Agent tool's types; `/handoff` and `/away` are in your skills. If any is missing, the session started before the repo was cloned (a race on a prewarmed container): tell me exactly what's missing and do nothing else.
3. In the repo (your working folder): `git fetch origin claude/compaction-rule && git switch claude/compaction-rule && git pull origin claude/compaction-rule`, then `git merge-base --is-ancestor bca156d HEAD` must succeed.
4. Read `.claude/CLAUDE.md`, `docs/process/STATUS.md`, HANDOFF item 236 and `.claude/BACKLOG.md`, and follow them.
5. Then do what I asked, and nothing else: the admin dashboard. First re-review PR #894 (`claude/compaction-rule` into dev) with `reviewer`, fix what it finds, and merge it once CI is green. Then build #843 (Accept sends the invite email), then #851, then #860, each as its own PR into dev, built by `builder`, reviewed by `reviewer`, the local checks passing, and merged only when CI is green. #861 (the release) waits for me.
6. When it's time for a new session (CLAUDE.md, *Fresh sessions*), start it yourself with `/handoff`, until I say I'll start one myself.

Reply to me in at most 6 lines before you start.
