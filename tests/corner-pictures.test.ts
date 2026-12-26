import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import home from '../content/core/home.json';

// The corner view's pictures (#1015): every wallpaper and floor of the house has one, and none
// has fallen behind its script (as tests/places-pictures.test.ts holds the places').
const art = join(import.meta.dirname, '../art');
const pictures = join(import.meta.dirname, '../src/assets/corner');

type Listing = {
  walls?: Record<string, string>;
  floors?: Record<string, string>;
  glow?: string;
  hash?: string;
};
/** Read inside a test, so a missing list fails it rather than the whole file. */
function listing(): Listing {
  const file = join(pictures, 'corner.json');
  expect(existsSync(file), file).toBe(true);
  return JSON.parse(readFileSync(file, 'utf8')) as Listing;
}

// The roof's own lime wash and slabs are not walls of this room (ADR 0069: the roof follows).
const styles = (part: 'wallpaper' | 'floor') =>
  home.items.flatMap((i) => {
    const data = i.data as { part?: string; style?: string; wallpapers?: []; floors?: [] };
    if (i.type === 'home-room') return data[`${part}s`] ?? [];
    return i.type === 'home-style' && data.part === part ? [data.style ?? ''] : [];
  });

describe("the corner view's pictures (#1015)", () => {
  it.each([
    ['walls', 'wallpaper'],
    ['floors', 'floor'],
  ] as const)('%s: every style of the house has its picture', (list, part) => {
    const listed = listing()[list];
    expect(listed).toBeDefined();
    const wanted = styles(part);
    expect(wanted.length).toBeGreaterThanOrEqual(4);
    for (const style of wanted)
      expect(existsSync(join(pictures, listed?.[style] ?? 'none')), style).toBe(true);
  });

  it('has the lamp’s light', () => {
    const { glow } = listing();
    expect(glow).toBeDefined();
    expect(existsSync(join(pictures, glow ?? 'none'))).toBe(true);
  });

  it('was drawn from the scripts as they are', () => {
    const drawn = listing().hash;
    expect(drawn).toBeDefined();
    const hash = createHash('sha256');
    for (const name of ['ink.py', 'toon.py', 'corner/draw.py'])
      hash
        .update(`${name}\0`)
        .update(readFileSync(join(art, name)))
        .update('\0');
    expect(drawn, 'redraw it: art/corner/draw.py (art/README.md)').toBe(hash.digest('hex'));
  });
});
