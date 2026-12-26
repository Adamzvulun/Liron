import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import places from '../src/assets/places/places.json';
import { clearArea, stageWidth } from '../src/core/hall/layout.ts';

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

// draw.py rewrites a place's whole entry: what is typed into a picture's entry by hand is lost at
// the next redraw, so it belongs in the code (layout.ts).
it.each(Object.entries(places))('%s holds only what draw.py writes', (_id, place) => {
  const written = ['file', 'width', 'height', 'stations', 'boxes', 'cutouts'];
  const byHand = place.pictures.flatMap((p) => Object.keys(p).filter((k) => !written.includes(k)));
  expect(byHand).toEqual([]);
});

/** The named points each cut-out is shown at (art/README.md). A new cut-out has to be added. */
const CUT_OUT_AT: Record<string, RegExp> = {
  milestone: /^milestone\d/,
  lamp: /^lamp\d/,
  'lamp-dark': /^lamp1$/,
  open: /^(doorway|gateway)$/,
  light: /^light$/,
  spark: /^spark$/,
};
/**
 * Cut-outs whose file reaches past what is shown, and how far each may. What goes past is clear padding;
 * for the dark lamp it is its bracket's tip and its shadow.
 */
const PAST: Record<string, number> = {
  'ground lamp-dark side': 0.472,
  'ground open up': 0.282,
  'court open up': 0.264,
  'lamp spark up': 0.255,
};

// The frame never cuts a picture past its farthest lamp (#1005): a room's lamps and cut-outs stay
// within what is left of it in the windows that cut the most, and are drawn as a picture (not FLOW).
describe('how far a hall’s lamps and cut-outs reach', () => {
  /** The share of a picture, from its middle, still shown: sideways, or up to under the top bar. */
  const shown = (way: 'side' | 'up', ratio: number) => {
    // Nearly square, where the sides are the limit; portrait, where the top bar is.
    const [width, height] = way === 'side' ? [1100, 1000] : [540, 760];
    const stage = stageWidth(ratio, width, height);
    if (way === 'side') return width / 2 / stage;
    return (height / 2 - clearArea(width).top) / (stage / ratio);
  };
  // The hall's frame fills the window, so its rooms are screen-sized, as art/draw.py draws a place
  // unless it names other sizes: those are scenes shown inside a page (ADR 0071).
  const halls = Object.entries(places).filter(
    ([id]) => JSON.stringify(sizes(id)) === JSON.stringify(SCREEN),
  );

  it('checks the four rooms of the halls', () => {
    expect(halls.map(([id]) => id)).toEqual(
      expect.arrayContaining(['ground', 'lamp', 'court', 'common']),
    );
  });

  it.each(halls)('%s keeps within what the frame shows', (id, place) => {
    const past: string[] = [];
    for (const picture of place.pictures) {
      // A wide picture loses only its sides, a tall one only its top and bottom.
      const way = picture.width > picture.height ? 'side' : 'up';
      const cutouts = 'cutouts' in picture ? picture.cutouts : {};
      const share = shown(way, picture.width / picture.height);
      for (const [name, { width, height }] of Object.entries(
        cutouts as Record<string, { width: number; height: number }>,
      )) {
        const points = Object.entries(picture.stations as Record<string, number[]>).filter(
          ([point]) => CUT_OUT_AT[name]?.test(point),
        );
        expect(points.length, `where does the cut-out ${name} go?`).toBeGreaterThan(0);
        for (const [point, [x = NaN, y = NaN]] of points) {
          const reach =
            way === 'side'
              ? (Math.abs(x - picture.width / 2) + width / 2) / picture.width
              : (picture.height / 2 - y + height / 2) / picture.height;
          if (!(reach <= Math.max(share, PAST[`${id} ${name} ${way}`] ?? 0)))
            past.push(`${name} at ${point}: ${way} ${reach.toFixed(3)}`);
        }
      }
    }
    expect(past).toEqual([]);
  });
});
