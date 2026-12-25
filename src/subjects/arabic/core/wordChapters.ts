// The word path's chapters (#160, E11): deck ids and our glosses in chapters of 30, from
// content/arabic/core-words.json. Kept apart from coreWords.ts so the square's compass
// (road.ts) loads the chapters without the 2,000-odd own sentences (#137).
import * as z from 'zod/mini';
import pack from '../../../../content/arabic/core-words.json' with { type: 'json' };
import mak from '../../../../content/arabic/maknuune-words.json' with { type: 'json' };
import voiced from '../../../../content/arabic/maknuune-voiced.json' with { type: 'json' };
import makTitles from '../../../../content/arabic/maknuune-chapters.json' with { type: 'json' };

const Chapter = z.object({
  chapter: z.number().check(z.int(), z.positive()),
  title: z.string(),
  theme: z.string(),
  words: z.array(
    z.object({ deck: z.string(), gloss: z.string(), sentence: z.optional(z.string()) }),
  ),
});
export type WordChapter = z.infer<typeof Chapter>;

/** Each Maknuune chapter's own title and theme (#814), by chapter number. */
const MakTitles = z.object({
  chapters: z.array(
    z.object({ chapter: z.number().check(z.int()), title: z.string(), theme: z.string() }),
  ),
});
const makTitleOf = new Map(MakTitles.parse(makTitles).chapters.map((c) => [c.chapter, c]));

const DECK_CHAPTERS = pack.items
  .map((i) => Chapter.parse(i.data))
  .sort((a, b) => a.chapter - b.chapter);

/** The Maknuune chapters (#779, ADR 0065) follow the deck's: the voiced words, ranked, 30 a chapter. */
export const MAK_PER_CHAPTER = 30;
/** The first Maknuune chapter, whose intro carries the dictionary's credit (#780). */
export const FIRST_MAK_CHAPTER = DECK_CHAPTERS.length + 1;
const voicedIds = new Set<number>(voiced.ids);
const makWords = mak.words
  .filter((w) => voicedIds.has(w.id))
  // Maknuune writes "busy;occupied": a space after each semicolon reads as English.
  .map((w) => ({ deck: `mak:${w.id}`, gloss: w.gloss.replace(/;\s*/g, '; ') }));
const makChapters: WordChapter[] = Array.from(
  { length: Math.ceil(makWords.length / MAK_PER_CHAPTER) },
  (_, n) => {
    const chapter = DECK_CHAPTERS.length + n + 1;
    // A chapter without an entry keeps a plain title; tests/maknuune-chapters.test.ts fails until it has one.
    const own = makTitleOf.get(chapter);
    return {
      chapter,
      title: own?.title ?? `Everyday Palestinian words ${n + 1}`,
      theme:
        own?.theme ?? 'The most-heard words in Palestinian speech, from the Maknuune dictionary',
      words: makWords.slice(n * MAK_PER_CHAPTER, (n + 1) * MAK_PER_CHAPTER),
    };
  },
);

export const WORD_CHAPTERS: readonly WordChapter[] = [...DECK_CHAPTERS, ...makChapters];
