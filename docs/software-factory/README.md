# The software factory

How an idea becomes live software when AI agents do the building, and a person decides what to build and when it goes live. One picture, one screen: the workflow, who runs where, the agents and their models, the monitor, and the rules.

![The software factory: from an idea to live software. The workflow, the architecture, the agents, the monitor, and the rules. The same content is written out below the picture.](factory.png)

## The picture in words

**The workflow**, eleven steps in one line. Under each: who does what, what comes out, and when it goes on.

| Step | Who does what | What comes out | It goes on when |
|---|---|---|---|
| 1 Idea | The owner says it, at any time, even mid-work. | A request in plain words | It is saved |
| 2 Saved | The front desk saves it in the owner's exact words. Only the owner moves one up. | A request on GitHub, with its place in line | It is the oldest not waiting for the owner |
| 3 Plan | The lead researches, writes one page, notes the choices made, and splits it into small tasks. | One page: what users will see, 5 to 10 checks to prove it, what is left out; and the tasks | Each of the owner's words is covered |
| 4 Build | A team of agents, each task in its own copy and branch. Researcher: facts. Designer: looks. Tester: test steps, written first. Builder: code and tests. | A draft change | The quick checks are green |
| 5 Checks | Automatic: code, database, and of the browser tests only the changed ones. | Green or red | The code checks are green |
| 6 Review | The reviewer reads that exact version with fresh eyes. | A pass, or a list of findings | It is a pass |
| 7 Play | The tester plays it in the real app, on a phone and a computer screen, if users see the change. | A pass, or what broke | It is a pass |
| 8 Merge gate | The lead marks it ready, which runs every test. A script asks: did review, play and checks pass on it? If the shared code moved on, both are tested together. | The change is in the shared code | The answer is yes |
| 9 Test site | Automatic: the full checks run again on the shared code. When they are red, only a repair may merge. | The front desk's report, with a link to try | The checks are green |
| 10 Release? | Nothing is released without the owner's word. | A yes, or "not right" | The owner says yes |
| 11 Live | The live site, with its own database. First the release gets every test, a review and a play once more. | Released to users | Done: it is live |

A fault in steps 5 to 9 goes back to Build. If the owner says "not right", it goes back to be fixed, and the correction becomes a new rule or check.

**The architecture.** The owner talks to one front desk chat. Behind it a dispatcher chat opens and watches the work chats, each on its own machine, each with one lead and at most four agents at once. More can join if needed; the owner sets how many. Today it is three chats and up to twelve agents. Chats share no machine: they meet on GitHub (requests, code, checks) and message each other. From GitHub the code goes to the test site, and from there to the live site, each with its own database.

**The agents.**

| Role | What it does, and may not | Model | How many at once |
|---|---|---|---|
| Front desk | Takes requests, plans them, reports. Never builds. | Opus 5.6 | Only one |
| Dispatcher | Opens, watches and replaces the work chats, deals out the tasks. Never builds. | Opus 5.6 | Only one |
| Lead | Plans, assigns, merges. Never writes app code. | Opus 5.6 | One per chat |
| Researcher | Facts, prices, licenses. | Sonnet 5.6 | Shared limit |
| Designer | Pictures and layouts. | Opus 5.6 | Shared limit |
| Builder | Code with its tests. Never merges. | Sonnet 5.6 | One per task, shared limit |
| Tester | Writes the test steps first, then plays the app. | Sonnet 5.6 | Shared limit |
| Reviewer | The gate: reads every change. Never fixes what it reviews. | Sonnet 5.6 | Shared limit |
| Planner | Decides what goes in which release, and by when, strictly. Never cuts tests or review to make a date. The dispatcher runs it. | Sonnet 5.6 | Shared limit |
| Fact checker | Tests whether a new chat has its facts right. Only reads and reports, never edits the memory. | Sonnet 5.6 | Shared limit |
| Judge | Compares how the team worked on two days without knowing which is which. Only reads and reports. | As the reviewer | Shared limit |

The shared limit: at most four of these at once in a chat, of all kinds together.

**The monitor.** There is no separate monitor agent: the dispatcher watches, with a script and two timers, and the front desk checks on the dispatcher.

| How often | Who | What it reads | What it does |
|---|---|---|---|
| Every 5 minutes | Watcher script | Each chat's reports, and whether the shared code is green | Sorts chats: working, finished, waiting, forgotten, stuck or silent; wakes the dispatcher on anything newly wrong |
| Every hour | Dispatcher | Is each chat alive and moving; what stands still, and why | Wakes, corrects or replaces a chat; a full chat hands over to a fresh one |
| Every two hours | Dispatcher | Per chat, and per agent where the data shows it: work done, usage, progress, waiting | Stops waste at once; the planner brings the release plan up to date |
| Once a day | Dispatcher | The biggest waste | One change to the factory; it stays only if its number got better by the next day; a looser rule waits for the owner's yes |

**The rules.** The owner decides releases, money, new looks and anything irreversible. No agent merges without green checks, a review and, if users see it, a play. No agent pushes straight to the shared code.

## Change it

`factory.svg` is the source, laid out by hand on a 1920 by 1080 grid. Its text is real text, so edit it in any text editor, and change the words above to match. The font, [Inter](https://github.com/rsms/inter) (SIL Open Font License 1.1), is inside the file, with English letters and punctuation only, and so is its license.

Then make `factory.png` again, from this folder, with [Playwright](https://playwright.dev/) and its Chromium installed:

```bash
node -e 'require("playwright").chromium.launch().then(async b => { const p = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 }); await p.goto("file://" + process.cwd() + "/factory.svg"); await p.screenshot({ path: "factory.png" }); await b.close() })'
```

This folder stands alone and can be copied to another repository as it is.

## Drawn the way others draw theirs

One line from left to right, a gate as a diamond, a dashed line for what goes back, and few colors, as in [Anthropic's agent workflows](https://www.anthropic.com/engineering/building-effective-agents) and [GitLab's pipelines](https://docs.gitlab.com/ci/pipelines/pipeline_architectures/). The key follows the [C4 model's advice](https://c4model.com/diagrams/notation) that every diagram has one.
