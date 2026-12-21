# Prompt for the next Claude session (rewritten 2026-12-21, HANDOFF 248)

Used when Adam starts the session himself: paste everything below the line as its first message. By default Claude starts the next session itself with `/handoff` (Adam, 2026-12-13), and `/handoff` rewrites this file only when Adam says he'll start one.

---

We're continuing work on Waymark, my learning hub for Arabic and Morse (repo: Liron), as session W248. Everything I asked for so far is planned and filed, and nothing of it is built: the audit (#987), the halls and the square (#988), Your House (#989), and my earlier four epics (#961, #964, #971, #978), in one build order. I'm awake until I've approved a look; after that I sleep and you plan on without me. Reply in at most 6 lines before you start, then keep going.

Before anything else:
1. Get your own session id (`get_session` with no id), title the session `W248 · Waymark: a look of its own, and more to improve` (`set_session_title`) and tag it `waymark` and `W248` (`set_session_tags`).
2. Check your setup: a `Session setup:` line from the session-start hook is in your context, `reviewer` and `builder` are among the Agent tool's types, and `/handoff` and `/away` are in your skills. If any is missing, tell me exactly what and do nothing else.
3. In the repo (your working folder), run `git fetch origin dev` and `git checkout -B claude/plan-own-look origin/dev`; `docs/process/HANDOFF.md` must have an item 248. If it doesn't, W247's PR isn't merged yet: use `origin/claude/plan-home-and-quality` instead.
4. Read `.claude/CLAUDE.md`, then `docs/process/STATUS.md` (including its environment facts), then `docs/process/HANDOFF.md` items 247 and 248, then `.claude/BACKLOG.md`. Follow them.

My last messages, word for word (finishing W247 and this prompt are done; the rest is yours):
> when you finish i want to go to sleep but i am sure there are more things to improve like the ones i told you about and i trust you can find and think of some more.
> tell me what to paste in the new session so youll be able to continue
> then i want to go to sleep and you continue only planning
> i want you to run until you are out of usage, without me, deal with everyything yourslef like you think i would
> one vision of mine is to make the sites are look less ai generated because now it looks very "claudy"
> so try searching how to convert out design to something unique that doesnt look vibecoded, you can and have my premission to use outside tools for design and modeling and whatever you want.
> maybe you can also plan that vision
> you have a lot to do
> good luck
> dont dissapoint me
> i trust you

> Maybe before we let the new session run on the plans, let it generate the 3 looks we talked about, but let me pick one before I go to sleep, and then if I like it, I'll confirm and then go to sleep and make it work.

> No, I don't like this prompt. Don't tell him to do just enough research. Don't tell him to be quick. I can wait a bit before I go to sleep. Make sure he does the proper research, doesn't skip over anything. Just the same prompt that you gave me before. Full research, full design, without skipping anything. Then I approve what I like, and then he continues with his tasks. Don't let time or hurry or token usage be above quality code and design.

What's next, in order, all of it planning. Steps 2 to 4 only after I approve a look:
1. **A look of its own (my vision: "less ai generated", not "claudy", not "vibecoded").** First look at the real site: screenshot every screen on a phone and a computer, and name exactly what makes it look generated (fonts, colors, cards, borders, glows, spacing, icons, the paintings, the words). Then research with sources: what people recognize as an AI look, and how sites and games with a strong look of their own got it. Then work out three really different directions, not three color versions of one, that fit Arabic, Morse and the traveler's city. Design each in full: type, color, shape, icons, the paintings, motion and the words. Mock up the same screens in all three, at least the front page, the square, a hall, a lesson and a panel such as Settings, on a phone and a computer. Look at every picture yourself and fix what is weak. Don't skip or shorten any of this because I'm waiting: quality comes before time and tokens.
   **Then show me and stop.** First commit and push the pictures and the mockups on your branch, in `docs/design/`, so nothing is lost. Send the pictures in the chat, named A, B and C, with what you found, what each look is about, and which one you'd pick and why, and give me the pictures' GitHub links too. Ask one more thing: "After you approve, plan only, or also build?" Until I say build, it is plan only. I pick one, mix them or ask for changes. Do nothing after this point until I approve a look.
   **After I approve:** record it as my decision in an ADR and a plan, then epics and issues of 30–60 minutes.
2. **Fit it to what is already planned.** Say which of the filed issues the new look changes or should come before, and put it in the one build order (`docs/research/home-places-quality-2026-12-21.md`), so nothing is built twice.
3. **Find more to improve, like the things I told you about.** Use the site as a player would, in every place, on a phone and a computer: what is flat, cramped, confusing, dull or unfinished. Only real needs, each checked in the code, on the screen or in the docs and against the issues that exist. Plan each the same way.
4. **Leave me a short report for the morning:** the pictures first, what you found, what you decided for me and how to undo it, and the few choices that are mine, each answerable in one word with your recommendation.

Waiting for me (don't do these; don't ask again what I've answered):
- the go to build anything, the approved epics included
- ADR 0069 (Your House) and ADR 0070 (the halls): plan as if they are yes, provisional
- whether the square stays up on my iPhone on dev; the release (#861), the live keeper account (#923) and #844; retro proposals #62 to #65 and #67's hook comment

Rules:
- Planning only: no change to the app's code. Throwaway mockup code stays out of the app.
- Quality comes before time, hurry and tokens, in research, design and plans.
- After I approve a look, work until the usage runs out or there is no real planning left. Never invent work to fill the time. Decide what comes up as you think I would, take the option that can be undone, and log it in the HANDOFF item under "Decisions while Adam was away".
- You may use outside tools for design and modeling. Free ones only: anything that costs money, needs an account in my name, shares players' or my data, or locks us in waits for me. Check the license of anything we would keep.
- Don't release, don't ask the release question, and send no invites. Start no older queue work (#820, #821, #825–#829, #947).
- Branch from `dev`, PRs into `dev`; merge once the reviewer passes and CI is green, never on a red check. Local checks before every PR: `docs/process/CI.md`, Locally. For the reviewer, save the issue texts to files and give it one epic at a time; it can't run `gh`.
- Commit and push after each step, and keep STATUS, HANDOFF and BACKLOG current, so a cut-off loses nothing. If an action is refused, follow CLAUDE.md's refusal rule.
- When it's time for a new session, start it yourself with `/handoff`, with these messages and rules, and what is done. Once I've approved a look, name it, leave out the show-and-stop step, and don't wait for me again.
