# Prompt for the next Claude session (rewritten 2026-12-09)

Paste this as the first message of a new session. The songs eval's video ids are not in git (the eval's rule); Adam's copy of the prompt carries them.

---

We're continuing work on Waymark, my learning hub for Arabic and Morse (repo: Liron). v1.16.0 is live: the songs (the singer's corner), the weekly league (hidden until a friend), weekly encrypted backups and the Signal Tower fix. Branch from `dev` and open PRs into `dev`. Merge your own PRs into `dev` once CI is green and the reviewer passes, with `scripts/merge-when-green.sh` (docs/process/CI.md); never merge a red check.

Before anything else, read `.claude/CLAUDE.md`, then `docs/process/STATUS.md` (including its environment facts), then `docs/process/HANDOFF.md` from item 228 on (230 is the latest), then `.claude/BACKLOG.md`. Follow them.

What's next, in order:

1. **Measure songs heard by ear.** This environment has `GEMINI_SONGS_API_KEY` and `SONGS_ANTHROPIC_API_KEY` (check they're set without printing them). Run the 8-song eval with LRCLIB's lyrics withheld, through the app's two-listen path (HANDOFF 230), and report word error and timing; tune that path if it's poor. About $1.50.
2. **Paste the lyrics:** an optional box for a song LRCLIB lacks; pasted lyrics go through the same snapping. Never send lyrics to LRCLIB.
3. **More lyrics sources:** research only, then bring me the facts.
4. **Email (Resend):** when I say I've signed up at resend.com, ask for a Resend API key with the secure form, add waymarrk.com in Resend, set both Supabase projects' SMTP through the Supabase token (a network secret for `api.supabase.com`), and give me the DNS lines to paste in Vercel → Domains. Steps: RUNNING.md, "Email"; ADR 0062.
5. Then work the backlog in order, and when nothing is left that doesn't need me, look for real gaps, bugs and missing tests, and fix them.

Rules:
- Before every PR, run the tester's local checks (`.claude/agents/tester.md`): `tsc -b`, eslint, prettier and the whole vitest suite (`--maxWorkers=2`), plus Playwright (`--trace off`) on the specs a code change touches; the whole browser suite only for release PRs. CI runs everything on every PR and is the merge gate. Run them in the main checkout, not a worktree (HANDOFF 223).
- If an action is refused, follow CLAUDE.md's refusal rule. Never call something impossible before researching it.
- Ask me before anything that costs money, shares data or locks us in. If I'm away, decide as I would, log it, and keep going.
- Keep STATUS, HANDOFF and BACKLOG current, and update them before you stop.

Songs list (not in git; a JSON array of `{"video":"<11-char YouTube id>","lrclibId":<n>}`). If the line below still says SONGS_LIST_HERE, ask Adam for the list instead of running the eval:
SONGS_LIST_HERE
