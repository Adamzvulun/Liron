import { describe, expect, it } from 'vitest';
import { somePairs } from './pairs.fixture.ts';
import { cardName, cardState, deal, finished, turn, turnBack, type Game } from './rules.ts';

// Unshuffled: 0.999… keeps every card where it was dealt (sound, sign, sound, sign …).
const game = () => deal(somePairs(3), () => 0.999999);

describe('the rules of Pairs (#1913)', () => {
  it('deals each pair a sound card and a sign card, shuffled by the source given', () => {
    const inOrder = game().cards.map((c) => `${c.pair.id}${c.sound ? '♪' : ''}`);
    expect(inOrder).toEqual(['p0♪', 'p0', 'p1♪', 'p1', 'p2♪', 'p2']);
    const other = deal(somePairs(3), () => 0).cards.map((c) => `${c.pair.id}${c.sound ? '♪' : ''}`);
    expect(other).not.toEqual(inOrder);
    expect([...other].sort()).toEqual([...inOrder].sort());
  });

  it('keeps a match open, counting one turn', () => {
    const g = turn(turn(game(), 1), 0);
    expect([cardState(g, 0), cardState(g, 1), g.open, g.turns]).toEqual(['found', 'found', [], 1]);
  });

  it('leaves two that don’t belong up until turned back', () => {
    const g = turn(turn(game(), 0), 3);
    expect([g.open, g.turns]).toEqual([[0, 3], 1]);
    const back = turnBack(g);
    expect([back.open, back.turns, cardState(back, 0)]).toEqual([[], 1, 'closed']);
  });

  it('two sounds or two signs are no match', () => {
    expect(turn(turn(game(), 0), 2).found.size).toBe(0);
    expect(turn(turn(game(), 1), 3).found.size).toBe(0);
  });

  it('changes nothing on a third card, an open one, a found one or no card', () => {
    const one = turn(game(), 0);
    expect(turn(one, 0)).toBe(one);
    const two = turn(one, 3);
    for (const i of [0, 3, 4]) expect(turn(two, i)).toBe(two);
    const found = turn(turn(game(), 0), 1);
    expect(turn(found, 0)).toBe(found);
    expect(turn(found, 99)).toBe(found);
    expect(turnBack(one)).toBe(one);
  });

  it('is finished when all are found, and not with no cards', () => {
    let g: Game = game();
    for (let i = 0; i < 6; i++) g = turn(g, i);
    expect([finished(g), g.turns]).toEqual([true, 3]);
    expect(finished(deal([], Math.random))).toBe(false);
  });

  it('names a closed card by its place alone, and an open one by what it holds', () => {
    const g = game();
    expect([cardName(g, 0, true, true), cardName(g, 1, true, false)]).toEqual([
      'Card 1, closed',
      'Card 2, closed',
    ]);
    const sound = turn(g, 0);
    expect(cardName(sound, 0, false, false)).toBe('Card 1, open: a sound');
    expect(cardName(sound, 0, true, false)).toBe('Card 1, open: a sound, written 0');
    expect(cardName(sound, 0, false, true)).toBe(
      'Card 1, open: a sound that couldn’t play, written 0',
    );
    expect(cardName(turn(g, 1), 1, false, false)).toBe('Card 2, open: S0');
    expect(cardName(turn(sound, 1), 0, false, false)).toBe('Card 1, found: S0');
  });

  it('adds a meaning to a found card’s name, where the pair carries one', () => {
    const open = (meaningName?: string) =>
      deal(
        somePairs(1).map((p) => ({ ...p, meaningName })),
        () => 0.999999,
      );
    const found = (g: Game) => [0, 1].map((i) => cardName(turn(turn(g, 0), 1), i, false, false));
    expect(found(open('door'))).toEqual(['Card 1, found: S0, door', 'Card 2, found: S0, door']);
    expect(found(open())).toEqual(['Card 1, found: S0', 'Card 2, found: S0']);
    // Not before it is found.
    expect(cardName(turn(open('door'), 1), 1, false, false)).toBe('Card 2, open: S0');
  });
});
