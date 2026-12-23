import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import places from '../src/assets/places/places.json';

// The answer to a picture that falls behind its script (ADR 0071): art/draw.py writes each place's
// hash of the scripts, and it must still be theirs.
const art = join(import.meta.dirname, '../art');
const pictures = join(import.meta.dirname, '../src/assets/places');

/** The places with people in them, as `PEOPLE` in art/draw.py. */
const PEOPLE = ['beacon', 'stranger-table'];
const scripts = (folder: string, start = '') =>
  readdirSync(join(art, folder))
    .filter((f) => f.startsWith(start) && f.endsWith('.py'))
    .sort()
    .map((f) => folder + f);

/** As `scripts_hash` in art/draw.py. */
function scriptsHash(id: string) {
  const hash = createHash('sha256');
  const people = PEOPLE.includes(id)
    ? [...scripts('people/'), ...scripts('people/pieces/', '_'), 'people/pieces/shawl.py']
    : [];
  for (const name of [...scripts(''), ...people])
    hash
      .update(`${name}\0`)
      .update(readFileSync(join(art, name)))
      .update('\0');
  return hash.digest('hex');
}

describe("the places' pictures (#1036)", () => {
  it('lists some', () => {
    expect(Object.keys(places)).toContain('court');
  });

  it('has both cut-outs of the courtyard at both sizes', () => {
    expect(
      places.court.pictures.map((p) => Object.keys('cutouts' in p ? p.cutouts : {}).sort()),
    ).toEqual([
      ['milestone', 'open'],
      ['milestone', 'open'],
    ]);
  });

  // Read loosely, so that a missing place or cut-out fails on an assertion, not as a TypeError.
  const loose: Partial<
    Record<
      string,
      {
        pictures: {
          width: number;
          height: number;
          cutouts?: Record<string, { width: number; height: number }>;
        }[];
      }
    >
  > = places;
  const sizes = (id: string) => loose[id]?.pictures.map((p) => [p.width, p.height]);
  const SCREEN = [
    [1920, 1080],
    [780, 1688],
  ];

  it.each([
    ['market', SCREEN],
    ['radio', SCREEN],
    ['inn-table', SCREEN],
    ['desk', SCREEN],
    [
      'beacon',
      [
        [1200, 800],
        [640, 800],
      ],
    ],
    [
      'stranger-table',
      [
        [1200, 800],
        [640, 640],
      ],
    ],
  ])('%s has its wide and its phone picture', (id, expected) => {
    expect(sizes(id)).toEqual(expected);
  });

  it('has the beacon’s light in both sizes, each exactly as large as its picture', () => {
    const found = loose.beacon?.pictures ?? [];
    expect(found).toHaveLength(2);
    for (const { width, height, cutouts } of found)
      expect(cutouts?.light).toMatchObject({ width, height });
  });

  it.each(Object.entries(places))('%s has its files', (_, place) => {
    expect(place.pictures.length).toBeGreaterThan(0);
    const files = place.pictures.flatMap((p) => [
      p,
      ...Object.values('cutouts' in p ? p.cutouts : {}),
    ]);
    for (const { file } of files) expect(existsSync(join(pictures, file)), file).toBe(true);
  });

  it.each(Object.entries(places))('%s was drawn from the scripts as they are', (id, place) => {
    expect(place.hash, `redraw it: art/draw.py ${id} (art/README.md)`).toBe(scriptsHash(id));
  });
});
