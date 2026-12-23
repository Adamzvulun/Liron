import { describe, expect, it } from 'vitest';
import { findPath, type Cell } from '../path.ts';
import { floorPoint } from './grid.ts';
import {
  advance,
  ahead,
  arrive,
  FIGURE,
  HOP,
  LEGS,
  pose,
  standing,
  timeLeft,
  walkTo,
  type Walk,
} from './walk.ts';

const open = (x: number, y: number) => x >= 0 && y >= 0 && x < 14 && y < 10;
const go = (walk: Walk, to: Cell) => walkTo(walk, findPath(open, ahead(walk), to) ?? []);
const from = (start: Cell, to: Cell) => go(standing(start), to);

/** Every state on the way, `ms` a frame. */
function frames(walk: Walk, ms = 4) {
  const out = [walk];
  for (let i = 0; pose(walk).moving && i < 5000; i++) out.push((walk = advance(walk, ms)));
  return out;
}
const last = (walk: Walk) => frames(walk).at(-1) as Walk;

/** Where a sole lands on the stage, from the transform the page would get. */
function sole(walk: Walk, leg: 'legL' | 'legR') {
  const p = pose(walk);
  const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = (p.limbs[leg].match(/-?[\d.]+/g) ?? []).map(
    Number,
  );
  const [sx, sy] = LEGS[p.side][leg].sole;
  const x = (a * sx + c * sy + e) * (p.flip ? -1 : 1);
  const y = b * sx + d * sy + f;
  const [ox, oy] = floorPoint(...p.at);
  return [ox + x * FIGURE * 0.7, oy + p.bob + y * FIGURE * 0.7] as const;
}
const gap = (p: readonly [number, number], q: readonly [number, number]) =>
  Math.hypot(p[0] - q[0], p[1] - q[1]);
/** The boot on the screen's left, then the right: what a player sees, whichever leg draws it. */
function boots(walk: Walk) {
  const { side, flip } = pose(walk);
  const of = (leg: 'legL' | 'legR') => LEGS[side][leg].sole[0] * (flip ? -1 : 1);
  return (['legL', 'legR'] as ('legL' | 'legR')[])
    .sort((a, b) => of(a) - of(b))
    .map((leg) => sole(walk, leg));
}
/** How far each boot got from one walk to the next. */
const moved = (a: Walk, b: Walk) => {
  const after = boots(b);
  return boots(a).map((p, i) => gap(p, after[i] as readonly [number, number]));
};
const facing = (walk: Walk) => `${pose(walk).side} ${pose(walk).flip}`;
/** A new way asked for at one instant moves no boot; turning to face it, only as the art differs. */
const expectBootsKept = (walk: Walk, turned: Walk) =>
  expect(Math.max(...moved(walk, turned))).toBeLessThan(facing(walk) === facing(turned) ? 2 : 10);
const square = ([x, y]: readonly [number, number]) => `${Math.round(x)},${Math.round(y)}`;

