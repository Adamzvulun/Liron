# 0076. A round that didn’t get through is kept on the device (localStorage)

**Status:** accepted, 2026-12-27 ([#1698](https://github.com/Adamzvulun/Liron/issues/1698))

## Context
A round finished without a connection was held only in the open page, so closing it lost the round. It has to outlive the page, reach the database once, and not wind back progress made elsewhere meanwhile. The database already applies a session id once ([ADR 0031](0031-one-save-per-session.md)), but a session’s saved state replaces the whole of the subject’s.

## Options
1. `localStorage`: in every browser, written at once (also while the page closes), and a few rounds are small.
2. IndexedDB: more room and asynchronous, which a closing page may cut off; more code for nothing we need.
3. A service worker with background sync: not in every browser, and it would need the sign-in outside the page.

## Decision
Option 1, one key per account (`waymark-unsaved:<user id>`), so another account on the device never reads it. Each round is written before it is sent and removed once it got through; signing out and deleting the account remove the key. What is read back is checked like any input (`src/core/progress/unsavedStore.ts`). No server change.

A conflict is decided in the app: beside a kept state is the state it was built on. Before sending late, the app reads the database’s. Still that one (whatever the order of its keys): state and round go together. Already the kept one: the round goes without it. Anything else: the newer progress stays, and only the round’s XP, minutes and events go, without its state, reviews and results.

## Consequences
- A late round counts for the day it arrives.
- Reading and writing the state are two calls: a save from another device in the instant between them is written over, as two devices playing at once already do.
- Every waiting round is held, with no cap.
- Blocked or full storage: the round waits in the open page, and the screen says to keep it open.
- A reload, a switch of account and an emailed link no longer warn about a kept round, which stays for its owner. Signing out still does.
- A newer save built on a kept state is compared the same way before it goes; a state this device sent itself, its answer lost, counts as its base.
- “Forget this account” leaves its waiting rounds on the device until it signs in again. Chosen: forgetting is not signing out.
- Once a state gave way, the screens open here are behind: their saves carry XP, minutes and events only, and `saveState` refuses, until one opens afresh (a door, or “Next run”). The player is then told it is their newest progress. A tab that only heard of it from another tab isn’t marked behind.
- Sign-out’s question doesn’t count what only a since-closed tab left, unless this page has loaded it.
- While something waits, the open page tries again each minute: the server can be down while the browser says it is online.
