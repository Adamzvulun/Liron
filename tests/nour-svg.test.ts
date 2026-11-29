import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { nourSvg } from '../scripts/nour-svg.ts';

it('the landing page’s Nour matches the painter (run `node scripts/nour-svg.ts` if not)', () => {
  expect(readFileSync(new URL('../welcome/nour.svg', import.meta.url), 'utf8')).toBe(nourSvg());
});
