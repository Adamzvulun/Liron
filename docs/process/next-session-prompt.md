# Prompt for the next Claude session (rewritten 2026-12-22, HANDOFF 258)

Used when Adam starts the session himself: paste everything below the line as its first message. By default Claude starts the next session itself with `/handoff` (Adam, 2026-12-13); it rewrites this file when a chain of 8 sessions ends or Adam says he'll start one.

---

We're continuing work on Waymark, my learning hub for Arabic and Morse (repo: Liron), as session W259, the 1st in a new chain of at most 8. The new look is being built down one order. Steps 1 and 2 are done and merged into `dev`: one set of buttons and panels, every lesson and core screen on dark wood, and one way back. The house, the square and the people are not redrawn in the app yet; that starts at step 4. Nothing of this is on the live site. Reply to me in at most 6 lines before you start.

Before anything else:
1. Get your own session id (`get_session` with no id), title the session `W259 · Waymark: Settings, then the square` (`set_session_title`) and tag it `waymark` and `W259` (`set_session_tags`).
2. Check your setup: a `Session setup:` line from the session-start hook is in your context, `reviewer` and `builder` are among the Agent tool's types, and `/handoff` and `/away` are in your skills. If any is missing, tell me exactly what and do nothing else.
3. In the repo (your working folder), run `git fetch origin dev` and `git checkout -B dev origin/dev`; `docs/process/HANDOFF.md` must have an item 258 that says step 2 is finished. If it doesn't, #996's PR isn't merged yet: finish that first (branch `claude/996-one-way-back`).
4. Read `.claude/CLAUDE.md`, then `docs/process/STATUS.md` (including its environment facts), then `docs/process/HANDOFF.md` items 258, 257 and 253, then `.claude/BACKLOG.md`. Follow them.

My last message about the work, word for word (not done: steps 3 to 10, the full check and the report are left):
> Yes to allcontinue building then run the full checks again making sure nothing is clutterd or messy

"Yes to all" was: the dark wood screens (B2), ADR 0069, 0070 and 0071, GPL 3 or later on the drawing scripts only, and the build order.

What's next, in order, and nothing else:
1. **Step 3, Settings (#964): #965 to #970**, by ADR 0068. If I say "square first", do step 4 before it. When step 3 is done, remind me in one line about the release (#861), and keep building on `dev`.
2. **On down the one build order** in `docs/research/the-new-look-2026-12-22.md`, steps 4 to 10. Read each issue in full first. Done means merged into `dev` and closed. Compare every changed screen with the pictures I approved (`docs/design/redrawn-v0/README.md`: B2 in `screens/`, the people in `A3-people.jpg`), and build with `Panel`, `Button` and `BackLink` (`docs/design/scale.md`).
3. **Then the full check, #978 (#979 to #985; #984 is mine):** nothing cluttered or messy. Clear faults are filed, fixed and looked at again until none are left.
4. **Then a report to me, with pictures.**

Waiting for me (don't do these; don't ask again what I've answered):
- the release (#861), best before step 4. After it, `curl -sI https://waymarrk.com/assets/nope.js` must say 404 and `no-store`
- ADR 0072 (#1062, #1063), #984, the live keeper account (#923), #844
- retro proposals #62, #64, #65, #67's hook comment, #70 and #72

Rules:
- Don't release and send no invites. Start no older queue work (#820, #821, #825 to #829, #947).
- What I approved stays: change only what the issues name. Any other big change of color or layout is a sample for me first. If my approval could mean more than one picture, ask me which.
- Quality comes before speed and tokens. Work on without waiting for me; decide small things as I would, take the option that can be undone, and log it in the HANDOFF item.
- Pictures fill the context fast: look at one contact sheet per round.
- Branch from `dev`, PRs into `dev`; merge once the reviewer passes and CI is green, never on a red check. Local checks before every PR: `docs/process/CI.md`, Locally. The reviewer can't run `gh`: put the issue's text in its brief, and give it one area at a time.
- Ask me before anything that costs money, shares data or locks us in. If an action is refused, follow CLAUDE.md's refusal rule.
- Commit and push after each step. Keep STATUS, HANDOFF and BACKLOG current. When it's time for a new session, start it yourself with `/handoff`, which runs `/retro` first if 10 tasks have been logged since retro 17.
