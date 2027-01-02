# 0076. A round that didn’t get through is kept on the device (localStorage)

**Status:** accepted, 2026-12-27 ([#1698](https://github.com/Adamzvulun/Liron/issues/1698))

## Context
A round finished without a connection was held only in the open page, so closing it lost the round. It has to outlive the page, reach the database once, and not wind back progress made elsewhere meanwhile. The database already applies a session id once ([ADR 0031](0031-one-save-per-session.md)), but a session’s saved state replaces the whole of the subject’s.

## Options
1. `localStorage`: in every browser, written at once (also while the page closes), and a few rounds are small.
2. IndexedDB: more room and asynchronous, which a closing page may cut off; more code for nothing we need.
3. A service worker with background sync: not in every browser, and it would need the sign-in outside the page.

## Decision
Option 1, one key per account (`waymark-unsaved:<user id>`), so another account on the device never reads it. Each round is written before it is sent and removed once it got through; signing out and deleting the account remove the key, but not “Sign in again” after a sign-in ran out, nor “Sign out” on “Set your password” (#1797), which gives no warning. What is read back is checked like any input (`src/core/progress/unsavedStore.ts`).

The database, not the page, decides whether an older state may be written (migration `20270330000000_save_marks.sql`). Each saved state has a mark, the id of the save that wrote it. A save names the marks its state was built on: the one the screen read, and the page’s own saves since then. Those are fixed when the state is made and kept with it. The state is written only over one of them. The rest of the round counts either way, except a review or rating older than the one stored for its item.

## Consequences
- Newer progress wins, a reset included, against saves from the new page. A page of the older version that is still open saves as before, so it can still write over newer progress until it is reloaded. A round played on an old screen keeps its XP, minutes, events, reviews and ratings, but not its step on the road.
- A page that is told its state was left out saves no state until a screen opens afresh (a door, or any button that starts another round, through `useAfresh`), and then says it is the newest progress. A door’s first reading that was still waiting when the page was told so counts too, as it reads the newer progress; a second reading in the same screen doesn’t. Readers that never save (`peek`), and a reading that comes back after another door opened, don’t change what a save names.
- Only the database saying no counts against a waiting round (refused three times beside good ones, it is let go). A lost connection, or a function that isn’t there yet in the minutes of a release, never does.
- A late round counts for the day it arrives. “Older” goes by the devices’ clocks.
- Every waiting round is held, with no cap. Blocked or full storage: it waits in the open page, and the screen says to keep it open.
- A reload, a switch of account and an emailed link no longer warn about a kept round, which stays for its owner; signing out still does. “Forget this account” leaves it on the device too: forgetting is not signing out.
- Sign-out also asks about what only a since-closed tab left. An open tab that hasn’t loaded it says to reload, which sends it.
- While something waits, the open page tries again each minute.
- A first send with no answer after 15 seconds is said to wait, and is not given up on or sent again from that page, so its late answer pays, scores and shows its notices once ([#1887](https://github.com/Adamzvulun/Liron/issues/1887)). A result says so after its buttons, and a radio room’s card or copy turn after its own; out of sight there, only the box’s first line shows at the bottom edge, so it covers no button. A change that isn’t queued, minutes too, holds loads back only that long; and what is saved after such a load is written whichever of the two arrives first.
- A load (a hall or a door opening) waits 4 seconds at most for rounds being sent ([#1743](https://github.com/Adamzvulun/Liron/issues/1743)), then takes the newest kept state, or reads the database if none is kept. If the database then has newer progress, the player is told at the next door, or by this one if it reads after the answer. A change that isn’t queued is waited for those 15 seconds, one sent while the load waits too, and with it the rounds sent before it, until one has had no answer that long.
- What is still left, rarer or on today’s site too, is in [#1709](https://github.com/Adamzvulun/Liron/issues/1709).
