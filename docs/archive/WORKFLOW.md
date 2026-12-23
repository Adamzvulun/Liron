# Workflow

> **Archived 2026-12-22.** Kept as history; not updated and not a source of rules. Now: [STATUS](../process/STATUS.md) and [the asks](https://github.com/Adamzvulun/Liron/issues?q=is%3Aissue+is%3Aopen+label%3Aask+sort%3Acreated-asc).

This adapts the discovery → planning → execution → retrospective lifecycle from the `jeffallan/claude-skills` workflow commands.
GitHub replaces Jira, and `docs/` replaces Confluence.

```
Idea ──► Discovery doc ──► ADR(s) ──► Epic issue ──► Feature issues ──► PRs ──► Milestone retro
         docs/discovery     docs/decisions  GitHub          GitHub           GitHub    docs/process/retros
```

## 1. Discovery
- Open-ended brainstorm and research go in `docs/discovery/NN-topic.md` and `docs/research/`.
- Each discovery doc ends with **Open questions** and **Proposed decisions**.
- Stress-test an idea (a pre-mortem: how would this fail?) before we commit to it.

## 2. Decisions (ADRs)
- One file per decision: `docs/decisions/NNNN-short-title.md`, based on [`0000-template.md`](../decisions/0000-template.md).
- Status moves through `Proposed` → `Accepted` (Adam approves), and later possibly → `Superseded by NNNN`.

## 3. Planning (GitHub)
- **Milestones** are goal-based releases, for example `M1 – Foundations`. In GitHub they are labels (`milestone:M1`), because Claude's GitHub tools can't create real milestones.
- **Epics** are issues labeled `type:epic`, with their feature issues attached as GitHub sub-issues.
- **Features, tasks, and bugs** are issues with acceptance criteria. They are written in EARS / Given-When-Then format.
- **Labels:**
  - `track:core`, `track:arabic`, `track:morse`
  - `type:epic|feature|bug|research|content|design|chore`
  - `prio:p0|p1|p2`

### From a plan to a queue

Adam, 2026-12-10: once a plan is agreed (or a research and planning phase ends), split it into epics and issues before any building, so a later session can work alone for a couple of hours.
- **Epics:** one per phase or feature area, `type:epic`. Each holds the goal and links to its spec, ADR and research, with its issues attached as sub-issues (REST: `POST /repos/{owner}/{repo}/issues/{epic}/sub_issues` with the body `{"sub_issue_id": <the child's numeric id>}`, not its number or node id). Reuse an open epic when one fits.
- **Issues:** each is one PR of about 30–60 minutes: one module or component with its tests, a migration with its tests, or one doc. Split anything bigger. Fold anything under about 15 minutes into a neighbor.
- **Each issue stands alone,** for a session that starts cold:
  - *Why* (the link to the plan);
  - *Do* (the files and the existing functions it builds on);
  - *Done when* (testable criteria, with the tests named);
  - its labels and its epic;
  - "After #N" for each dependency.

  Leave no "decide X" inside a build issue. A choice only Adam can make is its own `needs:adam` issue, and so is anything that costs money, shares data or needs his keys.
- **Only real work** (CLAUDE.md, *Real work only*): each issue's *Why* names the need it meets, checked in the code, logs or docs. Before queuing an open issue, grep `docs/` and `git log` for its number: one a note or commit already answers is closed, not queued (#644). A coverage gap counts only after checking the browser suite and the other tests too (unit coverage alone overstates it), and only where a break would lose data, money or access.
- **Count everything the plan implies,** not only features: tests, e2e and axe checks for new screens, docs that restate the facts, migrations, release steps, and the cleanup after.
- **Check against Adam's words:** reread his request and tick off each thing he asked for. Ordering is not cutting, so later items get issues too.
- **Queue them** in `.claude/BACKLOG.md` Next, in build order, ready ones first. Aim for at least 3–4 hours of ready work (about 6–8 issues) that doesn't wait on Adam.
- **Top up:** when Next has under about 2 hours of ready work, split the next part of the plan the same way before building. If the plan is used up, split the open quality gaps instead: missing tests, axe checks, `shortcut:` debt, stale docs. New features or scope never come from a top-up: they go to Adam (BACKLOG, Waiting for Adam).

## 4. Execution
- **Branches** ([ADR 0015](../decisions/0015-branches-and-environments.md)): `main` is the live site, `dev` is the live dev site and the default branch, and feature branches are created from `dev`.
  - Branch per issue or feature, from `dev`. A PR into `dev` says `Closes #N`.
  - **Release:** when Adam is happy with the dev site, a PR from `dev` into `main` (`Release vX.Y.Z`, merge commit; the `Release tags` workflow tags it).
  - **Hotfix:** branch from `main`, PR into `main`, then merge `main` back into `dev`.
  - Never merge a red PR. Release PRs into `main` too: Claude merges them (merge commit) once every check passes and the work checks out (Adam, 2026-11-21: "if all checks pass and everything is working - merge yourself"). Nobody pushes directly to `dev` or `main`.
- **Definition of Done:**
  - Acceptance criteria are met.
  - Tests pass, with a new test where logic changed.
  - Docs are updated.
  - Adam has tried it if it's user-facing.

## 5. Retrospective
- At each milestone, `docs/process/retros/MN.md` records what worked, what didn't, and what we change.
- It also covers **learning results**: is the app actually teaching Adam?
