# Prompt for the next Claude session (rewritten 2026-12-09)

Paste this as the first message of a new session. The songs eval's video ids are not in git (the eval's rule); Adam's copy of the prompt carries them.

---

We're continuing work on Waymark, my learning hub for Arabic and Morse (repo: Liron). v1.15.0 is live; `dev` is ahead with the songs (15.1–15.5, switched off until their keys and eval), the weekly league, the Signal Tower fix and weekly encrypted backups. Branch from `dev` and open PRs into `dev`. Merge your own PRs into `dev` once CI is green and the reviewer passes, with `scripts/merge-when-green.sh` (docs/process/CI.md); never merge a red check.

Before anything else, read `.claude/CLAUDE.md`, then `docs/process/STATUS.md` (including its environment facts), then `docs/process/HANDOFF.md` from item 222 on (225 is the latest), then `.claude/BACKLOG.md`. Follow them.

What's next, in order:

1. **The songs eval (#525).** This environment has `GEMINI_SONGS_API_KEY` and `SONGS_ANTHROPIC_API_KEY` (check they're set without printing them). Write the songs list below to a file outside the repo and run `ANTHROPIC_API_KEY="$SONGS_ANTHROPIC_API_KEY" GROQ_API_KEY="$GROQ_KEY" node scripts/song-eval.ts <file>`. Report the pass marks; put the real cost per song in RUNNING.md ("Songs"); close #525 if it passes, or find the cause if not. Each $5 monthly cap (Gemini, Claude) limits spending.
2. **Then tell me to delete** those two environment variables (and the `api.vercel.com` network secret, if it's still there), and ask me for the go on the songs release (15.6, v1.16.0). When I say go, follow the Standing OK in CLAUDE.md.
3. **Retro 6 is due** (10 or more tasks since retro 5): run `/retro`, apply the small proposals, and ask me about the rest.
4. **Email (Resend):** when I say I've signed up at resend.com, ask for a Resend API key with the secure form, add waymarrk.com in Resend, set both Supabase projects' SMTP through the Supabase token (a network secret for `api.supabase.com`), and give me the DNS lines to paste in Vercel → Domains. Steps: RUNNING.md, "Email"; ADR 0062.
5. Then work the backlog in order, and when nothing is left that doesn't need me, look for real gaps, bugs and missing tests, and fix them.

Rules:
- Before every PR, run the tester's local checks (`.claude/agents/tester.md`): `tsc -b`, eslint, prettier and the whole vitest suite (`--maxWorkers=2`), plus Playwright (`--trace off`) on the specs a code change touches; the whole browser suite only for release PRs. CI runs everything on every PR and is the merge gate. Run them in the main checkout, not a worktree (HANDOFF 223).
- If an action is refused, follow CLAUDE.md's refusal rule. Never call something impossible before researching it.
- Ask me before anything that costs money, shares data or locks us in. If I'm away, decide as I would, log it, and keep going.
- Keep STATUS, HANDOFF and BACKLOG current, and update them before you stop.

Songs list (not in git; a JSON array of `{"video":"<11-char YouTube id>","lrclibId":<n>}`). If the line below still says SONGS_LIST_HERE, ask Adam for the list instead of running the eval:
SONGS_LIST_HERE
