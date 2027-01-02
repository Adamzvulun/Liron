import fc from 'fast-check';
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildLingualism, LINGUALISM_APKG } from '../scripts/content/lingualism.ts';
import type { Item } from '../src/core/content/schema.ts';
import { coreWordsFrom, type CoreWord } from '../src/subjects/arabic/core/coreWords.ts';
import { seeded } from '../src/subjects/arabic/lesson/questions.ts';
import { LETTERS, lettersOf } from '../src/subjects/arabic/letters.ts';
import { dealGame } from '../src/subjects/arabic/pairs/deal.ts';
import { NEW_PROGRESS, type ArabicProgress } from '../src/subjects/arabic/progress.ts';
import { REVIEW } from '../src/subjects/arabic/words.ts';
import { caseTimeout, check } from './random.ts';

const player = (met: string[]): ArabicProgress => ({
  ...NEW_PROGRESS,
  met: LETTERS.map((l) => l.id),
  words: { ...NEW_PROGRESS.words, met },
});

// The whole word list. The deck is private (ADR 0054), so CI has the real Arabic and sound of the
// Maknuune words only; with the deck on the machine, its words are checked too.
const pool: Item[] = existsSync(LINGUALISM_APKG)
  ? (await buildLingualism(LINGUALISM_APKG)).pack.items
  : [];
const WORDS = coreWordsFrom(pool).flat();
// A game reads only the words met and the lesson words: handing it those alone keeps the
// thousands of games below quick with the whole deck.
const byId = new Map(pool.map((i) => [i.id, i]));
const lessonItems = pool.filter((i) => REVIEW.words.has(i.id));
const itemsFor = (met: readonly string[]) => [
  ...lessonItems,
  ...met.flatMap((id) => (REVIEW.words.has(id) ? [] : (byId.get(id) ?? []))),
];

