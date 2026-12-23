import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import places from '../src/assets/places/places.json';
import { clearArea, onScreen, shapes, signBox } from '../src/core/hall/layout.ts';

// The Signal Tower's two rooms (#1003, #1004): what art/tower_rooms.py wrote holds up under the
// hall's frame.
interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
interface Picture {
  width: number;
  height: number;
  stations: Record<string, number[]>;
  boxes: Record<string, Box>;
  cutouts: Record<string, { file: string; at: string; width: number; height: number }>;
}

const SIZES = [
  [360, 640],
  [412, 839],
  [1280, 720],
] as const;
/** As many as the longest chapter has letters. */
const LAMPS = Array.from({ length: 9 }, (_, i) => `lamp${i + 1}`);
const STATIONS = {
  ground: ['lessons', 'instant', 'gate'],
  lamp: ['codebook', 'sending', 'radio'],
} as const;

const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** The picture a screen gets, and how many screen px one of its px takes. */
function shown(place: 'ground' | 'lamp', width: number, height: number) {
  const { wide, tall } = shapes(place);
  const picture = (height >= width ? tall : wide) as unknown as Picture;
  const scale = Math.max(width, (height * picture.width) / picture.height) / picture.width;
  return { picture, scale };
}

function lamps(width: number, height: number) {
  const { picture, scale } = shown('ground', width, height);
  const size = (picture.boxes.lamp?.width ?? NaN) * scale;
  return LAMPS.map((name) => {
    const { x, y } = onScreen('ground', name, width, height);
    return { x: x - size / 2, y: y - size / 2, width: size, height: size };
  });
}

/** A named box of the picture, on the screen. */
function thing(place: 'ground' | 'lamp', name: string, width: number, height: number): Box {
  const { picture, scale } = shown(place, width, height);
  const box = picture.boxes[name];
  if (!box) throw new Error(`no box for ${name}`);
  return {
    x: width / 2 + (box.x - picture.width / 2) * scale,
    y: height / 2 + (box.y - picture.height / 2) * scale,
    width: box.width * scale,
    height: box.height * scale,
  };
}

describe('the Tower’s rooms (#1003, #1004)', () => {
  it.each(SIZES)('keeps every lamp clear of the stations and their signs at %i × %i', (w, h) => {
    const taken = [
      ...STATIONS.ground.map((s) => signBox('ground', s, w, h)),
      thing('ground', 'lessons', w, h),
      thing('ground', 'instant', w, h),
    ];
    const all = lamps(w, h);
    for (const [i, lamp] of all.entries()) {
      for (const other of taken) expect(overlap(lamp, other), LAMPS[i]).toBe(false);
      // Round, so their centers say whether two touch.
      for (const next of all.slice(i + 1))
        expect(Math.hypot(lamp.x - next.x, lamp.y - next.y)).toBeGreaterThan(lamp.width);
    }
  });

  it('gives each lamp room for a 12 px letter on the smallest phone', () => {
    // 12px type with its line, and the lamp's ink around it.
    expect(lamps(360, 640)[0]?.width).toBeGreaterThanOrEqual(20);
  });

  const rooms = (['ground', 'lamp'] as const).flatMap((room) =>
    SIZES.map(([w, h]) => [room, w, h] as const),
  );

  it.each(rooms)('%s: signs apart and between the bars at %i × %i', (room, w, h) => {
    const signs = STATIONS[room].map((s) => signBox(room, s, w, h));
    for (const [i, a] of signs.entries())
      for (const b of signs.slice(i + 1)) expect(overlap(a, b), STATIONS[room][i]).toBe(false);
    const things =
      room === 'ground'
        ? [...lamps(w, h), thing('ground', 'gate', w, h)]
        : [thing('lamp', 'great-lamp', w, h)];
    const { top, bottom } = clearArea(w);
    for (const box of [...signs, ...things]) {
      expect(box.y).toBeGreaterThanOrEqual(top);
      expect(box.y + box.height).toBeLessThanOrEqual(h - bottom);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(w);
    }
  });

  it.each([
    ['ground', ['gate', 'lamp', 'lamp-dark']],
    ['lamp', ['light', 'spark']],
  ] as const)('%s has its cut-outs, each on a named point', (room, names) => {
    for (const picture of places[room].pictures as unknown as Picture[]) {
      expect(Object.keys(picture.cutouts).sort()).toEqual(names);
      for (const { file, at, width, height } of Object.values(picture.cutouts)) {
        expect(existsSync(join(import.meta.dirname, '../src/assets/places', file)), file).toBe(
          true,
        );
        expect(picture.stations[at], at).toBeDefined();
        // A cut-out that took in other things would be far wider than one thing.
        expect(width).toBeLessThan(picture.width / 3);
        expect(height).toBeLessThan(picture.height / 3);
      }
    }
  });
});
