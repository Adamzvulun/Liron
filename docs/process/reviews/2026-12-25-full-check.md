# The full QA, UX and UI check (2026-12-24 and 25)

**Status:** half done. The [plan](2026-12-21-full-check-plan.md) says how it works and what the numbers mean. The first half looked at the places no open pull request touched, on `dev` 489f0545; the rest follows as it lands. The numbers are the walkers' own: the second rating, the counts and the page for Adam come last.

**Still to look at:** `waymarrk.com` again after release 2.0.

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

## The keeper's room

On `dev` ab299832, mostly at 390x844 and 1280x800, with much data, none, and calls that fail, are offline or never answer. No 4s, four 3s. It adds to what stands under Accounts above.

| Screen | What happens | Severity |
|---|---|---|
| People, with many requests | The search and an opened player lie far below the requests: **[#1400](https://github.com/Adamzvulun/Liron/issues/1400)** | 3 |
| Requests, Accept | A failure is said off the screen, a success not at all: **[#1400](https://github.com/Adamzvulun/Liron/issues/1400)** | 3 |
| Anywhere, the browser's Back | Leaves the room, or Waymark; a half-written message goes too: **[#1400](https://github.com/Adamzvulun/Liron/issues/1400)** | 3 |
| Tools, "Back to the start", "Unlock everything", "Put me here" | Overwrite the keeper's own progress for good; the question doesn't say so: **[#1400](https://github.com/Adamzvulun/Liron/issues/1400)** | 3 |
| Reset, Post, "Unlock everything", no answer | No word, and other buttons then do nothing (each *once*, Accept twice) | 2 |
| Message, Post or Clear offline or signed out | "Check the text and days"; a lost Post did post, so trying again posts twice | 2 |
| "Unlock everything", offline | "Couldn't save morse: TypeError: Failed to fetch" | 2 |
| An expired sign-in | Never named, with no way to sign in again from the room | 2 |
| After Reset, Mark as fixed (*once*), Delete | The screen goes on showing what was there before | 2 |
| "Put me here", and "Near a limit" on Home | What you pressed for shows far off the screen | 2 |
| Tools, a message is live | The keeper can't see its text or end; Post replaces it unseen | 2 |
| Give, too much gold or no reason | Nothing happens, nothing is said | 2 |
| Home, only the numbers fail | "Needs you" goes too, though it loaded | 2 |
| The door, the keeper check fails | "Lost?", with no Try again (may be on purpose) | 2 |
| Home, five things under "Needs you", computer | Narrow columns | 1 |
| Players, a long name, computer | Scrolls sideways for Level, Access and Last active | 1 |
| 200% text on a phone; a phone on its side | Labels nearly touch; a thin window | 1 |
| Errors | "Show stack" keeps its label when open; "Mark as fixed" has no way back | 1 |

**Nothing found:** the way in, wrong and short codes, code setup, someone who isn't a keeper, tabs, charts, road tables, gifts (a double tap gave once), switching access, deleting's question, errors with long text, limits, services, practice, keyboard only.
**The keeper's journey** (come in, see how things are, help one player, answer a request, check errors): works; it snagged at the 3s above.
**Not looked at:** real phones, Safari, a screen reader, forced colors, reduced motion, turning the phone, the real database and a real code, two keepers at once, taking samples away, a log over 100 entries, a stack or a player's roads that fail to load.

![The keeper's room: the search under the requests, a player's page, a failed and a good Accept, the question before unlocking, a message that failed offline, Home on a computer](2026-12-25-full-check/keeper.webp)

## As a new player

On `dev` ab299832, mostly at 390x844, then 320x568, 844x390, 1280x800, 200% text on some. No 4s, three 3s.

| Screen | What happens | Severity |
|---|---|---|
| Square, progress failed or offline | The message is bare gold on the pale city, with no button: **[#1402](https://github.com/Adamzvulun/Liron/issues/1402)** | 3 |
| Square, upright phone, a chest waiting | Nothing says so: **[#1403](https://github.com/Adamzvulun/Liron/issues/1403)** | 3 |
| Koch result, failed or first pass | "Next: … learn U" starts the same run: **[#1404](https://github.com/Adamzvulun/Liron/issues/1404)** | 3 |
| Both halls, 390, 200% text | The two rooms' tabs print over each other | 2 |
| Arena | "Nobody wins or loses", yet "beat your score"; "with your friend code" means your friend's | 2 |
| Copy run | The third key shows only "–"; "Skip one" is only heard | 2 |
| Copy run, "← Tower hall" | Drops the run without a word (*once*; seen by an earlier walk too) | 2 |
| Results | A contract paid by the round isn't mentioned (*once*) | 2 |
| Arena and Notice Board, first visit, 200% text | The card's text stays small (*once* each) | 2 |
| First Arabic card; a Morse contract | "/ʔ / aː/" and "Pass a Koch run at 90%" mean nothing to a newcomer | 2 |
| Join, 200% zoom | The picture ends in a plain band | 1 |
| Lesson start | "20 wpm" | 1 |
| Chest opened | The boots' icon looks like the Settings gear (*once*) | 1 |

**Nothing found:** the front page (FAQ, no JavaScript, slow line), signing in, joining with a good, expired or unchecked invite, the first page, Nour's welcome, tour and card, the square mid-road, with friends, goal done and loading, meeting a letter, the coffee corner, the Market with no gold, the Notice Board and its chest, the daily goal, Settings' top part, every Guidebook page read at 390, keyboard through welcome, tour, square and Guidebook.

**The sweep:** these screens at 320, 390, sideways, 1280 and zoom, 155 pictures, none missing. One find by axe: a list on the Guidebook's page for Your House isn't built as one (1).

**Journey 1, invite to first lesson done.** Signal Tower: invite, account, first page, lesson card, K, M, a run of about two minutes, result, hall, square. Snags: the "–" key and the gold button. Caravanserai: invite, account, first page, eight cards, 17 questions, result, hall, square. Snags: the sound signs, and a gold button to the next station after 12%.
**Journey 2, a first full day** (from a player who had met K and M): next step, two runs, coffee corner, three contracts, chest, goal. Snags: the gold button, contracts paid without a word, no sign of the chest on the square.

**Not looked at:** the other stations' first-visit cards; the Guidebook's ways in and out by tap; Settings' rows; 200% text on a phone for the square, Market and Guidebook; a level-up; whether the goal stays after a reload; real phones, Safari, a screen reader.

![As a new player: the square that failed, upright and on its side, a chest nobody mentions, the result of a failed run, the run's keys, the Arena](2026-12-25-full-check/new-player.webp)

## The Market and the Wardrobe

On `dev` e5c1858e, mostly at 390x844, then 320x568, 844x390, 1280x800, 1600x880, 200% text, keyboard only. No 4s, one 3. No gold, gem or thing was lost in any buy or gift.

| Screen | What happens | Severity |
|---|---|---|
| Wardrobe, Try it on, See it at home | The phone's Back leaves for the square; an unsaved look is dropped: **[#1407](https://github.com/Adamzvulun/Liron/issues/1407)** | 3 |
| Wardrobe, a piece's shape file fails | The mirror stops changing without a word, and Save saves what you never saw in it | 2 |
| Wardrobe, 200% text | "Couldn't save your look" and Undo land below the screen (sent to [#1398](https://github.com/Adamzvulun/Liron/issues/1398)) | 2 |
| Wardrobe, leaving while it saves | The save fails and the new piece is gone without a word (sent to [#1398](https://github.com/Adamzvulun/Liron/issues/1398)) | 2 |
| Market, a buy that never gets an answer | "Buying…" for good, and the other prices are off until a reload; a look's save and a gift the same (the save *once*) | 2 |
| After a buy | "Try it on at your house" opens the top of the Wardrobe, far from the new piece; "Place it in your room" says nothing about the piece or Decorate | 2 |
| Market, stall changed or gold spent elsewhere | It says so, but keeps the old wares, or "Not enough gold" under a purse that shows enough | 2 |
| Gift whose answer is lost | The gold goes down, and the words say to try again; a retry says the friend already has it | 2 |
| See it at home, wallpaper and floor | The room is so small that the pattern is a thin band (*once* each) | 1 |
| Gifts and pets, words | "Cancel" after a gift is sent; a bought companion offers "Try it on"; a long name breaks inside at 200% text (*once*) | 1 |

**Nothing found:** the board for a new player, a regular, one who owns everything and one with 99,999 gold; buying every kind of ware; too little gold; a double tap and two shields (paid once each); a buy that fails, is offline, whose answer is lost, or that is slow while you leave; gifts to someone who has it, over the daily limit, no friend, offline; trying on clothes, dye, held things, pets, furniture, wall pieces and rugs; the Market slow, failed and offline; every choice in the Wardrobe, Undo, Save; the square and the house afterwards; the keyboard through both. The board's pictures of wall pieces are small, as the chair's was.

**The sweep:** 42 pictures, none missing; only Nour's first-visit card over the wares, known.

**Journey, buy and wear:** square, Market, buy a tarboosh, "Try it on at your house", pick, save, house, square, reload: works. Snag: finding the piece in the Wardrobe.

**Not looked at:** real phones, Safari, a screen reader, the real database; receiving a gift; "See it at home" when the room fails; the keeper's samples; saving a title.

![The Market and the Wardrobe: a mirror that stopped, the look the square then shows, large text, a buy without an answer, the house after a lost save, a gift whose answer was lost](2026-12-25-full-check/market-wardrobe.webp)

## `waymarrk.com`, signed out

On 2026-12-24, still the site from before 2.0, at 390x844, 320x568 and 1280x800. The front page, the sign-in page and its security headers: nothing found; a wrong address also shows the sign-in page. In one run, four of the site's own files were answered with 403, though the page still showed. Four more loads (91 files) and twelve direct requests all came through, so the cause isn't known: the site's protection against robots or this machine's own connection are both possible.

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
