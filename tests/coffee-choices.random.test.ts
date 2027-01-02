// The coffee corner's wrong answers (#1854), over the real sets with made-up deck meanings.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { caseTimeout, check } from './random.ts';
import phrasesPack from '../content/arabic/phrases.json' with { type: 'json' };
import type { Item } from '../src/core/content/schema.ts';
import { seeded } from '../src/subjects/arabic/lesson/questions.ts';
import {
  PHRASE_SETS,
  phrasesOf,
  understandQuestions,
  type Phrase,
} from '../src/subjects/arabic/phrases/sets.ts';

const NUMBERS = 'one two three four five six seven eight nine ten'.split(' ');
const COUNTING = PHRASE_SETS[2]?.items ?? [];
const meaningOf = (id: string, i: number) =>
  COUNTING.includes(id)
    ? NUMBERS[COUNTING.indexOf(id)]
    : [`thing ${i}`, `Saying number ${i}!`, `Where is number ${i}?`][i % 3];
const items: Item[] = PHRASE_SETS.flatMap((s) => s.items).map((id, i) => ({
  id,
  subject: 'arabic',
  type: 'vocab',
  data: { arabic: 'هلا', pronunciation: 'hala', english: meaningOf(id, i) },
  media: [{ kind: 'audio', store: 'private', path: `deck/${i}.mp3` }],
  tags: [],
}));
const sets = PHRASE_SETS.map((s) => phrasesOf(s, items));
const pool = sets.flat();
const byId = new Map(pool.map((p) => [p.id, p.meaning]));
const bare = (m: string) =>
  m
    .replace(/\([^)]*\)/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .toLowerCase();
const seed = fc.integer({ min: 1, max: 1_000_000 });

describe('the coffee corner’s wrong answers', () => {
  it(
    'are all numbers in Counting, also for a review from another set',
    async () => {
      await check(
        fc.property(seed, (n) => {
          const round = [...(sets[2] ?? []), (sets[0] ?? [])[0] as Phrase];
          for (const q of understandQuestions(round, pool, seeded(n))) {
            expect(q.choices).toHaveLength(4);
            if (COUNTING.includes(q.phrase.id))
              for (const c of q.choices) expect(NUMBERS).toContain(c);
          }
        }),
        50,
      );
    },
    caseTimeout,
  );

  it(
    'are never a second right answer: not the same without notes, not a listed twin',
    async () => {
      await check(
        fc.property(seed, (n) => {
          for (const q of understandQuestions(pool, pool, seeded(n))) {
            expect(q.choices).toHaveLength(4);
            const right = q.phrase.meaning;
            const wrong = q.choices.filter((c) => c !== right);
            expect(wrong).toHaveLength(3);
            expect(wrong.map(bare)).not.toContain(bare(right));
            for (const group of phrasesPack.twins)
              if (group.includes(q.phrase.id))
                for (const id of group) expect(wrong).not.toContain(byId.get(id));
          }
        }),
        20,
      );
    },
    caseTimeout,
  );

  it('come from the phrase’s own set when it has three of its form', () => {
    for (const q of understandQuestions(sets[2] ?? [], pool, seeded(1)))
      expect(q.choices.every((c) => NUMBERS.includes(c))).toBe(true);
    const review = (sets[2] ?? [])[0] as Phrase;
    const [q] = understandQuestions([review], pool, seeded(2));
    expect(q?.choices.every((c) => NUMBERS.includes(c))).toBe(true);
  });

  it('are as many as before from a small pool', () => {
    const small = (sets[1] ?? []).slice(0, 5);
    for (const q of understandQuestions(small, small, seeded(3))) {
      expect(q.choices).toContain(q.phrase.meaning);
      expect(q.choices.length).toBeGreaterThanOrEqual(3);
      expect(new Set(q.choices).size).toBe(q.choices.length);
    }
  });
});
