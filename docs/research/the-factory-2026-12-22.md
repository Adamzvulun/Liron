# The factory: how Adam and Claude work from here

**Status: Adam's go, 2026-12-22 ("Yes to all 4"), with four additions: ideas dropped in at any time, strict order, planning without him, and hours of work across sessions that open by themselves. Being built.**

Adam's ask (2026-12-22): "You are the lead project manager. You are going to build a software factory that you will manage with all the sub-agents, all the roles […] I'm going to tell you stuff to do. You are going to be responsible for the appropriate research, for the appropriate planning, for grilling me. […] Everything fully automated. […] I'm just tired of running after you, making sure you're doing the work. Research. How to do that, and then show me the plan. Also, all the stuff we currently have in the GitHub, figure out what we need, what we don't need. […] don't delete history."

## What went wrong

- About 31 corrections from Adam are on record. The largest group, 11, came from moving the work between sessions: stalls, lost messages, questions asked twice. About 16 of the 31 had a mechanical fix; the usual answer was one more paragraph of rules.
- Rules, logs and process docs reached 134,600 words, with at least 11 contradictions in force.
- The orchestrator stopped using builders for a week. Three retros recorded zero builder calls and none called it a fault.
- The improvement loop made 77 proposals in 17 retros, at roughly 2.1 million tokens (an estimate). 14 made the work better.
- Delegating did not make work faster by itself: 11 issues in 6.1 hours with builders one after another, 13 in 6.2 hours inline. Parallel builders did: about 6 issues in 2 hours on 2026-12-22.

## The team

| Role | Who | Does |
|---|---|---|
| Lead project manager and architect | Claude, the main session | Interviews Adam, plans, decides how, assigns, merges, reports. Doesn't write app code |
| Researcher | agent | Facts, prices, licenses, how others do it |
| Designer | agent (new) | Pictures and layouts, always from what Adam approved |
| Builder | agent, one per issue that can start | Code with its tests, each in its own copy of the repo |
| Tester | agent (new) | Writes the player journeys before seeing the code, then plays them in the real app, phone and desktop |
| Reviewer | agent | Reads each change with fresh eyes. A second pass for accounts, player data and paid services |

Leaves: `architect` (never called in the first 152 logged tasks), `cleanup` (the reviewer does it after a big feature), `agent-architect` and `retro`.

## The flow

