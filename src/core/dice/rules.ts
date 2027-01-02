// The dice table’s rules and chances (#1964), all from content/core/dice.json; the database has
// the same ones (supabase/tests/schema.test.ts compares them).
import pack from '../../../content/core/dice.json' with { type: 'json' };
import type { DiceBet } from '../progress/store.ts';

const table = pack.items.find((i) => i.type === 'dice-table')?.data as {
  stakes: number[];
  rounds: number;
  down: number;
};
export const { stakes: STAKES, rounds: ROUNDS, down: MOST_DOWN } = table;

export const BET_NAMES: Record<DiceBet, string> = {
  under: 'Under 7',
  seven: 'Exactly 7',
  over: 'Over 7',
};

/** Which bet a total wins. */
export const winnerOf = (sum: number): DiceBet => (sum < 7 ? 'under' : sum > 7 ? 'over' : 'seven');

/** Every total two dice can come to, with how many of the 36 ways make it. */
export const TOTALS = Array.from({ length: 11 }, (_, i) => {
  const sum = i + 2;
  return { sum, ways: 6 - Math.abs(7 - sum), bet: winnerOf(sum) };
});
export const WAYS = TOTALS.reduce((n, t) => n + t.ways, 0);

export const BETS = (['under', 'seven', 'over'] as const).map((id) => ({
  id,
  name: BET_NAMES[id],
  pays: (pack.items.find((i) => i.id === id)?.data as { pays: number }).pays,
  ways: TOTALS.filter((t) => t.bet === id).reduce((n, t) => n + t.ways, 0),
}));

export const paysWords = (pays: number) => (pays === 2 ? 'Pays double' : `Pays ${pays} times`);

/** Gold that comes back of every 100, on average. The same for each bet (dice.test.ts). */
export const BACK = Math.round((100 * (BETS[0]?.pays ?? 0) * (BETS[0]?.ways ?? 0)) / WAYS);
export const AVERAGE = `On average, ${BACK} of every 100 gold come back.`;

const ONES = ['one', 'two', 'three', 'four', 'five', 'six'];
const SUMS = ['Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];

/** What was called, in English: “five and three”. */
export const diceWords = ([a, b]: readonly [number, number]) => `${ONES[a - 1]} and ${ONES[b - 1]}`;

/** “Eight. Over 7.” */
export function totalWords(dice: readonly [number, number]) {
  const sum = dice[0] + dice[1];
  const name = [...SUMS, 'Eleven', 'Twelve'][sum - 2];
  return `${name}. ${BET_NAMES[winnerOf(sum)]}.`;
}
