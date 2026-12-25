# Maknuune: facts for more word chapters (Dec 2026)

Research for #565 (more word chapters) and #569 (root explorer), 2026-12-10.
Earlier notes: `arabic-sources.md`, `fact-check-2026-11-01.md`, ADR 0008. Those already say: CC BY-SA 4.0, about 36K entries, no audio. This note adds the rest.

## What is not verified

- The official TSV wasn't read (it's in a zip); the column list comes from the Hugging Face mirror `arbml/Maknuune`, not an official copy. The build script reads the official file and checks its columns first.
- Most feminine phrase forms have no Palestinian-specific source (section 4).
- No verified source for "here you are", "see you later" or "would you like a bag?".
- The CC FAQ on adaptations was read, and the legal code's sections 1, 3 and 4. Neither is legal advice.

## 1. Maknuune

**Official sources**
- Paper: Dibas, Khairallah, Habash, Sadi, Sairafy, Sarabta, Ardah. "Maknuune: A Large Open Palestinian Arabic Lexicon." WANLP 2022, pages 131–141. https://aclanthology.org/2022.wanlp-1.13 and https://arxiv.org/abs/2210.12985
- Project site: https://sites.google.com/nyu.edu/palestine-lexicon
- Download page: https://sites.google.com/nyu.edu/palestine-lexicon/download (a zip of 1.9 MB holding `maknuune-v1.0.1.tsv`).
- No GitHub repo. A third-party mirror: https://huggingface.co/datasets/arbml/Maknuune

**License and version**
- The download page: "licensed under a Creative Commons Attribution-ShareAlike 4.0 International license". The site asks readers to cite the WANLP 2022 paper.
- Version v1.0.1, from the file name.

**Size** (paper, Table 4)

| Type | Lemmas | Entries | Forms | Phrases |
|---|---|---|---|---|
| Nominals | 10,871 | 16,258 | 13,449 | 2,809 |
| Verbs | 6,179 | 19,622 | 18,982 | 640 |
| Other | 254 | 324 | 263 | 61 |
| Proper and foreign | 65 | 98 | 65 | 33 |
| Total | 17,369 | 36,302 | 32,759 | 3,543 |

- About 3.7K roots. Verbs have three entries each (perfective, imperfective, command). About 10% of entries are phrases.

**Fields.** Required: Root, Lemma, Form, Transcription, POS and Features, English Gloss. Optional: MSA Gloss, Example, Notes. The mirror's 17 columns: ID, ROOT, ROOT_NTWS, ROOT_1, LEMMA, LEMMA_SEARCH, FORM, LEMMA_BW, FORM_BW, CAPHI++, ANALYSIS, GLOSS, GLOSS_MSA, EXAMPLE_USAGE, NOTES, SOURCE, ANNOTATOR.

| Needed | In Maknuune? |
|---|---|
| Arabic | Yes, diacritized `LEMMA` and `FORM`, in CODA* spelling |
| Latin for learners | No: a phonological code (CAPHI++) and Buckwalter. Our Latin is made from CAPHI++ |
| English gloss | Yes; senses joined with `;`, words with `_` |
| Root | Yes, `ROOT` (e.g. `ء.ب.ر`) |
| POS, gender, number | In `ANALYSIS` (35 tags; MS, FS, P for nouns) |
| Examples | Optional; about 67% of entries have an MSA gloss, example or note |
| Frequency | None |
| Audio | None |

**Is it Palestinian?** Yes: "the PAL sub-dialects spoken in the West Bank", from interviews in villages, towns and refugee camps (Nablus, Ramallah, Tulkarem, Jenin, Hebron, Beit Fajjar), a corpus of about 40,000 words, and the annotators' own knowledge. One spelling is chosen per word, so variants are merged.

## 2. Share-alike in practice

- BY-SA 4.0 §3(b): shared Adapted Material must carry BY-SA (this version or later) or a compatible license. §4 covers database rights, so a data file counts.
- Attribution §3(a)(1): the creators' names, a notice referring to the license, a link where practicable, and a note that it was modified; "in any reasonable manner".
- CC FAQ: "the original CC license always applies to the material you are adapting even once adapted"; for a collection, "You may choose a license for the collection, however this does not change the license applicable to the original material." https://creativecommons.org/faq/

What this means for us (a reading, not legal advice):
- A JSON file of words, roots and glosses taken from Maknuune is an adaptation: it carries CC BY-SA 4.0, the credit and a "modified" note.
- Code that only reads that file is a separate work; nothing found says it must change license.
- Never mix: no Maknuune text in deck files (private, ADR 0011) or our own sentence files. One file per source, pointed at by id.

