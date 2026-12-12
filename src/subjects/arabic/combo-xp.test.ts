import { describe, expect, it } from 'vitest';
import { wordXp } from './core/coreWords.ts';
import { xpFor, type Answer } from './lesson/report.ts';

// The combo bonus reaches the XP that is saved (#787), in letters and words alike.
const answers = (n: number): Answer[] =>
  Array.from({ length: n }, () => ({ kind: 'read', wordId: 'w', letters: [], right: true }));

describe('combo XP in the saved totals (#787)', () => {
  it('adds 2 XP for five right in a row', () => {
    expect(xpFor(answers(4), 0)).toBe(8);
    expect(xpFor(answers(5), 0)).toBe(12);
    expect(wordXp(answers(4), false)).toBe(8);
    expect(wordXp(answers(5), false)).toBe(12);
  });
});
