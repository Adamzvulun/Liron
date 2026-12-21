# Nour, Settings, the daily goal, the Guidebook and the full check: plan (2026-12-21)

**Status:** approved by Adam on 2026-12-21 ("Yes to all"), with every recommendation. Nothing is built yet: he asked for planning only, so the build waits for his go.

**Adam's words** (TO-PLAN, 2026-12-14 and 2026-12-21):
- "Nour presents himslef first in his own section instead of inside the first one - it is random and not intuitive to understand who that is and what he does"
- "settings tab is too cluttered and not scrollable" (the scrolling is fixed, #957)
- "guide book looks lacking, just text on brown background"
- "duplicate set daily goal"
- "also were due to run a full qa/ux/ui check on the site"
- "also why does the setting open its own page now" (answered; the choice is in the plan below)

**Pictures:** [the design folder](../design/guide-settings-v0/README.md), before and after. **Decision:** [ADR 0068](../decisions/0068-settings-one-page-one-home.md). **The check's own plan:** [full-check-plan](../process/reviews/2026-12-21-full-check-plan.md).

## What is there now

Looked at on 2026-12-21 in the production build with a made-up player, at 412 × 839 (phone) and 1280 × 720 (desktop).

| Thing | What the screen shows |
|---|---|
| **Nour** | Nour's first card says "Welcome to Waymark. I’m Nour; I light the lamps here. This line always says what to do next." The name, the job and the compass line share one card, and the compass line is what glows, not Nour. The spec's "ask me: tap me, by the compass" ([the-guide.md](../game/the-guide.md) §3.2) never made it into the words, so nothing says how to call Nour. |
| **Settings** | 1,749 px tall on a phone, about two screens; 1,616 px on desktop. Ten sections in one unbroken panel, with no group headings. "Sign in to another account" is the loudest button. "Download my data" sits in the danger area though it is harmless. |
| **The daily goal** | Set in two places: the hourglass in the top bar, and Settings → Change. **Settings' one is broken:** Change opens the choices at the bottom of the page, about 1,400 px below the button on a phone (299 against 1,696) and 1,230 px on desktop, so it looks as if nothing happened. |
| **The Guidebook** | Fifteen names in a plain list, no pictures, and each page one paragraph (22 to 157 words; Your House is the longest). **One page is false:** Gold and gems says "Nothing costs gems yet", but the roof costs 15. |

## What the research says

Marked *read* where the page was opened, *search summary* where only the search result was seen.

- **Settings.** Android's guidelines (*read*): more than 10 to 15 items on a screen can overwhelm; group related items; show the current value under the title; avoid words like "change" in titles; for a setting found in two places, keep one screen and link to it. [source.android.com](https://source.android.com/docs/core/settings/settings-guidelines)
- **Page or panel.** The usual advice is a page when there is much to read or do, and an overlay for one short task. Page-like overlays break Back and are closed by accident (*search summary*: Nielsen Norman Group, Smashing Magazine 2026).
- **A guide character.** We found no study that tests "say who you are before you explain". It rests on Adam's report and on design advice that a guide needs a reason in the world to help (*search summary*). What we do have is in [new-player-guides.md](new-player-guides.md): keep it short, skippable and one thing at a time.
- **Reading.** People scan for headings; short paragraphs and lines of 50 to 75 characters read best (*search summary*: Baymard, Microsoft's style guide, Nielsen Norman Group). We found no controlled proof that pictures help understanding. They are here because the page looks bare and to tell places apart at a glance.
- **Checking a site.** One rater of a problem's severity is unreliable and three are satisfactory; rate from 0 to 4 on how often, how badly and how persistently it hurts (*read*, [Nielsen Norman Group](https://www.nngroup.com/articles/how-to-rate-the-severity-of-usability-problems/)). W3C's WCAG-EM gives the steps: scope, explore, sample, evaluate, report (*search summary*).

## The plan, item by item

### 1. Meet Nour first
- A meeting step of its own comes first: a big portrait, "Nour, the lamplighter", and only Nour ringed on the square.
- The words: "I’m Nour. I light the lamps in Waymark, and I show new travelers around. Whenever you wonder what something is, tap me, here by the compass."
- Buttons: **Skip** and **Show me around**. Then the three pointers as today, with the compass one no longer introducing Nour. Four steps instead of three.
- **Turned down:** a full-screen meeting (one more thing to close before playing); "Not now" in place of Skip (untrue, since Skip ends the welcome for good); greeting players who have already had the welcome (they can choose "Show me around again").

### 2. Settings, tidied
- **Keep the page** (recommended). Back works, there is more here than a panel should hold, and Adam asked for "its own tab, not an overlay" on 2026-12-15. The iPhone crash is no longer a reason: its main measured cause was the square.
- One page, five headed groups: **You, Sound, Friends, Help, Account**. Each thing is one row, and the longer ones open in place under their row.
- In the mockup it is 1,095 px on a phone instead of 1,749.
- "Services" is a check of our own keys, of no use to a player: it moves to the keeper's room, Health.
- Download my data leaves the danger area. Delete stays last, in red, with the same steps before it deletes. The line on what Adam can see stays in plain view under Account (the mockup leaves it out).
- Credits stay one tap away, since the word list's license asks for them.

### 3. The daily goal has one home
- **The hourglass keeps it** (recommended): it is where the goal is shown, one tap away, and the Guidebook already sends players there. Settings loses its row, and the broken editor goes with it.

### 4. The Guidebook, a real book
- An open leather-bound book, "Kept by Nour, the lamplighter". The contents are in four chapters: The city, The guilds, What you earn, Good to know. Places get their own painting, numbers their own icon.
- A page has a picture, one opening line, its parts with small pictures, short facts, **Take me there**, and the pages before and after.
- Two pages side by side on desktop, one at a time on a phone.
- The pictures are the city's own paintings, so there is nothing to buy or draw from scratch.
- The false line about gems is fixed first, on its own.

### 5. The full check
Its own page: [2026-12-21-full-check-plan.md](../process/reviews/2026-12-21-full-check-plan.md). It runs after items 1 to 4, so it doesn't inspect screens about to be replaced.

## What could go wrong
- **The iPhone's memory.** The square crashed there from layers that nobody saw (2026-12-15). Every issue that adds pictures or a ring measures the layers at phone size, pseudo-elements included, and adds no filter and no new running animation on touch screens.
- **Hiding too much in Settings.** Rows that open in place can bury a thing. Every row names what it holds, and a browser test opens each one.
- **Rewriting the Guidebook loses a fact.** The songs page and the leaving page say what happens to a player's data. Those facts are carried over one by one, and the reviewer compares old and new.
- **Four steps from Nour may feel long.** Skip is on every step.

## Epics and issues, in build order

Each issue is one PR of about 30–60 minutes. Every *After* is in the issue.

- **#961 meet Nour first**
  - #962 Nour gets a first step of their own in the welcome
  - #963 Nour's meeting card: the big portrait, on every phone size (after #962)
- **#964 Settings, tidied, and one home for the daily goal**
  - #965 The daily goal is set in the hourglass only
  - #966 Settings moves out of Hud.tsx, unchanged (after #965)
  - #967 Settings rows and groups: You, Sound, Friends (after #966)
  - #968 Settings groups: Help and Account (after #967)
  - #969 The Services list moves to the keeper's room (after #966)
  - #970 Settings: the phone and accessibility pass (after #968, #969)
- **#971 the Guidebook, a real book**
  - #972 The Guidebook's facts, checked against the code
  - #973 Guidebook pages in parts: the shape, and the places' words (after #972, #968)
  - #974 The Guidebook's other pages in parts (after #973)
  - #975 The Guidebook's cover, contents and pages (after #974)
  - #976 The Guidebook's pictures (after #975)
  - #977 The guilds' pages, and the Guidebook's last pass (after #976)
- **#978 the full QA, UX and UI check**
  - #979 The check: the screen list and the sweep script (after #963, #970, #977)
  - #980 The check: run the sweep and write its findings (after #979)
  - #981 The check: Safari's engine, once, in GitHub Actions (after #979)
  - #982 The check: walk the site as a new player (after #980)
  - #983 The check: walk the site as a regular, and as the keeper (after #982)
  - #984 The check: Adam's ten minutes on a real iPhone (after #983)
  - #985 The check: rate, file and report (after #981, #983; it doesn't wait for #984)

## Adam's calls
| Choice | Recommendation |
|---|---|
| Settings: a page or a panel over the square? | Keep the page |
| The daily goal: the hourglass or Settings? | The hourglass only |
| Build these looks (Nour's card, Settings, the Guidebook)? | Yes, as in the mockups |
| Run the full check after the four builds, or now? | After |
| #984: 10 to 15 minutes on your iPhone, near the end of the check | Yes: no tool here can stand in for a real iPhone |
