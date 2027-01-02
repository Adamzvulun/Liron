import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import places from '../src/assets/places/places.json';
import questline from '../content/morse/questline.json';
import { shapes, signBox } from '../src/core/hall/layout.ts';
import { boxOnScreen, clashes, covered, outside, SLIVER, type Box } from './room-boxes.ts';

// The Signal Tower's two pictures (#1003, #1004) under the hall's frame: nothing covers anything.

const SCREENS = [
  [360, 640],
  [360, 780], // tall enough for two lines on a sign, on the narrowest phone
  [412, 839],
  [1280, 720],
] as const;
/** Where signs stand: an upright phone has tags on its things instead (hall-phone.spec.ts). */
const SIGNED = [[1280, 720]] as const;
/** As many as the longest chapter has letters. */
const LAMPS = Array.from(
  { length: Math.max(...questline.items.map((i) => i.data.letters?.length ?? 0)) },
  (_, i) => `lamp${i + 1}`,
);
const ROOMS = ['ground', 'lamp'] as const;
type RoomId = (typeof ROOMS)[number];
const STATIONS = {
  ground: ['lessons', 'pairs', 'instant', 'gate'], // `gate`: a trial's sign, only while one waits
  lamp: ['codebook', 'sending', 'radio'],
};
const THINGS = {
  ground: ['lessons', 'instant', 'gateway'],
  lamp: ['codebook', 'sending', 'radio', 'light', 'spark'],
};
/** Named points that are no thing: nothing to box. */
const POINTS = { ground: ['gate'], lamp: ['doorway'] };
/** Each cut-out and the point it's laid on; a lit lamp goes on any of nine, lamp5 for one. */
const CUTOUTS = {
  ground: { lamp: 'lamp5', 'lamp-dark': 'lamp1', open: 'gateway' },
  lamp: { light: 'light', open: 'doorway', spark: 'spark' },
};

interface Picture {
  width: number;
  height: number;
  stations: Record<string, number[]>;
  boxes?: Record<string, number[]>;
  cutouts?: Record<string, { file: string; width: number; height: number }>;
}
// Read loosely, so that a room or a box that is missing fails on an assertion, not as a TypeError.
const pictures = (place: RoomId): Picture[] => {
  const all: Partial<Record<string, { pictures: Picture[] }>> = places;
  const found = all[place]?.pictures ?? [];
  expect(found).toHaveLength(2);
  return found;
};

/** What each thing in the room covers on a screen: its box in the picture, moved as its point is. */
function things(place: RoomId, names: string[], width: number, height: number): Box[] {
  const found = pictures(place);
  const { wide, tall } = shapes(place);
  const picture = height >= width ? tall : wide;
  const entry = found.find((p) => p.width === picture.width);
  return names.map((name) => {
    const box = entry?.boxes?.[name] ?? [];
    const point = entry?.stations[name] ?? [];
    expect(box.length + point.length, `${name} has a box and a point`).toBe(6);
    return boxOnScreen(place, name, box, point, width, height);
  });
}

const signs = (place: RoomId, width: number, height: number): Box[] => {
  pictures(place);
  if (width < 600) return [];
  return STATIONS[place].map((name) => ({ name, ...signBox(place, name, width, height) }));
};

it.each(ROOMS)('%s: both pictures box each thing and name each point', (place) => {
  const boxed = [...THINGS[place], ...(place === 'ground' ? LAMPS : [])];
  for (const { boxes = {}, stations } of pictures(place)) {
    expect(Object.keys(boxes).sort()).toEqual([...boxed].sort());
    expect(Object.keys(stations).sort()).toEqual([...boxed, ...POINTS[place]].sort());
  }
});

it('the ground floor has a place for the sign of Pairs (#1913)', () => {
  for (const [width, height] of SCREENS)
    expect(() => signBox('ground', 'pairs', width, height)).not.toThrow();
});

describe.each([...SIGNED, [1920, 1080] as const])(
  'what the signs of the Signal Tower cover at %i × %i',
  (width, height) => {
    it.each(ROOMS)('%s: no more than a sliver of another station’s', (place) => {
      const hidden = things(place, THINGS[place], width, height).flatMap((thing) =>
        signs(place, width, height)
          // the trial's sign hangs on its own gate
          .filter((s) => s.name !== thing.name && !(s.name === 'gate' && thing.name === 'gateway'))
          .filter((s) => covered(thing, s) > SLIVER)
          .map((s) => `${s.name} on ${thing.name}: ${Math.round(covered(thing, s) * 100)}%`),
      );
      expect(hidden).toEqual([]);
    });
  },
);

describe.each(SIGNED)('the Signal Tower’s signs at %i × %i', (width, height) => {
  it.each(ROOMS)('%s: every sign is free and can be seen', (place) => {
    const boxes = signs(place, width, height);
    expect(boxes).toHaveLength(STATIONS[place].length);
    expect(clashes(boxes, boxes)).toEqual([]);
    expect(outside(boxes, width, height)).toEqual([]);
  });
});

