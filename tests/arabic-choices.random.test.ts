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
// `?.`: on the old code there are no kinds, and a case must fail at an expect, not crash.
const kind = (w: CoreWord) => WORD_KINDS?.get(w.deck);
/** Listed as near-twins; or a sense of one gloss is a sense of the other, and their notes agree. */
const notes = (w: CoreWord) => (w.meaning.match(/\([^()]*\)/g) ?? []).join('').toLowerCase();
const senses = (w: CoreWord) =>
  w.meaning
    .replace(/\([^()]*\)/g, '')
    .toLowerCase()
    .split(/[;,]/)
    .map((s) => s.trim().replace(/[.!?…]+$/, ''))
    .filter(Boolean);
const twins = (a: CoreWord, b: CoreWord) =>
  Boolean(WORD_TWINS?.get(a.deck)?.has(b.deck)) ||
  ((!notes(a) || !notes(b) || notes(a) === notes(b)) &&
    senses(a).some((s) => senses(b).includes(s)));

// Written out, so that this holds whatever the kinds file says.
const NUMBERS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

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

  it(
    'stands three numbers beside a number from one to ten',
    async () => {
      const numbers = words.filter((w) => NUMBERS.includes(w.meaning));
      await check(
        fc.property(fc.constantFrom(...numbers), fc.integer(), (word, seed) => {
          const pool = words.filter((w) => w.chapter <= word.chapter);
          const [q] = wordQuestions([word], pool, seeded(seed), ['recall']);
          const shown = (q?.choices ?? []).map((c) => pool.find((w) => w.arabic === c) as CoreWord);
          expect(shown.map((w) => kind(w) ?? w.meaning)).toEqual(shown.map(() => 'number'));
        }),
        50,
      );
    },
    caseTimeout,
  );
});
