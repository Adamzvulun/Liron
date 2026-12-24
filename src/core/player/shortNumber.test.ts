import { describe, expect, it } from 'vitest';
import { shortNumber } from './shortNumber.ts';

describe('a short purse number', () => {
  it.each([
    [0, '0'],
    [9999, '9,999'],
    [10000, '10K'],
    [12999, '12K'],
    [99999, '99K'],
    [999999, '999K'],
    [1000000, '1M'],
    [1299999, '1.2M'],
  ])('writes %i as %s, never more than it is', (n, short) => {
    expect(shortNumber(n)).toBe(short);
  });
});
