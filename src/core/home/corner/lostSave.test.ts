import { expect, it } from 'vitest';
import { saveLanded, saveLost, takeLost } from './lostSave.ts';

it('keeps a lost save until it is told, once, for its own room', () => {
  expect(takeLost('home')).toBe(false);
  saveLost('home');
  expect(takeLost('roof')).toBe(false);
  expect(takeLost('home')).toBe(true);
  expect(takeLost('home')).toBe(false);
});

it('forgets it when a later save lands', () => {
  saveLost('roof');
  saveLanded('roof');
  expect(takeLost('roof')).toBe(false);
});
