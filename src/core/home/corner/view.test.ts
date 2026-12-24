import { describe, expect, it } from 'vitest';
import { VIEW_HEIGHT, viewBoxFor, type Box } from './view.ts';

const ROOM: Box = [220, 0, 1400, 1010];

describe('the view that follows (#1015)', () => {
  it('keeps the figure in the middle of a phone’s narrow view', () => {
    const [x, y, w, h] = viewBoxFor([900, 500], 393, 852, ROOM);
    expect([w, h]).toEqual([(VIEW_HEIGHT * 393) / 852, VIEW_HEIGHT]);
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
    // A screen of 500 × 1000 px: a stage unit is a px. Buttons take 100 px above, 300 below.
    const [, y] = viewBoxFor([900, 500], 500, 1000, [0, -500, 1800, 2000], {
      top: 100,
      bottom: 300,
    });
    expect(500 - y).toBeCloseTo((100 + 700) / 2);
  });
});
