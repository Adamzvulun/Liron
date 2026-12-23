import { expect } from 'vitest';

/**
 * One test over a whole list (#1101). The check names its rows with `expect.soft(value, row)`, so
 * every failing row is reported; a row that throws is named too, and the rest still run.
 */
export async function everyRow<T>(
  rows: readonly T[],
  name: (row: T) => string,
  check: (row: T, name: string) => unknown,
) {
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows)
    try {
      await check(row, name(row));
    } catch (e) {
      // `??`: a bare `Promise.reject()` throws undefined, which would otherwise pass.
      expect.soft(e ?? 'threw nothing', name(row)).toBeUndefined();
    }
}
