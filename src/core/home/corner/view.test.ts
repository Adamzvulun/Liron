import { describe, expect, it } from 'vitest';
import { advance, afterStep, VIEW_HEIGHT, viewBoxFor, type Box } from './view.ts';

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
});

describe('the figure’s way (#1015)', () => {
  const path = [
    [1, 0],
    [1, 1],
  ] as const;

  it('goes part of a step', () => {
    expect(advance([0, 0], path, 0.25)).toEqual({ at: [0.25, 0], path });
  });

  it('turns the corner with what is left of a step', () => {
    expect(advance([0, 0], path, 1.5)).toEqual({ at: [1, 0.5], path: [[1, 1]] });
  });

  it('finishes the step under way before a new way', () => {
    expect(afterStep(path, [[2, 0]])).toEqual([
      [1, 0],
      [2, 0],
    ]);
    expect(afterStep([], path)).toEqual(path);
  });

  it('stops at the end', () => {
    expect(advance([0, 0], path, 9)).toEqual({ at: [1, 1], path: [] });
    expect(advance([1, 1], [], 1)).toEqual({ at: [1, 1], path: [] });
  });
});
