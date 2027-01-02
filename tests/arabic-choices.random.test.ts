// Random cases (docs/process/CI.md) for the word path’s wrong answers (#1855).
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { seeded } from '../src/subjects/arabic/lesson/questions.ts';
import {
  WORD_CHAPTERS,
  wordQuestions,
  type CoreWord,
} from '../src/subjects/arabic/core/coreWords.ts';
import { WORD_KINDS, WORD_TWINS } from '../src/subjects/arabic/core/wordKinds.ts';
import { caseTimeout, check } from './random.ts';

// Our glosses under a stand-in spelling: the deck is private.
const words: CoreWord[] = WORD_CHAPTERS.flatMap((c) =>
  c.words.map((w, i) => ({
    deck: w.deck,
    itemId: `word:${w.deck}`,
    chapter: c.chapter,
    arabic: `كلمة${c.chapter}x${i}`,
    latin: '',
    hebrew: '',
    meaning: w.gloss,
    audio: '',
  })),
);
const kind = (w: CoreWord) => WORD_KINDS.get(w.deck);
/** A sense of one gloss is a sense of the other, brackets aside, or they are listed as near-twins. */
const senses = (w: CoreWord) =>
  w.meaning
    .replace(/\([^()]*\)/g, '')
    .toLowerCase()
    .split(/[;,]/)
    .map((s) => s.trim().replace(/[.!?…]+$/, ''))
    .filter(Boolean);
const twins = (a: CoreWord, b: CoreWord) =>
  Boolean(WORD_TWINS.get(a.deck)?.has(b.deck)) || senses(a).some((s) => senses(b).includes(s));

describe('any word, as far as you have reached', () => {
  it(
    'offers 4 choices, no two of them twins, of its own kind where there are plenty',
    async () => {
      await check(
        fc.property(fc.nat(words.length - 1), fc.integer(), (at, seed) => {
          const word = words[at] as CoreWord;
          const pool = words.filter((w) => w.chapter <= word.chapter);
          // Asked in Arabic, which the stand-in spells once each, so a choice names one word.
          const [q] = wordQuestions([word], pool, seeded(seed), ['recall']);
          const shown = (q?.choices ?? []).map((c) => pool.find((w) => w.arabic === c) as CoreWord);
          expect(shown).toHaveLength(4);
          for (const a of shown)
            for (const b of shown) if (a !== b) expect(twins(a, b)).toBe(false);
          // Six that aren’t its twins always hold three that aren’t each other’s.
          const own = pool.filter((w) => kind(w) === kind(word) && w !== word && !twins(w, word));
          const apart = own.filter((w, i) => !own.slice(0, i).some((x) => twins(x, w)));
          if (apart.length >= 6) expect(shown.map(kind)).toEqual(shown.map(() => kind(word)));
        }),
        300,
      );
    },
    caseTimeout,
  );
});
