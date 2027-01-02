# Mic practice: the echo well (E14)

- **Status:** design, written 2026-11-10 while Adam slept (he said to make the calls he'd make). Every "my call" below is easy to change.
- **Epic:** [#152](https://github.com/Adamzvulun/Liron/issues/152).
- **Decisions it rests on:** [ADR 0013](../decisions/0013-speech-on-free-gemini.md) (no automatic pronunciation score; record and compare in the browser) and [ADR 0014](../decisions/0014-groq-whisper-for-speech.md) (the opt-in "did it understand you?" check through Groq). E14 needs no new ADR: it uses the same browser recording and the same Groq function.
- **Already built:** record and compare, and the Groq check, on the coffee corner's "Say it" cards ([survival phrases](survival-phrases.md), §Speaking).

## 1. What E14 adds
Four ways to practice speaking and hearing, all in one new courtyard station, **the echo well** (my call: a well answers back, and the courtyard already has a fountain for listening).

| Practice | What you do | Where its audio comes from |
|---|---|---|
| **Hear the difference** | Ear training on the sounds a Hebrew or English speaker mixes up | the deck's recordings |
| **Shadowing** | Speak along with a sentence, at the same time as the speaker | the deck's sentences |
| **Record and compare** | Say a word or a sentence, then hear yourself next to the speaker | the deck's words and sentences |
| **Did it understand you?** | On a whole sentence, a phrase or a word: Groq writes down what it heard | your recording: on a press, or by itself after your yes when meeting or saying a phrase or saying a word in a lesson |

There's still **no pronunciation score** (ADR 0013). You judge yourself, and the judgement sets the review's grade, as on the Say it cards.

## 2. Hear the difference (ear training)
The sounds that matter for a Hebrew speaker, from hardest to easiest:
1. **ح / ه** (ḥ and h). Hebrew has neither as a clear pair.
2. **ع / ء** (ʿayn and the glottal stop).
3. **خ / ح** (kh and ḥ). Hebrew's ח is closer to خ.
4. **غ / خ** (gh and kh).
5. **ص / س,** the first of the emphatics ("heavy" letters).
6. **ض / د.**
7. **ط / ت.**
8. **ق / ك.** In the deck's Palestinian, ق is mostly said as **g** (galb, *heart*), so the pair a learner hears is g / k.

**What the deck has (checked 2026-11-10, ids only in the scratchpad):**
- **Real minimal pairs** (one sound apart, nothing else): about a dozen, for example عمّ / أمّ (*uncle* / *mother*), خالة / حالة (*aunt* / *case*), خدّ / حدّ (*cheek* / *someone*), قلب / كلب (*heart* / *dog*), غيمة / خيمة (*cloud* / *tent*), صورة / سورة (*picture* / *sura*), عرض / أرض (*width* / *land*).
- **None for ح / ه,** the most important pair.

**So the drill has two kinds of question (my call):**
- **Which one?** You hear one word of a minimal pair and pick between the two, shown with their meanings. These use the dozen real pairs.
- **Which sound?** You hear a word that starts with one of a pair's sounds, and pick which one: "ح or ه?". This works with any word, so every pair gets dozens to hundreds of examples (ض has only 7; ه has 18). Hearing many different words is what trains the ear (high-variability phonetic training, as in the research on Japanese speakers learning English r / l).

- **Words:** single deck words of up to six letters, asked by their **first** sound. Since 2026-11-10 they come from `ECHO_POOL` (`words.ts`): the reviewed lesson words and every word on the word path, so each meaning shown is our own gloss. The letter lessons are short (#125), so their lists alone would leave the well 0–6 words per sound; with the path it keeps 6–127 per side (ḍ 6, d 25; tested to stay at 5 or more). A word counts only if its first letter is one of the pair's and the deck's romanization starts with that sound, so a word the speaker says another way isn't asked (ق said as q, غ said as g, an alif said with the article).
- **One pair at a time,** in the order above, 8 pairs in all. A round is 10 questions; up to 3 are "which one?". A pair is "heard" after 20 right in a row on it. Then the next one opens, and in each round 3 questions come from heard pairs (they don't move the streak). Once all are heard, a round mixes them all.
- **Saved:** a **listen** rating per pair (`pair:hah-heh`), and the `echo` progress: the pairs heard, the streak, and the rounds.
- **Open from the start (my call):** it's listening only, and each sound has a Latin label, so it doesn't wait for the script lessons.
- **XP:** 1 per right answer, plus [combos](economy.md) (a question takes about 6 seconds, so about 10 XP a minute, as the economy asks).

## 3. Shadowing
You hear a short deck sentence, then press "Shadow" and speak **along with** the speaker while it plays again. The recording starts with the playback and stops with it.
- **Then you hear both:** yours alone, the speaker's alone, and the two together (yours a little to the right in stereo).
- **Slower first (my call):** the first time at 75% speed (the browser keeps the pitch), then at full speed.
- **Sentences:** the deck's shortest ones first (3 to 6 words), from the words you've learned. The word path already ties sentences to words.
- **You judge it:** "In step", "Close", "Lost". That sets the review's grade (good, hard, again), as on the Say it cards.
- **XP:** 3 per sentence shadowed.
- **As built (#194):**
  - A round is 5 sentences: those due for review first, then new ones (shortest first), then the rest.
  - Until you've met any words, the sentences come from the first chapter (my call).
  - Each sentence's first take is at 75%. Later takes are at full speed, and "Together" plays the speaker at the speed of your last recorded take.
  - Each judgement is a review on `shadow:<deck id>`. The `echo.shadowed` count is for the "Echo" achievement.
  - Without a microphone, you speak along anyway and judge by feel.

## 4. Record and compare
It's built on the Say it cards. E14 brings it to:
- each word in the word path, after its first meeting (an optional "Say it" button);
- the sentences in the echo well.

Comparing runs in the browser (ADR 0013); a recording is uploaded only when meeting or saying a phrase or saying a word in a lesson, after your yes or on a press, and by the echo well’s check below ([ADR 0014](../decisions/0014-groq-whisper-for-speech.md)). The microphone is released when you stop. One that doesn’t start for any reason but a refusal says so, and the next press tries again (#1585).

**As built (#195):** after you answer a word on the word path, "Say it yourself" opens the coffee corner's record and compare (now a shared component, `phrases/Compare.tsx`). It's optional and doesn't change your answer, and it has the same Groq check as the Say it cards (#1794): the question about recordings, marks word by word, and no count or score. A missed word says that Groq can miss a single word; one heard among other words says to say it once, by itself. Neither says “Not quite yet”.

**A second take (#1902):** the recorder’s buttons stay where they are from “Record again” to the answer, and the last take’s answer is hidden while you speak.

## 5. Did it understand you? (sentences)
The same Groq check as on the Say it cards, now on whole sentences in the echo well.
- It needs `GROQ_API_KEY` in Vercel. Without the key, the button says it isn't set up yet.
- **Here it sends a recording only when you press the button,** whatever your answer about Say it cards (#1791). The privacy line under it says so.
- **Its answer is a hint, not a score:** "It heard: …", next to the sentence. Unlike the Say it cards, it gives no "Understood ✓": without headphones the mic hears the speaker too.

## 6. Rewards
- **Contracts (built, #197):** "Play 2 rounds at the echo well" (`pairs-round`, 15 gold) and "Shadow 5 sentences at the echo well" (`shadow-sentence`, counted per sentence, 15 gold). The well is open from the start, so neither waits on an earlier event. Migration `20261121000000_echo_well.sql`.
- **Achievements (built, #197), on the wall:** "Sharp Ears" (all eight pairs heard, 3 gems): a round that clears a pair also sends `heard-<pair>`, and the achievement counts the eight kinds. "Echo" (100 sentences shadowed, 3 gems) adds up every `shadow-sentence` with a new condition, `event-total`.

- **Hear it (built, #505):** a finished round sends `hear-round`, and `hear-90` at 90% of its parts (both parts of each answered sentence) or better, and 3 XP a sentence like shadowing. Its contract, "Hear 2 rounds at the echo well" (15 gold), is offered once you've finished a round on an earlier day. Migration `20270204000000_hear_it.sql`. Spec: [arabic-listening.md](arabic-listening.md).

## 7. What's out
- **A pronunciation score.** No free model does it reliably (ADR 0013).
- **Recordings we don't have:** ح / ه minimal pairs, and women's voices. These wait for Lingua Libre or another licensed source (the coffee corner's open question); nothing is used before Adam has seen it.

## 8. Tasks
1. The echo well station, and "Hear the difference" with its pairs data (`content/arabic/sound-pairs.json`: deck ids and our own labels only). — [#193](https://github.com/Adamzvulun/Liron/issues/193). **Built:** the well is painted left of the road, in front of the slate.
2. Shadowing: playback at 75% and 100%, recording in step with it, and the three ways to listen back. — [#194](https://github.com/Adamzvulun/Liron/issues/194). **Built.**
3. Record and compare on the word path's words. — [#195](https://github.com/Adamzvulun/Liron/issues/195). **Built.**
4. "Did it understand you?" on sentences. — [#196](https://github.com/Adamzvulun/Liron/issues/196). **Built:** "What would they hear?" under a take. It shows only "It heard: …", with no ✓, because a take made over the speaker can hold the speaker's voice too. The note under the button says to wear headphones.
5. Contracts and the two achievements. — [#197](https://github.com/Adamzvulun/Liron/issues/197). **Built** (#201).
