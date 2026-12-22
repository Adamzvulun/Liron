# Adam's asks

Everything Adam has asked for that isn't finished, oldest first, in his own words. This is the one list Claude works from.

- **Dropping one in:** Adam says an idea at any time, even mid-work. Claude adds it at the bottom with the next number, tells him its place in line, and goes back to what it was doing.
- **Order:** oldest first, always. A new ask never jumps ahead of an older one. Only Adam moves one up ("do this first"), and that ask is marked `first`.
- **Its turn:** Claude researches it, plans it, splits it into epics and issues, builds it, and takes it to `dev`, without needing Adam there. Each choice made for him goes under *Decided for you*.
- **His two switches:** "grill me" means questions first; "plan only" means stop after the plan.
- **States:** `open` (in line), `working` (one at a time), `waiting` (only Adam can move it; the next in line goes ahead, and this one gets its place back when he answers), `parked` (Adam said later; he raises it).
- **Done:** it moves to [the archive](../archive/asks-done.md) with its proof: the pull requests, and pictures or a link to try.

`tests/asks.test.ts` checks the format and the order, and a hook stops Claude from ending its turn while the ask in front has work left.

## 1 · 2026-12-13 · waiting — The keeper's dashboard goes live

> an admin dashboard on the site, a separate admin account, accepting landing-page requests with an emailed invite

- **Waits for:** Adam's word "release" (#861). It is built and on `dev`. After it: his keeper account on the live site (#923), then a first friend (#332).

## 2 · 2026-12-13 · parked — More Arabic words: example sentences, then chapters 125 and on

> Start no older queue work

- **Waits for:** Adam naming it. #820, #821, #947, then epic #825.

## 3 · 2026-12-21 · open — The new look, and the full check

> Yes to allcontinue building then run the full checks again making sure nothing is clutterd or messy

- **Plan:** [the one build order](../research/the-new-look-2026-12-22.md#the-one-build-order). Steps 1 and 2 are done; step 3, Settings, is nearly done.
- **Next:** finish Settings (`claude/967-settings-rows`), then review the small fixes (`claude/1000-small-faults`), then the stations (`claude/997-stations`), the people (`claude/1019-people`) and the square (`claude/1040-square`).
- **Ends with:** the full check (#978) and a report with pictures. When Settings lands, one line to Adam about the release.
- **Decided for you:** Your House's bigger room and small pieces can be put in any order; two pull requests closed six issues, to save deploys.
- **Still yours:** #992, 27 kB less to download before the square ([ADR 0072](../decisions/0072-the-database-library-in-parts.md)): Claude recommends yes. Ten minutes on your iPhone at the end (#984).

## 4 · 2026-12-22 · working · first — The factory: the whole workflow, reworked

> You are the lead project manager. You are going to build a software factory that you will manage with all the sub-agents, all the roles, everything you need […] Everything fully automated. […] I'm just tired of running after you, making sure you're doing the work.

> Yes to all 4. […] I can just drop in whenever, even if you're working, tell you the idea I have, and you're gonna log it, then research and do […] the proper research and planning, then make it into epics and issues […] keep track of the chronological issues. […] most of the time, for most of the things, I don't want to be present when you plan things. […] if there are skills or workflows and stuff like that we're not using, you can remove them.

- **Plan:** [the factory](../research/the-factory-2026-12-22.md).
- **Next:** the guards and their tests; then the rules, agents and docs; then the GitHub tidy-up and the hourly wake-up.
- **Decided for you:** planning runs without you and building follows it, because you said you don't want to be present; `/away` becomes the normal way of working, so the command goes.
