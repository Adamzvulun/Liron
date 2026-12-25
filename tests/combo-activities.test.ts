import { describe, expect, it, vi } from 'vitest';
import type { SubjectApi } from '../src/core/subject.ts';
import { xpOfHear, xpOfRound, reportHear } from '../src/subjects/arabic/echo/report.ts';
import { coffeeXp } from '../src/subjects/arabic/phrases/sets.ts';
import { songXp } from '../src/subjects/arabic/song/review.ts';
import { spellAnswered, spellXp } from '../src/subjects/arabic/write/spell.ts';
import { reportWords, xpForWords } from '../src/subjects/morse/words/drill.ts';
import { summarizeRush, xpForRush } from '../src/subjects/morse/words/rush.ts';

// The combo bonus in the activities that mark each answer at once (#570). Each one's XP from a
// run of answers, with what it pays without a combo.

const word = { id: 'w', text: 'AT', kind: 'word' as const };
const said = (right: boolean) => ({ word, typed: right ? 'AT' : 'A', again: false });

const ACTIVITIES: [string, (marks: boolean[]) => number, (right: number, all: number) => number][] =
  [
    ['Echo Well', (m) => xpOfRound(m.map((right) => ({ right }) as never)), (r) => 1 * r],
    ['Hear it', (m) => xpOfHear(m.map((ok) => ({ meaning: true, order: ok }))), (_, n) => 3 * n],
    ['coffee corner', (m) => coffeeXp(m, 0, false), (r) => 2 * r],
    ['Spell it', (m) => spellXp(m.map((ok) => ({ tries: ok ? 2 : null }))), (r) => 4 * r],
    ['Sing it back', (m) => songXp(m.map((ok) => [1, ok ? 2 : null])), (r) => 4 * r],
    ['word round', (m) => xpForWords(m.map(said)), (r) => 2 * r],
    [
      'rush',
      (m) =>
        xpForRush(
          summarizeRush(m.map((ok) => ({ call: 'K5K', wpm: 20, typed: ok ? 'K5K' : 'M' }))),
        ),
      (r) => Math.round(r * 0.8),
    ],
  ];

const marks = (s: string) => [...s].map((c) => c === 'R');

describe.each(ACTIVITIES)('combos: %s', (_, xp, plain) => {
  it.each([
    ['five in a row', 'RRRRR', 2],
    ['a miss starts over', 'RRRRMRRRR', 0],
    ['at most three', 'R'.repeat(25), 6],
  ])('%s', (_, run, bonus) => {
    const right = marks(run).filter(Boolean).length;
    expect(xp(marks(run))).toBe(plain(right, run.length) + bonus);
  });
});

it('a skipped word neither counts nor breaks a run', () => {
  const tries = [1, 1, 'skip', 1, 1, 1] as const;
  expect(spellXp(spellAnswered(tries, tries))).toBe(5 * 4 + 2);
});

it('a combo changes the XP, not a grade or a rating', async () => {
  const saveSession = vi.fn().mockResolvedValue(undefined);
  const api = {
    saveSession,
    rounds: { record: vi.fn().mockResolvedValue(null) },
  } as unknown as SubjectApi;
  const five = [1, 2, 3, 4, 5];
  await reportHear(
    api,
    five.map((i) => ({ sentence: { itemId: `s${i}` } as never, meaning: true, order: true })),
    60,
  );
  await reportWords(
    api,
    {} as never,
    five.map(() => said(true)),
    60,
  );
  expect(saveSession.mock.calls[0]?.[0]).toMatchObject({
    xp: 5 * 3 + 2,
    reviews: five.map(() => ({ grade: 'good' })),
    results: [...five, ...five].map(() => ({ score: 1 })),
  });
  expect(saveSession.mock.calls[1]?.[0]).toMatchObject({
    xp: 5 * 2 + 2,
    reviews: five.map(() => ({ grade: 'good' })),
    results: five.map(() => ({ score: 1 })),
  });
});
