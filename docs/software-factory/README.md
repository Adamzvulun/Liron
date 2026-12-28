# The software factory

How an idea becomes live software when AI agents do the building, and a person decides what to build and when it goes live. Four pictures, each with one question. The same content is written out below each.

1. [The bigger picture](#1-the-bigger-picture): the whole factory at a glance.
2. [The way of one change](#2-the-way-of-one-change): each step, and which tests run where.
3. [The team](#3-the-team): who does what, and what each may not do.
4. [How it stays good and lean](#4-how-it-stays-good-and-lean): what watches, the limits, the outsiders and the numbers.

The pictures show the factory on December 28, 2026. A circle, half of it filled, means **being built**: agreed, but not in use yet. In the words below it reads *(being built)*, and [the last table](#being-built) says how it works until then.

## 1. The bigger picture

![The software factory at a glance. Idea, plan, build, checks, a gate that asks if all passed, test site, the owner’s decision to release, and live. What fails goes back to the build. The same content is written out below the picture.](1-the-bigger-picture.png)

A person says what to build and when it goes live. AI agents plan it, build it and check it.

| Step | Who | What happens |
|---|---|---|
| Idea | The owner | Says what is wanted, in plain words, at any time. |
| Plan | Front desk | Saves the exact words and writes a one-page plan: what users will see, and what will prove it. |
| Build | Team of agents | Up to four at once: facts, designs, test steps, and the code with its tests. |
| Checks | Three checks: tests, review, play | Tests run by themselves. A reviewer reads the change. A tester tries what users will see in the real app. |
| All passed? | A script | Asks if this exact version passed every check it needs. Only then does it join the shared code. |
| Test site | Automatic | Shows the shared code. The owner gets a report, and a link to try it. Every test runs again every three hours *(being built)*. |
| Release? | The owner | Nothing is released without the owner’s word. At most one a day *(being built)*. |
| Live | Live site | Every test, a review and a play pass once more. Then users have it. |

What fails goes back to Build. “Not right” from the owner goes back too, and the correction becomes a new rule or check.

**Who does it.** The owner talks to one chat, the front desk. The dispatcher opens the work chats and hands out the work. Each work chat has a machine of its own, a lead, and at most four agents beside it. The chats meet on GitHub, where the requests and the code are.

**What keeps it good.** A watcher script looks at every work chat every five minutes and tells the dispatcher when one is stuck. Outside auditors ask of everything why it is needed, and what has no answer is cut. Blind judges compare two days of work without knowing which is which. Limits hold the tests, the team’s own tools and the releases a day *(being built)*.

**Only the owner decides** what is built and what comes first, every release, money and sharing data, a new look, anything that can’t be undone, permissions and who is on the team, and any rule that gets looser.

## 2. The way of one change

![Eleven steps from top to bottom, from an idea to live, each with who does what, what comes out, when it goes on, and which tests run where. What fails goes back to step 4, Build. The same content is written out below the picture.](2-the-way-of-one-change.png)

| Step | Who does what | What comes out | It goes on when | Which tests run, and where |
|---|---|---|---|---|
| 1 Idea | The owner says it in plain words, at any time, even mid-work. | A request | It is saved | |
| 2 Saved | The front desk saves the owner’s exact words. Oldest first; only the owner moves one up. | A request on GitHub, with its place in line | At once: the plan doesn’t wait for its turn | |
| 3 Plan | The front desk or a lead writes one page, notes the choices made, and splits it into small tasks. | What users will see, what proves it, what is left out | It is the oldest request that isn’t waiting for the owner | None yet. A script refuses to build what has no plan. |
| 4 Build | The team, each task in a copy of its own. If users will see it, the tester writes the test steps first. Then the builder writes the code. | A draft change: code with its tests | The quick checks pass, and it is sent to GitHub | On the team’s machine: the quick checks, and the browser tests of that part of the app. |
| 5 Checks | GitHub tests the draft by itself. | All tests pass, or what failed | All pass | On GitHub: code and database tests, the changed browser tests five times each, and small planted bugs, which the tests must catch. Those bugs, and the tests of the team’s own tools, only where the change can matter *(being built)*. |
| 6 Review | The reviewer reads exactly this version with fresh eyes: is it right, safe and tested? It starts beside the checks, not after them *(being built)*. | A pass, or a list of findings | It is a pass | Only one that settles a doubt. |
| 7 Play | The tester uses it in the real app, on a phone and a computer screen, if users will see the change. | A pass, or what broke and how to see it | It is a pass | None: GitHub runs them *(being built)*. |
| 8 Merge gate | A script asks: did the review, the play, if users will see it, and the full run of tests pass on exactly this version? | The change is in the shared code | Every answer is yes | On GitHub, the full run: code, database and browser tests; the code tests again if the shared code moved on. At most 1,200 browser tests, no repeats of the draft’s *(being built)*. |
| 9 Test site | The test site shows the shared code. If a test fails there, only a repair may go in, within 30 minutes. | The front desk’s report, with a link to try | All tests pass | On GitHub: every test, on phone and computer, every three hours if something changed, and before a release *(being built)*. |
| 10 Release? | The owner decides. Nothing is released without a yes. At most one a day, unless something is broken for users *(being built)*. | A yes, or “not right” | It is a yes | |
| 11 Live | A lead writes the release notes. A backup of users’ data is made before it goes live. The release is made in a copy of its own, so that other work goes on *(being built)*. | Released to users | Done: it is live | On GitHub: every test, on phone and computer. Then a review and a play once more. |

What fails in steps 5 to 9 goes back to step 4. If the owner says “not right” in step 10, it goes back to step 4 too, and the correction becomes a new rule or check.

A change only to documents, tests or the team’s rules takes a shorter way: its review runs beside the tests. The gate asks the same of it.

## 3. The team

![On the left the chats, each on a machine of its own, which meet on GitHub. On the right the eleven roles, with what each does, what it may not do, and its model. At the bottom, how a chat hands over. The same content is written out below the picture.](3-the-team.png)

**The chats and their machines.** A chat is one long talk with an AI. Each has a machine of its own.

- **The owner talks to one chat,** the front desk. It asks what only the owner can decide. A private dashboard shows how the work stands.
- **The dispatcher opens the work chats** and gives each its own part, so that no two change the same files. Three are at work now; more only if the owner says so.
- **A work chat has one lead and at most four agents beside it.** Finished work comes before new work; within the four, every place is used.
- **The front desk keeps a memory** of what the owner said and what is in hand. It is private; the requests, the plans and the code are on GitHub for all to read.

**The roles.** At most four at once in one work chat, beside the lead, from the researcher down.

| Role | What it does | What it may not do | Model |
|---|---|---|---|
| Front desk | Talks to the owner: saves, plans, reports. | Never builds. | Opus 5.6 |
| Dispatcher | Opens, watches and replaces the work chats. | Never builds. | Opus 5.6 |
| Lead | Plans the tasks, briefs the agents, merges. | Never writes app code, never merges past the gate. | Opus 5.6 |
| Researcher | Finds facts, prices and licenses. | Never sends private details to outside services. | Sonnet 5.6 |
| Designer | Draws screens in the approved look. | Never picks a new look for the owner. | Opus 5.6 |
| Builder | Writes code with its tests, one task each. | Never merges, adds no outside code unasked. | Sonnet 5.6 |
| Tester | Writes the test steps, then uses the real app. | Never changes the app. | Sonnet 5.6 |
| Reviewer | Reads every change with fresh eyes. | Never fixes what it reviews. | Sonnet 5.6 |
| Planner | Says what goes in which release, in the owner’s order. With no deadlines *(being built)*. | Never cuts tests or review to be ready sooner. | Sonnet 5.6 |
| Fact checker | Tests if a chat has its facts right, only when one is replaced or cleared *(being built)*. | Never edits the memory. Only reads and reports. | Sonnet 5.6 |
| Judge | Compares two days of work, blind, in threes. | Never told which day is the newer. Only reads. | Sonnet 5.6 |

**How they hand over**

- **From agent to agent.** The lead’s brief says what to do, what is known and what done looks like. What the reviewer or the tester finds goes back to the builder, not to the owner.
- **A work chat that is full.** Its older text is summed up. After the second time it puts its work and its next step on GitHub and stops. A new chat goes on from there.
- **The front desk and the dispatcher.** A new one takes over only with twenty questions on the work right. The front desk can also clear itself and go on from its memory; the first three times are tested.
- **A work chat that dies.** Unfinished work is copied to GitHub every five minutes. The watcher finds the dead chat, and a new one goes on from the copy.

## 4. How it stays good and lean

![Four panels: what watches and how often, the limits, the outside auditors and blind judges, and the numbers before, the goal, and after. The same content is written out below the picture.](4-good-and-lean.png)

**What watches**

| How often | Who | What it does |
|---|---|---|
| Every change | Merge gate | Lets nothing in without passed tests, a review and, if users will see it, a play. |
| Every change | Planted bugs | Puts in small bugs, which the tests must catch. Only where the change can matter *(being built)*. |
| Every five minutes | Watcher script | Sees who is stuck or silent, and if the shared code fails a test. Then it wakes the dispatcher. |
| Every four hours *(being built)* | Dispatcher | Looks at what stands still and why. It wakes, corrects or replaces a chat. |
| Every week | Backup | Keeps a locked copy of users’ data. One is made before every release, too. |
| Every week *(being built)* | The team | Puts in one batch of changes to the factory. The blind judges say if it helped. |

**The limits**

| What | At most | And then |
|---|---|---|
| Agents at once in a work chat | Four, beside the lead | A new task waits for a free place |
| A chat that has filled up | Twice | It hands over to a new chat |
| Failed tests on the shared code | 30 minutes | The change that broke it is taken out, if known; if not, the owner is asked |
| Browser tests in one full run *(being built)* | 1,200 | A check fails; only the owner may raise it |
| Size of the team’s own tools *(being built)* | What is left after the cuts | A check fails; new replaces old |
| Changes to the factory *(being built)* | One batch a week | Only what is broken or unsafe goes first |
| Releases *(being built)* | One a day | Only something broken for users goes first |
| Work that isn’t for users *(being built)* | One change in five, each week | The team’s own tools wait |

**The outsiders.** Those who built the factory don’t judge it. Outsiders do, without the team’s opinions.

- **Outside auditors ask why of everything.** Eight of them, two for each of four areas: tests, the way of a change, rules, and the chats. Of each thing they ask what it costs and what it has caught. What no fact answers is cut. Then new auditors look at what is left, until there is nothing left to cut *(being built)*.
- **Blind judges compare two days.** Three of them, each alone, get the records of two days, called A and B by a coin toss. They say which is better and don’t know which day is newer. A change that didn’t make it better comes out.
- **December 26 against December 28:** all three judges chose the later day. One of them had guessed which it was, so two votes count.
- **What the auditors let stand, because it caught something:** the review (on December 28 it sent back 20 of 46), the full run of tests (8 of 95 failed) and the tests of a draft (20 of 183 failed).
- **What goes** *(being built)*: the evaluation twice a day, the daily memory test, the release deadlines, tools and tests nobody needs.

**The numbers, before and after**

| What | Before | Goal | After |
|---|---|---|---|
| Browser tests in one full run | 7,308 | At most 1,200 | Measured when it is in |
| Machine minutes of one full run | 157 | At most 50 | Measured when it is in |
| Machine minutes of tests on the shared code, in 40 hours | 9,756 | Only every three hours | Measured when it is in |
| Minutes that finished work stood still for release notes, on December 26 | 1,219 | None | Measured when it is in |
| The team’s own tools among finished changes, in two days | About 37 of 62 | At most one in five | Measured when it is in |
| Test runs on GitHub for one finished change, on December 26 | 4.9 | 2.5 | 3.3 on December 28 |

Machine minutes are the time of all of GitHub’s computers, added up. A browser test on a computer and on a phone counts as two. December 28 is measured until 12:53 UTC; its changes were smaller, so part of that gain may come from there.

## Being built

| What | Until then |
|---|---|
| Every test on the shared code every three hours, and before a release | After every change that goes in |
| At most one release a day, made in a copy of its own | No limit, and changes for users wait while the release notes are finished |
| The review beside the checks | It starts when the checks have passed |
| Planted bugs and tests of the team’s own tools only where the change can matter | On every change |
| The tester runs no browser tests again | The tester also runs those near the change |
| At most 1,200 browser tests in a full run, no repeats of the draft’s | No limit, and the changed ones run five times again |
| The dispatcher’s look every four hours | Every hour |
| One batch of changes to the factory a week, and at least four of five changes for users | At most one change to the factory a day |
| A limit on the size of the team’s own tools | None |
| A release plan without deadlines | Each release has one |
| The memory is tested only when a chat is replaced or cleared | Every day too |
| The evaluation twice a day goes | Its timer is off, its rule still stands |
| New auditors look again until nothing is left to cut | One round, with eight auditors, has been held |
| Tools and tests nobody needs go | They are still there |

## Change it

The four `.svg` files are the source, on a grid of 1920 by 1080. Their text is real text, so edit them in any text editor, and change the words above to match. Keep text at 16 pixels or more. The font, [Inter](https://github.com/rsms/inter) (SIL Open Font License 1.1), is inside each file, with English letters and punctuation only, and so is its license.

**When something being built is in,** delete the line with `class="built"` that stands beside its text. When all of it is in, this takes out every mark, and its place in the key:

```bash
sed -i '/class="built"/d' *.svg
```

Then make the four `.png` files again, from this folder, with [Playwright](https://playwright.dev/) and its Chromium installed:

```bash
node -e 'require("playwright").chromium.launch().then(async b => { const p = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 }); for (const f of fs.readdirSync(".").filter(f => f.endsWith(".svg"))) { await p.goto("file://" + process.cwd() + "/" + f); await p.screenshot({ path: f.replace(".svg", ".png") }) } await b.close() })'
```

This folder stands alone and can be copied to another repository as it is.

## Drawn the way others draw theirs

One line from the idea to live, a gate as a diamond, a dashed line for what goes back, and few colors, as in [Anthropic's agent workflows](https://www.anthropic.com/engineering/building-effective-agents) and [GitLab's pipelines](https://docs.gitlab.com/ci/pipelines/pipeline_architectures/). The key follows the [C4 model's advice](https://c4model.com/diagrams/notation) that every diagram has one.
