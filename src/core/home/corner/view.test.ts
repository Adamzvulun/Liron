import { describe, expect, it } from 'vitest';
import listing from '../../../assets/corner/roof.json';
import { middleOf, uprightHeight, VIEW_HEIGHT, viewBoxFor, type Box } from './view.ts';

const ROOM: Box = [220, 0, 1400, 1300];

describe('the view that follows (#1015)', () => {
  it('keeps the figure in the middle of a phone’s narrow view', () => {
    const [x, y, w, h] = viewBoxFor([900, 500], 393, 852, ROOM);
    expect([w, h]).toEqual([(1250 * 393) / 852, 1250]);
    expect(x + w / 2).toBeCloseTo(900);
    expect(y).toBe(0);
  });

  it('stops at the room’s edges', () => {
    const left = viewBoxFor([0, 0], 393, 852, ROOM);
    const right = viewBoxFor([5000, 5000], 393, 852, ROOM);
    expect(left[0]).toBe(ROOM[0]);
    expect(right[0] + right[2]).toBeCloseTo(ROOM[0] + ROOM[2]);
    expect(right[1] + right[3]).toBeCloseTo(ROOM[1] + ROOM[3]);
  });

  it('centers a room smaller than the view, and stands still in it', () => {
    const a = viewBoxFor([300, 500], 1280, 640, ROOM);
    expect(a[0] + a[2] / 2).toBe(ROOM[0] + ROOM[2] / 2);
    expect(viewBoxFor([1500, 500], 1280, 640, ROOM)).toEqual(a);
  });

  it('has a view before the screen is measured', () => {
    expect(viewBoxFor([900, 500], 0, 0, ROOM).every(Number.isFinite)).toBe(true);
  });

  it('keeps the figure between the buttons that lie over the room', () => {
    // A screen of 500 × 1000 px: 1.25 stage units to a px. Buttons take 100 px above, 300 below.
    const [, y] = viewBoxFor([900, 500], 500, 1000, [0, -500, 1800, 2000], {
      top: 100,
      bottom: 300,
    });
    expect((500 - y) / 1.25).toBeCloseTo((100 + 700) / 2);
  });

  it.each([
    [393, 852, 1250],
    [1280, 800, 1250],
    [800, 562, 1124],
    [320, 500, VIEW_HEIGHT],
    // A phone on its side keeps the nearer view, and so does a screen not measured yet.
    [852, 393, VIEW_HEIGHT],
    [0, 0, VIEW_HEIGHT],
  ])('steps back on %i × %i only while a square stays a finger high (#1294)', (w, h, shown) => {
    expect(viewBoxFor([900, 500], w, h, ROOM)[3]).toBe(shown);
  });
});

