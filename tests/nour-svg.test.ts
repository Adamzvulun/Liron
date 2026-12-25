import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { nourSvg } from '../scripts/nour-svg.ts';

it('the landing page’s Nour matches the painter (run `node scripts/nour-svg.ts` if not)', () => {
  expect(readFileSync(new URL('../welcome/nour.svg', import.meta.url), 'utf8')).toBe(nourSvg());
});

it('keeps the whole drawing, ink line included, inside its box', () => {
  const svg = nourSvg();
  const box = /viewBox="([^"]+)"/.exec(svg)?.[1]?.split(' ').map(Number) ?? [];
  const [x = 0, y = 0, width = 0, height = 0] = box;
  // The one move the painter makes here; a limb that turned would need its turn worked in.
  const [, dx, dy, scale] = /translate\((\S+) (\S+)\) scale\((\S+)\)/.exec(svg)?.map(Number) ?? [];
  expect(svg).not.toMatch(/rotate\((?!0 )/);
  const xs: number[] = [];
  const ys: number[] = [];
  const reach = (px: number, py: number, by: number) => {
    for (const s of [-by, by]) {
      xs.push((dx ?? NaN) + (px + s) * (scale ?? NaN));
      ys.push((dy ?? NaN) + (py + s) * (scale ?? NaN));
    }
  };
  for (const [tag] of svg.matchAll(/<path [^>]*>/g)) {
    const half = Number(/stroke-width="([^"]+)"/.exec(tag)?.[1] ?? 0) / 2;
    for (const [, px, py] of tag.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g))
      reach(Number(px), Number(py), half);
  }
  for (const [, cx, cy, rx, ry] of svg.matchAll(
    /<ellipse cx="(\S+)" cy="(\S+)" rx="(\S+)" ry="(\S+)"/g,
  )) {
    reach(Number(cx) - Number(rx), Number(cy), 0);
    reach(Number(cx) + Number(rx), Number(cy), 0);
    reach(Number(cx), Number(cy) - Number(ry), 0);
    reach(Number(cx), Number(cy) + Number(ry), 0);
  }
  expect(Math.min(...xs)).toBeGreaterThanOrEqual(x);
  expect(Math.max(...xs)).toBeLessThanOrEqual(x + width);
  expect(Math.min(...ys)).toBeGreaterThanOrEqual(y);
  expect(Math.max(...ys)).toBeLessThanOrEqual(y + height);
});