describe.each(SCREENS)('the Signal Tower at %i × %i', (width, height) => {
  it('nothing in the lamp room is under the frame’s bars', () => {
    expect(outside(things('lamp', THINGS.lamp, width, height), width, height)).toEqual([]);
  });

  it('no lamp is under a sign, on a station or on another one', () => {
    const lamps = things('ground', LAMPS, width, height);
    expect(lamps).toHaveLength(9);
    const others = [
      ...signs('ground', width, height),
      ...things('ground', THINGS.ground, width, height),
    ];
    expect(clashes(lamps, others)).toEqual([]);
    // Round, so their centers say whether two touch.
    for (const [i, a] of lamps.entries())
      for (const b of lamps.slice(i + 1))
        expect(Math.hypot(a.x - b.x, a.y - b.y), `${a.name} on ${b.name}`).toBeGreaterThan(a.width);
    const gateway = things('ground', ['gateway'], width, height);
    expect(outside([...lamps, ...gateway], width, height)).toEqual([]);
  });
});

it('a 12 px letter fits a lamp on the smallest phone', () => {
  // The square inside the round lamp holds 12 px type in a 1.5 line.
  const [lamp] = things('ground', ['lamp2'], 360, 640);
  expect((lamp?.width ?? 0) / Math.SQRT2).toBeGreaterThanOrEqual(18);
});

/** A cut-out's rectangle, laid on its point: [left, top, right, bottom] in the picture. */
function laid({ cutouts = {}, stations }: Picture, cut: string, on: string) {
  const { width = NaN, height = NaN } = cutouts[cut] ?? {};
  const [x = NaN, y = NaN] = stations[on] ?? [];
  return [x - width / 2, y - height / 2, x + width / 2, y + height / 2] as const;
}

it.each(ROOMS)('%s: has its cut-outs, each no larger than one thing', (place) => {
  for (const picture of pictures(place)) {
    const { cutouts = {} } = picture;
    expect(Object.keys(cutouts).sort()).toEqual(Object.keys(CUTOUTS[place]).sort());
    for (const { file, width, height } of Object.values(cutouts)) {
      expect(existsSync(join(import.meta.dirname, '../src/assets/places', file)), file).toBe(true);
      // A cut-out that took in other things would be far wider than one thing.
      expect(width).toBeLessThan(picture.width / 3);
      expect(height).toBeLessThan(picture.height / 3);
    }
  }
});

it('lays each of the lamp room’s cut-outs over its own thing, and no other’s', () => {
  // The spark hangs right over its own door, whose stone arch takes the end of its glow.
  // Each one's own thing first.
  const OWN: Record<string, string[]> = {
    light: ['light'],
    open: ['radio'],
    spark: ['spark', 'radio'],
  };
  for (const picture of pictures('lamp')) {
    const { boxes = {} } = picture;
    for (const [cut, on] of Object.entries(CUTOUTS.lamp)) {
      const [left, top, right, bottom] = laid(picture, cut, on);
      const reached = Object.entries(boxes)
        // not `<`: a size that is missing counts as reached
        .filter(([, [l = NaN, t = NaN, r = NaN, b = NaN]]) =>
          [l >= right, r <= left, t >= bottom, b <= top].every((apart) => !apart),
        )
        .map(([name]) => name);
      expect(reached.sort(), `${cut}, ${picture.width} wide`).toEqual([...(OWN[cut] ?? [])].sort());
      const [l = NaN, t = NaN, r = NaN, b = NaN] = boxes[OWN[cut]?.[0] ?? ''] ?? [];
      expect(bottom, `${cut} reaches the foot of its thing`).toBeGreaterThanOrEqual(b);
      // The door's stone arch stays as it is, so `open` is narrower and lower than its box.
      if (cut !== 'open') expect([left <= l, top <= t, right >= r]).toEqual([true, true, true]);
      // Narrower still, and the shut door would show beside the open one.
      else expect((right - left) / (r - l), 'the share of the door').toBeGreaterThanOrEqual(0.9);
    }
  }
});

it('a lit lamp laid on one point reaches no other lamp', () => {
  for (const { cutouts = {}, boxes = {}, stations } of pictures('ground')) {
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

it('lays the open gate and the ninth lamp clear of the other lamps', () => {
  for (const { cutouts = {}, boxes = {}, stations } of pictures('ground')) {
    /** The lamps whose round the cut-out's rectangle, laid on its point, reaches into. */
    const reached = (cut: string, on: string) => {
      const { width = NaN, height = NaN } = cutouts[cut] ?? {};
      const [x = NaN, y = NaN] = stations[on] ?? [];
      return LAMPS.filter((name) => {
        const [lx = NaN, ly = NaN] = stations[name] ?? [];
        const [left = NaN, , right = NaN] = boxes[name] ?? [];
        const away = Math.hypot(
          Math.max(Math.abs(lx - x) - width / 2, 0),
          Math.max(Math.abs(ly - y) - height / 2, 0),
        );
        // not `<`: a size that is missing counts as reached
        return name !== on && !(away >= (right - left) / 2);
      });
    };
    expect(reached('open', 'gateway')).toEqual([]);
    // The ninth lamp's rectangle may take in part of lamp2, the next one up. That its pixels there
    // are clear is asserted only while drawing (gate_and_lamps in art/lit.py).
    expect(reached('lamp-dark', 'lamp1').filter((name) => name !== 'lamp2')).toEqual([]);
  }
});
