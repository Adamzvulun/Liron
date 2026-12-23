import { expect, test } from 'vitest';

test('fails on purpose for the trial of #1101, never merged', () => {
  expect('red').toBe('green');
});