## 3. Picking learnable words

- Maknuune has no frequency field, and no open Levantine frequency list with a clear license was found.
- **Levanti** (`guymorlan/levanti`, CC BY-SA 4.0, about 500K sentences, 466K of them LLM-written, 113K Palestinian-labelled with diacritics) is the only license-compatible source of counts. https://huggingface.co/datasets/guymorlan/levanti
- Curras (Birzeit) is free for research only: not for a public repo.
- The deck's 3,390 words serve as a "known" list to skip; it's never copied into the Maknuune file.

## 4. The forms "to a woman"

Maknuune is a word list, not a phrasebook. Forms found in citable sources:

| Phrase (to a woman) | Form | Source | Dialect |
|---|---|---|---|
| How are you? | كيف حالك؟ `keef Ha'lik` | [Wikivoyage Jordanian Arabic phrasebook](https://en.wikivoyage.org/wiki/Jordanian_Arabic_phrasebook), CC BY-SA | Jordanian |
| What's your name? | شو اسمك؟ `shu ismik` | same | Jordanian |
| Where are you from? | من وين إنتي؟ `min wēn 'inti` | [Wikibooks Levantine Arabic](https://en.wikibooks.org/wiki/Levantine_Arabic/Printable_version), CC BY-SA 3.0 | Levantine |
| Please / excuse me | `law samaHti` | Wikivoyage Jordanian | Jordanian |
| I'm sorry (said by a woman) | `'ana assfeh` | Wikivoyage Jordanian | Jordanian |
| Goodbye | `b-ḵātrek` | Wikibooks Levantine; Maknuune has the masculine `بْخَاطْرَك` | Levantine |
| Here you are / go ahead | تفضّلي `tfaḍḍali`, the fem. sg. imperative, "mainly used to invite someone" | [Wiktionary تفضل](https://en.wiktionary.org/wiki/تفضل), CC BY-SA 4.0 | South Levantine |
| Would you like a bag? | بدّك `bidd-ek` (2f of the pronoun table); بدّي `beddi` "I want" and كيس `kiis` "bag" | [Wikibooks Levantine Arabic/Personal pronouns](https://en.wikibooks.org/wiki/Levantine_Arabic/Personal_pronouns), CC BY-SA 3.0; Wikivoyage Jordanian | Levantine |

- **Using these (#783, decided as Adam would):** each is a short everyday phrase, and short phrases aren't protected by copyright ([US Copyright Office, Circular 33](https://www.copyright.gov/circs/circ33.pdf): "words and short phrases"), so writing the same common phrase in our own spelling copies no protected text and carries no share-alike. The phrasebooks are named here as the sources we checked the forms against. Undo: if Adam prefers, credit Wikivoyage and Wikibooks in Settings' credits.
- **The last two (#823, 2026-12-13):** تفضّلي is on Wiktionary as is. بدِّك كيس؟ is our own sentence from three sourced parts: the 2f بدّك, Wikivoyage's بدّي "I want" and its كيس "bag" ("Can I have a bag?").
- Not found in any open source: "see you later" to a woman. Wiktionary has only شوفي, the imperative; a blog has بشوفِك بعدين, license unknown. It stays parked.
- Palestinian sources to check against: Elihay's *Olive Tree Dictionary* (print), Yoda's *The Palestinian Arabic Grammar* (TUFS, 2015), PalWeb (content license not stated).

## 5. Alternatives

| Source | Size | License | Notes |
|---|---|---|---|
| Curras (Birzeit) | about 56K tokens | research only | corpus |
| Levanti | about 500K sentences | CC BY-SA 4.0 | mostly LLM-written, mixed Levantine |
| MADAR (Jerusalem) | 2.7K | not verified | |
| PalWeb | not stated | not stated | has audio; code MIT |

The Maknuune paper calls its 36K entries the largest open machine-readable Palestinian dictionary; nothing larger was found.

## Recommendation

1. Maknuune v1.0.1 is the word source for #565 and the root source for #569.
2. A filter script, not hand edits: keep nouns, adjectives and base verbs (one entry per verb lemma); drop phrases and words the deck already teaches; write one file, `content/arabic/maknuune-words.json`, with the CC BY-SA 4.0 notice, the credit, the paper and "changes: filtered, reformatted".
3. Rank by counts in Levanti's Palestinian sentences, if a ranking is needed.
4. The forms to a woman: the few sourced above, checked by ear; the unsourced ones stay parked.
