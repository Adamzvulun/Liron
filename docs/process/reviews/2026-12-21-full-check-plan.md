# The full QA, UX and UI check: plan (2026-12-21)

**Status:** done on 2026-12-24, but for Adam's iPhone (#984): [what it found](2026-12-25-full-check.md). Adam asked for "a full qa/ux/ui check on the site"; the wider plan is [guide-settings-qa-2026-12-21.md](../../research/guide-settings-qa-2026-12-21.md).

**The question it answers:** what would stop, confuse or annoy a player, or Adam as keeper, on any screen, and how badly?

## What gets looked at
- **Every screen:** the front page (its privacy note too), sign in, reset, set a password, join by invite; the square; both halls and every station; the Notice Board, Your House and its four pieces, the roof, a friend's house, the Market, the Arena, the Guidebook, Settings; the lost page; the keeper's room and its four sections. The accessibility test's lists are the start (24 addresses and 11 lesson views in `tests/e2e/accessibility.spec.ts`), and the first issue adds what they lack.
- **Every state that matters:** a new player, one mid-road, one near the end; empty, loading, failed and offline.
- **Sizes:** 320, 390, 412, 768 and 1280 px wide, plus 200% zoom at 1280 and a phone on its side.
- **Not covered:** how good the Arabic or the voices are (Adam's ear), how the game balances, load from many players at once, and security (it has its own reviews).

## How: five passes
1. **The sweep, by machine.** A script opens every screen at every size, takes its picture, and lists: accessibility problems (axe, WCAG 2.2 AA), console errors, sideways scrolling, tap targets under 24 px, text cut off. Axe finds only part of the accessibility problems, so pass 2 adds keyboard only, focus order and reduced motion by hand.
2. **The walk, by eye.** Every picture is looked at, three times, each with one question: the **new player** (do I know what this is and what to do?), the **regular** (is this quick, and does it look finished?) and the **keeper** (can I run the site from here?). Checked against Nielsen's ten heuristics, our own design rules and the "plain and true" rule for words.
3. **The journeys, end to end.** Join by invite to the first lesson; a full day (goal, contracts, chest); buy and wear a ware; decorate and visit a friend; send and answer a challenge; change a password, switch accounts, download the data and delete the account.
4. **Safari.** This container has only Chromium. The browser tests run once on WebKit, Safari's engine, in GitHub Actions (free for a public repo). That catches layout and script differences. It does not reproduce an iPhone's memory limit.
5. **Adam's iPhone.** A short script, 10 to 15 minutes, for what only a real phone shows: the square staying up, sound, the keyboard covering a field, how it feels.

## Where it runs
- The production build here, with a made-up player and a made-up database, so no real account is touched and no real AI call is paid for.
- `waymarrk.com`, signed out only, for the front page and its headers.
- Not `dev.waymarrk.com`: it sits behind Vercel's sign-in, which we don't go around. Adam's phone pass covers it.

## How findings are written down
One file, `2026-…-full-check.md` in this folder, one row each: number, screen, size, what happens, what should happen, picture, severity, issue.

| Severity | Means | What happens to it |
|---|---|---|
| 4 | A player can't go on, or loses something | Its own bug issue, `prio:p0`; Adam is told the same day |
| 3 | A big problem, often met | Its own bug issue, `prio:p1` |
| 2 | A small problem | Grouped, one issue a screen, `prio:p2` |
| 1 | Looks only | Grouped with the 2s |
| 0 | Not a problem after all | Stays in the file, with the reason |

- **Rating:** the session that walked rates each one; `reviewer` then rates the list without seeing those numbers. Where they differ by two or more, both numbers go to Adam. Two raters fall short of the three the research suggests, and both are Claude, so Adam's own look at the 3s and 4s is the third.
- **Before filing:** search the open issues for the same thing. A bug is filed only once it has been made to happen twice.
- **Fixes are not part of the check.** Claude's decision on 2026-12-22, from Adam's words ("making sure nothing is clutterd or messy"; undo in HANDOFF 253): clear faults, clutter included, are filed, fixed and looked at again right after it (#978).

## Done when
- Every screen in the list has a picture at each size and has been walked with all three questions.
- Every finding has a severity and an issue, or a reason for none.
- Adam has a one-page summary: the counts, the 3s and 4s, and what wasn't checked.
