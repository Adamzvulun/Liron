import { describe, expect, it } from 'vitest';
import places from '../src/assets/places/places.json';
import questline from '../content/arabic/questline.json';
import { shapes, signBox } from '../src/core/hall/layout.ts';
import type { PlaceId } from '../src/core/places/pictures.ts';
import { boxOnScreen, clashes, covered, outside, SLIVER, type Box } from './room-boxes.ts';

// The Caravanserai's two pictures (#1006, #1007) under the hall's frame: nothing covers anything.

const SCREENS = [
  [360, 640],
  [360, 780], // tall enough for two lines on a sign, on the narrowest phone
  [412, 839],
  [1280, 720],
] as const;
/** Where signs stand: an upright phone has tags on its things instead (hall-phone.spec.ts). */
const SIGNED = [[1280, 720]] as const;
const LESSONS = questline.items[0]?.data.lessons ?? 0;
const MILESTONES = Array.from({ length: LESSONS }, (_, i) => `milestone${i + 1}`);
// `gate` and `trial` are where a trial's or the finale's sign hangs, only while one waits.
const ROOMS = {
  court: ['slate', 'fountain', 'scribe', 'well', 'gate'],
  common: ['innkeeper', 'singer', 'coffee', 'storyteller', 'trial', 'dice'],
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

it('has a place for the dice’s sign in the common room (#1964)', () => {
  expect(() => signBox('common', 'dice', 1280, 720)).not.toThrow();
});

const signs = (place: keyof typeof ROOMS, width: number, height: number): Box[] =>
  width < 600 ? [] : ROOMS[place].map((name) => ({ name, ...signBox(place, name, width, height) }));

type RoomId = keyof typeof ROOMS;

/** What each thing in a room covers on a screen: its box in the picture, moved as its point is. */
function things(place: RoomId, width: number, height: number): Box[] {
  const { wide, tall } = shapes(place);
  const picture = height >= width ? tall : wide;
  const entry = places[place].pictures.find((p) => p.width === picture.width);
  if (!entry) throw new Error('no picture');
  const stations: Record<string, number[]> = entry.stations;
  return Object.entries<number[]>(entry.boxes).map(([name, box]) =>
    boxOnScreen(place, name, box, stations[name] ?? [], width, height),
  );
}

describe.each([...SIGNED, [1920, 1080] as const])(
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

describe.each(SIGNED)('the Caravanserai’s signs at %i × %i', (width, height) => {
  it.each(['court', 'common'] as const)('%s: every sign is free and can be seen', (place) => {
    const boxes = signs(place, width, height);
    expect(boxes).toHaveLength(ROOMS[place].length);
    expect(clashes(boxes, boxes)).toEqual([]);
    expect(outside(boxes, width, height)).toEqual([]);
  });
});

describe.each(SCREENS)('the Caravanserai at %i × %i', (width, height) => {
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
