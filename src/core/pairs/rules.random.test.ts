import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { caseTimeout, check } from '../../../tests/random.ts';
import { somePairs } from './pairs.fixture.ts';
import { cardState, deal, finished, turn, turnBack } from './rules.ts';

describe('any game of Pairs', () => {
  it(
    'counts its turns right, whatever is pressed, and can be finished',
    () => {
      // Asked for outright: a failed property alone does not say what was expected.
      expect(deal(somePairs(4), () => 0.5)?.cards.length).toBe(8);
      return check(
        fc.property(
          fc.integer({ min: 4, max: 6 }),
          fc.array(fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }), {
            minLength: 12,
            maxLength: 12,
          }),
          fc.array(fc.option(fc.integer({ min: 0, max: 12 })), { maxLength: 60 }),
          (n, draws, presses) => {
            let d = 0;
            let game = deal(somePairs(n), () => draws[d++] as number);
            let ups = 0;
            // null: the moment passes and two open cards turn back.
            for (const i of presses) {
              if (i === null) {
                game = turnBack(game);
                continue;
              }
              if (game.open.length < 2 && i < 2 * n && cardState(game, i) === 'closed') ups++;
              game = turn(game, i);
              expect(game.open.length).toBeLessThanOrEqual(2);
              // Every second card turned up is one turn.
              expect(game.turns).toBe(Math.floor(ups / 2));
            }
            game = turnBack(game);
            // From wherever that left it: turn each closed card with its partner.
            const first = game.open[0];
            const before = game.turns;
            const left = (2 * n - game.found.size) / 2;
            const partner = (i: number) =>
              game.cards.findIndex((c, j) => j !== i && c.pair.id === game.cards[i]?.pair.id);
            if (first !== undefined) game = turn(game, partner(first));
            for (let i = 0; i < 2 * n; i++) {
              if (cardState(game, i) !== 'closed') continue;
              game = turn(turn(game, i), partner(i));
            }
            expect(finished(game)).toBe(true);
            expect(game.turns).toBe(before + left);
          },
        ),
        200,
      );
    },
    caseTimeout,
  );
});
