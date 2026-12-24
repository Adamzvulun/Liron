# The full QA, UX and UI check (2026-12-24 and 25)

**Status:** half done. The [plan](2026-12-21-full-check-plan.md) says how it works and what the numbers mean. The first half looked at the places no open pull request touched, on `dev` 489f0545; the rest follows as it lands. The numbers are the walkers' own: the second rating, the counts and the page for Adam come last.

**Still to look at:** the front page, the square, the first visits, the Guidebook, the keeper's room by itself, the Market and the Wardrobe, the two journeys of a new player, `waymarrk.com` signed out.

**Never looked at here:** a real phone, a real screen reader, real high contrast on Windows.

## The sweep

69 screens at seven sizes, 483 pictures and lines, none missing, no console error, nothing scrolling sideways and no text cut off by its measure. Four finds, all by axe: three real (the labels on a Koch result, a far station and the send key, in the table for Morse) and one false (the contrast of the Arena's Try again, 7.8 to 1 on the picture).

## Arabic stations

On `dev` 489f0545 (c28d07e6 in the worktree). Every `arabic-*` screen at seven sizes, then by hand mostly at 390x844. All 147 measured lines are empty. No 4s. Each below was made to happen twice unless it says otherwise. Ratings are the walker's; [#985](https://github.com/Adamzvulun/Liron/issues/985) rates them again.

| Screen | What happens | What should happen | Severity |
|---|---|---|---|
| Every quiz by ear | The recording can't load: silence, no word about it, and the guess is graded | Say so, offer Try again, don't grade: **[#1373](https://github.com/Adamzvulun/Liron/issues/1373)** | 3 |
| Storyteller, result under 90% | "The letters you missed are below." Nothing is below (`ScriptLesson.tsx`, about line 853) | List them, or don't say it | 2 |
| The stranger, the name on the slate | تين is taken for نور (بنت and a scribble are refused) | Refuse another word | 2 |
| The stranger, the judge fails | "Your story is still yours", but Try again starts all three parts over | Keep what was written | 2 |
| A chat, the Coach fails | "Try another time", and the button is gone: this chat's corrections are lost (the chat and XP are kept) | Keep the button | 2 |
| A chat, offline | "Salim the carter has to serve a customer": the rest of the chat is lost, and nothing names the connection | Say it's the connection | 2 |
| The end of a chat with Salim | The story card "Three Lines" says "You say three things to Samira" (`road.json`, about line 556); the repeat wasn't noted | Fit whoever you sat with | 2 |
| Empty songbook | Still offers "Sing back your kept lines", which leads to "No kept lines are due" | Offer it when there are some | 2 |
| Song, server error | Blames your connection | Say it's on our side | 2 |
| Lessons | The keyboard's focus falls to the page after each Next and at the result; the next Tab lands right | Stay in the lesson | 2 |
| Coach's phrases that couldn't be saved | "try again", with nothing to try. It is saved with the next round (old note, holds) | Say that | 2 |
| [#1369](https://github.com/Adamzvulun/Liron/issues/1369), at 320 px | Next jumps 20.6 px; a press on its lower edge was lost both times it jumped (old note, holds) | Stay put | 1 by the walker; to be rated again |
| Songbook that couldn't be opened | The sentence touches the button above it, 0 px (old note, holds) | Some room | 1 |
| Fountain result | One letter to listen for again sits alone on a second line | | 1 |
| Echo well | Arabic and Latin are tight together on the answers | | 1 |

**Nothing found:** the results at the other tables, the slate and spelling, load failures and their Try again at all twelve views, shadowing with its limit and a refused microphone, the guest book, name and story up to the verdict, reduced motion, 200% zoom, the 1280 and zoom pictures.
**Not looked at:** the recording in Hear it and on the words' path, Hear a sentence, pasting lyrics, the coffee corner without sound. The courtyard and common room wait for [#1353](https://github.com/Adamzvulun/Liron/issues/1353).

![Arabic stations: pictures of the findings](2026-12-25-full-check/arabic.webp)

## Morse stations

On `dev` 489f0545 (c28d07e6 in the worktree). By hand mostly at 390x844 and 320x568. No 4s. Made to happen twice. Ratings are the walker's; [#985](https://github.com/Adamzvulun/Liron/issues/985) rates them again.

| Screen | What happens | What should happen | Severity |
|---|---|---|---|
| Radio Room, turn 4, phone | A long town (LLANFAIRPG, JERUSALEM) runs off the screen; the page scrolls sideways by 18 to 128 px. Holds at 200% text too (old note) | The word wraps: **[#1374](https://github.com/Adamzvulun/Liron/issues/1374)** | 3 |
| Instant Recognition and Codebook, phone, all letters learned | 17 of 41 letters below the fold at 390x844 and 33 at 320x568, in a timed round; the Codebook 11 and 27 of 39 | All in view: **[#1374](https://github.com/Adamzvulun/Liron/issues/1374)** | 3 |
| Koch result, not passed | "Next: Light the next lamp: learn U" and "Next run" both only start another run | One button, and no promise of U | 2 |
| The Wire, friends couldn't be read | "The wire is for friends. Add one…", no Try again (old note, holds) | Say it failed, offer Try again | 2 |
| Level-up, then the daily goal | Two clicks 100 to 120 ms apart close both (old note, holds) | The second is seen | 2 |
| Koch by keyboard | Focus falls to the page after meeting K; a white ring round the whole lesson and result (old note: seen on Koch, not on the Codebook's word screen) | Focus stays in the lesson, on something small | 2 |
| Trial passed | The same paragraph twice (`road.ts`, about line 275) | Once | 2 |
| Long Copy result | A bare "33%", and not which answers were right | Say what it is, and which | 2 |
| Sending, 320x568 | The key starts below the fold | In view | 2 |
| Radio Room result, 200% text | Values break in the middle of a word (old note, holds; the temperature label did not collide) | Break between words | 2 |
| `<BT>` | Sticks out of its box by 22 px (old note, holds) | | 1 |
| Main buttons | A press on the top 1 px is lost (old note, holds) | | 1 |
| Screen readers | AGN, the send key, `.lesson__gate` (the sweep's three, all real) | | 1 |
| Results | The story praises a score of 0 | | 1 |
| After a reload | A white box round a title or the drill | | 1 |
| Long Copy | Its buttons float outside the card | | 1 |

**Nothing found:** the other stations' failed and offline states, the message about a round that couldn't be saved, the wire live and dropped, reduced motion, 200% zoom on Koch, a chest from the Notice Board.
**Not looked at:** the results of a passed round, except the chapter's trial; the sweep's pictures at 412, 768, 1280, zoom and sideways (only their measured findings); the Codebook's result by keyboard. The Tower's own rooms wait for [#1353](https://github.com/Adamzvulun/Liron/issues/1353).

![Morse stations: pictures of the findings](2026-12-25-full-check/morse.webp)

## Accounts, Notice Board, Arena, Settings, keeper

Signing in and joining, accounts, Notice Board, Arena, Settings, the keeper, crash and lost pages, on `dev` 489f0545 (c28d07e6 in the worktree), mostly at 390x844, against the made-up database. Made to happen twice unless marked *once*. Ratings are the walker's; [#985](https://github.com/Adamzvulun/Liron/issues/985) rates them again.

| Screen | What happens | Severity |
|---|---|---|
| Two tabs, signing out | A round one tab couldn't save is lost when the other signs out, without a word: **[#1376](https://github.com/Adamzvulun/Liron/issues/1376)** | 4 |
| Arena, answering a challenge | An answer that doesn't get through is dropped without a word: **[#1377](https://github.com/Adamzvulun/Liron/issues/1377)** | 3 |
| An expired link from an email, signed out | A plain sign-in page; nothing says the link expired | 2 |
| Notice Board, a chest with more left, Collect | The keyboard's focus jumps to the title | 2 |
| Notice Board, "Daily goal" and "chests are waiting" | Pressing them does nothing (the chests' card *once*) | 2 |
| A second account on one device | Never gets the first page | 2 |
| Keeper's code, offline | "That code didn't work" | 2 |
| Keeper | No way to reset a player's password, though sign-in says to ask who invited you (read in the code) | 2 |
| Notice Board by keyboard | One side of the focus ring is cut off at the window's edge, 320x568 and 1280x800 (old note, holds) | 2 |
| Notice Board, 320 px, 200% text | Scrolls sideways by 7 px (old note, holds) | 2 |
| Keeper, Switch off | No confirmation | 1 |
| Signing in with access switched off | Says the email or password is wrong (*once*; may be on purpose) | 1 |
| Arena, Take it on | The rush starts at once, with no word of the score to beat (*once*) | 1 |
| Arena, locked | The same sentence on every challenge | 1 |
| Keeper, failed loads | No Try again (*once*) | 1 |
| Keeper, Door | Shows internal ids | 1 |
| Joining, offline | Doesn't name the connection (*once*) | 1 |

**Dropped:** a quest losing the keyboard's focus when the road's lines arrive (16 tries, never); the contrast of the Arena's Try again (false hit).
**Nothing found:** changing a password, deleting an account up to the goodbye, a second player's own name after a sign-out, the question before signing out in the tab that holds the round, the crash and lost pages, Settings by keyboard, reduced motion, 200% zoom.
**Not looked at:** the sweep's pictures at 1280 and zoom, the keeper on a computer and its log, a real server: whether a save still on its way when another tab signs out lands there isn't known.

![Accounts, Notice Board, Arena, Settings, keeper: pictures of the findings](2026-12-25-full-check/accounts.webp)

## What the three walks left out

On the same commit; no 4s and no 3s.

| Screen | What happens | Severity |
|---|---|---|
| Instant Recognition, phone sideways (844x390) | The timed round starts with all 24 keys below the fold; a swipe shows them, but then the score and the time are gone. Rush hides 7 of 23 keys; the sending and lamp keys start hidden | 2 |
| Words path, a new word, the recording can't load | The play button does nothing and says nothing (part of [#1373](https://github.com/Adamzvulun/Liron/issues/1373)) | 2 |
| Notice Board, "chests are waiting" | Pressing it does nothing; Open is below the fold at 390x844 (now seen again) | 2 |
| Chat with Salim, "Three Lines" | Names Samira (now seen again) | 2 |
| Keeper, errors | "2 players", not who; a player's own page shows no errors | 2 |
| Keeper, tools | The log sits under everything else and shows internal words (`decline_request`, `src/core/admin/Log.tsx`, line 41); three ways of writing dates; Switch off and Switch on both always show | 1 |
| Codebook, Rush and Watch | The keys' last row stands to the left, sometimes a single key | 1 |
| Koch result, wide screen | An empty half under the right card | 1 |
| Lamp | Gaps between words are barely wider than between letters | 1 |
| Keeper of the Lens, the trial's first page | "50 characters, 90%" twice | 1 |

**Seen once before, now seen again, ratings as they were:** Take it on without the score to beat, the keeper's failed loads without Try again, joining offline without a word about the connection, access switched off called a wrong email or password.
**Nothing found:** the results of a passed round (Koch, Recognition, Sending, Codebook, Rush, Watch, Lamp), the Codebook's result by keyboard, Hear it and Hear a sentence with their recordings blocked (nothing is graded), pasting lyrics, finding a player as the keeper, the other pictures at 412, 768, 1280, zoom and sideways.
**Not looked at:** a far station's passed result; whether the background on Join at 200% zoom is really flat (seen only in a full-page picture).

![What the three walks left out: pictures of the findings](2026-12-25-full-check/gaps.webp)

## Both halls' own rooms

On `dev` e0b70ead, after their redrawing for phones. No 4s.

| Screen | What happens | Severity |
|---|---|---|
| Every station, both halls, Back button or gesture | Skips the hall: the square, or out of Waymark; a round under way is gone without a word: **[#1385](https://github.com/Adamzvulun/Liron/issues/1385)** | 3 |
| Every station, a round under way, "← Tower hall" | Drops the round without a word (*once*, Tower) | 2 (mine; the walker gave none) |
| Caravanserai, browser text at 200%, 390x844 and 412x915 | Go is below the fold | 2 |
| Both halls, phone sideways | No station on the first screen | 1 |
| "Face The Keeper" | A capital "The" in the middle | 1 |
| Both halls, tall phones | 185 to 215 px of bare floor (old note, holds) | 1 |

**The sweep:** 84 pictures at seven sizes, none missing; four kinds of contrast, all false: axe doesn't see the gold drawn behind the text, which measures 7.8 to 1.
**Old notes that no longer hold:** the 16 to 19 px targets (44 and more now), signs cut off at 1280, broken titles, and [#1217](https://github.com/Adamzvulun/Liron/issues/1217)'s last points (the chat's letters stay in their keys at 200% text; the slate's line keeps clear of Clear).
**Nothing found:** a new, a midway and a finished player, the rank, story and locked-sign panels, the way back on the screen, failed states of both halls, loading and offline of the Caravanserai, order and ring by keyboard, reduced motion.
**Not looked at:** loading and offline of the Tower by hand, the arrow keys on the rooms' tabs, Safari and a real phone.

![Both halls: pictures of the small findings](2026-12-25-full-check/halls.webp)

## Your House, its roof and friends' houses

On `dev` 02ddc701, by hand at 390x844, 320x568, 844x390 and 1280x800, 200% text in places. No 4s, three 3s. What [#1387](https://github.com/Adamzvulun/Liron/issues/1387) and [#1028](https://github.com/Adamzvulun/Liron/issues/1028) already list isn't repeated.

**The sweep** (3763aebd): 23 screens at seven sizes, 161 pictures, none missing, no finds.

| Screen | What happens | Severity |
|---|---|---|
| A friend's letterbox, leave a note | Sent, failed and offline are all said below the screen: **[#1397](https://github.com/Adamzvulun/Liron/issues/1397)** | 3 |
| Wardrobe, phone on its side | Save is out of sight, and going back drops the look: **[#1398](https://github.com/Adamzvulun/Liron/issues/1398)** | 3 |
| Decorate, "Back to the square" | Drops unsaved changes without asking (goes into [#1387](https://github.com/Adamzvulun/Liron/issues/1387)'s first pull request) | 3 |
| Decorate, a save with no answer | "Saving…" for good, Done and Cancel dead (45 s; same pull request) | 2 |
| Your room, only the roof slow to read | Decorate and the roof's button are missing, with no word | 2 |
| A friend's house that fails to load | "Try again in a moment", but no Try again button | 2 |
| Wardrobe, 320x568 | About a quarter of the height is left for the choices (in [#1398](https://github.com/Adamzvulun/Liron/issues/1398)) | 2 |
| A seat left of the cupboard | The seat and you on it are hidden (*once*, in a packed room) | 2 |
| The roof's list | Is called "In this room" | 1 |
| Roof offer, a purchase with no answer | "Opening…" still there at 15 s (*once*) | not rated |

**Nothing found:** the full room; the list; bed, bench, cushion, window seat, lantern; trophies, ledger, Fellowship; coziness; Decorate's picking, placing, turning, storing, wallpaper, floor, wall places, empty tray, failed and offline save; the roof's offer, price, too few gems, failed purchase, opening, failed read; a friend away, their shelf and roof, not your friend, no saved room; visiting live; keyboard through the room, Decorate, roof and a note.
**A regular's journey** (in, use, wardrobe, decorate, roof, visit, back): snags only at the points above.
**Not looked at:** placing and saving on the roof; the wardrobe's failed save; ledger, trophies and Fellowship loading or failed; several friends at once; waving; a lost live connection; reduced motion; forced colors; turning the phone; real phones, Safari, a real screen reader, the real database.

![Your House: a note sent and a note that failed, the wardrobe on a phone on its side, a save that hangs, a friend's house that fails, the roof slow to read](2026-12-25-full-check/house.webp)

## Safari's engine

The browser tests ran once on WebKit in GitHub Actions ([run 51631749926](https://github.com/Adamzvulun/Liron/actions/runs/51631749926)): 1372 passed, 229 failed. Sorted, 26 failures point to real or likely faults in the app, 195 to the tests or their machine, 8 aren't known. The whole table is in [#981](https://github.com/Adamzvulun/Liron/issues/981). No 4s and no 3s; nothing was tried on a real iPhone.

| Where | What happens | Severity |
|---|---|---|
| Signing out | On a slow line you land on the sign-in form at /settings instead of the front page, and an error screen can flash | 2 |
| Your House, a double tap | Decorate picks a piece up again or moves it; the stairs go and come straight back | 2 |
| Guidebook, next and previous page | Lands in the middle of the page, its title above the screen (Market, by keyboard: Escape leaves the button you came from off screen) | 2 |
| "Try again" after a file of the app failed | Asks for nothing and keeps failing; "Reload" beside it works | 2 |
| Smaller ones | A wide picture fetched for nothing on the way into the Tower; words over their boxes at 200% text; a double click in a panel selects nothing (*unproven*); printing the front page leaves the answers shut (*unproven*) | 1 |

**Not tested on Safari at all:** recording your voice, tapping a dot on the slate, coming back by the browser's stored page.

## Late finds, from the plays and reviews of the fixes

| Screen | What happens | Severity |
|---|---|---|
| Market, a ware's shape file can't load | Its picture on the board stays blank and nothing says so | not rated |
| Shadowing | Stop, pressed while the browser still asks for the microphone, does nothing; a second press works (*read in the code*) | 2 |
| Echo well, Together | The speaker's recording can't load: both sounds stop and nothing is said (*read in the code*) | not rated |
| Leaving with unsaved work in two or more other tabs | The words speak of one tab | 1 |
| Signing out | Nothing shows for up to a second if the browser is slow to answer about other tabs | 1 |
