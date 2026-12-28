import { describe, expect, it } from 'vitest';
import { xpOfHear, xpOfRound } from './arabic/echo/report.ts';
import { coffeeXp } from './arabic/phrases/sets.ts';
import { summarizeRush, xpForRush } from './morse/words/rush.ts';

// What five right in a row pays (#570) where no other test asks it: the screen shows and saves the
// number these functions give. Each case is 4 right (no combo), then 5 (one combo, 2 XP).
describe('combo XP at the echo well, hear it, the coffee corner and the rush (#570)', () => {
  const marks = (n: number) => Array.from({ length: n }, () => true);
  const pays = (xp: (n: number) => number) => [xp(4), xp(5)];

  it('the echo well: 1 a right answer', () => {
    const answer = { right: true } as Parameters<typeof xpOfRound>[0][number];
    expect(pays((n) => xpOfRound(marks(n).map(() => answer)))).toEqual([4, 7]);
  });

  it('hear it: a sentence counts when both parts are right', () => {
    const whole = { meaning: true, order: true };
    expect(pays((n) => xpOfHear(marks(n).map(() => whole)))).toEqual([12, 17]);
  });

  it('the coffee corner: 2 a phrase by ear', () => {
    expect(pays((n) => coffeeXp(marks(n), 0, false))).toEqual([8, 12]);
  });

  it('the callsign rush: 0.8 a call, rounded', () => {
    const call = { call: 'K5AT', wpm: 20, typed: 'K5AT' };
    expect(pays((n) => xpForRush(summarizeRush(marks(n).map(() => call))))).toEqual([3, 6]);
  });
});
