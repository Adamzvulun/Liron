import { describe, expect, it } from 'vitest';
import {
  AVATAR_SPOT,
  FRIEND_SPOTS,
  NOUR_SPOT,
  placeAt,
  stageFit,
  WIDE_FRIEND_SPOTS,
  SHORT_FRIEND_SPOTS,
} from './layout.ts';

const visible = (w: number, h: number) => {
  const { scale, x, y } = stageFit(w, h);
  return { scale, x, y, right: x + 1920 * scale, bottom: y + 1080 * scale };
};

describe('stageFit', () => {
  it('fits a 16:9 window exactly', () => {
    const v = visible(1920, 1080);
    expect([v.scale, v.x + 0, v.y + 0, v.right, v.bottom]).toEqual([1, 0, 0, 1920, 1080]);
  });

  it('fills a wider window, cutting mostly sky off the top', () => {
    const v = visible(1866, 935); // Adam's browser window
    expect(v.x).toBeCloseTo(0, 6);
    expect(v.right).toBeCloseTo(1866, 6);
    expect(v.y).toBeLessThan(0);
    expect(v.bottom).toBeGreaterThan(935);
    expect(-v.y).toBeGreaterThan(2 * (v.bottom - 935)); // more off the top than the bottom
  });

  it('fills a squarer window by trimming the sides a little', () => {
    const v = visible(1600, 1000);
    expect(v.y).toBeCloseTo(0, 6);
    expect(v.bottom).toBeCloseTo(1000, 6);
    expect(v.x).toBeCloseTo(-(v.right - 1600), 6); // the same off each side
  });

  it('never cuts more than 18% of an edge; beyond that it leaves room around', () => {
    const v = visible(1280, 1024); // 5:4
    expect((v.right - v.x - 1280) / (v.right - v.x)).toBeCloseTo(0.18, 6);
    expect(v.y).toBeGreaterThan(0);
    const wide = visible(3440, 1440); // ultrawide
    expect((wide.bottom - wide.y - 1440) / (wide.bottom - wide.y)).toBeCloseTo(0.18, 6);
    expect(wide.x).toBeGreaterThan(0);
  });
});

describe('placeAt', () => {
  it('finds a place with or without a trailing slash (review, 2026-11-15)', () => {
    expect(placeAt('/market')).toBe('market');
    expect(placeAt('/market/')).toBe('market');
    expect(placeAt('/')).toBeUndefined();
    expect(placeAt('/nowhere')).toBeUndefined();
  });
});

describe('the walk to a door (task 4.6)', () => {
  it('goes part of the way toward the door at the path’s end, up or down, never far', async () => {
    const { stepToward, AVATAR_SPOT, SQUARE } = await import('./layout.ts');
    const { x, feetY } = AVATAR_SPOT;
    // A door below the compass is walked down to (the Notice Board's, on the picture).
    expect(
      stepToward([
        [x, feetY],
        [x - 50, feetY + 100],
      ]),
    ).toEqual({ dx: -20, dy: 40 });
    const board = stepToward(SQUARE.places.board.path);
    expect(board.dx).toBeLessThan(0);
    expect(board.dy).toBeGreaterThan(0);
    expect(Math.hypot(board.dx, board.dy)).toBeLessThanOrEqual(240);
    expect(
      stepToward([
        [x, feetY],
        [x - 50, feetY - 100],
      ]),
    ).toEqual({ dx: -20, dy: -40 });
    expect(stepToward([])).toEqual({ dx: 0, dy: 0 });
  });
});

describe('where friends stand on a computer', () => {
  type Box = { left: number; right: number; top: number; bottom: number };
  const box = (x: number, width: number, top: number, bottom: number): Box => ({
    left: x - width / 2,
    right: x + width / 2,
    top,
    bottom,
  });
  const meet = (a: Box, b: Box) =>
    a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  // In the picture’s units: a name of 12 letters under the boots, and the figure as painted.
  // Built inside each test, so that on code without the table a test fails on its own expect.
  const names = () => WIDE_FRIEND_SPOTS.map((s) => box(s.x, 122, s.feetY + 4, s.feetY + 35));
  const figures = () => WIDE_FRIEND_SPOTS.map((s) => box(s.x, 70, s.feetY - 135, s.feetY));

  it('has a spot for each friend', () => {
    expect(WIDE_FRIEND_SPOTS).toHaveLength(FRIEND_SPOTS.length);
  });

  it('keeps every name above the Next bar, which starts no higher than 850', () => {
    expect(Math.max(...names().map((n) => n.bottom))).toBeLessThanOrEqual(850);
  });

  it('keeps every name clear of the others, of you, of Nour and of whoever is painted later', () => {
    const you = box(AVATAR_SPOT.x, 70, AVATAR_SPOT.feetY - 155, AVATAR_SPOT.feetY);
    const nour = box(NOUR_SPOT.x, 70, NOUR_SPOT.feetY - 145, NOUR_SPOT.feetY);
    const hidden = names().flatMap((name, i, all) =>
      [...all.slice(i + 1), ...figures().slice(i + 1), you, nour]
        .filter((other) => meet(name, other))
        .map(() => i),
    );
    expect(hidden).toEqual([]);
  });

  it('seats four on a sideways phone: the back row, two each side of you', () => {
    expect(SHORT_FRIEND_SPOTS).toHaveLength(4);
    const spots = SHORT_FRIEND_SPOTS ?? [];
    expect(spots.filter((s) => s.x < AVATAR_SPOT.x)).toHaveLength(2);
    expect(spots.map((s) => s.feetY)).toEqual([770, 770, 770, 770]);
  });
});
