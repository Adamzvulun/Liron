import { describe, expect, it } from 'vitest';
import places from '../src/assets/places/places.json';
import questline from '../content/arabic/questline.json';
import { clearArea, onScreen, shapes, signBox } from '../src/core/hall/layout.ts';
import type { PlaceId } from '../src/core/places/pictures.ts';

// The Caravanserai's two pictures (#1006, #1007) under the hall's frame: nothing covers anything.

const SCREENS = [
  [360, 640],
  [360, 780], // tall enough for two lines on a sign, on the narrowest phone
  [412, 839],
  [1280, 720],
] as const;
const LESSONS = questline.items[0]?.data.lessons ?? 0;
const MILESTONES = Array.from({ length: LESSONS }, (_, i) => `milestone${i + 1}`);
// `gate` and `trial` are where a trial's or the finale's sign hangs, only while one waits.
const ROOMS = {
  court: ['slate', 'fountain', 'scribe', 'well', 'gate'],
  common: ['innkeeper', 'singer', 'coffee', 'storyteller', 'trial'],
} satisfies Partial<Record<PlaceId, string[]>>;

const THINGS = {
  court: ['slate', 'fountain', 'scribe', 'well', ...MILESTONES],
  common: ['innkeeper', 'singer', 'coffee', 'storyteller'],
};
/** Named points that are no thing: nothing to box. */
const POINTS = { court: ['gate', 'doorway'], common: ['trial'] };

it.each(['court', 'common'] as const)(
  '%s: both pictures box each thing, name each point',
  (place) => {
    // Read loosely, so that a room or a box that is missing fails here and not as a TypeError.
    const rooms: Partial<Record<string, { pictures: { boxes?: object; stations: object }[] }>> =
      places;
    const pictures = rooms[place]?.pictures ?? [];
    expect(pictures).toHaveLength(2);
    for (const { boxes = {}, stations } of pictures) {
      expect(Object.keys(boxes).sort()).toEqual([...THINGS[place]].sort());
      expect(Object.keys(stations).sort()).toEqual([...THINGS[place], ...POINTS[place]].sort());
    }
  },
);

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

const signs = (place: keyof typeof ROOMS, width: number, height: number): Box[] =>
  ROOMS[place].map((name) => ({ name, ...signBox(place, name, width, height) }));

type RoomId = keyof typeof ROOMS;

/** What each thing in a room covers on a screen: its box in the picture, moved as its point is. */
function things(place: RoomId, width: number, height: number): Box[] {
  const { wide, tall } = shapes(place);
  const picture = height >= width ? tall : wide;
  const scale = Math.max(width, height * (picture.width / picture.height)) / picture.width;
  const entry = places[place].pictures.find((p) => p.width === picture.width);
  if (!entry) throw new Error('no picture');
  const stations: Record<string, number[]> = entry.stations;
  return Object.entries<number[]>(entry.boxes).map(([name, box]) => {
    const [left = NaN, top = NaN, right = NaN, bottom = NaN] = box;
    const [x = NaN, y = NaN] = stations[name] ?? [];
    const at = onScreen(place, name, width, height);
    return {
      name,
      x: at.x + (left - x) * scale,
      y: at.y + (top - y) * scale,
      width: (right - left) * scale,
      height: (bottom - top) * scale,
    };
  });
}

/** The share of a thing that lies under a sign. */
function covered(thing: Box, sign: Box) {
  const across = Math.min(thing.x + thing.width, sign.x + sign.width) - Math.max(thing.x, sign.x);
  const down = Math.min(thing.y + thing.height, sign.y + sign.height) - Math.max(thing.y, sign.y);
  return (Math.max(0, across) * Math.max(0, down)) / (thing.width * thing.height);
}

/** As much of another station's thing as a sign may hide. */
const SLIVER = 0.05;

describe.each([...SCREENS, [1920, 1080] as const])(
  'what the signs of the Caravanserai cover at %i × %i',
  (width, height) => {
    it.each(['court', 'common'] as const)('%s: no more than a sliver of another’s', (place) => {
      const objects = things(place, width, height).filter((t) => !t.name.startsWith('milestone'));
      expect(objects).toHaveLength(4);
      const hidden = signs(place, width, height).flatMap((sign) =>
        objects
          .filter((t) => t.name !== sign.name && covered(t, sign) > SLIVER)
          .map((t) => `${sign.name} on ${t.name}: ${Math.round(covered(t, sign) * 100)}%`),
      );
      expect(hidden).toEqual([]);
    });
  },
);

describe.each(SCREENS)('the Caravanserai at %i × %i', (width, height) => {
  it.each(['court', 'common'] as const)('%s: every sign is free and can be seen', (place) => {
    const boxes = signs(place, width, height);
    expect(clashes(boxes, boxes)).toEqual([]);
    expect(outside(boxes, width, height)).toEqual([]);
  });

  it('no milestone is under a sign, on a station or on another one', () => {
    const all = things('court', width, height);
    const milestones = MILESTONES.map((name) => all.find((t) => t.name === name) as Box);
    const stations = all.filter((t) => !t.name.startsWith('milestone'));
    expect(milestones).toHaveLength(8);
    expect(stations).toHaveLength(4);
    for (const b of all) expect(b.width, b.name).toBeGreaterThan(0);
    expect(clashes(milestones, [...signs('court', width, height), ...stations])).toEqual([]);
    expect(clashes(milestones, milestones)).toEqual([]);
    expect(outside(milestones, width, height)).toEqual([]);
  });
});
