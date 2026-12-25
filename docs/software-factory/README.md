# The software factory

How an idea becomes live software when AI agents do the building, and a person decides what to build and when it goes live. One picture, one screen: the workflow, who runs where, the agents and their models, what watches it, and the rules.

![The software factory: from an idea to live software. The workflow, the architecture, the agents, what watches it, and the rules. The same content is written out below the picture.](factory.png)

## The picture in words

**The workflow**, eleven steps in one line:

1. **Idea.** The owner says it, at any time.
2. **Saved.** The front desk saves it in the owner's words. Oldest goes first.
3. **Plan.** The lead researches, writes a one-page plan and splits it into small tasks.
4. **Build.** A team of agents, each in its own copy of the code. Researcher: facts. Designer: looks. Tester: writes the test steps first. Builder: code and tests.
5. **Checks** (automatic). Code, database, browser. Quick ones on a draft, all of them once a script marks it ready.
6. **Review.** The reviewer reads every change with fresh eyes.
7. **Play.** The tester plays it in the real app, if users see the change.
8. **Merge gate** (automatic). Did all of it pass on this exact version?
9. **Test site.** It is checked again, and the front desk reports with a link to try.
10. **Release?** The owner decides.
11. **Live.** Released to users.

Anything that fails in steps 5 to 8 goes back to Build. If the owner says "not right", it goes back to be fixed, and the correction becomes a new rule or check.

**The architecture.** The owner talks to one front desk chat. It opens and watches up to three work chats, each on its own machine, each with one lead and at most four agents at once, so at most twelve agents. Chats never talk through each other's machines. They meet in shared places: GitHub (requests, code, checks), the test site and the live site, each with its own database.

**What watches it.**

- All the time: a watcher script looks for stuck work.
- Every hour: the front desk wakes or replaces a stalled chat.
- Every two hours: the work done is compared with the usage spent.
- Once a day: one change to the factory. The next day's numbers decide whether it stays.

**The agents.**

| Role | What it does, and may not | Model | How many at once |
|---|---|---|---|
| Front desk | Takes requests, opens chats, reports. Never builds. | Opus | 1 |
| Lead | Plans, assigns, merges. Never writes app code. | Opus | 1 per work chat |
| Researcher | Facts, prices, licenses. | Sonnet | shared limit |
| Designer | Pictures and layouts. | Opus | shared limit |
| Builder | Code with its tests, one builder per task. Never merges. | Sonnet | shared limit |
| Tester | Writes the test steps, then plays the app. | Sonnet | shared limit |
| Reviewer | The gate: reads every change. Never fixes what it reviews. | Sonnet | shared limit |

The shared limit: at most four at once in a chat, of all kinds together.

**The rules.** Only the owner releases. At most four agents a chat. Nobody pushes straight to the shared code. Nothing merges without review, play and green checks (play: if users see the change).

## Change it

`factory.svg` is the source, laid out by hand on a 1920 by 1080 grid. Its text is real text, so edit it in any text editor, and change the words above to match. The font, [Inter](https://github.com/rsms/inter) (SIL Open Font License 1.1), is inside the file, with English letters and punctuation only.

Then make `factory.png` again, from this folder, with [Playwright](https://playwright.dev/) and its Chromium installed:

```bash
node -e 'require("playwright").chromium.launch().then(async b => { const p = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 }); await p.goto("file://" + process.cwd() + "/factory.svg"); await p.screenshot({ path: "factory.png" }); await b.close() })'
```

This folder stands alone and can be copied to another repository as it is.

## Drawn the way others draw theirs

One line from left to right, a gate as a diamond, a dashed line for what goes back, and few colors, as in [Anthropic's agent workflows](https://www.anthropic.com/engineering/building-effective-agents) and [GitLab's pipelines](https://docs.gitlab.com/ci/pipelines/pipeline_architectures/). The key follows the [C4 model's advice](https://c4model.com/diagrams/notation) that every diagram has one.
