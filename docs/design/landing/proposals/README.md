# Landing page: four proposals (2026-11-29)

Adam on round 2: "too cluttered … things are unrelated and chaos is the theme". He asked for several designs, previewed and not built, so he can choose one. These are static mockups. Nothing here is wired into the site.

## Why round 2 felt like chaos

- **New art that isn't the game's.** The street scene was drawn for the page, so it looked unrelated to Waymark's real city, and cruder.
- **Every section had its own shape:** arch, tower, fence, door, board and window. Nothing repeated, so nothing felt designed.
- **Text sat on boxes over a busy picture,** all the way down the page.

## What professional pages do

Looked at as screenshots, 2026-11-29: Duolingo, Brilliant, Kinnu, Speak, Things, Tiny Glade, Townscaper, mymind and Clozemaster. They share three habits:

- one strong idea per page;
- a lot of quiet space, with one surface style and one accent color repeated;
- **the real product shown**, either as screenshots (Things, Speak, Brilliant) or as one big piece of its own art (Tiny Glade, Townscaper).

Waymark's strongest asset is its painted city, so **all four proposals use real screens from the game** (taken from the app, in `img/`) and only the app's own fonts, Cinzel and Alegreya Sans. All four keep:

- copy.md draft 2's words;
- one primary button, with Sign in as a quiet link;
- the form, the nine questions, and the footer with Contact.

## The four

See `overview.jpg` for the four first screens side by side. Each `*-board.jpg` shows the whole page at 1280 px and at 375 px.

|                     | Idea                                                                                                                                                                                                                                                                | Looks like                    | Length at 1280 px             | Good at                                                                               | Weak at                                                                        |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- | ----------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| **A · The square**  | The city square fills the first screen, with the words on one parchment panel, as the game's quest panel does. Below it is a calm parchment page with the halls as large framed screenshots, in alternating rows.                                                   | Things, Duolingo              | about 4.4 screens             | The clearest "this is a game you walk around in". A familiar, professional structure. | The longest page.                                                              |
| **B · One lantern** | One painting, the Caravanserai at night, then a short, quiet page in one centered column, read by lamplight. No boxes, and lamplight yellow used only for the buttons.                                                                                              | Tiny Glade, Alba              | about 4.5 screens, mostly air | The calmest and most atmospheric.                                                     | Shows less of the game. The halls are small round pictures.                    |
| **C · The tour**    | Built from the app's own panels (dark wood, brass edge). The first screen has the words beside a viewer with tabs (the square, the Caravanserai, the Signal Tower, your house), so visitors click through the real places. Everything else fits on one more screen. | Product tours (Things, Speak) | about 2.3 screens             | The shortest. Shows the most of the game in the least space.                          | The tabs need a little JS. It feels a bit more "app" than "story".             |
| **D · A letter**    | The page is one letter on a desk, from Adam: Nour in the corner, postcards from the city, "— Adam" at the end.                                                                                                                                                      | personal sites, zines         | about 3.6 screens             | The most personal. It fits "a personal project for a few friends".                    | It depends on Adam's own note (#595). The first screen shows less of the city. |

## Whichever is chosen

- **The build:** rebuilt from the chosen mockup into `welcome/` with no inline styles, to keep the CSP. The round 2 street scene and its section shapes are retired.
- **The pictures:** real screenshots of the city, so they need an update whenever the city's art changes. At about 0.2 MB each, they would be served as WebP.
- **Unchanged:** the round 2 tests that still apply (the form, the FAQ, axe, no sideways scroll) are kept.
- **No new dependency or font.**

## C2: C revised (2026-11-29)

Adam: "c is the best". What he wants changed:

- **too bright** after the first screen;
- **drop** the "how a day goes" content;
- **one section per screen,** like B, never two at once like C's form and FAQ;
- **more interactive,** with the page changing as you scroll;
- **outside-the-box ideas** to add.

The preview is `c2-tour.html`, with a scrollable copy published as a private artifact for Adam.

**Built into the preview:**

1. **Dark all the way down,** in the app's wood, brass and vellum.
2. **The viewer walks the city as you scroll.** It stays put while the words change beside it, and crossfades from the square to the Caravanserai, the Signal Tower and your house, zooming in slowly at each place. The tabs follow along, and clicking one jumps there. On a phone, the viewer sits at the top.
3. **A trail of waymarks** on the right shows where you are on the page and jumps to any part of it.
4. **Try a letter:** tap ب to learn its name and sound.
5. **Send K:** a Morse key you hold to beep, with sound. Send long, short, long and it says "That’s K." K is really one of the first two sounds in the Signal Tower.
6. **Your room furnishes itself** as you scroll through "Your corner of the city", from the bare starter room to a full one.
7. **The form and the questions** each get a screen of their own. The empty lot became the form's opening line.

**More ideas, not built yet (Adam picks):**

- **Day to night:** the square goes from day to dusk to lamplit night as you scroll down, with the lanterns lighting one by one.
- **Nour walks with you:** Nour moves along the bottom edge a step per screen, with one short line each.
- **Your name on the door:** as you type your name in the form, it appears on the door plaque in the viewer.
- **Your name in Morse:** the key taps out the name you type, as light and an optional beep.
- **Choose a door:** sign-up asks "What would you like to learn?" by letting you click a hall's door, or the empty lot to suggest a new one.
- **Walk the square:** on the first screen, the arrow keys or a tap move your character across the square, and stepping onto a door opens that hall's screen.
- **Hear the city:** an off-by-default sound toggle for the fountain and the tower's wind. It needs licensed sound files, so it's a question for Adam before anything else.

