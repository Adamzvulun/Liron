import { describe, expect, it } from 'vitest';
import { everyRow } from './everyRow.fixture';

// `it.fails` passes only when its test fails, which is what the helper must make happen.
describe('everyRow', () => {
  const ran: number[] = [];

  it.fails('fails on an async check that throws', async () => {
    await everyRow([1, 2], String, async (row) => {
      await Promise.resolve();
      ran.push(row);
      if (row === 1) throw new Error('boom');
    });
  });

  it('still runs the rows after a failing one', () => {
    expect(ran).toEqual([1, 2]);
  });

  it.fails('fails on a row that rejects with undefined', async () => {
    await everyRow([1], String, () => Promise.reject());
  });

  it('refuses an empty list', async () => {
    await expect(everyRow([], String, () => {})).rejects.toThrow();
  });

  it('passes when every row passes', async () => {
    await everyRow([1, 2], String, (row) => expect(row).toBeGreaterThan(0));
  });
});
