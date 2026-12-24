import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { paintThing, type Piece } from '../avatar/figure.ts';
import { DEFAULT_LOOK, DYES } from '../avatar/looks.ts';
import { boundsOf } from './bounds.ts';
import { DyeCloth } from './WareThing.tsx';

// The Market's wares as things (#1045).
const PIECES = Object.entries(
  import.meta.glob<Piece>('../avatar/pieces/*.json', { eager: true, import: 'default' }),
).map(([path, piece]) => [path.slice(path.lastIndexOf('/') + 1, -'.json'.length), piece] as const);

describe('a ware on its own', () => {
  it('has all 49 wearables to draw', () => {
    expect(PIECES).toHaveLength(49);
  });

  it.each(PIECES)('draws %s with no body, inside finite bounds', (id, piece) => {
    const art = paintThing(DEFAULT_LOOK, id, piece);
    expect(art).toContain('<path');
    expect(art).toContain(`data-wear="${id}"`);
    expect(art).not.toMatch(/data-part|NaN|undefined/);
    const box = boundsOf(art);
    expect(box?.every(Number.isFinite)).toBe(true);
    expect(Math.min(box?.[2] ?? 0, box?.[3] ?? 0)).toBeGreaterThan(6);
    // Only M, L and z, which is all `boundsOf` reads.
    for (const [, d = ''] of art.matchAll(/ d="([^"]*)"/g)) expect(d).toMatch(/^[MLz\d. -]+$/);
  });

  it('bounds the points of its paths, with room for the line, and nothing for no path', () => {
    expect(boundsOf('<path d="M-10 -20L30 5z"/><path d="M0 40L1 1"/>')).toEqual([-13, -23, 46, 66]);
    expect(boundsOf('')).toBeUndefined();
  });

  it.each(DYES)('shows $id as cloth in its colors', ({ id, light, mid, dark }) => {
    const svg = renderToStaticMarkup(<DyeCloth id={id} />);
    for (const color of [light, mid, dark]) expect(svg).toContain(`fill="${color}"`);
    expect(svg).not.toContain('style=');
  });
});