describe('a view that never shows past its picture (#1027)', () => {
  const ROOF = listing.box as unknown as Box;
  const inside = ([x, y, w, h]: Box) => {
    expect(x).toBeGreaterThanOrEqual(ROOF[0] - 1e-6);
    // Above, only as far as the buttons cover (120 px of a screen of `h` stage units).
    expect(y).toBeGreaterThanOrEqual(ROOF[1] - (120 * h) / 350 - 1e-6);
    expect(x + w).toBeLessThanOrEqual(ROOF[0] + ROOF[2] + 1e-6);
    expect(y + h).toBeLessThanOrEqual(ROOF[1] + ROOF[3] + 1e-6);
  };

  it.each([
    [915, 350],
    [2560, 900],
    [412, 839],
    [640, 360],
  ])('at %i × %i, at every edge, with buttons over it', (width, height) => {
    for (const focus of [
      [-999, -999],
      [9999, 9999],
    ] as const) {
      const view = viewBoxFor(focus, width, height, ROOF, { top: 120, bottom: 90, fill: true });
      inside(view);
      expect(view[2] / view[3]).toBeCloseTo(width / height);
    }
  });

  it('passes the top, and only the top, by what the buttons cover', () => {
    const covered = { top: 120, bottom: 90, fill: true };
    expect(viewBoxFor([0, -999], 500, 1000, ROOF, covered)[1]).toBe(ROOF[1] - 120 * 1.25);
    const [, y, , h] = viewBoxFor([0, 9999], 500, 1000, ROOF, covered);
    expect(y + h).toBe(ROOF[1] + ROOF[3]);
  });

  it('steps back less where tall buttons would cover the front of the floor (#1294)', () => {
    const covered = { top: 170, bottom: 300, fill: true, floorEnd: ROOF[1] + ROOF[3] - 450 };
    // 450 of the picture under the floor, on 300 px of a 667 px screen: 450 × 667 / 300.
    expect(viewBoxFor([0, 0], 375, 667, ROOF, covered)[3]).toBeCloseTo(1000.5);
    expect(viewBoxFor([0, 0], 375, 667, ROOF, { ...covered, bottom: 150 })[3]).toBe(1250);
    // Never nearer than the view of old; and the house's view passes the bottom instead.
    expect(viewBoxFor([0, 0], 375, 667, ROOF, { ...covered, bottom: 450 })[3]).toBe(VIEW_HEIGHT);
    expect(viewBoxFor([0, 0], 375, 667, ROOF, { ...covered, fill: false })[3]).toBe(1250);
  });

  it('keeps one scale whether or not the gold button shows (#1294)', () => {
    const covered = { top: 170, fill: true, floorEnd: ROOF[1] + ROOF[3] - 450 };
    const height = (bottom: number) =>
      viewBoxFor([0, 0], 375, 667, ROOF, { ...covered, bottom, kept: 300 })[3];
    expect(height(200)).toBeCloseTo(1000.5);
    expect(height(300)).toBeCloseTo(1000.5);
  });

  it('shows less of the height only where the screen is wider than the picture', () => {
    expect(viewBoxFor([0, 0], 1280, 800, ROOF, { fill: true })[3]).toBe(1250);
    expect(viewBoxFor([0, 0], 3000, 1000, ROOF, { fill: true })[3]).toBe(800);
    // The house's view keeps the whole height, however wide.
    expect(viewBoxFor([0, 0], 3000, 1000, ROOF)[3]).toBe(1250);
  });
});

describe('an upright phone’s one distance (#1473)', () => {
  const ROOM: Box = [54, 0, 1786, 1203];

  it.each([
    // 1,100 across 390.
    [390, 844, 1100],
    [430, 932, (1100 / 390) * 430],
    // A tablet never shows past the room’s width.
    [768, 1024, 1786],
  ])('on %i × %i shows %i stage px across', (width, height, across) => {
    const h = uprightHeight(ROOM, width, height, { top: 130, bottom: 140 });
    expect((h * width) / height).toBeCloseTo(across);
  });

  it('steps back where the room’s height wouldn’t fit between the buttons', () => {
    const h = uprightHeight(ROOM, 320, 568, { top: 130, bottom: 150 });
    // 288 px are left, and the room’s 1,203 take them.
    expect((1203 / h) * 568).toBeCloseTo(288);
    // Very large text: no farther than as if 30% were left, nor than the room’s width.
    expect(uprightHeight(ROOM, 320, 568, { top: 300, bottom: 260 })).toBeCloseTo(
      (568 * 1786) / 320,
    );
  });

  it('stands a lower room in the middle of what the buttons leave, and finds that middle', () => {
    const covered = { top: 100, bottom: 200 };
    const shows = uprightHeight(ROOM, 390, 844, covered);
    const view = viewBoxFor([900, 600], 390, 844, ROOM, { ...covered, shows });
    expect(view[2]).toBeCloseTo(1100);
    const [x, y] = middleOf(view, 844, covered);
    expect(x).toBeCloseTo(900);
    expect(y).toBeCloseTo(ROOM[1] + ROOM[3] / 2);
  });
});
