# Morse receive lessons (E6)

How the Signal Tower teaches you to hear Morse: the Koch lessons (#31) and how they connect to speed (ADR 0009), spaced repetition (ADR 0022), skill ratings (ADR 0024) and the Instant Recognition game (#32). The letter order and the unlock gate are in [ADR 0028](../decisions/0028-morse-koch-order-and-gate.md).

## The short version (for Adam)
- **You only ever hear Morse and see letters.** No dot-dash charts, no "dah-di-dah" spelled out. That is Koch's core idea and the reason the method works (sound patterns, not counting).
- **Characters play at 20 wpm to start; the dial in the Signal Tower sets 18–20 now, more as the ladder opens (12.2).** What slows down for a beginner is the *gap between* characters (Farnsworth). The gap closes by itself as you get better (ADR 0009).
- **A lesson is a few short runs.** One run is 1 minute of sound, in groups of 5 characters (about 30 characters at 6 wpm overall, 55 at 10, 70 or more at 20). You copy what you hear as it plays. A good Morse day is about 10 minutes (6–8 runs); research and practitioners agree that short daily sessions beat long rare ones.
- **A new character unlocks after two runs in a row at 90% or better.** Two runs are about 2 minutes of copy, short of the 5 minutes of continuous copy that older Koch guides use as the test: the player found longer runs too long (ADR 0028).
- **When a character is new, you meet it first:** it plays three times with its letter shown big, then 10 quick "this one or that one?" choices against characters you already know. Then it joins the runs.
- **Weak characters come up more often.** Each character's accuracy and its spaced-repetition record decide how often it appears. Nothing you've unlocked drops out for good, though a short, slow run with many letters can leave some for the next.
- **On a phone you tap big buttons**, one for each unlocked character. On a computer you type.
- **We measure from day one:** accuracy per character, minutes practised, characters unlocked, and the effective speed. The M2 retro answers "is it teaching Adam?" with these numbers.

### Where I had to choose without a source
I checked; these points aren't settled by research I could find, so they're my choices, marked so we can revisit them with real numbers:
- **Two runs in a row** (rather than one test, or three). One 1-minute run is far shorter than Koch's 5-minute test, so one run alone is too easy to pass by luck. Three felt slow for a game; one learner's rule of thumb uses three.
- **The new character appears more often** (about 1 in 4 characters in its first lessons). I found no source that confirms or rejects this.
- **The meeting drill** for a new character. Koch tools usually just add the character to the random mix. A short introduction fits a game better and still uses sound only.
- **The Farnsworth steps** (below). ADR 0009 says "automatic"; the step sizes are mine.

## A lesson, step by step
1. **Warm-up (returning players).** If you've been away a day or more, the first run uses only characters you already have, with the ones due in spaced repetition weighted up. It can't unlock anything; it gets your ear back. It doesn't count toward the two runs in a row, and it doesn't break them either.
2. **Meet the new character** (only the first time it appears). It plays three times with the letter shown large. Then 10 quick "which was it?" choices between it and two characters you know, with an instant replay when you miss.
3. **Runs.** 1 minute of sound in groups of 5, from the unlocked characters. You type or tap as you hear. A character you don't catch can be skipped (space on a keyboard, the "–" button on a phone). A skip is always a miss; "?" is a character of its own from chapter V. Guessing is fine.
4. **After each run:** your score, a side-by-side of what played and what you copied, and replay buttons for every miss. If you passed the gate, the next character is announced and the meeting starts.

## The entrance test (#1549)
For someone who already knows some Morse. While Morse isn't begun (two letters, never placed, no run, no trial: `notBegun`), lesson 1's start card offers **Start from the beginning** (what “Begin” was) and **I already know some**, which opens the door `?open=entrance` (`Entrance.tsx`, `entrance.ts`).
- **The player picks the space between letters:** 6, 10 (chosen at first) or 15 words a minute; letters at 20. The lessons' ceiling for the letters open doesn't apply to the test.
- **Up to 3 rounds of 30 letters,** 90% to pass. A round is about one chapter: 22 of its letters (each at least twice) and the last 8 before it, each once, so that every chapter counted as known has had all its letters played; chapter 1's round is all its own. Chapter 2 first; passed, then 4, and then 5 or (failed) 3; failed, then 1.
- **The end** names the lesson they start at, its letter and why, or the last trial for someone who knows every letter. **Start here** places them (`place`) and saves the space chosen; **Start earlier** takes a chapter before it, or the very beginning. At the very beginning, however they got there, the space isn’t saved: they are a new player, at a new player’s 6.
- **Nothing is saved or sent before that:** no reviews, ratings, XP, minutes or events. Morse is read again just before the save, and a player who has begun meanwhile is left as they are. A save that fails is dropped (`saveState(…, { keep: false })`), so it says so and can be tried again.

## Scoring and the gate
- **Per character, like LCWO.** What you copied is aligned to what played (edit distance), so one missed character doesn't shift the rest out of line. Each played character counts as right or wrong.
- **Run accuracy** = right ÷ played.
- **Gate:** two runs in a row at ≥ 90% unlocks the next character (ADR 0028).
- **No going backwards.** A bad day never re-locks a character. Low accuracy slows the gaps instead (below).

## Speed (Farnsworth, ADR 0009)
- Character speed: 20 wpm to start; the dial in the Signal Tower sets 18–20 now, more as the ladder opens (12.2). It never drops below 18.
- Effective speed starts at **6 wpm** and changes after each run, one step from the speed that was played:
  - ≥ 95%: up 1 wpm
  - 85–95%: unchanged
  - < 85%: down 1 wpm
  - Bounds: 5 wpm up to the character speed (then there's no extra gap at all), and never over the ceiling for the letters unlocked (#1547):

    | Letters unlocked | 2–8 | 9–16 | 17–24 | 25–32 | 33–40 | 41 |
    |---|---|---|---|---|---|---|
    | Ceiling, wpm overall | 8 | 10 | 12 | 15 | 18 | the letters' own speed |

  - A faster saved speed plays, and shows, at the ceiling; reading it rewrites nothing. When a letter opens, the new count's ceiling applies.
  - The introduction of a new letter plays at the same speed as the runs.
- A new character doesn't reset the speed. Accuracy dips when it joins and recovers; that's expected in Koch training.

## Choosing characters (FSRS and ratings)
- **The Koch gate decides what's unlocked. FSRS only decides the mix.** A run includes every unlocked character it has room for, so spaced repetition never hides one. A short, slow run with many letters has no room for all: the new one keeps its quarter, the weak and due ones go in first, and the rest wait for a later run.
- Each character's weight in a run comes from: its FSRS due date (overdue weighs more), its recent accuracy (weak weighs more), and the new-character boost. No character goes below a small floor, so all of them keep coming.
- **After each run, every character that played is recorded:**
  - **FSRS** (`recordReview`, item `char:K` etc.): *Good* if always right, *Hard* if right at least half the time, *Again* below that (`gradeFrom` in `core/srs/scheduler.ts`, changed 2026-11-04: one slip among many right answers no longer resets a character). (*Easy* is not used yet; it may come once we track speed per character.)
  - **Receive rating** (`recordResult('receive', 'char:K', score)`): the score is that character's accuracy in the run (0 to 1).
- **Instant Recognition (#32)** uses the same items: one character plays, you press it, and your reaction time joins the score. It rates items (Glicko) and favours the slow ones.

## Input
- **Computer:** type the letter. Space skips one you missed.
- **Phone:** a grid of big buttons, one per unlocked character, always in Koch order so their places don't move. 48 px or larger, the same tap-target size as elsewhere. Plus a "?" skip button.
- **iOS silent switch:** Safari treats web audio as "ambient" by default, so the silent switch mutes it. Every audio context is made by `newAudioContext()` (`src/core/audio.ts`), which first asks for a "playback" session with the [Audio Session API](https://bugs.webkit.org/show_bug.cgi?id=264473) (Safari 16.4+, feature-detected; other browsers don't need it). So Morse plays through the switch like a music app. Safari gives the microphone to no “playback” session, so a recording holds it at “play-and-record” until its tracks stop (`holdForRecording`, #1585). Done 2026-11-04; still to check on a real iPhone.

## Sound engine (#30)
`src/subjects/morse/player.ts` plays text as Morse; `timing.ts` holds the maths.
- **Timing:** PARIS standard (a dit lasts 1.2 ÷ wpm seconds). Farnsworth gaps use the ARRL formula (Jon Bloom, KE3Z, QEX 1990): only the gaps between characters and words stretch, in a 3:7 ratio.
- **Accuracy:** every key-down is scheduled on the audio clock, not with timers. Measured in Chromium (offline render, 2026-11-03), every tone started within the 2 ms measuring window of its planned time.
- **No clicks:** each key-down rises and falls over 5 ms.
- **Settings:** character speed, effective speed, pitch (default 600 Hz) and volume.
- **Browsers:** sound starts only from a tap or click (`unlock()` or `play()` in the handler). Android Chrome uses the same engine as desktop Chrome. It has not been tried on a real phone yet; that happens when Adam tries the first lesson.
- **Later (E16):** `route` lets noise, fading and interference sit between the tone and the speakers. Nothing is built for it yet.

## Where it lives (#31)
- `src/subjects/morse/lesson/`: `Lesson.tsx` (the screens), `progress.ts` (saved progress, the gate, warm-ups, weights, XP, and reporting a run), `score.ts`, `build.ts`.
- **Saved state** (the Morse subject's state, ADR 0019): letters unlocked, effective speed, recent run scores since the last unlock, letters met, each letter's smoothed accuracy, the last run's time and the number of runs. Unknown or broken values fall back to a fresh start.
- **After each run**, in order: state, then each letter's review (FSRS) and receive rating, then XP, then minutes.
- **The Signal Tower is the Morse subject's `Hall`**: the platform hands it the subject's API, so the lesson never touches the database directly.

## Instant Recognition (#32)
The Signal Tower's second tab (Adam approved the design on 2026-11-03). Code: `src/subjects/morse/recognition/`.
- **A round** is 60 seconds and uses only the letters unlocked in the Koch lessons.
- **Each letter** plays once, and the lamp starts dimming when the sound ends. You have 3 seconds to press it.
- **Points:** a right answer scores 10, plus up to 30 for speed (timed on the audio clock from the end of the sound). A wrong answer or a timeout shows and replays the right letter.
- **Letter choice:** slow letters come up more often, weighted by each letter's saved reaction time. The same letter never comes three times in a row.
- **After a round:**
  - The saved state keeps the personal best, the rounds played and each letter's smoothed reaction time. A letter never answered right counts as 3 seconds.
  - Each letter played gets one receive rating: the mean of its answers' scores, where right and instant is 1, right at the last moment is 0.5, and wrong is 0.
  - XP is about 0.4 per right answer (about 10 a minute), plus the round's minutes.
- **The result screen** shows points, a new personal best, right answers, average reaction time, XP, and each letter from slowest to fastest.

## The tower hall and "The Silent Beacon" (#33, #34)
Adam approved the hall, the story text and the trial rewards on 2026-11-03.
- **The hall** (`src/subjects/morse/hall/`) opens when you enter the tower: two rooms in the halls’ shared frame, each a picture drawn by `art/` with a sign for each station (#1005, [ADR 0070](../decisions/0070-two-rooms-in-each-hall.md), [ADR 0071](../decisions/0071-the-city-in-pictures.md)).
  - **The ground floor:** the Koch lessons, Pairs (a card game of sounds and letters, #1913, `src/core/pairs/`), Instant Recognition and the stair, with one lamp per letter of the current chapter (dark until its letter is met) and the trial’s gate at the top. While a trial waits, the gate stands open with its sign.
  - **The lamp room:** the Codebook, sending and the Radio Room, whose door stays padlocked until the Far Station opens. The great lamp shines at full strength once the beacon is relit.
  - **The bar at the bottom** has the next step and Go; the chapter’s name opens its story, and the step count opens your journey. In both halls the story also opens by itself at a chapter’s start, and at its end where the road stays on that chapter (in the Caravanserai and the Tower’s chapters 1 to 5, once its trial is passed with a step of it still to do, such as a practice step or a skipped station; a finished road; the Caravanserai’s finale), once each per player and device (#1009); the parts in between wait behind the name. Nour’s card, a level up, a rank up or anything just pressed come first. A start held back, or one you were past before you got back to the hall, opens on a later visit while you are still in that chapter, with its opening above today’s line. A player who already knew the hall before the device remembered anything, and is mid-chapter, gets nothing until the next one. A chapter’s last words show on its trial’s own screen. The rank button opens your rank, receive and send ratings and speed.
  - **It opens** on the room of the next step (a waiting trial: the ground floor), and the way back from a station returns to that station’s room.
  - Behind a station stands a picture: the listening desk, the Radio Room, or the ground floor behind a trial (`pictureOf` in `hall/rooms.ts`).
- **The story** lives in `content/morse/questline.json`, a content pack: each chapter is an item (letters, intro, trial, outro), each lamp's line is an item, and each chapter is a lesson. Five chapters cover the whole Koch order:

  | Chapter | Characters | Trial | XP |
  |---|---|---|---|
  | I "Embers" | K M U R E S N A | The Gatekeeper | 50 |
  | II "The Upper Stair" | P T L W I . J Z | The Warden of the Stair | 75 |
  | III "The Lantern Room" | = F O Y , V G 5 | The Keeper of the Lens | 100 |
  | IV "The Far Voice" | / Q 9 2 H 3 8 B | The Storm Front | 125 |
  | V "The Beacon Speaks" | ? 4 7 C 1 D 6 0 X (nine lamps) | The Beacon's Answer | 150 |

  Chapters III–V were written on 2026-11-09 while Adam slept, on his instruction to make the calls he would make (the story continues to the beacon relit and the Radio Room opening, which leads to the QSOs of E16). Before then, letters 17–41 unlocked without story or trials. A player already past a new chapter's end isn't stopped by its trial: the gate holds only at the exact end of a chapter.
- **Trials hold the gate:**
  - When every lamp of a chapter is lit, the next letter stays locked until the chapter's trial is passed. Lessons can still be practised meanwhile.
  - The trial is 50 characters from all your letters, and passes at 90% or better.
  - Passing unlocks the next chapter's first letter and pays bonus XP: 50 for the Gatekeeper, 75 for the Warden of the Stair.
  - Failing costs only the attempt. The run still counts as practice (reviews, ratings, speed).
- **A player placed further on** (`placed`, #1548) takes the trials of the chapters behind them when they like, from Your journey, in order (`?open=skipped`): the letters up to that chapter's end, the same XP and chest, and the lesson stays. A trial passed at the gate first gets its XP at once and its chest once those are passed. While placed, the rank panel has “Start from the beginning”: the lesson goes back to 1 and everything earned stays. A save that lost the mark (a 2.5.0 page drops it) reads as placed when a chapter behind the open letters has no passed trial (`parseProgress`, #1660).
- **Ranks don't come from trials.** They follow discovery 04 (Adam, 2026-11-03).

## Sending at the telegraph table (#35, #36, #37)
Built overnight on 2026-11-03 while Adam was away (his instruction: keep going and make the calls he'd make). It awaits his review.
- **The drill:** key 5 groups of 3 letters, drawn from the letters you've learned to hear. Receiving comes first, the usual order. Letters light up teal when the tower reads them right and ember when it reads them wrong.
- **The key** (#35):
  - Hold the space bar on a computer. Auto-repeat is ignored, and leaving the window lets the key go.
  - On a phone, hold the big brass key. It doesn't scroll, zoom or open a menu while you key.
  - The sidetone's oscillator runs the whole time and only its volume switches, with a ~5 ms edge. That's the shortest path from press to sound in the browser. Times come from the input events' own timestamps.
- **The decoder** (#36, #1556) reads every key-down as a dit or a dah, and every gap as inside a letter, between letters or between words. Both are judged mostly against your own, with a few fixed limits.
  - **A line is on the screen** (the drill, the Lamp Signal, the contacts, the finale; `send/asked.ts`): it is read from the first press on and a letter once read stays, but whether a press over 950 ms was a held key, and how long a first dit may be, is judged by all your presses so far, so a letter that hangs on such a press can still change. A press or gap that could honestly be read two ways is read as the letter asked for; one that couldn't stands as keyed (H for S, N for A, a missing dah). Words are never told apart by pauses: while keying, a space appears where the line’s next word is reached, and when the reading is final the letters read are shared out over the line’s words, so that as many words as possible are right (then the fewest letter edits). So a pause, however long, never costs a word, and one slip almost always costs one word (with an uneven hand, 2 of 1,572 simulated slips cost a second), except in the line’s first two letters, before any pause between letters has been heard. Keying a letter again after a wrong one counts as the same letter, unless it is what the screen now asks for; a letter that matches nothing never takes you back. A press over 950 ms is left out as a held key only if it is long for your hand: more than nine times your short presses or, on a line with no dit in it, with no other press at least half as long; a lone long press counts as a dah until another comes. The drill ends by itself only when the last letter of the line has been read right and the key has then rested for seven dits. A wrong last letter shows as wrong, and the drill waits for the right one or for Done. A code that is no letter reads as "–".
  - **Free keying** (your own news, the wire; `send/decoder.ts`): it re-reads everything on every press, sorting your key-downs into a short and a long group (two-means on their log lengths). Letters part where your gaps fall into two groups (between 1.6 and 4.5 dits), or at 2 dits until they do. Words part at 5 dits. That moves only when all three of these hold, and then the shorter of your long pauses are read as between letters:
    - your pauses over 5 dits outnumber your pauses between letters of 5 dits or less;
    - the shortest pause over 5 dits is less than 1.45 times the longest of those (or there are none);
    - your pauses over 5 dits are of two sizes, one at least 1.6 times the other (a very long pause counts as at most three times the middle one).
  - The prices of this, each with what you would see:
    - One word on its own with long pauses between its letters reads split, as in 2.5.0: `PARIS` keyed 7 dits apart reads `P A R I S`, and a quick first letter only makes it `PA R I S`.
    - Wide-spaced words can read split after one quicker letter: `PARIS SEA` at 6 dits between letters and 12 between words reads whole, but with 4 dits after the `P` it reads `PA R I S S E A`.
    - Long pauses between letters, with word pauses less than 1.6 times as long, read as separate letters, as in 2.5.0: `PARIS SEA` at 8 dits between letters and 12 between words reads `P A R I S S E A`.
    - With no ordinary letter pause to compare, one long pause can read the others as between letters: `I A M` with 7 dits and then 14 reads `IA M`.
    - A letter pause close to your word pauses can let a pause to think merge words: `U R OK` with 4.9 dits between `O` and `K` and 14 before them reads `UR OK`.
    - A pause to think inside a word shows as a space, and if it was your only ordinary letter pause, others can go: `U R OK` with 14 dits between `O` and `K` reads `URO K`.
    - While you key, spaces already shown can move: wide-spaced `PARIS SEA` shows `P A R I` before it shows `PARIS`.
  - Codes we don't teach read as "?".
  - Your speed from the last drill (12 wpm the first time) is what it starts from: for a line on the screen only until the first letter is read, in free keying until you've keyed both a dit and a dah.
- **Scoring:** the letters you keyed against what the tower read, with spaces ignored and the same alignment as the Koch runs. Each letter gets a **send** rating (Glicko, ADR 0010). XP is about 10 a minute.
- **Your fist** (#37, `send/fist.ts`):
  - Five measures, each drawn as a gauge against its ideal: dah ÷ dit (ideal 3, fine 2.5–3.6), gaps inside letters (1 dit, fine 0.6–1.7), between letters (3, fine 2.3–4.5), between words (7, fine 5–10), and steadiness (how alike your dits and dahs are).
  - One tip names the worst habit, e.g. "Your letters run together. Leave a gap of about one dah between letters."
  - A timing strip shows your last 8 seconds of keying as bars on a line. Nothing shows dots and dashes as a chart.
- **Saved:** the number of drills and your dit length, which sets your speed for the next drill and appears on the hall's sending station.

## What we record (measuring learning)
Per run: date and time, length, characters played, accuracy overall and per character, effective speed, and whether it passed. From these:
- characters unlocked over time
- accuracy per character (and which ones are weak)
- minutes of Morse practice per day (`recordPractice`)
- effective speed over time

XP follows the economy guideline (about 10 XP per minute): a run pays about 1 XP per 5 characters copied right (about 6 XP for a good 1-minute run at 6 wpm, 11 at 10 wpm and 14 at 20, so under the guideline while the gaps are long), plus a bonus for unlocking a character.

## Quests and rewards (E10): where they go
**My recommendation: E10 is its own sprint, after the Arabic sprint.** Reasoning:
- **It fits the sprint rule.** Quests, chests and the Market belong to the whole city, not to Morse or Arabic. Building them inside the Morse sprint would mix themes.
- **Rewards should reward learning, so the learning comes first.** Daily contracts like "pass a Koch run at 90%" or "practise Arabic 15 minutes" need both subjects to exist; built earlier, they'd be rebuilt.
- **The habit loop already exists.** M1 gave us XP, levels, gold, the streak and the daily goal. That's enough motivation for the first playable release, and the extra layer can be tuned with real data on what Adam actually does.
- **What stays in the subject sprints:** each subject's story (#34 "The Silent Beacon" ch. 1–2 is Morse content), and each lesson reports simple events (run passed, character unlocked, minutes) so E10 can hook into them later without changes.

## Sources
- [Koch 1936, executive summary (Long Island CW Club)](https://longislandcwclub.org/wp-content/uploads/2022/11/EXECUTIVE-SUMMARY-KOCH-1936.pdf): start with two distinct sounds; 90%; sound, not charts.
- [LCWO forum: lesson scoring](https://lcwo.net/forum/2656/Lessons-and-code-group-scoring-system-flawed): Koch lessons are scored per character.
- [LCWO forum: when to move on](https://lcwo.net/forum/2140/Whats-a-good-strategy): one learner moves on after three tests in a row above 90%.
- [The Koch method (KB5WCK)](https://www.qsl.net/kb5wck/morse-.html): random groups; accuracy dips and recovers after each new character; ~5 minutes of continuous copy as the test.
- [Morserino help](https://om0rx.com/morserino/help.html): 15–20 minutes daily beats long, rare sessions.
- [Radiopreppers Koch course](https://radiopreppers.com/index.php/topic,1355.0.html): 5-minute lessons.
- [LCWO / CW Academy ICR guidelines](https://cwa.cwops.org/wp-content/uploads/LCWO-ICR-Guidelines-1.6-CA.pdf): keep characters at 20 wpm, adjust Farnsworth spacing.
- Earlier research: [ADR 0009](../decisions/0009-morse-speed-policy.md), [fact-check 2026-11-01](../research/fact-check-2026-11-01.md).
