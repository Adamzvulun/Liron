import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import places from '../src/assets/places/places.json';
import {
  AVATAR_SPOT,
  FRIEND_SPOTS,
  NOUR_SPOT,
  PLAQUES,
  TALL_BOX,
} from '../src/core/city/layout.ts';

// What art/draw.py writes for the app to lay over the square's picture (#1040).
const { stage } = places.square;
const file = (name: string) => join(import.meta.dirname, '../src/assets/places', name);
const ids = [...Object.keys(PLAQUES), 'arena'] as (keyof typeof stage.places)[];
type Point = number[];

/** Is the point within the ring (even-odd rule)? */
function inside([x = 0, y = 0]: Point, ring: Point[]) {
  let is = false;
  ring.forEach(([ax = 0, ay = 0], i) => {
    const [bx = 0, by = 0] = ring[(i + 1) % ring.length] ?? [];
    if (ay > y !== by > y && x < ax + ((bx - ax) * (y - ay)) / (by - ay)) is = !is;
  });
  return is;
}

/** How far the point is from the ring's edge. */
function away([x = 0, y = 0]: Point, ring: Point[]) {
  return Math.min(
    ...ring.map(([ax = 0, ay = 0], i) => {
      const [bx = 0, by = 0] = ring[(i + 1) % ring.length] ?? [];
      const dx = bx - ax;
      const dy = by - ay;
      const t = Math.max(
        0,
        Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)),
      );
      return Math.hypot(x - ax - t * dx, y - ay - t * dy);
    }),
  );
}

const onStage = ([x = -1, y = -1]: Point) => x >= 0 && x <= 1920 && y >= 0 && y <= 1080;

/** An outline ends with the stage above and below, and with the wide picture at its sides (#1700). */
const seen = ([x = -1e9, y = -1]: Point) => {
  const [left = 0, , width = 0] = places.square.box;
  return x >= left && x <= left + width && y >= 0 && y <= 1080;
};

describe("the square's stage (#1040)", () => {
  it('lists every place of layout.ts, and the Arena', () => {
    const { stage: found } = places.square as { stage?: { places: object } };
    expect(Object.keys(found?.places ?? {}).sort()).toEqual([...ids].sort());
  });

  it('names where smoke rises: the House’s chimney first', () => {
    const { smoke = [] } = stage as { smoke?: Point[] };
    expect(smoke.length).toBeGreaterThan(0);
    const [first = []] = smoke;
    expect(away(first, stage.places.house.outline)).toBeLessThan(12);
    expect(smoke.every(onStage)).toBe(true);
  });

  // The signs are not in the picture: the app lays them over it (#1011, city/layout.ts).
  it.each(ids)('%s has an outline, a path to its door and no painted sign', (id) => {
    const { outline, path } = stage.places[id];
    expect(stage.places[id]).not.toHaveProperty('sign');
    expect(outline.length).toBeGreaterThan(2);
    expect(outline.every(seen)).toBe(true);
    expect(path[0]).toEqual(stage.you);
    const door = path.at(-1) ?? [];
    expect(inside(door, outline) || away(door, outline) < 60).toBe(true);
  });

  it('outlines the Arena’s drawing beside the stage too (#1700)', () => {
    const left = Math.min(...stage.places.arena.outline.map(([x = 0]) => x));
    expect(left).toBeLessThan(-40);
  });

  it('has a standing place for you and Nour, neither in a building or on a plot', () => {
    expect(stage.plots).toHaveLength(2);
    const rings = [...ids.map((id) => stage.places[id].outline), ...stage.plots];
    for (const spot of [stage.you, stage.nour]) {
      expect(onStage(spot), `${spot}`).toBe(true);
      expect(
        rings.some((ring) => inside(spot, ring)),
        `${spot}`,
      ).toBe(false);
    }
  });

  it('is where the app stands you and Nour; upright friends stand in no building or plot', () => {
    const spot = ({ x, feetY }: { x: number; feetY: number }) => [x, feetY];
    expect(spot(AVATAR_SPOT)).toEqual(stage.you);
    expect(spot(NOUR_SPOT)).toEqual(stage.nour);
    const rings = [...ids.map((id) => stage.places[id].outline), ...stage.plots];
    for (const friend of FRIEND_SPOTS.map(spot))
      expect(
        rings.some((ring) => inside(friend, ring)),
        `${friend}`,
      ).toBe(false);
  });

  it('has a tall picture that reaches past the stage above and below (#1472)', () => {
    expect(TALL_BOX).toHaveLength(4);
    const [x = 1, y = 0, width = 0, height = 0] = TALL_BOX;
    expect(x <= 0 && y < 0 && x + width >= 1920 && y + height > 1080).toBe(true);
  });

  it('has every picture in the shape of the box it covers, within a pixel (#1472)', () => {
    const { box, pictures, short, tall, tallSmall } = places.square;
    const shapes = [
      ...[...pictures, short].map((picture) => ({ picture, covers: box })),
      ...[tall, tallSmall].map((picture) => ({ picture, covers: tall.box })),
    ];
    for (const { picture, covers } of shapes) {
      const [, , width = 0, height = 0] = covers;
      const exact = (picture.width * height) / width;
      expect(Math.abs(picture.height - exact), picture.file).toBeLessThan(1);
    }
  });

  it('gives a phone a picture that takes at most 8.2 MB once opened (#1472)', () => {
    for (const { file: name, width, height } of [places.square.short, places.square.tallSmall])
      expect(width * height * 4, name).toBeLessThanOrEqual(8.2e6);
  });

  it('strings the bunting across the stage', () => {
    expect(stage.bunting).toHaveLength(3);
    for (const { from, to } of stage.bunting) expect([from, to].every(onStage)).toBe(true);
  });

  it('cuts out the lit windows of every place that has lights', () => {
    const lights = Object.entries(stage.places).filter(([, place]) => 'lit' in place);
    expect(lights.map(([id]) => id).sort()).toEqual(['caravanserai', 'house', 'market', 'tower']);
    for (const place of Object.values(stage.places)) {
      if (!('lit' in place)) continue;
      const { file: name, x, y, width, height } = place.lit;
      expect(existsSync(file(name)), name).toBe(true);
      expect(onStage([x, y]) && onStage([x + width, y + height]), name).toBe(true);
    }
  });

  it('keeps every file of the square at most 300 kB', () => {
    const lit = Object.values(stage.places).flatMap((p) => ('lit' in p ? [p.lit.file] : []));
    const { pictures, short, tall, tallSmall } = places.square;
    const drawn = [...pictures, short, tall, tallSmall].map((p) => p.file);
    for (const name of [...drawn, ...lit])
      expect(statSync(file(name)).size, name).toBeLessThanOrEqual(300 * 1024);
  });
});