/** Said the plainest way: marks of length and stress off. */
const plain = (s: string) => s.normalize('NFD').replace(/[\u0301\u0304]/g, '');
const spelled = (s: string) =>
  s.replace(/[\u064b-\u0652\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا');
const twice = (list: string[]) => list.length - new Set(list).size;
const group = <T>(list: readonly T[], key: (x: T) => string) =>
  list.reduce((m, x) => m.set(key(x), [...(m.get(key(x)) ?? []), x]), new Map<string, T[]>());

/** How a recording starts, worked out here and not by the code under test. */
const HEARD: Record<string, string> = {
  ʂ: 's',
  ɖ: 'd',
  ʈ: 't',
  ʐ: 'z',
  ŧ: 't',
  đ: 'd',
  ɧ: 'h',
  q: 'k',
  e: 'i',
  o: 'u',
};
const firstSound = (latin: string) => {
  // Composed again, or š would read as s.
  const c =
    plain(latin.toLowerCase())
      .normalize('NFC')
      .match(/[^\s()ʔ3_.-]/u)?.[0] ?? '';
  return HEARD[c] ?? c;
};

describe('no game over the whole word list has two right answers for one card (#1914)', () => {
  // Words that could clash with another, by a looser rule than the code's own.
  const near = (w: CoreWord) => plain(w.latin).replace(/[aeiou3ʔ]/g, '');
  const close = [...group(WORDS, near).values()].filter((g) => g.length > 1);

  /** The game dealt to a player who met these words holds no two that answer for each other. */
  const oneAnswer = (words: readonly CoreWord[], seed: number) => {
    const met = words.map((w) => w.deck);
    const g = dealGame(player(met), itemsFor(met), seeded(seed));
    expect(g).toBeDefined();
    if (!('pairs' in g)) return;
    expect(twice(g.pairs.map((p) => p.id))).toBe(0);
    expect(twice(g.pairs.map((p) => spelled(p.arabic)))).toBe(0);
    expect(twice(g.pairs.map((p) => plain(p.latin)))).toBe(0);
    expect(twice(g.pairs.map((p) => p.hebrew))).toBe(0);
    expect(twice(g.pairs.map((p) => p.audio))).toBe(0);
  };

  it(
    'holds for every two words that look or sound close, met with a few others',
    () => {
      // A few words, so that both of the two would be dealt if the rule let them.
      const closeWords = new Set(close.flat());
      const others = WORDS.filter((w) => !closeWords.has(w)).slice(0, 4);
      const both = new Map<string, CoreWord[]>();
      for (const same of [...close, ...group(WORDS, (w) => spelled(w.arabic)).values()])
        for (const a of same)
          for (const b of same) if (a !== b) both.set([a.deck, b.deck].sort().join(), [a, b]);
      expect(both.size).toBeGreaterThan(0);
      for (const two of both.values())
        for (let seed = 0; seed < 5; seed++) oneAnswer([...two, ...others], seed);
    },
    caseTimeout,
  );

  it(
    'holds for any set of met words',
    async () => {
      await check(
        fc.asyncProperty(
          fc.uniqueArray(fc.constantFrom(...close), { maxLength: 4 }),
          fc.uniqueArray(fc.constantFrom(...WORDS), { maxLength: 8 }),
          fc.integer(),
          async (near, any, seed) => oneAnswer([...new Set([...near.flat(), ...any])], seed),
        ),
        200,
      );
    },
    caseTimeout,
  );
});

describe('no letters game has two right answers for one card (#1914)', () => {
  // The lesson words are the deck's. Without it, Maknuune words stand in their places: real
  // Arabic, said as they are.
  const places = [...REVIEW.words].filter(([, w]) => !w.latin).map(([id]) => id);
  const standIns = (words: readonly CoreWord[]): Item[] =>
    words.map((w, i) => ({
      id: places[i + 2] ?? '',
      subject: 'arabic',
      type: 'vocab',
      data: { arabic: w.arabic, pronunciation: w.latin, english: 'x' },
      media: [{ kind: 'audio', store: 'private', path: w.audio }],
      tags: [],
    }));
  const ODD: Item[] = [
    ['ضَاب', 'ʐāb'],
    ['زَاب', 'zāb'],
  ].map(([arabic, pronunciation], i) => ({
    id: places[i] ?? '',
    subject: 'arabic',
    type: 'vocab',
    data: { arabic, pronunciation, english: 'x' },
    media: [{ kind: 'audio', store: 'private', path: `odd/${i}.mp3` }],
    tags: [],
  }));
  // The stand-ins take the places after those two.
  const SAME = ['تط', 'ثت', 'ثط', 'ثس', 'ثص', 'سص', 'حه', 'قك', 'دض', 'ذز', 'ذد', 'ظز', 'ظض'];

  const oneAnswer = (items: readonly Item[], met: number, seed: number) => {
    const known = LETTERS.filter((l) => l.lesson <= met);
    const g = dealGame({ ...NEW_PROGRESS, met: known.map((l) => l.id) }, items, seeded(seed));
    if (!('pairs' in g)) return;
    expect(g.kind).toBe('letters');
    expect(twice(g.pairs.map((p) => p.arabic))).toBe(0);
    expect(twice(g.pairs.map((p) => p.audio))).toBe(0);
    expect(twice(g.pairs.map((p) => firstSound(p.latin)))).toBe(0);
    const shown = g.pairs.map((p) => p.arabic).join('');
    for (const two of SAME)
      expect([...two].filter((c) => shown.includes(c)).length).toBeLessThan(2);
    for (const p of g.pairs) {
      const letter = LETTERS.find((l) => l.id === p.id);
      // The recording is of a word that starts with its letter, and with no other card's sound.
      const said = items.find((i) => i.media[0]?.path === p.audio)?.data as { arabic: string };
      expect(lettersOf(said.arabic)?.[0]).toBe(letter);
      for (const o of g.pairs.filter((o) => o !== p)) {
        const other = LETTERS.find((l) => l.id === o.id);
        for (const s of other?.saidAs ?? []) expect(p.latin.startsWith(s)).toBe(false);
      }
    }
  };

  it(
    'holds whatever words the lessons have and whichever lessons are met',
    async () => {
      await check(
        fc.asyncProperty(
          fc.uniqueArray(fc.constantFrom(...WORDS), { minLength: 30, maxLength: places.length }),
          fc.integer({ min: 1, max: 8 }),
          fc.integer(),
          // Beside them, a ض said as ز, which no letter's listed sounds would tell apart.
          async (words, met, seed) => oneAnswer([...standIns(words.slice(2)), ...ODD], met, seed),
        ),
        200,
      );
    },
    caseTimeout,
  );

  it.skipIf(!pool.length)(
    'holds for the deck’s own lesson words',
    () => {
      for (let met = 1; met <= 8; met++)
        for (let seed = 0; seed < 100; seed++) oneAnswer(lessonItems, met, seed);
      // A beginner needs all four of lesson 1’s letters to start some lesson word.
      const beginner = LETTERS.filter((l) => l.lesson === 1).map((l) => l.id);
      expect(dealGame({ ...NEW_PROGRESS, met: beginner }, lessonItems, seeded(1))).toMatchObject({
        kind: 'letters',
      });
    },
    caseTimeout,
  );
});
