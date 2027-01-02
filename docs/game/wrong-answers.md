# Wrong answers: can one be ruled out without knowing?

Every place with choices, checked for [#1853](https://github.com/Adamzvulun/Liron/issues/1853). The aim: you have to know the answer, not rule out the others.

| Place | File | How the wrong answers are chosen | Can one be ruled out? | Done, or why left |
|---|---|---|---|---|
| Coffee corner’s phrases | `arabic/phrases/sets.ts` | Other phrases’ meanings | Yes | Being changed, [#1854](https://github.com/Adamzvulun/Liron/issues/1854) |
| Hear it | `arabic/echo/hear.ts` | Other sentences’ meanings | Yes | Being changed, #1854 |
| Arabic finale | `arabic/finale/stranger.ts` | Other lines of the page | Yes | Being changed, #1854 |
| Word lessons, the regulars’ trials, entrance test’s words | `arabic/core/coreWords.ts` | Words of the same kind (a number beside numbers) from the chapters you’ve reached, this chapter’s first; in Arabic, with look-alikes; never a near-twin | Hardly: 43 of 3,750 words have fewer than 3 others of their kind, so a neighbor kind or any word stands in | Changed: they were any words of the chapter |
| Milestone check’s words | `arabic/core/coreWords.ts` | Words of the same chapter, whatever the kind; never a near-twin | Yes | Left, so that months stay comparable |
| Song lines | `arabic/song/review.ts` | Other words of the song | Yes | Being changed, [#1856](https://github.com/Adamzvulun/Liron/issues/1856) |
| Letter lessons, trials, entrance test: hear a word, pick its letter | `arabic/lesson/questions.ts` | Up to 2 look-alike letters, the rest any known letter | Not without knowing the letters’ sounds. The 3 letters that share one shape hint at a family | Left. From lesson 3 some letters have no look-alike (3 of 13; 2 of 31 at the end: lām, mīm), so 3 known letters stand beside them |
| The same: read a word, pick its sound in Hebrew letters | `arabic/lesson/questions.ts` | One with a dot changed, one with a vowel changed, words of about its length | A test-wise player may pick the choice both changed ones resemble | Left: the changed ones make you read the dots and vowels |
| The same: recordings or Latin letters | `arabic/lesson/questions.ts` | Words of about its length | No | Left |
| Pairs at the echo well | `arabic/echo/pairs.ts` | The other sound of the pair; either side is the answer | No | Left |
| Spell it, slate | `arabic/write/` | No choices: typed or traced | No | Left |
| A new letter: “Which one was it?” | `morse/lesson/Lesson.tsx` | The last 2 letters you had | The new letter is the answer half the time | Left: a drill with no pass mark, there to practice the new letter |
| Lessons, trials, entrance test, Instant Recognition, words | `morse/` | No wrong answers: every letter you have is on the pad | No | Left |
| Long Copy (and the milestone check’s Morse probe) | `morse/words/longCopy.ts` | Names, towns and callsigns, in the drill: 3 other operators, the open ones first, the same 3 in every question. In the probe: any 3 of all others, drawn for each question. Weather and watts: any 3 others | Drill: with only 3 operators open, one wrong choice is a closed one. Probe: yes, by one who knows who is open, and the answer can be found by comparing the questions’ choices | Changed in the drill. The probe draws as before, both ways included, so months stay comparable |
| Forty Winters | `content/morse/finale.json` | Written by hand | Was yes | Rewritten: one voice and length, nothing the title, intro or another question gives away. Three blind readers got 13, 9 and 7 of 18 (the last before one more change to one question); chance is 6 |
| Far Station: which prosign closed the contact? | `morse/qso/farStation.ts` | All 4 prosigns | Yes: the answer is always SK, as on the air | Left: another answer would change the trial and real radio practice. The trial’s other fields are typed, so nobody passes by it |
