# Feature map

> **Archived 2026-12-22.** Kept as history; not updated and not a source of rules. Now: [STATUS](../process/STATUS.md) and [the asks](https://github.com/Adamzvulun/Liron/issues?q=is%3Aissue+is%3Aopen+label%3Aask+sort%3Acreated-asc).

Every feature of Waymark on one page: what it is, where it stands, and where its plan lives. It's organized by where a player meets it, from the front door to the end of the road.

- **Why this format:** a feature map is the product's features grouped by area, each with a status. Product tools such as Productboard call it the feature hierarchy. The order here follows the player's path through the game, as in Jeff Patton's user story mapping, and **Now / Next / Later** at the end slices it by release.
- **Kept current by:** the orchestrator, whenever a feature changes status (with STATUS and PLAN). PLAN.md and the issues stay the source of truth for tasks.
- **Last checked:** 2026-12-22 (the new look’s rows), 2026-12-10 (the songs, landing extras and data budget rows), 2026-12-05 for the rest, against PLAN, VERSIONS (with ADR 0061), LATER, STATUS and the open issues.

**Status:** ✅ live on waymarrk.com · 🧪 built, on `dev` only · 🌑 live but switched off · ⏳ waiting on Adam · 💤 parked (LATER.md) · ☐ not built

## 1. The front door
| Feature | Status | Where |
|---|---|---|
| Landing page: the trail viewer, Nour walking it, what's different, "Why I built this", the questions | ✅ v1.14.0 | Phase 16, [ADR 0060](../decisions/0060-a-landing-page.md) |
| Request an invitation (name, email, what you'd learn, consent) | ✅ v1.14.0 | 16.7 |
| Visit counts without cookies (Vercel Web Analytics, landing page only) | ✅ v1.14.0 | 16.8 |
| Own domain, waymarrk.com (`www` redirects; dev: dev.waymarrk.com) | ✅ | HANDOFF 217, #708 |
| Landing extras: hero parallax, a separate FAQ page, a peek at the square, a sound on tap | ✅ the sound on tap is live (#701); the peek, parallax and a separate FAQ page closed unbuilt by Adam (2026-12-10) | 16.15, #597 |
| Sign in at `/login`, invite links, password reset by the keeper | ✅ | 2.3, v1.2, FRIENDS.md |
| Reset emails that reach friends (Resend as Supabase's mail; invites stay links) | ✅ (#844, read back 2026-12-14) | 2.1, #567, [ADR 0062](../decisions/0062-backups-and-mail.md) |
| Admin dashboard (now the keeper’s room, below; `/admin` opens it for the keeper): admin role with two-factor, request inbox, stats, players, message, gifts, jump to any step and Unlock everything on a test account | 🧪 on dev, not yet released (#861): role and two-factor, page, request inbox, stats, progress, money and limits, errors, log, players, message to all, practice at a level, Test tab with Unlock everything, gifts and resets (#839–#842, #846–#850, #852–#859); Accept sends the invite from `api/admin.ts` (#843); Switch off, Switch on and Delete account on a player’s page, never an admin or yourself (#851); docs, and the landing page’s and Settings’ line that the keeper sees progress and activity, never private content (#860) | Epics #836–#838, [ADR 0066](../decisions/0066-the-admin-dashboard.md) |
| The keeper's room: the admin dashboard inside the game (a key button in the purse only the keeper sees; a sheet with Home, People, Health and Tools), designed, with graphs; a separate keeper account on each site | 🧪 built on dev, the release (#861) to come: Adam's go and mockup OK 2026-12-14; the key and sheet, charts, the code step (#911–#915), Home (#916), People (#917), a player’s page (#918), Health (#919; mark an error fixed, Happening or Quiet, #937), Tools and the log (#920), switching between the keeper and learning accounts on one device (#925), the phone and accessibility walk with axe on each section, and RUNNING.md rewritten (#921) | Epics #907–#909, [ADR 0067](../decisions/0067-the-keepers-room.md) |

## 2. The city
| Feature | Status | Where |
|---|---|---|
| The painted square, with sound, small motion and day and night | ✅ | 4.6, Grounds |
| The places drawn as pictures, shown with `srcset` and fetched ahead (ADR 0071); no screen uses them yet | 🚧 | #1036, #1037, #1033 |
| World events by the calendar | ✅ | 4.4 |
| Never lost: the compass line on every screen, a first page for a new player | ✅ | 1.3, the Road |
| Nour the lamplighter: introductions, first-visit cards, the Guidebook | ✅ v1.3 | Phase 6 |
| Meet Nour first | ☐ not started | #961 |
| The Market: daily wares, furniture, wallpapers and floors | ✅ | E10, 7.8 |
| The Notice Board: quests, daily contracts, chests, the party feed | ✅ | E10, 3.3 |
| Empty plots for future guilds | ✅ (empty) | vision |
| The new look: dark wood, new lettering, one button, one panel, one way back | 🧪 dark wood, lettering, button, panel and way back on `dev`; some screens still light | #1033, #987, [scale.md](../design/scale.md) |
| Places as pictures made by our own scripts, people still painted by the app | ☐ being built (#1036, #1037) | #1033, [ADR 0071](../decisions/0071-the-city-in-pictures.md) |
| Two rooms in each hall, and signs that don't shrink with the painting | ☐ | #988, [ADR 0070](../decisions/0070-two-rooms-in-each-hall.md) |
| The Guidebook as a real book | ☐ | #971 |

## 3. You
| Feature | Status | Where |
|---|---|---|
| Avatar, wardrobe, gear, pets; a random Arabic name to start | ✅ | E5, #453 |
| XP, levels, gold, gems, streaks, streak freezes | ✅ | E2, economy.md |
| Ranks, trials, achievements and titles | ✅ | E13 |
| The ledger: what you've learned, shown | ✅ v1.0 | 1.6 |
| The milestone check: are the learner goals being met? | ✅ v1.8 | 13.3 |
| Take your data, and leave (export and delete) | ✅ v1.8 | 10.2 |
| Settings: one page, five groups of rows (You, Sound, Friends, Help, Account), a long part opening under its row; the daily goal is set in the hourglass and the Services list is the keeper’s | 🧪 | #964–#970, [ADR 0068](../decisions/0068-settings-one-page-one-home.md); `player/Settings.tsx`, `player/SettingsRows.tsx`, `player/settings.css`, `account/DeleteDialog.tsx`, `admin/Services.tsx` (all under `src/core/`); tests `tests/e2e/settings.spec.ts`, `player/SettingsRows.test.tsx`, `admin/Services.test.tsx` |
| A combo bonus inside activities | ✅ v1.18.0: letters and word sessions (provisional: +2 XP a run of 5, 3 a session); Instant Recognition on `dev` (#822); Koch runs never (marked at the end); the games wait | #570, #787, #822 |

## 4. Your house
| Feature | Status | Where |
|---|---|---|
| A room you walk in, decorate, and sit in | ✅ v1.4 | Phase 7 |
| Pieces that do things; notes at the letterbox; coziness; four facings | ✅ v1.5 | Phase 8 |
| A second room under the roof, for gems | ✅ v1.6 | 8.4 |
| Visiting a friend's room, and visiting together live | ✅ v1.4, v1.7 | 7.9, Phase 9 |
| Your House, seen from the corner, 14 × 10 squares, with a figure that walks ([ADR 0069](../decisions/0069-your-house-seen-from-the-corner.md)) | ☐ being built in `src/core/home/corner/`, not shown yet: the grid (#1014); saving takes the bigger floor (#1016) | #989 |

## 5. Caravanserai: Arabic (Palestinian)
| Feature | Status | Where |
|---|---|---|
| The road: 297 steps in 126 chapters, ending in the finale *The Stranger at the Gate* | ✅ | Phase 1, 4.2 |
| The script and its marks, reading drills, read it aloud | ✅ | E8, 9.3 |
| The slate: writing letters; *Spell it*; the inn's Arabic keyboard once you can spell | ✅ v1.8 | Phase 14 |
| Survival phrases with audio | ✅ | E9 |
| 3,390 core words in 113 chapters, with spaced repetition, a regular and a trial each | ✅ | E11 |
| Chapters 114 and on: the 323 voiced Maknuune words, 30 a chapter, the same lesson and gate (no regular or trial yet, epic #813); credited in chapter 114's intro and in Settings | ✅ v1.18.0 | #779, #780, ADR 0065 |
| Grammar cards; shared-root and pattern badges | ✅ | E11, 9.4 |
| The echo well: minimal pairs, shadowing, "did it understand you?" (Whisper) | ✅ | E14 |
| **The echo well: *Hear it*, sentence listening** (hear a sentence, pick its meaning, put its words in order) | ✅ v1.15.0 | Phase 11, #506 |
| Sit and talk with the regulars (AI), with memory, reputation, the Coach's tips | ✅ | E17 |
| The regulars' tales | ✅ v1.7 | 9.5 |
| **Songs: the singer's corner, learn lines through music, *Keep this line*** | ✅ v1.16.0 (2026-12-09) | Phase 15, #525, #528 |
| Songs: paste the lyrics of a song heard by ear | ✅ v1.17.0 | #643 |
| Songs: a song heard by ear takes the lyrics of the Tarab song it matches, with Tarab's credit | ✅ v1.17.0 | ADR 0063, #652 |
| The regulars speak aloud | ✅ v1.17.0: Hear it at the inn, Gemini's free TTS, ADR 0064 | #342 |
| Pronunciation scoring | 💤 same Azure call | #564 |
| More word chapters past the deck | ✅ v1.18.0: chapters 114–124; batch 2 not built | #565, #825, [ADR 0065](../decisions/0065-more-words-from-maknuune.md) |
| Recordings for phrases the deck lacks: our own four, then eight forms to a woman (six in v1.18.0), made once | ✅ | #566, #769, #783, #823 |
| A root explorer: "Roots" at the innkeeper’s table lists the met words that share a root, each playable | ✅ v1.18.0 | #569, #782 |
| Songs: sing a kept line back, heard or not heard (no score) | ✅ v1.18.0 | #785 |
| Songs: word-level timing | 💤 (Gemini's word times tried: unproven without hand-timed truth, #784) | #563, #784 |

## 6. Signal Tower: Morse
| Feature | Status | Where |
|---|---|---|
| The road: 75 steps in 10 chapters, ending in the finale *Forty Winters* | ✅ | Phase 1, 4.2 |
| Koch lessons for 41 characters, Instant Recognition | ✅ | E6 |
| Sending with a key (keyboard or tap), the decoder, your fist's timing | ✅ | E7 |
| The Codebook's words, Q-codes, prosigns; the callsign rush | ✅ | E12 |
| The Radio Room: QSOs with AI operators who answer your news | ✅ | E15, E16 |
| Past 20 wpm: your speed dial, the speed ladder to 35 wpm, the Long Copy | ✅ v1.8 | Phase 12 |

## 7. After the end
| Feature | Status | Where |
|---|---|---|
| The long evenings: master contracts, a station of the day, personal bests | ✅ | 4.1, ADR 0048 |
| The capstones: have the goals been met? | ✅ | 4.3 |

## 8. Friends: the Fellowship
| Feature | Status | Where |
|---|---|---|
| Friend codes, friends list, visiting | ✅ (shows once a player has a friend) | 3.1, 3.2 |
| Friends in the square, the party feed | ✅ | 3.3 |
| Challenges and the Arena | ✅ | 3.4 |
| Fellowship quests and gifts | ✅ | 3.5 |
| The wire: live Morse between friends | ✅ | 3.6 |
| Friends learning Arabic from the deck | ✅ v1.1 | ADR 0050 |
| Opening the Fellowship to a first real friend | ⏳ | 3.7, #332 |
| A weekly league | ✅ v1.16.0 (shown only with a friend) | 2.2, #571, [spec](../game/weekly-league.md) |

## 9. A third guild
| Feature | Status | Where |
|---|---|---|
| The guide to adding a subject | ✅ written | ADDING-A-SUBJECT.md |
| The third hall | 💤 ⏳ your pick of subject | 4.5, #337 |

## 10. Running it (for Adam)
| Feature | Status | Where |
|---|---|---|
| The keeper's handbook, the weekly keep-alive | ✅ | 4.7, 1.9 |
| Fair shares of the free AI (daily allowances) | ✅ | 2.2, ADR 0041 |
| Our own error log | ✅ v1.8 | 10.1 |
| The full QA, UX and UI check of the finished site | ☐ after the new look | #978 |
| CI: unit, browser and accessibility tests; the Arabic-Latin agreement check | ✅ | 13.1, CI.md |
| The data budget: size report built; prod measured at 27 MB (2026-12-10); the retention ADR waits until the monthly report passes 300 MB | ✅ | 13.2, #516 |
| Weekly encrypted backups of the live database | ✅ v1.16.0; running weekly since 2026-12-06 (first run green, 608 KB); a restore drill owed | 2.3, #568, [ADR 0062](../decisions/0062-backups-and-mail.md) |

## Now / Next / Later

The chapters ahead follow [ADR 0061](../decisions/0061-the-road-past-one-x.md); each opens on one decision of Adam's.

- **Now:** v1.18.0 (new words and their roots) is live; Adam listens to the six phrases and some Maknuune voices on the live site. The new look is being built on `dev` ([build order](../research/the-new-look-2026-12-22.md#the-one-build-order)).
- **Next:**
  - **1.19.0, the keeper’s room:** built on `dev`, waits for Adam (#861);
  - **then the new look,** as the next free 1.x numbers ([VERSIONS](VERSIONS.md#the-road-ahead-200-and-after-accepted-2026-12-05-adr-0061));
  - **1.18.0, new words and their roots:** released 2026-12-12 (#832);
  - **1.17.0, the regulars speak:** released 2026-12-10 (#791);
  - **1.16.0, songs:** released 2026-12-09 (15.6);
  - **2.0.0, the Fellowship opens:** a first real friend (3.7), then reset emails through Resend, a weekly league and backups (ADR 0062).
- **Later** (by chapter):
  - **3.0.0, Voices** (Azure, paid): pronunciation scoring, scoring your singing, the last form to a woman, if no free voice passes (the regulars' voices, our own four phrases and eight forms to a woman are built free on Gemini, ADR 0064, #783);
  - **4.0.0, More road** (from Maknuune): more word chapters (the first 11 and the root explorer shipped in v1.18.0; batch 2 is epic #825);
  - **5.0.0, A third guild** (a subject);
  - any time in 1.x: combos in Instant Recognition are on `dev` (#822).

Sources for the format: [Productboard, the feature hierarchy](https://academy.productboard.com/hierarchy-deep-dive); [Jeff Patton, story mapping](https://jpattonassociates.com/wp-content/uploads/2015/03/story_mapping.pdf).
