import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { check, caseTimeout } from '../../../tests/random.ts';
import { addDays, levelForXp, rewardsFor, streakFrom, xpForLevel } from './economy.ts';

// Random cases for the rules as docs/game/economy.md states them (#1090).
describe('rewards, for any amounts and days', () => {
  it(
    'XP paid in pieces pays what the doc says, and the same as at once',
    () => {
      const pieces = fc.array(fc.nat({ max: 10_000 }), { maxLength: 12 });
      return check(
        fc.property(fc.nat({ max: 2_000_000 }), pieces, (start, amounts) => {
          const paid = { gold: 0, gems: 0 };
          let xp = start;
          for (const amount of amounts) {
            const level = levelForXp(xp);
            const next = levelForXp(xp + amount);
            // Level n to n+1 costs 10n + 10 XP, and a level never falls as XP grows.
            expect(next).toBeGreaterThanOrEqual(level);
            expect(xpForLevel(next)).toBeLessThanOrEqual(xp + amount);
            expect(xpForLevel(next + 1)).toBeGreaterThan(xp + amount);
            expect(xpForLevel(next + 1) - xpForLevel(next)).toBe(10 * next + 10);
            // 1 gold per 5 XP of the total, 5 x L for reaching level L, a gem at every 5th level.
            let gold = Math.floor((xp + amount) / 5) - Math.floor(xp / 5);
            let gems = 0;
            for (let l = level + 1; l <= next; l++) {
              gold += 5 * l;
              if (l % 5 === 0) gems++;
            }
            expect(rewardsFor(xp, xp + amount)).toEqual({ gold, gems });
            paid.gold += gold;
            paid.gems += gems;
            xp += amount;
          }
          expect(rewardsFor(start, xp)).toEqual(paid);
        }),
        200,
      );
    },
    caseTimeout,
  );

  it(
    'a streak counts the goal days of the unbroken run up to today or yesterday',
    () => {
      // Index 0 is today, 1 yesterday, and so on. Goal days are common, so runs get long.
      const day = fc.oneof(
        { weight: 6, arbitrary: fc.constant('goal') },
        fc.constant('shield'),
        fc.constant('missed'),
      );
      const today = fc.date({
        min: new Date('2027-01-01'),
        max: new Date('2030-12-31'),
        noInvalidDate: true,
      });
      return check(
        fc.property(today, fc.array(day, { maxLength: 60 }), (date, days) => {
          const on = date.toISOString().slice(0, 10);
          const dates = (kind: string) =>
            days.flatMap((d, back) => (d === kind ? [addDays(on, -back)] : []));
          // Today counts once reached; until then the run that ended yesterday stays alive. A
          // shielded day keeps it alive and adds nothing.
          const from = days[0] === 'goal' ? 0 : 1;
          const rest = days.slice(from);
          const broken = rest.indexOf('missed');
          const run = broken < 0 ? rest : rest.slice(0, broken);
          expect(streakFrom(dates('goal'), on, dates('shield'))).toBe(
            run.filter((d) => d === 'goal').length,
          );
        }),
        200,
      );
    },
    caseTimeout,
  );
});
