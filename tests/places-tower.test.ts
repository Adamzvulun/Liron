import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import places from '../src/assets/places/places.json';
import questline from '../content/morse/questline.json';
import { clearArea, onScreen, shapes, signBox } from '../src/core/hall/layout.ts';

// The Signal Tower's ground floor (#1003) under the hall's frame: nothing covers anything.
// The helpers are inn-rooms.test.ts's, copied: a shared file would make that test's change a
// refactor that CI's red-on-the-old-code gate can't pass once it is on dev.

const SCREENS = [
  [360, 640],
  [360, 780], // tall enough for two lines on a sign, on the narrowest phone
  [412, 839],
  [1280, 720],
] as const;
/** As many as the longest chapter has letters. */
const LAMPS = Array.from(
  { length: Math.max(...questline.items.map((i) => i.data.letters?.length ?? 0)) },
  (_, i) => `lamp${i + 1}`,
);
const STATIONS = ['lessons', 'instant', 'gate']; // `gate`: a trial's sign, only while one waits
const THINGS = ['lessons', 'instant', 'gateway'];

interface Picture {
  width: number;
  height: number;
  stations: Record<string, number[]>;
  boxes?: Record<string, number[]>;
  cutouts?: Record<string, { file: string; width: number; height: number }>;
}
// Read loosely, so that a room or a box that is missing fails on an assertion, not as a TypeError.
const pictures = (): Picture[] => {
  const all: Partial<Record<string, { pictures: Picture[] }>> = places;
  const found = all.ground?.pictures ?? [];
  expect(found).toHaveLength(2);
  return found;
};

interface Box {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const clashes = (some: Box[], others: Box[]) =>
  some.flatMap((a) =>
    others.filter((b) => b !== a && overlaps(a, b)).map((b) => `${a.name} on ${b.name}`),
  );
const outside = (boxes: Box[], width: number, height: number) => {
  const { top, bottom } = clearArea(width);
  return boxes
    .filter(
      (b) => b.x < 0 || b.x + b.width > width || b.y < top || b.y + b.height > height - bottom,
    )
    .map((b) => b.name);
};

/** What each thing in the room covers on a screen: its box in the picture, moved as its point is. */
function things(names: string[], width: number, height: number): Box[] {
  const found = pictures();
  const { wide, tall } = shapes('ground');
  const picture = height >= width ? tall : wide;
  const scale = Math.max(width, height * (picture.width / picture.height)) / picture.width;
  const entry = found.find((p) => p.width === picture.width);
  return names.map((name) => {
    const [left = NaN, top = NaN, right = NaN, bottom = NaN] = entry?.boxes?.[name] ?? [];
    const [x = NaN, y = NaN] = entry?.stations[name] ?? [];
    expect(left + top + right + bottom + x + y, `${name} has a box and a point`).not.toBeNaN();
    const at = onScreen('ground', name, width, height);
    return {
      name,
      x: at.x + (left - x) * scale,
      y: at.y + (top - y) * scale,
      width: (right - left) * scale,
      height: (bottom - top) * scale,
    };
  });
}

const signs = (width: number, height: number): Box[] => {
  pictures();
  return STATIONS.map((name) => ({ name, ...signBox('ground', name, width, height) }));
};

/** The share of a thing that lies under a sign. */
function covered(thing: Box, sign: Box) {
  const across = Math.min(thing.x + thing.width, sign.x + sign.width) - Math.max(thing.x, sign.x);
  const down = Math.min(thing.y + thing.height, sign.y + sign.height) - Math.max(thing.y, sign.y);
  return (Math.max(0, across) * Math.max(0, down)) / (thing.width * thing.height);
}

it('both pictures box each thing and name each point', () => {
  for (const { boxes = {}, stations } of pictures()) {
    expect(Object.keys(boxes).sort()).toEqual([...THINGS, ...LAMPS].sort());
    expect(Object.keys(stations).sort()).toEqual([...THINGS, ...LAMPS, 'gate'].sort());
  }
});

describe.each([...SCREENS, [1920, 1080] as const])(
  'what the signs of the ground floor cover at %i × %i',
  (width, height) => {
    it('no more than a sliver of another station’s', () => {
      const hidden = things(THINGS, width, height).flatMap((thing) =>
        signs(width, height)
          // the trial's sign hangs on its own gate
          .filter((s) => s.name !== thing.name && !(s.name === 'gate' && thing.name === 'gateway'))
          .filter((s) => covered(thing, s) > 0.05)
          .map((s) => `${s.name} on ${thing.name}: ${Math.round(covered(thing, s) * 100)}%`),
      );
      expect(hidden).toEqual([]);
    });
  },
);

describe.each(SCREENS)('the ground floor at %i × %i', (width, height) => {
  it('every sign is free and can be seen', () => {
    const boxes = signs(width, height);
    expect(clashes(boxes, boxes)).toEqual([]);
    expect(outside(boxes, width, height)).toEqual([]);
  });

  it('no lamp is under a sign, on a station or on another one', () => {
    const lamps = things(LAMPS, width, height);
    expect(lamps).toHaveLength(9);
    expect(clashes(lamps, [...signs(width, height), ...things(THINGS, width, height)])).toEqual([]);
    // Round, so their centers say whether two touch.
    for (const [i, a] of lamps.entries())
      for (const b of lamps.slice(i + 1))
        expect(Math.hypot(a.x - b.x, a.y - b.y), `${a.name} on ${b.name}`).toBeGreaterThan(a.width);
    expect(outside([...lamps, ...things(['gateway'], width, height)], width, height)).toEqual([]);
  });
});

it('a 12 px letter fits a lamp on the smallest phone', () => {
  // The square inside the round lamp holds 12 px type in a 1.5 line.
  const [lamp] = things(['lamp2'], 360, 640);
  expect((lamp?.width ?? 0) / Math.SQRT2).toBeGreaterThanOrEqual(18);
});

it('has its three cut-outs, and a lit lamp laid on one point reaches no other lamp', () => {
  for (const picture of pictures()) {
    const { cutouts = {}, boxes = {}, stations } = picture;
    expect(Object.keys(cutouts).sort()).toEqual(['lamp', 'lamp-dark', 'open']);
    for (const { file, width, height } of Object.values(cutouts)) {
      expect(existsSync(join(import.meta.dirname, '../src/assets/places', file)), file).toBe(true);
      // A cut-out that took in other things would be far wider than one thing.
      expect(width).toBeLessThan(picture.width / 3);
      expect(height).toBeLessThan(picture.height / 3);
    }
    const reach = (cutouts.lamp?.width ?? NaN) / 2;
    for (const name of LAMPS)
      for (const other of LAMPS.filter((o) => o !== name)) {
        const [x = NaN, y = NaN] = stations[name] ?? [];
        const [ox = NaN, oy = NaN] = stations[other] ?? [];
        const [left = NaN, , right = NaN] = boxes[other] ?? [];
        // 4: the cut-out's clear margin
        expect(Math.hypot(x - ox, y - oy), `${name} on ${other}`).toBeGreaterThan(
          reach + (right - left) / 2 - 4,
        );
      }
  }
});