## Wild concepts (2026-11-29)

Adam didn't like C2: "give me some more designes with the ideas you had, go wild". `wild.html` holds four interactive concepts, switched from a bar at the bottom. A copy with the pictures embedded is published as a private artifact. All four are built on the real square, with its characters removed (`img/square-empty.jpg`).

1. **Walk in.** The page is a tiny playable square. Click the ground or use the arrow keys, and Nour walks there. Click a door and she walks to it, then a game-style dialog opens:
   - the Signal Tower has a Morse key to send K;
   - the Caravanserai has the letter ب;
   - the Notice Board holds the sign-up form, and the name you type appears on your house's plaque;
   - the empty lot and the Arena have a line each.
2. **Dusk.** Scrolling pans across the square and runs the day from morning to night. Lanterns light one by one, stars come out, and one card at a time follows the pan. Then a night screen with the form and the questions.
3. **Doors.** Scrolling zooms through each door: into the Caravanserai (try ب), back out, into the Signal Tower (send K), back out, then into your house, where the bare room fills with furniture.
4. **Lamplight.** The square is dark. Your pointer is a lantern that lights it, and finding the five places is a small game. Nour's dialog answers the questions as a conversation. Her lantern blinks K in Morse, and "I want in" opens the form inside the dialog.

## Back to C, with new words (2026-11-29)

Adam: "lets go back to option c … add why it was built and what is better and different from our competitors and other learning apps". C's look is unchanged. "How a day goes" became two sections:

- **Why I built this:** a **draft** in Adam's voice, marked as one on the preview. It is built only from his goals in `docs/vision.md` (the Arabic spoken around him in Israel, Morse by ear, one place, a few friends). Adam rewrites it (#595).
- **What’s different here:** six points. Each is true of the app today:

| Point                                                                                                                               | Where it's true                                                                                                                                                                                              |
| ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Spoken Palestinian Arabic, native recordings, script from day one, Hebrew as a bridge                                               | ADR 0002; the private deck in `content/` (personal use); Hebrew in the Arabic hall's screens                                                                                                                 |
| You talk with people, not a quiz                                                                                                    | ADR 0007 (partners act as people). The FAQ says they are AI.                                                                                                                                                 |
| Morse that sticks: Koch order at real speed, by sound; you key replies and the key reads your timing; radio contacts with operators | Koch order (ADR 0028, `src/subjects/morse/code.ts`); character speed never slowed, Farnsworth gaps (ADR 0009); the sending decoder in `src/subjects/morse/send/`; the Radio Room (`src/subjects/morse/qso/`) |
| Reviews just before you'd forget                                                                                                    | FSRS in `src/core/progress/`                                                                                                                                                                                 |
| Your progress is a place; friends visit, challenge, gift                                                                            | home, ranks, Fellowship, Arena                                                                                                                                                                               |
| Rewarded for real skill: ranks open on real skill checks (for example, keying at 15 wpm); no XP races, leagues, ads or energy bar   | `morseMet` in `src/subjects/morse/ranks.ts` (Keyer: a sending speed of 15 wpm or faster); ADR 0035; no leaderboards, leagues, ads or energy in `src/`; vision: "No demotion leagues", "mastery can't be bought"           |

**Other apps, checked 2026-11-29.** The page names no app; these facts back the wording:

- Duolingo's Arabic course teaches Modern Standard Arabic. Its own blog says MSA is what you learn there, in a less formal spoken style ([Duolingo blog](https://blog.duolingo.com/arabic-dialects)).
- Duolingo replaced hearts with energy in 2025. In the free tier, energy runs out, and ads, gems or a subscription refill it ([Duolingo blog](https://blog.duolingo.com/duolingo-energy/); [Duolingo Wiki](https://duolingo.fandom.com/wiki/Energy)).
- Duolingo's leagues move the bottom of each weekly board down a tier. That comes from a third-party write-up only ([Deconstructor of Fun](https://duolingo.deconstructoroffun.com/mechanics/leagues)), so the page says only that Waymark has no leagues.

**Then (Adam: "yes" to both):** below the first screen the page is now dark, and every section has a screen of its own: why I built this, what's different, join, and questions. The build waits until Adam says the design is right ("wait until we perfect the design").

## Chosen: C with the waymark trail (2026-11-29)

Adam: "ok the design is set". The design is `c-tour.html`, with a private, scrollable copy published as an artifact. It has:

- the hero viewer with working tabs;
- a waymark trail down the page, with a stone and a hanging signboard at each stop;
- Nour, who walks the trail as you scroll and says one line beside each signboard;
- scroll snapping to each waymark (removed after Adam's phone test, 2026-11-29: it felt goofy);
- the sealed letter, six medallions, the notice board with the form, and the arched window of questions;
- a footer with Sign in and Contact only.

Then (Adam, 2026-11-29): the letter is shown without the draft tag until he rewrites it; "Morse by ear" became "Morse that really sticks", and "Nothing to buy" became "Rewarded for real skill".
