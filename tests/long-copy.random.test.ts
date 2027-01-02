// Random cases (#1090): the Long Copy's wrong answers, whoever is open and whatever is rolled.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { check } from './random.ts';
import { seededRandom } from '../src/subjects/morse/lesson/build.ts';
import { OPERATORS } from '../src/subjects/morse/qso/onAir.ts';
import { buildLine } from '../src/subjects/morse/words/longCopy.ts';

describe('the Long Copy’s wrong answers (#1856)', () => {
  it('are the other open operators first, the same ones in every question about them', async () => {
    await check(
      fc.property(fc.integer({ min: 1, max: OPERATORS.length }), fc.integer(), (count, seed) => {
        const open = OPERATORS.slice(0, count);
        const line = buildLine(open, seededRandom(seed));
        const sets = line.questions.flatMap((q) => {
          const all = [q.answer, ...q.wrong];
          const who = OPERATORS.filter((o) => [o.name, o.qth, o.call].some((v) => all.includes(v)));
          return who.length ? [who] : [];
        });
        for (const who of sets) {
          expect(who).toHaveLength(4);
          expect(who.filter((o) => open.includes(o))).toHaveLength(Math.min(4, count));
          expect(who).toEqual(sets[0]);
        }
      }),
      200,
    );
  });
});
