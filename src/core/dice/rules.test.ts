import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import pack from '../../../content/core/dice.json' with { type: 'json' };
import { DiceInfo } from './DiceInfo.tsx';
import { BACK, BETS, diceWords, totalWords, TOTALS, WAYS, winnerOf } from './rules.ts';

// The database’s rules are the file’s (supabase/tests/schema.test.ts), so these tie the screen to
// both (#1964).
const table = pack.items?.[0]?.data as { stakes: number[]; rounds: number; down: number };
const pays = Object.fromEntries(
  (pack.items?.slice(1) ?? []).map((i) => [i.id, (i.data as { pays: number }).pays]),
);

/** All 36 ways, counted one by one. */
const sums = [1, 2, 3, 4, 5, 6].flatMap((a) => [1, 2, 3, 4, 5, 6].map((b) => a + b));

describe('the dice table’s chances', () => {
  it('are the exact count over the 36 ways', () => {
    expect(WAYS).toBe(36);
    for (const t of TOTALS) expect(t.ways).toBe(sums.filter((s) => s === t.sum).length);
    for (const b of BETS) {
      expect(b.ways).toBe(sums.filter((s) => winnerOf(s) === b.id).length);
      expect(b.pays).toBe(pays[b.id]);
      // The one “83 of every 100” holds for each bet.
      expect(Math.round((100 * b.pays * b.ways) / 36)).toBe(BACK);
    }
    expect(BACK).toBe(83);
  });

  it('are what “How it works” says', () => {
    const text = renderToStaticMarkup(createElement(DiceInfo, { onClose: () => {} }))
      .replace(/<!-- -->/g, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ');
    for (const b of BETS) expect(text).toContain(`${b.ways} in 36`);
    expect(text).toContain(`${table.rounds} rounds a day`);
    expect(text).toContain(`never costs you more than ${table.down} gold`);
    expect(text).toContain(
      `${table.stakes.slice(0, -1).join(', ')} or ${table.stakes.at(-1)} gold`,
    );
    expect(text).toContain('83 of every 100');
    const bets = { under: 'under 7', seven: 'exactly 7', over: 'over 7' };
    for (const t of TOTALS)
      expect(text).toContain(`${t.sum} , ${bets[t.bet]}: ${t.ways} of 36 ways`);
  });

  it('are called in words, with no “and” in the call itself', () => {
    expect(diceWords([5, 3])).toBe('five and three');
    expect(totalWords([5, 3])).toBe('Eight. Over 7.');
    expect(totalWords([2, 4])).toBe('Six. Under 7.');
    expect(totalWords([1, 6])).toBe('Seven. Exactly 7.');
    expect(totalWords([6, 6])).toBe('Twelve. Over 7.');
  });
});