1. **Ask.** Adam says it in his own words, at any time, even mid-work. It is saved word for word as a GitHub issue labeled `ask` ([the list](https://github.com/Adamzvulun/Liron/issues?q=is%3Aissue+is%3Aopen+label%3Aask+sort%3Acreated-asc)), and the work in hand goes on.
2. **Its turn.** Asks are taken oldest first; only Adam moves one up. An ask waiting on him is passed over and keeps its place.
3. **Research and a one-page plan.** (Since #1544 this comes soon after the ask is saved, before its turn.) What the player will see, 5–10 checks that prove it, what is left out. Claude decides as Adam would, writes each choice down and goes on to building. "Grill me" brings 3–7 questions first, each with a recommendation; "plan only" stops here.
4. **Build.** Issues, then the tester's journeys, then builders in parallel where their files don't overlap.
5. **Check.** Automatic checks, then the reviewer, then the tester, then `dev`. A failure goes back to the builder without Adam.
6. **Report.** What changed, with pictures and a link to try. The ask closes with proof. A release waits for Adam's word.

Claude stops Adam only for money, shared data, something that can't be undone, a release, choosing a new look from samples, or two readings that lead to different products. Other work goes on meanwhile.

## What is enforced, not remembered

| Guard | How | State |
|---|---|---|
| Claude can't build alone | A hook refuses the main session's edits to app code; builders pass | Tried in a throwaway project: works |
| Claude can't stop while an ask has work it can do | A Stop hook reads the asks | Tried: works. Claude Code lets a stop through after 8 refusals in a row. It must also allow waiting on a running agent: to build and test |
| Work resumes after a usage limit or a stall | An hourly wake-up. Since #1506 it stays when no ask is open, to refresh Adam's dashboard | The scheduling tool exists; recovery from a limit is to be tested |
| No merge without a review of that exact commit | The merge script asks for the reviewer's verdict, and the tester's for a change players see | Built ([CI](../process/CI.md)) |
| No merge on a red check, no direct push to `main` or `dev` | GitHub's own branch rules (free; both branches are unprotected today) | Adam said yes; not on until he imports [the file](../../.github/rulesets/checked-work-only.json) ([#1085](https://github.com/Adamzvulun/Liron/issues/1085)) |

Which ask is in front is worked out by a script, `scripts/asks.sh`, not by memory. The hook on edits also refuses the common shell ways of writing to app code, but it can't see every one.

## Sessions

**Changed on 2026-12-27 (#1648):** the front desk now only talks to Adam, and a second chat, the dispatcher, opens and watches the work sessions. How it works today is in the skill `run-asks`.

Adam, 2026-12-22: "The goal is that you can work autonomously for hours without my input. That means that you need to find a way to open new sessions. […] 300,000 tokens for auto compact is okay."

- **The front desk** is the one chat Adam talks to. It saves asks, interviews him when he wants it, opens the work sessions, checks on them and reports. It never builds, so it stays light.
- **A work session** starts fresh, takes the ask in front, plans its pieces and runs the agents. Compaction stays at 300,000 tokens. After the second one it finishes the step in hand, pushes, writes the next step into the ask and tells the front desk, which opens the next and archives the finished one. Until then it goes on from ask to ask, so Adam's chat list shows two Waymark chats (#1102).
- **Why the front desk opens every one:** the platform lets sessions open each other at most 8 deep (read from the session's own record, `lineage.limit`). A chain runs out; that stopped W258 on 2026-12-22. Opened side by side from one place, they stay 1 deep.
- **Nothing is retold.** A new session's prompt is always the same short text: which ask, and where to read. What it needs is in the ask, its issues and the code.
- **An hourly check** at the front desk replaces a session that stopped or stalled.

What broke before (11 of the 31 corrections): the chain's end, prompts retold by hand, Adam's message lost in the move, sessions that started without the repo's setup, and nobody watching. The setup check stays: a work session that lacks the hooks or the team says so and stops, and the front desk opens another.

## What stays, what is archived, what goes

Archived means moved to `docs/archive/`, still readable.

| | Keep | Archive | Delete (stays in git history) |
|---|---|---|---|
| Rules | `CLAUDE.md`, from 3,279 words to about 900; safety, money and quality rules word for word in meaning | `improve/` | 11 commands, `references/`, the reminder hook, ROSTER |
| Process docs | One-page STATUS, LATER, and the operations manuals (CI, RUNNING, DEPLOY, SUPABASE, FRIENDS, ADDING-A-SUBJECT, release notes), trimmed | HANDOFF, PLAN, ROADMAP, HISTORY, VERSIONS, WORKFLOW, FEATURE-MAP | BACKLOG and TO-PLAN (their live lines become asks), `next-session-prompt.md` |
| Skills | ponytail, graphify | | `typescript-pro`, `architecture-designer` |

Target: about 20,000 live words in place of 134,600, and about 2,000 read at a start.

A correction from Adam becomes an automatic check in the same task, or one line of rule when no check can exist. The rules are reviewed when Adam asks, and that review must remove text.

## GitHub

- **Automatic jobs:** all 7 stay. Each has a live purpose and its last runs passed.
- **Issues:** 105 open. 73 are the new look and its checks: stay. Of the 32 older ones, 3 are epics whose parts are all done (#342, #522, #838): checked, then closed. 8 epics hold only one to four leftovers (#308, #719, #760, #813, #825, #836, #837, #909): the leftovers move to a `later` label and the epics close with a link. Nothing planned is dropped.
- **Labels:** from 54 to about 21: `track:*`, `type:*`, `prio:*`, `needs:adam`, `accessibility`, `later`, and the asks' own five.
- **Branches:** 278 besides `dev`. 254 belong to merged pull requests: compared with what was merged, listed by name and commit in the archive, then deleted, and merged branches delete themselves from then on. The other 24 are looked at one by one; unfinished work stays.

## Building it

Three pull requests, each reviewed: the guards with their tests; the rules, agents and docs; the GitHub tidy-up. Then the new look resumes through the new flow: Settings first (nearly done), then the small fixes, the stations, the people and the square. Pull request #1074's log rows go to the archive; its rule is replaced by the guard.

## How we know it works

Four numbers, on the status page: corrections from Adam, faults found after a merge, time from ask to `dev`, and share of the plan's usage per ask. Looked at after the new look lands.

## Adam's decisions (yes to all four, 2026-12-22)

1. The team becomes five agents plus Claude (his rule says 6 to 10 agents). *Recommended: yes.*
2. The improvement loop ends: retros, proposals, scoreboard (his rule from 2026-11-28). Its hard limits stay: tests, review and safety rules are never weakened. *Recommended: yes.*
3. GitHub refuses unchecked merges on `dev` and `main`. *Recommended: yes.*
4. An hourly wake-up while work is open, which uses a little of his plan each time. *Recommended: yes.*

## Sources

Three reports from 2026-12-22 fed this plan: an audit of this repo's own history, a study of agent software factories, and the current Claude Code documentation. Main outside sources: [Vals AI on teams against one agent](https://www.vals.ai/blogs/multi-agent-vibe-code-bench), [Cohere on scaling coding teams](https://cohere.com/blog/lessons-from-scaling-teams-of-frontier-coding-agents), [Cognition on clean-context review](https://cognition.com/blog/multi-agents-working), [Anthropic on harness design](https://www.anthropic.com/engineering/harness-design-long-running-apps), [study of context files](https://arxiv.org/abs/2602.11988), [Claude Code best practices](https://code.claude.com/docs/en/best-practices), [hooks](https://code.claude.com/docs/en/hooks.md). They were read through a tool that summarizes, so check wording before quoting.