describe('the walk', () => {
  it.each<[string, Cell]>([
    ['front', [9, 2]],
    ['front, mirrored', [2, 9]],
  ])('keeps a planted foot put while the body moves (%s)', (_, to) => {
    const all = frames(from([2, 2], to));
    let planted = 0;
    let lifted = 0;
    for (let i = 1; i < all.length; i++) {
      const [a, b] = [all[i - 1] as Walk, all[i] as Walk];
      const drift = (['legL', 'legR'] as const).map((l) => gap(sole(a, l), sole(b, l)));
      expect(Math.min(...drift)).toBeLessThan(0.5);
      if ((drift[0] as number) < 0.01) planted++;
      if ((drift[0] as number) > 1) lifted++;
    }
    expect(planted).toBeGreaterThan(20);
    expect(lifted).toBeGreaterThan(20);
  });

  it('keeps each foot put from landing to lifting, not only from frame to frame', () => {
    const all = frames(from([0, 0], [8, 0]), 2);
    let start: readonly [number, number] | null = null;
    let longest = 0;
    let count = 0;
    for (const walk of all) {
      const here = sole(walk, 'legL');
      if (start && gap(start, here) < 1) longest = Math.max(longest, ++count);
      else [start, count] = [here, 0];
    }
    // More than a quarter of a second of steps at 2 ms a frame, the body a square further.
    expect(longest).toBeGreaterThan(80);
  });

  it('keeps the standing boot where it is through turns and a turn back', () => {
    let walk = from([2, 2], [9, 6]);
    const all = [walk];
    for (let t = 0; t < 1800; t += 4) all.push((walk = advance(walk, 4)));
    all.push(...frames(go(walk, [2, 2])));
    const faced = new Set(all.map(facing));
    expect(faced.size).toBeGreaterThan(2);
    for (let i = 1; i < all.length; i++) {
      const [a, b] = [all[i - 1] as Walk, all[i] as Walk];
      const far = moved(a, b);
      expect(Math.max(...far)).toBeLessThan(10);
      if (facing(a) === facing(b)) expect(Math.min(...far)).toBeLessThan(1);
    }
  });

  it('starts and ends still', () => {
    const all = frames(from([0, 0], [6, 0]));
    const moved = all.slice(1).map((w, i) => pose(w).at[0] - pose(all[i] as Walk).at[0]);
    const top = Math.max(...moved);
    expect(moved[0]).toBeLessThan(top / 3);
    expect(moved.at(-1)).toBeLessThan(top / 3);
    expect(all.at(-1)?.v).toBe(0);
    expect(all[0]?.v).toBe(0);
  });

  it('is the same every run, however the frames fall', () => {
    const run = (lengths: number[]) => {
      let walk = from([0, 0], [7, 5]);
      for (let i = 0, t = 0; t < 800; i++) {
        const ms = Math.min(lengths[i % lengths.length] as number, 800 - t);
        walk = advance(walk, ms);
        t += ms;
      }
      return pose(walk).at.map((v) => v.toFixed(2));
    };
    expect(run([16])).toEqual(run([16]));
    expect(run([7, 41, 16, 90])).toEqual(run([16]));
  });

  it('arrives in about the time it says, no slower than a square each 250 ms', () => {
    for (const to of [
      [1, 0],
      [2, 0],
      [5, 0],
      [13, 9],
    ] as Cell[]) {
      const walk = from([0, 0], to);
      const took = (frames(walk).length - 1) * 4;
      expect(Math.abs(took - timeLeft(walk))).toBeLessThan(40);
      expect(took).toBeLessThanOrEqual((to[0] + to[1]) * 250 + 12);
      expect(pose(last(walk)).at).toEqual(to);
    }
    expect(timeLeft(from([0, 0], [13, 9]))).toBeGreaterThan(3500);
    expect(timeLeft(from([0, 0], [13, 9]))).toBeLessThan(4500);
    expect(timeLeft(standing([0, 0]))).toBe(0);
  });

  it('faces the way it goes', () => {
    const faces = (to: Cell) => {
      const { side, flip } = pose(advance(from([5, 5], to), 100));
      return [side, flip];
    };
    expect(faces([9, 5])).toEqual(['front', false]);
    expect(faces([5, 9])).toEqual(['front', true]);
    expect(faces([1, 5])).toEqual(['back', false]);
    expect(faces([5, 1])).toEqual(['back', true]);
  });

  it('rounds a corner without leaving the squares of the path', () => {
    const path = findPath(open, [2, 2], [5, 6]) as Cell[];
    const on = new Set([[2, 2] as Cell, ...path].map(square));
    for (const walk of frames(from([2, 2], [5, 6]))) {
      expect(on).toContain(square(pose(walk).at));
      expect(on).toContain(square(pose(walk).pet.at));
    }
  });

  it.each<Cell>([
    [0, 0],
    [13, 9],
    [13, 0],
    [3, 2],
    [2, 2],
  ])('turns to %i,%i mid-walk without a jump in place or speed', (x, y) => {
    for (let at = 0; at <= 700; at += 36) {
      let walk = from([2, 2], [8, 6]);
      for (let t = 0; t < at; t += 4) walk = advance(walk, 4);
      const turned = go(walk, [x, y]);
      expect(gap(floorPoint(...pose(walk).at), floorPoint(...pose(turned).at))).toBeLessThan(1);
      expect(turned.v).toBe(walk.v);
      expectBootsKept(walk, turned);
      expect(
        gap(floorPoint(...pose(walk).pet.at), floorPoint(...pose(turned).pet.at)),
      ).toBeLessThan(1);
      const all = frames(turned);
      for (let i = 1; i < all.length; i++) {
        const [a, b] = [all[i - 1] as Walk, all[i] as Walk];
        // Top speed is under 2 stage px a frame here (rounding a corner, too); braking takes 0.26 squares a second a frame.
        expect(gap(floorPoint(...pose(a).at), floorPoint(...pose(b).at))).toBeLessThan(2);
        expect(b.v - a.v).toBeLessThan(0.6);
        if (pose(b).moving) expect(a.v - b.v).toBeLessThan(0.6);
      }
      expect(pose(all.at(-1) as Walk).at).toEqual([x, y]);
    }
  });

  it('keeps both boots, the lifted one too, wherever in a long walk a new way is asked for', () => {
    // Along straight squares, with the feet past a square’s middle and the way cut short.
    const all = frames(from([10, 8], [3, 1]), 8);
    for (const walk of all)
      for (const to of [
        [0, 0],
        [13, 9],
        [3, 1],
        [6, 1],
        [10, 3],
      ] as Cell[])
        expectBootsKept(walk, go(walk, to));
  });

  it('doesn’t leap after a tab was away', () => {
    const walk = advance(from([0, 0], [13, 0]), 200);
    expect(pose(advance(walk, 10_000)).at[0] - pose(walk).at[0]).toBeLessThan(0.6);
  });

  it('has nothing to animate for no path', () => {
    const still = walkTo(standing([3, 3]), []);
    expect(still).toEqual(expect.objectContaining({ s: 0, v: 0 }));
    expect(pose(still).moving).toBe(false);
    expect(advance(still, 16)).toEqual(still);
    expect(pose(still).at).toEqual([3, 3]);
  });

  it('rests with straight limbs after one square, there and back, and at once', () => {
    const there = last(from([3, 3], [4, 3]));
    const back = last(go(there, [3, 3]));
    for (const walk of [standing([3, 3]), there, back, arrive(from([3, 3], [9, 7]))]) {
      const p = pose(walk);
      expect(p.moving).toBe(false);
      expect(p.bob).toBe(0);
      for (const limb of Object.values(p.limbs)) expect(limb).toBe('matrix(1 0 0 1 0 0)');
    }
    expect(pose(there).pet.at).toEqual([3, 3]);
    expect(pose(back).pet.at).toEqual([4, 3]);
  });

  it('leaves the pet a square behind, never under the figure', () => {
    let walk = standing([0, 0]);
    for (const to of [
      [4, 3],
      [4, 2],
      [0, 0],
      [13, 9],
      [12, 9],
      [13, 9],
      [2, 7],
    ] as Cell[]) {
      walk = last(go(walk, to));
      const p = pose(walk);
      expect(p.at).toEqual(to);
      expect(square(p.pet.at)).not.toBe(square(p.at));
      expect(gap(floorPoint(...p.pet.at), floorPoint(...p.at))).toBeLessThan(70);
    }
    // The way behind is forgotten, not kept walk after walk.
    expect(walk.route.cells.length).toBeLessThan(30);
  });

  it('hops the pet from square to square as it goes, and not while it stays', () => {
    const all = frames(from([0, 0], [8, 0])).map((w) => pose(w).pet);
    expect(Math.max(...all.map((p) => p.hop))).toBeGreaterThan(HOP - 0.5);
    // Once a square: up and down again seven times on the way to the square behind the end.
    expect(all.filter((p, i) => p.hop > 0 && all[i - 1]?.hop === 0)).toHaveLength(7);
    for (let i = 1; i < all.length; i++) {
      const [a, b] = [all[i - 1] as (typeof all)[number], all[i] as (typeof all)[number]];
      if (a.at[0] === b.at[0] && a.at[1] === b.at[1]) expect(b.hop).toBe(a.hop);
    }
  });

  it('lands the pet where the walk ends, and a new way midway doesn’t jolt it', () => {
    let walk = standing([0, 0]);
    expect(pose(walk).pet.hop).toBe(0);
    // Each new way is asked for in the middle of the last, some turning at its very end.
    for (const to of [
      [4, 3],
      [4, 2],
      [0, 0],
      [13, 9],
      [12, 9],
      [13, 8],
      [2, 7],
      [3, 2],
    ] as Cell[]) {
      expect(pose(last(go(walk, to))).pet.hop).toBe(0);
      expect(pose(arrive(go(walk, to))).pet.hop).toBe(0);
      for (const mid of frames(go(walk, to), 40).slice(0, 12)) {
        const turned = go(mid, to);
        expect(Math.abs(pose(turned).pet.hop - pose(mid).pet.hop)).toBeLessThan(0.5);
      }
      const all = frames(go(walk, to));
      for (let i = 1; i < all.length; i++)
        expect(
          Math.abs(pose(all[i] as Walk).pet.hop - pose(all[i - 1] as Walk).pet.hop),
        ).toBeLessThan(1.5);
      walk = all[Math.floor(all.length / 2)] as Walk;
    }
  });

  it('forgets the way behind without moving anyone', () => {
    const walk = last(from([0, 0], [13, 9]));
    const next = go(walk, [0, 9]);
    expect(next.route.cells.length).toBeLessThan(walk.route.cells.length + 13);
    expect(pose(next).pet.at).toEqual(pose(walk).pet.at);
    expect(sole(next, 'legL')).toEqual(sole(walk, 'legL'));
  });
});
