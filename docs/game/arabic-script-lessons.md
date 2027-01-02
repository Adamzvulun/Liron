# Arabic script lessons (E8)

- **Status:** drafted by Claude overnight on 2026-11-03 and sent to Adam as files. On 2026-11-04 Adam told Claude to keep building and make the calls he'd make, so the sprint follows these picks. **They still await his explicit approval** (section 7).
- **The data:** [`content/arabic/letters.json`](../../content/arabic/letters.json) holds every letter with its Hebrew bridge, sound, shape family, lesson and note, and the 8 lessons.

## The short version
- **Learn letters in shape families,** 3–5 letters a lesson, in 8 lessons. Every lesson ends with real words you can read.
- **Each letter is met through the Hebrew letter you know,** with its four forms. You hear it in 2–3 short words spoken by the deck's native speaker.
- **Practice is sound first,** like Morse: hear a word, pick the letter; see a word, pick how it sounds (in Hebrew letters, which fade later). Writing by tracing comes after.
- **Audio: the Lingualism deck you already own.** No new source, nothing to buy. It has native words for all 28 letters, already uploaded to `waymark-dev` behind login.
- **Gate:** a lesson's letters are yours at 90% in two sessions in a row, **the second on a later day than the first** (Adam, 2026-11-04). Then FSRS keeps them fresh.
  - *Why a later day:* a session has only 18 questions, so 90% allows one mistake. A learner truly at 90% passes two sessions in a row only about 20% of the time, and two back-to-back sessions are massed practice. Research on successive relearning supports reaching the criterion in separate, spaced sessions ([Rawson & Dunlosky 2022](https://journals.sagepub.com/doi/full/10.1177/09637214221100484)). A second 90% on the same day keeps the first counted and says "come back tomorrow". Morse keeps its rule: a run has about 100 characters, so its gate is already gentle (ADR 0028).

## 1. Order: shape families (#39)
| Lesson | Letters | Why together | Words you can read after it (all in the deck, with audio) |
|---|---|---|---|
| 1 | ا ب ت ن ي | Alif plus the "teeth with dots" family: dots are the whole difference | أنا (I), إنتَ (you), تين (figs), يابا (dad), باي! (goodbye), بين (between) |
| 2 | ث و ر ز | ث completes the dotted teeth; و ر ز are the first that **don't join forward** | زيت, رُزّ (rice), توت (berries), زتون (olives) |
| 3 | د ذ م ل لا | د ذ also don't join; م and ل are very common; ل + ا always join as لا, so it's taught with ل | دمّ (blood), دار (home), يَمّا (mom) |
| 4 | س ش ك | the "saw" family; ك | سِتّ (grandma), ناس (people), شباب (youth) |
| 5 | ج ح خ ه ة | the cup family; ح against ه is the first throat pair; ة is ه's shape with ت's dots | |
| 6 | ع غ ف ق | ع and ق need extra listening | |
| 7 | ص ض ط ظ | the heavy (emphatic) letters, taught against their light twins س د ت ذ | |
| 8 | ء ى | hamza and alif maqsura | |

- **Readable words grow fast** (single deck words, vowel marks ignored): 18 after lesson 1, then 43, 137, 215, 440, 466, 252 and 44 new ones after lessons 2–8.
- **Changed 2026-11-04 (review, Claude's call at Adam's request):** لا moved from lesson 8 to 3 and ة from 8 to 5. لا already appeared in words from lesson 3 (the app reads it as ل + ا) before its shape was taught, and 178 words that waited only on ة now come at lesson 5. Before the move the counts were 262, 351, 183 and 406 for lessons 5–8.

- **Basis:** grouping by shape family is the usual approach of script courses: issue #39, and the Cambridge worksheet among others.
- **Madrasa:** I could not verify Madrasa's own letter order; its course page didn't open in research, so this is my order, not theirs. If you can see their course, tell me the order and I'll compare.

## 2. A letter lesson
- **Meet** (one card per letter, concept card 1):
  - The letter big.
  - Its Hebrew bridge (ADR 0002): ب=ב, ت=ת, ن=נ, ي=י, ج=ג׳, خ=ח׳, ث=ת׳, ذ=ד׳, ظ=ט׳, ض=צ׳, غ=ע׳.
  - Its name, its four forms (alone, start, middle, end), and whether it joins the next letter.
  - 2–3 words with native audio, the letter coloured.
  - One short note where Hebrew misleads, e.g. "ب is always b, never v the way ב can be".
- **Listen** (concept card 2): hear a word, pick its first letter from the lesson's letters, 10 per session (`LISTEN_COUNT`).
  - **Minimal pairs for the sounds Hebrew lacks:** ع against ا, ح against ه, ق against ك, ص against س, ض against د, ط against ت, ظ against ذ. They come up more until they're right (issue #38).
    - The deck has 13 exact word pairs across these contrasts, and none for ح/ه, ط/ت or ظ/ذ, so the twin is in the *options*, not in a second word. Exact pairs, where they exist, make a bonus round.
- **Read** (concept card 3): see a word made only of letters you know, pick how it sounds.
  - The options are in Hebrew letters with niqqud. That scaffolding fades: later the options are recordings (or Latin, if you choose), then disappear: you read it aloud and check yourself against the speaker (§5).
  - After answering, you hear it and see its meaning.
- **Write** (#41, after Read): trace the letter with a finger or mouse, then draw it free, checked roughly against the stroke shape. No handwriting AI.

## 3. Vowel marks (#40), taught alongside
- **Lesson 1:** fatha, kasra and damma, because you can't read أنا without them. Long vowels ا و ي come as they're met.
- **Lesson 2–3:** sukun and shadda (بُنّ, دمّ).
- **Lesson 5:** tanween, as recognition only (it's rare in speech).
- **Fading:** from lesson 4, Read drills sometimes drop the marks. Real WhatsApp text and signs have none.

## 4. Dialect honesty (ADR 0002)
- **The sounds differ by region.** The deck's speakers are from Gaza, and Palestinian pronunciation of a few letters varies:
  - ق: a glottal stop (ʔ) in towns, k in villages, g in Gaza and among Bedouin.
  - ث ذ ظ: city speech says them t, d and ḍ, or s, z and ẓ in borrowed words; villages keep the "th" sounds.
- **Each card teaches the letter's standard sound** (the Hebrew bridge), and adds a short note when the deck's speaker says it differently. For example: "ث is written th, but you'll mostly hear t or s; here the speaker says sárwa."
- **Sources:**
  - [Abuamsha / Gaza women's ق study](https://unipub.unimas.my/ojs/index.php/ILS/article/download/1661/837/3666).
  - [Palestinian Arabic overview](https://playaling.com/dialects/levantine-arabic/palestinian/).
  - Both agree on the urban ʔ for ق, and on interdentals becoming t/d in cities.
  - The finer details (e.g. ذ→ض in Gaza) come from weaker sources, so the cards won't claim them.

## 5. Audio: the deck (#38's open decision)
- **What it has:** the deck has native audio for every letter: short words starting with each one.
  - The rare letters are thin: ذ 1 word (ذكاء), ظ 2 (ظريف, ظُرْبان), ث 4. Each still gets one or two words.
  - ا is heard in the middle of words, since it rarely starts a spoken word.
- **What's missing:** a recording of the letter's *name* (bāʾ, tāʾ). I propose no audio for names, because names matter far less than sounds. Free alternatives exist if you want them:
  - Wikimedia recordings: CC BY-SA or GFDL, mixed licences, and not native Palestinian.
  - Open Palestinian TTS: still to be verified.
- **Licence:** personal use, behind login, already handled by ADR 0008/0011.

## 6. Saving and measuring
- **Spaced repetition:** each letter is an FSRS item, `letter:beh`. Reads and listens feed it (#39, #41).
- **Ratings:** a Glicko rating per skill: "listen" and "read" from lessons, "write" from the slate, "speak" from the coffee corner (ADR 0010).
- **The questline:** "The Long Road In" (#43) wraps all 8 lessons in story beats, with a trial that grants ضيف (Guest), the same pattern as the Silent Beacon.
- **Measured for the M2 retro:** letters learned over time, accuracy per letter (especially the throat and heavy letters), and minutes a day.

## 7. My picks, for you to change
1. **Shape-family order** as in the table above.
2. **Read options in Hebrew letters first,** fading to recordings, then none.
3. **No audio for letter names.**
4. **The 90%-twice gate,** the second pass on a later day (changed 2026-11-04, see Gate above).
5. **Writing comes after reading** in each lesson, not before.

## 8. What's built (2026-11-04)
Code: `src/subjects/arabic/`. Each step below is the design above, made real.
- **The hall** (`Caravanserai.tsx`) shows the scribe's table (your lesson, its letters, passes so far) and the coffee corner (phrases). The painted courtyard (#42) replaces this simple hall. `?open=lesson` opens the lesson directly, for tests.
- **A session** (`lesson/ScriptLesson.tsx`):
  1. **Meet** each new letter once: the letter, "Like ב", its name and sound, its four shapes (made by the font with zero-width joiners), whether it joins the next letter, the note, and up to 3 deck words with their recordings. "Meet the letters again" brings the cards back.
  2. **Listen** (10 questions): the word plays, you pick its first letter from 4. The choices include its twin or a shape sibling you know (`lookalikes` in `letters.ts`), but never a letter that can be said with the word's own first sound (ض, said as d, isn't offered for دار). Alif is never asked as a first letter, since in speech its hamza starts the word. Nor is a word whose first letter the deck's speaker says with another letter's sound (`saidAs` in `letters.json`: ث as s, ذ and ظ as z, ض as d; e.g. ثانوي *sānawi*): you'd hear س and be marked wrong. ق said as g stays, since g is how this course teaches ق.
  3. **Read** (8 questions): a word you can read in full, with its vowel marks; you pick its sound from 4 choices **in Hebrew letters**. They're made from each letter's bridge (بيت → בית, with the vowel marks you've met as niqqud (#79), final forms at the end), the common Israeli way of writing Arabic. One wrong choice is the same word with one letter swapped for a known letter that differs only in its dots (بيت → בנת; the groups are ب/ت/ث/ن/ي, ج/ح/خ, د/ذ, ر/ز, س/ش, ص/ض, ط/ظ, ع/غ and ف/ق), because the dots are what's hard for Hebrew readers (Ibrahim, Eviatar & Aharon-Peretz 2002). The others are other readable words of about the same length. After you answer, the word plays. The reveal also shows how the deck's speaker says it, in Hebrew letters from the deck's romanisation ("Said here: גַהוַא" under the spelling קהוה), so a spelling the speaker doesn't follow teaches rather than confuses (full review, concern 2). Listen reveals show it too.
  4. **The result:** the score, how close you are to passing (90% in 2 sessions in a row, on different days), the letters to listen for again, and XP.
- **Saved and measured** (`lesson/report.ts`): the state (lesson, passes in a row, letters met); an FSRS review per letter (`letter:beh`, graded by `gradeFrom` from the answers that tested it: all right is good, at least half is hard, fewer is again); a Glicko **listen** rating per letter and a **read** rating per word; XP (2 per right answer, +30 for passing a lesson; raised from 1 on 2026-11-04 to reach about 10 XP a minute); practice minutes.
- **The words** come from the Lingualism deck through `api.privateContent('lingualism-pcav')` (signed in only, ADR 0011), and each recording through `api.mediaUrl`. Only single words made entirely of taught letters are used. If the deck isn't in the database, the lesson says so.
  - **Reviewed words (#125):** lessons 1–3 use only the words listed in `content/arabic/lesson-words.json`, with our own glosses where the deck's English needs context (إنْتَ "you (to a man)"). **Few and useful first** (Adam, 2026-11-09): 10, 12 and 16 words, not every word the letters can spell (18, 43 and 137). Chosen first are the words a beginner uses every day: pronouns, question words, "no", "because", "I want", family, today, and a few foods. The deck's own level tags guided the choice, most of them A1. Countries, months, loanwords like Twitter or euro, and rare words like prose wait. Every deck word left out has a reason in the file. **Lessons 4–8 (2026-11-10):** reviewed the same way, 18, 20, 20, 18 and 12 words (of 218, 442, 463, 251 and 42), chosen from the word path's first chapters, so each gloss is the path's own: *thank you*, *what*, *why*, *tea*; *yes*, *we*, *water*, *bread*; *how*, *with*, *coffee*, *village*; *zero*, *breakfast*, *bus*, *money*; *on*, *hospital*, *music*. The Painted Sign trial draws on these reviewed words too. **The echo well has its own, wider pool** (Adam's choice, 2026-11-10): the short lists alone would have left it 0–6 words per sound.
  - **Romanisation:** the deck's grammar tags ("lúwaz [pl.]") are stripped everywhere.
  - **Homographs:** words with the same letters but different vowel marks (لُوَز tonsils, لوْز almonds) are both kept and never shown bare in Read. A spelling with no marks next to a marked one (برد beside برْد) is dropped, since nothing tells it apart.
- **The hall** (`hall/Courtyard.tsx`, #42, in two rooms since #1008 and [ADR 0070](../decisions/0070-two-rooms-in-each-hall.md)) is two pictures in the halls’ shared frame, a sign on each station. Behind a station stands the picture of its room, or the innkeeper’s table up close (`pictureOf` in `hall/rooms.ts`).
  - **Scribe's table:** your lesson.
  - **Fountain:** a Listen-only round of 12. It's practice: it feeds reviews, ratings and XP but never passes a lesson.
  - **Storyteller:** a Read-only round of 12, the same kind of practice.
  - **Slate:** tracing and writing the letters you've met.
  - **Coffee corner:** phrases (#80, #82, #85).
- **"The Long Road In", chapter I** (#43, `content/arabic/questline.json`, `questline.ts`):
  - The road has a milestone per lesson. Each passed lesson lights one, and its story beat shows in the story panel. The courtyard doesn’t count or light a lesson a player was placed past until the Painted Sign is read (#1672).
  - Once every lesson is passed or was placed past, the gate opens on **the Painted Sign** (`lesson/Trial.tsx`). You read 30 words from every letter, and 90% passes.
  - A player placed past every letter (#1550) finds it in Your journey instead of at the gate ([core words §4](arabic-core-words.md)).
  - Passing pays +50 XP and makes you ضيف (Guest) at the rank button. Before that you're غريب (Stranger).
  - The chapter covers all 8 lessons, not 1–3 as section 6 first said: one milestone per lesson reads better on the road.
- **Vowel marks** (#40, `content/arabic/marks.json`, `marks.ts`):
  - **Taught as the design above says:** fatha, kasra and damma in lesson 1; sukun in 2; shadda in 3; tanween in 5. Each is a "Meet a vowel mark" card after the lesson's letters. The card shows the mark on ب ت ن, its Hebrew twin (patah, hiriq, kubutz, shva, dagesh), a note and deck words that carry it.
  - **Read words show only the marks you know.** The Hebrew choices carry them as niqqud: بِنْت → בִּנְת. One wrong choice is often the same word with a vowel changed (בַּנְת), so you have to read the mark, not just the letters. ب and ك always get a dagesh, since they're always b and k.
  - **Fading:** from lesson 4, every other Read word is shown bare with bare choices, because real signs and messages have no marks.
  - **Reviews:** each mark is its own FSRS item (`mark:kasra`), reviewed by the Read answers that showed it.
  - **Dialect honesty, taken from the deck itself:**
    - It leaves most fathas out (118 of 1,803 single words have one), so an unmarked letter usually takes a.
    - It writes a sukun over و/ي for the Palestinian ō and ē (موْت mōt, عيْلة ēla).
    - It has 127 words that start with two consonants, which textbook Arabic never does: لْسان lsān for lisān.
- **Writing at the slate** (#41, `write/Slate.tsx`, `write/trace.ts`):
  - **The session:** 5 letters you've met, newest lesson first. You trace each one over a faint guide, then write it from memory, with a finger or the mouse.
  - **The check is a rough shape check, not handwriting recognition** (redone in #1848):
    - **Dots and body are judged apart.** The pad keeps your strokes, and they say which ink is a dot: a tap, or a short dash or caret for two or three. A line broken by a lifted finger is joined up first. Where that still leaves a dot too many, a tiny stroke that starts within 6 pixels of where the line drawn just before it stopped counts as that line’s end. More than 12 strokes that fill the shape in are a colored-in copy.
    - **Dots** count by number and side (above, inside, below), never by their exact place. A letter without its dots, or with another number of them, fails. Two exceptions: a single mark of about 13 to 30 pixels may be one dot or two, so ت ي ق with one dragged dot pass; and a tap that follows a line at once, within 6 pixels of where it stopped, may be read as that line’s end.
    - **Bodies** are read onto a 64×64 grid and thinned to the lines down their middle, so the pen’s width and the font’s bold don’t count. Distances are compared both ways: how much of the letter has ink near it, and how much ink lies off it. Besides the font’s shape, some letters are also compared with the way a hand writes them: س and ش with small teeth and a wide bowl, ع and غ with a small head over a big belly, ه as a ring of any shape, ق and و with a small head. Where your ink has ك’s separate mark, a letter without one can’t beat it.
    - **From memory** the ink is first moved, resized (about 45% to 165%; a finale name less far) and slanted (a little) onto the letter, so where and how big you write doesn’t matter. **Tracing** allows only a little of that, since the guide shows the place.
    - The other letters with the same dots are tried the same way (ء aside), and one that fits clearly better fails the ink: “This could be read as another letter”. Where two bodies are close by hand, the letter asked for wins. The finale’s names are compared with each other, and there the nearest wins. The asked name is also compared with itself written with one letter left out, drawn by the same font (every letter in turn: a long dot counts as more than one, so the dot count alone can miss a dotted letter left out). Where that shorter writing fits better, and its lines lie much nearer the ink (1.45 times), the name is refused as “not quite the shape yet” (#1930).
    - The message after a miss says what is wrong: dots missing, too many or misplaced; not quite the shape yet (also when part of it is left out: the check can’t tell that apart reliably, so it never says so); ink off the letter; too small; traced in the wrong place; another letter.
    - **Colored-in ink** (many strokes, and wide) is first compared whole with the asked shape, dots and all, and passes without being compared with the others, so coloring in one letter can pass as a near twin. A solid disc or square 60 pixels wide or more is too wide to be writing and fails.
    - **Where it is weak** (measured on two scripted hands, not on players). Bodies close by hand can pass for each other, since the letter asked for wins. Of their drawings from memory, these passed as the other letter: ز as ذ 53 of 70, و as ر 29 of 68, ر as د 15 of 33, و as د 26 of 68, ه as و 11 of 56, غ as خ 9 of 70, ع as ح 4 of 33, ذ as ز 2 of 45, خ as غ 1 of 22; none of د as ر, ر or د as و, و as ه, or ح as ع. A ring or a loose scribble can pass for ه or و, and half a letter, now and then, for ا ه و. Still failing when right, at times: a small ك (taken for د), and a small ذ or a ز (for each other).
      - In a third hand, drawn by a script and not by a person, 583 of 636 right letters from memory passed: 91.7%, short of the goal of 95% (the check before #1848 passed 23 on the same tries). Small letters are the weak part: by finger, 121 of 152 passed under 72% of the size and 312 of 318 from 92% up; most affected are ف م ق ل ى ي ك. Right names passed 88 of 109. Numbers in [#1848](https://github.com/Adamzvulun/Liron/issues/1848).
      - A finale name with one letter left out can still pass (#1930). On five scripted hands, of 360 tries each: with each dot a tap, 21 on the tests’ hand (157 before) and 28 to 73 on the four others (94 to 152 before); with a single dot drawn 20 pixels long and a pair of dots as one 50-pixel dash, 23 on the tests’ hand (181 before) and 30 to 86 (123 to 175 before). No right name that passed before is refused on any of them, either way. A lower ratio than 1.45 refused right names, and being refused when right is worse.
      - Tracing د about 10 px beside the guide, or 10% bigger with an unsteady line, can be read as ر (3 of 3 such tries by that third hand, where 177 of 180 traced tries passed in all).
    - There’s no stroke order. That’s honest about what a rough check can tell, and it keeps us free of handwriting AI.
  - **Saved:** a **write** rating per letter (a pass from memory counts more than a traced one), 4 XP per good shape (2 before 2026-11-04) plus [combos](economy.md), and practice minutes. Like the fountain and the storyteller, it's practice: it never passes a lesson.
- **Hebrew choices fade to recordings** (`LATIN_AFTER` in `lesson/questions.ts`; changed 2026-11-04, review decision 4):
  - **When:** once every letter of a word was taught at least 2 lessons ago, its Read question asks **"Which recording says it?"**. Four play buttons hold the word's recording and three other readable words of about the same length. You play them, then press "This one". After a wrong pick, the right recording plays, and the buttons keep playing after you answer.
  - **Why:** Latin was a third script for a Hebrew reader. Picking the sound itself tests reading without it and trains the ear on the deck's speaker.
  - **Latin is still there:** a checkbox on the scribe's table (from lesson 3) and the storyteller's start card, "Words you know well: show Latin letters instead of recordings". It's saved with your progress (`knownChoices`) and used by the Painted Sign too. Latin choices are the deck's own romanisation (bint, tīn, bēt).
  - **The key:** each Latin question shows a key for the deck's special letters in its choices, e.g. 3 = ع, ɧ = ح, ʂ = ص, and g = ق, the Gaza speaker's ق. Those letters carry a `latin` field in `letters.json`.
  - So new letters are read with the Hebrew bridge, and old ones without it.
- **The last fade: read it aloud** (task 9.3, 2026-11-23). Once every letter of a word was taught at least 4 lessons ago (`SAY_AFTER`), every other such Read question has **no choices**. "Read it aloud": you say the word, tap **Hear it** for the speaker (with its Hebrew letters, sound and meaning), then answer **I read it right** or **Not yet**. That counts for its letters like any answer.
  - **Why self-checked:** no free speech service judges a word ([ADR 0013](../decisions/0013-speech-on-free-gemini.md)). Typing it from the recording can't be checked fairly: the deck's dialect leaves short vowels unwritten, and ة and ه sound alike. Anki ends the same way, and the Coffee Corner already asks "Did yours sound like the speaker?".
  - **Not in rank trials:** the Painted Sign checks every answer itself (`readQuestions(…, aloud = false)`).

## The entrance test (#1551)
For someone who already reads some Arabic; the twin of [Morse’s](morse-lessons.md#the-entrance-test-1549). While Arabic isn’t begun (nothing done anywhere in the inn; settings don’t count: `notBegun`), lesson 1 opens on its start card instead of the first letter, with **Start from the beginning** and **I already know some**, which opens the door `?open=entrance` (`Entrance.tsx`, `entrance.ts`). Without the deck there are no lessons, so no card and no offer.
- **Letters first: up to 3 rounds of 8,** 7 to pass. Half by ear (the first letter), half read (Hebrew letters), spread over the lessons the round is about, each question with its own lesson’s letters and marks, no word twice. Never read aloud, and never a choice of recordings. First lessons 1–4; passed, then 5–8, and if that fails 5–6; failed, then 1–2, and then 3 or 1.
- **Words, only when every letter passed: up to 3 rounds of 10,** 9 to pass. Listening, reading and recalling in turn, words drawn evenly from the word chapters asked about. First chapters 1–10; passed, then 11–40, and then 41–80 (passed) or 11–20 (failed); failed, then 1–3, and then 4–6 or 1. The highest start is word chapter 81. The card between the parts offers **Stop here**: word chapter 1. A round the deck has nothing to ask for ends the test at what was passed (`reached`).
- **“I don’t know”** is in every question and counts as not right. No question shows whether it was right.
- **A recording that can’t play** may be skipped (#1373); the round is judged on what was answered, at 7 in 8 or 9 in 10. At most half of a round is asked by ear, so no round needs asking again.
- **The end** names the lesson, or the word chapter (under the hall’s number for it, #1672) and the title of its words, and says that skipped trials wait in Your journey when any were skipped. **Start here** places them (`place`); **Start earlier** offers the places the test can end at before theirs, and the very beginning.
- **Nothing is saved or sent before that:** no reviews, ratings, XP, minutes or events. Arabic is read again just before the save, and a player who has begun meanwhile is left as they are. A save that fails is dropped (`saveState(…, { keep: false })`), so it says so and can be tried again. It fails at once offline, and a read or a save unanswered after 15 s counts as failed; if that save lands late, the next try finds it and saves nothing.
