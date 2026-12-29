import { expect, it } from 'vitest';
import { memoryStore } from '../progress/store.ts';
import { leaveResult, onResult, paidLine, resultsLeft, tellPaid } from './paidContracts.ts';
import { createPlayer } from './player.ts';

it('words the contracts a round paid, with their gold when the board was read (#1414, 99)', () => {
  expect(paidLine([])).toBe('');
  expect(paidLine([10])).toBe('Daily contract done: +10 gold.');
  expect(paidLine([10, 15])).toBe('2 daily contracts done: +25 gold.');
  expect(paidLine([undefined])).toBe('Daily contract done, and paid in gold.');
});

it('tells what a round’s award paid, until its result is left', async () => {
  const store = memoryStore();
  const player = createPlayer({
    ...store,
    todaysContracts: async () => ({
      day: 'd',
      contracts: [
        { id: 'a', subject: null, text: '', progress: 1, target: 1, gold: 10, paid: true },
      ],
      paidNow: [],
      gold: 10,
    }),
  });
  const award = await store.record('morse', 10, 1);
  player.applyAward(award);
  expect(paidLine()).toBe('');
  await player.loadContracts();
  player.applyAward({ ...award, contractsPaid: ['a'] });
  expect(paidLine()).toBe('Daily contract done: +10 gold.');

  // A mount again at once (StrictMode) forgets nothing; leaving does.
  const since = resultsLeft();
  onResult()();
  const off = onResult();
  await Promise.resolve();
  expect(paidLine()).not.toBe('');
  off();
  await Promise.resolve();
  expect(paidLine()).toBe('');
  expect(resultsLeft()).toBeGreaterThan(since);

  tellPaid([5]);
  leaveResult(); // a door opened
  expect(paidLine()).toBe('');
});
