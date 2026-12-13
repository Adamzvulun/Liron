# 0065 — More Arabic words from Maknuune, an open Palestinian dictionary

- **Status:** Accepted (2026-12-10, by Claude: Adam asked for the sources to be found without him, "you don't need me to give you another deck"). Easy to undo: see "Undoing it".
- **Date:** 2026-12-10
- **Issues:** #565 (more word chapters), #569 (a root explorer), under a new epic.
- **Builds on:** [0008](0008-content-sourcing.md) (the sources), [0011](0011-technical-corrections.md) (the deck stays private), [0013](0013-speech-on-free-gemini.md) (fixed audio is made once and kept), [0064](0064-the-regulars-speak-aloud.md) (Gemini's free TTS, passed by Adam's ear).

## Context
The word path's 113 chapters use up the Lingualism deck's 3,390 words. #565 waited for "another source". [The research note](../research/maknuune-2026-12.md) found Maknuune v1.0.1: 36,302 entries (17,369 lemmas) of West Bank Palestinian Arabic, each with its root, gloss and part of speech, under CC BY-SA 4.0. It has no audio and no frequency field. Levanti (CC BY-SA 4.0) has Palestinian-labelled sentences to count words in.

## Options
1. **Maknuune, contained in its own file** (chosen). Free, Palestinian, with roots. Share-alike binds only what's derived from it.
2. **Levanti alone.** Sentences, mostly written by an LLM, mixed Levantine: weaker as a word list.
3. **Wait for another deck.** Adam said not to.

## Decision
- **One file per source.** A script (`scripts/content/maknuune.ts`) reads the official TSV and writes `content/arabic/maknuune-words.json`. Its header carries CC BY-SA 4.0, the credit (the WANLP 2022 paper and its authors), a link, and "changes: filtered, ranked, reformatted" (since #891 also "; a few pronunciations corrected to their lemma"). No Maknuune text goes into any other file, and no deck text into it.
- **Which words:** nouns, adjectives and base verbs (a verb's three forms become one word), no phrases or proper names. A spelling Maknuune also tags as a function word (a preposition, pronoun, particle, adverb or numeral) is dropped, and one entry is kept per bare spelling (the lowest Maknuune id). Ranked by how often that spelling appears in Levanti's Palestinian sentences; the file keeps the first 360. A spelling's count can come from another word with the same letters, so our own curation file (`scripts/content/maknuune-senses.json`, Maknuune ids and bare spellings only, #792) picks each spelling's everyday sense or drops a spelling whose everyday use is a function word; the script throws on a pick or drop that names no candidate, and a test checks the words file still matches it. Ranking strips only ال, بال, لل, فال and و, never a bare ب, ل or ف (بعض is not عض), so forms like بشرب no longer count toward شرب. Kept glosses can still be poor (صوت, بابا): a gloss fix, if needed, comes with #779.
- **New chapters after the deck's,** 30 words each, the voiced words only (a word without a clip is left out), so the first batch is 11 chapters (323 words, the last one shorter). Which ids are voiced is `content/arabic/maknuune-voiced.json`, which `scripts/voice-words.ts` rewrites and a test checks against `public/audio/words/`. The chapters have no regular or trial yet. A Maknuune word whose bare spelling is a deck word the player already has is skipped at run time, since the deck isn't public. So a player without the deck gets these chapters whole.
- **The same lesson** as the deck's chapters: Meet, Listen, Read and Recall, FSRS items `word:mak:<id>`, and the same gate.
- **Latin** is made from Maknuune's CAPHI++ code in the deck's style (ʕ as 3, ɧ for ح), and Hebrew through the same bridge.
- **Sentences:** none (as built, #779): Maknuune's examples are Arabic only, with no English to show beside them, so they stay in the file unused.
- **Audio, made once and kept** (ADR 0013's rule): Gemini's free TTS with the Palestinian style Adam passed, 20 words a call with pauses, cut on the silences, so 300 words take 15 calls. Groq's Whisper checks each clip says its word; a clip that fails is left out with its word. Files go to `public/audio/words/`, under the same CC BY-SA notice. Made 2026-12-10 by `scripts/voice-words.ts` (#778): 323 of 360 clips kept (about 1 MB), 37 words dropped because Whisper heard another word, often the standard-Arabic form (دوا as دواء); a rerun voices only the missing ids. The Gemini key is prepaid since 2026-12-10, so a rerun costs a little.
- **Credit in the game:** the first Maknuune chapter's intro and Settings' credits name Maknuune and its license. Built 2026-12-10 (#780): `MaknuuneCredit` on chapter 114's start card and a Credits section in Settings, with the source, the license and the changes; `tests/e2e/credits.spec.ts` and `arabic-words.spec.ts` find both. `public/audio/words/README.md` carries the same notice beside the clips.
- **Roots (#569, #782):** every Maknuune word carries its root. The explorer (a “Roots” button on the innkeeper’s start card, shown once a root has 2 or more met words) groups met words by root; a deck word joins when its bare spelling matches a Maknuune lemma.

## Consequences
- The word path grows past the deck, and friends without the deck get real chapters.
- Share-alike binds `maknuune-words.json` and the clips made from it. The code that reads them keeps the repo's own terms (the CC FAQ's collection rule; a reading, not legal advice).
- No money and no player data: the dictionary is downloaded once, and the TTS calls send only its words.
- The voices are a made voice, not native recordings. Adam passed the voice on 2026-12-10, and Whisper checks every clip.

## Undoing it
Delete `content/arabic/maknuune-words.json` and `public/audio/words/`. The chapters disappear and the deck's path is as before. FSRS cards for `word:mak:*` stay unused.
