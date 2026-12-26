import { describe, expect, it } from 'vitest';
import average from '../../avatar/parts/average.json';
import broad from '../../avatar/parts/broad.json';
import slim from '../../avatar/parts/slim.json';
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
  type Pose,
  standing,
  timeLeft,
  walkTo,
  type Walk,
} from './walk.ts';

// A walk never changes, so its pose is worked out once however often a test looks.
const poses = new WeakMap<Walk, Pose>();
function posed(walk: Walk) {
  const known = poses.get(walk) ?? pose(walk);
  poses.set(walk, known);
  return known;
}
const open = (x: number, y: number) => x >= 0 && y >= 0 && x < 14 && y < 10;
const go = (walk: Walk, to: Cell) => walkTo(walk, findPath(open, ahead(walk), to) ?? []);
const from = (start: Cell, to: Cell) => go(standing(start), to);

/** Every state on the way, `ms` a frame. */
function frames(walk: Walk, ms = 4) {
  const out = [walk];
  for (let i = 0; posed(walk).moving && i < 5000; i++) out.push((walk = advance(walk, ms)));
  return out;
}
const last = (walk: Walk) => frames(walk).at(-1) as Walk;

type Parts = typeof average;
type Leg = 'legL' | 'legR';
const shoes = new Map<object, readonly [number, number]>();
/** The middle of a build's shoe, in its art. */
function shoe(parts: Parts, leg: Leg, side: 'front' | 'back') {
  const known = shoes.get(parts[leg][side]);
  if (known) return known;
  const points = parts[leg][side].shapes
    .filter((shape) => shape.place === 'shoes')
    .flatMap((shape) => [...shape.d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)]);
  const mid = (i: 1 | 2) => {
    const all = points.map((p) => Number(p[i]));
    return (Math.min(...all) + Math.max(...all)) / 2;
  };
  const found = [mid(1), mid(2)] as const;
  shoes.set(parts[leg][side], found);
  return found;
}

/** Where a sole lands on the stage, from the transform the page would get. */
function sole(walk: Walk, leg: Leg, parts: Parts = average) {
  const p = posed(walk);
  const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = (p.limbs[leg].match(/-?[\d.]+/g) ?? []).map(
    Number,
  );
  // `LEGS` is the average build's; another's sole is as far from it as its shoe is.
  const [mine, theirs] = [shoe(average, leg, p.side), shoe(parts, leg, p.side)];
  const sx = LEGS[p.side][leg].sole[0] + theirs[0] - mine[0];
  const sy = LEGS[p.side][leg].sole[1] + theirs[1] - mine[1];
  const x = (a * sx + c * sy + e) * (p.flip ? -1 : 1);
  const y = b * sx + d * sy + f;
  const [ox, oy] = floorPoint(...p.at);
  return [ox + x * FIGURE * 0.7, oy + p.bob + y * FIGURE * 0.7] as const;
}
const gap = (p: readonly [number, number], q: readonly [number, number]) =>
  Math.hypot(p[0] - q[0], p[1] - q[1]);
/** The boot on the screen's left, then the right: what a player sees, whichever leg draws it. */
function boots(walk: Walk, parts?: Parts) {
  const { side, flip } = posed(walk);
  const of = (leg: 'legL' | 'legR') => LEGS[side][leg].sole[0] * (flip ? -1 : 1);
  return (['legL', 'legR'] as ('legL' | 'legR')[])
    .sort((a, b) => of(a) - of(b))
    .map((leg) => sole(walk, leg, parts));
}
/** How far each boot got from one walk to the next. */
const moved = (a: Walk, b: Walk, parts?: Parts) => {
  const after = boots(b, parts);
  return boots(a, parts).map((p, i) => gap(p, after[i] as readonly [number, number]));
};
const facing = (walk: Walk) => `${posed(walk).side} ${posed(walk).flip}`;
/** A new way asked for at one instant moves no boot; turning to face it, only as the art differs. */
const expectBootsKept = (walk: Walk, turned: Walk) =>
  expect(Math.max(...moved(walk, turned))).toBeLessThan(facing(walk) === facing(turned) ? 2 : 10);
const square = ([x, y]: readonly [number, number]) => `${Math.round(x)},${Math.round(y)}`;

describe('the walk', () => {
  // Or the gold button would go and come back under the press that asked for it (#1239 play).
  it('to where you already stand is no walk, however far you have been', () => {
    let walk = standing([0, 4]);
    for (let i = 1; i <= 60; i++) {
      walk = go(walk, [(i * 5) % 7, (i * 3) % 8]);
      while (pose(walk).moving) walk = advance(walk, 16);
      expect(pose(walkTo(walk, [])).moving, `after walk ${i}`).toBe(false);
    }
  });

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

  // A turn mirrors the art, which shifts the boot standing on the floor: measured 8.9 stage px on
  // the average build, 8.7 slim, 10.1 broad. The boot in the air moves more, up to about 11, 11 and
  // 12 over many random ways. The limit holds both boots, on the two walks here.
  it.each<[string, Parts, number]>([
    ['average', average, 9.5],
    ['slim', slim, 9.5],
    ['broad', broad, 10.5],
  ])('keeps the standing boot through turns, on the %s build', (_, parts, turn) => {
    const all: Walk[] = [];
    for (const [a, b] of [
      [
        [2, 2],
        [9, 6],
      ],
      [
        [10, 8],
        [3, 1],
      ],
    ] as [Cell, Cell][]) {
      let walk = from(a, b);
      all.push(walk);
      for (let t = 0; t < 1800; t += 4) all.push((walk = advance(walk, 4)));
      all.push(...frames(go(walk, a)));
    }
    const stood = new Set<string>();
    for (let i = 1; i < all.length; i++) {
      const [a, b] = [all[i - 1] as Walk, all[i] as Walk];
      // One walk ends and the next begins somewhere else.
      if (gap(floorPoint(...posed(a).at), floorPoint(...posed(b).at)) > 10) continue;
      const far = moved(a, b, parts);
      expect(Math.max(...far)).toBeLessThan(turn);
      if (facing(a) !== facing(b) || a.stride.foot !== b.stride.foot || !posed(b).moving) continue;
      // `stride.foot` is the boot in the air, counted from the screen's left.
      expect(far[1 - b.stride.foot]).toBeLessThan(1);
      stood.add(facing(b));
    }
    expect(stood.size).toBe(4);
  });

  it('starts and ends still', () => {
    const all = frames(from([0, 0], [6, 0]));
    const moved = all.slice(1).map((w, i) => posed(w).at[0] - posed(all[i] as Walk).at[0]);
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
      return posed(walk).at.map((v) => v.toFixed(2));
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
      expect(posed(last(walk)).at).toEqual(to);
    }
    expect(timeLeft(from([0, 0], [13, 9]))).toBeGreaterThan(3500);
    expect(timeLeft(from([0, 0], [13, 9]))).toBeLessThan(4500);
    expect(timeLeft(standing([0, 0]))).toBe(0);
  });

  it('faces the way it goes', () => {
    const faces = (to: Cell) => {
      const { side, flip } = posed(advance(from([5, 5], to), 100));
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
      expect(on).toContain(square(posed(walk).at));
      expect(on).toContain(square(posed(walk).pet.at));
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
      expect(gap(floorPoint(...posed(walk).at), floorPoint(...posed(turned).at))).toBeLessThan(1);
      expect(turned.v).toBe(walk.v);
      expectBootsKept(walk, turned);
      expect(
        gap(floorPoint(...posed(walk).pet.at), floorPoint(...posed(turned).pet.at)),
      ).toBeLessThan(1);
      const all = frames(turned);
      for (let i = 1; i < all.length; i++) {
        const [a, b] = [all[i - 1] as Walk, all[i] as Walk];
        // Top speed is under 2 stage px a frame here (rounding a corner, too); braking takes 0.26 squares a second a frame.
        expect(gap(floorPoint(...posed(a).at), floorPoint(...posed(b).at))).toBeLessThan(2);
        expect(b.v - a.v).toBeLessThan(0.6);
        if (posed(b).moving) expect(a.v - b.v).toBeLessThan(0.6);
      }
      expect(posed(all.at(-1) as Walk).at).toEqual([x, y]);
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

  // Turning three times each way, so a stop can fall before, in and after a corner.
  const stairs: Cell[] = [
    [1, 0],
    [1, 1],
    [2, 1],
    [2, 2],
    [3, 2],
    [3, 3],
    [4, 3],
  ];

  it.each<[string, () => Walk]>([
    ['a long way', () => from([0, 0], [2, 9])],
    ['a way with many corners', () => walkTo(standing([0, 0]), stairs)],
  ])('keeps both boots when %s is stopped at the next square and sent on', (_, start) => {
    for (const walk of frames(start(), 8))
      for (const mid of frames(go(walk, ahead(walk)), 8)) expectBootsKept(mid, go(mid, [2, 9]));
  });

  it('steps the trailing boot up when stopped, never jumps it', () => {
    for (const walk of frames(from([0, 0], [2, 9]), 40)) {
      const all = frames(go(walk, ahead(walk)));
      let before = boots(all[0] as Walk);
      for (let i = 1; i < all.length; i++) {
        const [a, b] = [all[i - 1] as Walk, all[i] as Walk];
        const after = boots(b);
        // Along the screen only: how high a boot is lifted is its own matter.
        if (facing(a) === facing(b))
          for (const [foot, [x]] of before.entries())
            expect(Math.abs((after[foot]?.[0] as number) - x)).toBeLessThan(6);
        before = after;
      }
    }
  });

  it('lets no boot rise or drop faster than an ordinary step, cut short or sent on', () => {
    // Along one row, where a sole’s height off the floor can be read from where it is drawn.
    const slope = floorPoint(1, 0).map((v, i) => v - (floorPoint(0, 0)[i] as number));
    const rest = boots(standing([0, 0]));
    const heights = (walk: Walk) =>
      boots(walk).map(([x, y], i) => {
        const [rx, ry] = rest[i] as readonly [number, number];
        return ry + ((x - rx) * (slope[1] as number)) / (slope[0] as number) - y;
      });
    // The steepest ordinary step moves 1.46 stage px in 4 ms.
    const smooth = (all: Walk[]) => {
      let before = heights(all[0] as Walk);
      for (const walk of all.slice(1)) {
        const after = heights(walk);
        for (const [i, h] of after.entries())
          expect(Math.abs(h - (before[i] as number))).toBeLessThan(1.5);
        before = after;
      }
      return before;
    };
    // The last one turns off the row later, which makes its steps uneven; taps before the turn.
    for (const to of [
      [1, 0],
      [13, 0],
      [2, 9],
    ] as Cell[])
      for (const tap of frames(from([0, 0], to), 8)) {
        const stopped = frames(go(tap, ahead(tap)));
        if (stopped.some((walk) => posed(walk).at[1] !== 0)) break;
        const down = smooth([tap, ...stopped]);
        for (const h of down) expect(Math.abs(h)).toBeLessThan(0.01);
        for (let i = 0; i < stopped.length; i += 32) {
          const mid = stopped[i] as Walk;
          let walk = go(mid, [13, 0]);
          const onward = [mid, walk];
          while (onward.length < 40) onward.push((walk = advance(walk, 4)));
          smooth(onward);
        }
      }
  });

  // In a tick a boot moves at most about 5 stage px. A turn mirrors the art under it too: a lifted
  // boot then goes up to 11.5, in a plain walk as well (11), and the standing one keeps to 9.5.
  it('moves and lifts each boot only a little, through hundreds of new ways in a hurry', () => {
    let seed = 1024;
    const any = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    let walk = standing([6, 4]);
    for (let i = 0; i < 1500; i++) {
      const here = posed(walk).at.map(Math.round) as unknown as Cell;
      const to = [
        ahead(walk), // stop
        here,
        walk.route.cells[0] as Cell, // back
        [any(14), any(10)] as Cell,
      ][any(4)] as Cell;
      let next = go(walk, to);
      expectBootsKept(walk, next);
      for (let frame = any(12); frame >= 0; frame--) {
        walk = next;
        next = advance(walk, 4);
        const far = moved(walk, next);
        const turned = facing(walk) !== facing(next);
        expect(Math.max(...far)).toBeLessThan(turned ? 12 : 6);
        if (turned) expect(Math.min(...far)).toBeLessThan(9.5);
        for (const foot of [0, 1] as const)
          expect(Math.abs(next.up[foot] - walk.up[foot])).toBeLessThan(1.5);
      }
      walk = next;
    }
  });

  it('doesn’t leap after a tab was away', () => {
    const walk = advance(from([0, 0], [13, 0]), 200);
    expect(posed(advance(walk, 10_000)).at[0] - posed(walk).at[0]).toBeLessThan(0.6);
  });

  it('has nothing to animate for no path', () => {
    const still = walkTo(standing([3, 3]), []);
    expect(still).toEqual(expect.objectContaining({ s: 0, v: 0 }));
    expect(posed(still).moving).toBe(false);
    expect(advance(still, 16)).toEqual(still);
    expect(posed(still).at).toEqual([3, 3]);
  });

  it('rests with straight limbs after one square, there and back, and at once', () => {
    const there = last(from([3, 3], [4, 3]));
    const back = last(go(there, [3, 3]));
    for (const walk of [standing([3, 3]), there, back, arrive(from([3, 3], [9, 7]))]) {
      const p = posed(walk);
      expect(p.moving).toBe(false);
      expect(p.bob).toBe(0);
      for (const limb of Object.values(p.limbs)) expect(limb).toBe('matrix(1 0 0 1 0 0)');
    }
    expect(posed(there).pet.at).toEqual([3, 3]);
    expect(posed(back).pet.at).toEqual([4, 3]);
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
      const p = posed(walk);
      expect(p.at).toEqual(to);
      expect(square(p.pet.at)).not.toBe(square(p.at));
      expect(gap(floorPoint(...p.pet.at), floorPoint(...p.at))).toBeLessThan(70);
    }
    // The way behind is forgotten, not kept walk after walk.
    expect(walk.route.cells.length).toBeLessThan(30);
  });

  // The pet across the screen. Its way is the figure's, so no faster than top speed (5.5 squares a
  // second) along the floor, plus, hopping off, the 52.5 px it stood beside over 0.7 of a square.
  const across = floorPoint(1, 0)[0] - floorPoint(0, 0)[0];
  const petX = (walk: Walk) => {
    const { at, beside } = posed(walk).pet;
    return floorPoint(at[0] + 0.5, at[1] + 0.5)[0] + beside;
  };
  const most = 5.5 * 0.004 * (Math.abs(across) + 52.5 / 0.7) + 0.05;
  /** Every 4 ms, and at each new way: no jerk, and across the screen only as it goes or hops. */
  function smoothPet(all: Walk[]) {
    for (let i = 1; i < all.length; i++) {
      const [a, b] = [posed(all[i - 1] as Walk).pet, posed(all[i] as Walk).pet];
      const dx = Math.abs(petX(all[i] as Walk) - petX(all[i - 1] as Walk));
      expect(dx).toBeLessThan(most);
      // Sideways on one place of its way is the move off from beside, and that is a hop.
      const still = a.at[0] === b.at[0] && a.at[1] === b.at[1];
      if (dx > 0.01 && still && !(Math.max(a.hop, b.hop) > 0)) expect.fail('a flat slide');
      expect(b.beside).toBeLessThanOrEqual(a.beside);
      if (b.beside !== a.beside) expect(Math.max(a.hop, b.hop)).toBeGreaterThan(0);
    }
  }
  /** `ms` of the way, then a new one to `to`, and what came before. */
  const turnAfter = (all: Walk[], ms: number, to: Cell) => {
    let walk = all.at(-1) as Walk;
    for (let t = 0; t < ms && posed(walk).moving; t += 4) all.push((walk = advance(walk, 4)));
    all.push(go(walk, to));
    return all;
  };

  it.each<Cell>([
    [5, 4],
    [0, 9],
    [1, 4],
    [4, 2],
  ])('starts the pet beside the figure and hops it off, on the way to %i,%i', (x, y) => {
    const all = frames(from([0, 4], [x, y]));
    expect(posed(all[0] as Walk).pet.beside).toBeCloseTo(52.5);
    smoothPet(all);
    expect(posed(all.at(-1) as Walk).pet.beside).toBe(0);
  });

  it.each<[string, Cell, Cell]>([
    ['right from the door', [0, 4], [1, 4]],
    ['up from the door', [0, 4], [0, 3]],
    ['down from the door', [0, 4], [0, 5]],
    ['right', [5, 5], [6, 5]],
    ['left', [5, 5], [4, 5]],
    ['down', [5, 5], [5, 6]],
    ['up', [5, 5], [5, 4]],
  ])('leaves the pet in the middle of the square behind after one step %s', (_, start, to) => {
    for (const walk of [last(from(start, to)), arrive(from(start, to))]) {
      const { at, beside, hop } = posed(walk).pet;
      expect(at).toEqual(start);
      expect(beside).toBe(0);
      expect(hop).toBe(0);
    }
  });

  it('draws the pet behind early in a walk down the rows, in front in one up them', () => {
    for (const [to, farther] of [
      [[1, 4], true],
      [[0, 3], false],
    ] as [Cell, boolean][])
      expect(posed(frames(from([0, 4], to))[20] as Walk).pet.farther).toBe(farther);
  });

  it('turns the figure back past the pet without a jerk, standing or mid-walk', () => {
    const stood = frames(from([0, 4], [4, 4]));
    smoothPet([...stood, ...frames(go(stood.at(-1) as Walk, [0, 4]))]);
    for (let ms = 0; ms <= 900; ms += 60) {
      const all = turnAfter([from([0, 4], [5, 4])], ms, [0, 4]);
      smoothPet([...all, ...frames(all.at(-1) as Walk)]);
    }
  });

  it('keeps the pet smooth through many quick new ways', () => {
    const all = [from([0, 4], [1, 4])];
    for (const [i, to] of (
      [
        [0, 4],
        [3, 4],
        [0, 4],
        [4, 6],
        [0, 0],
        [6, 6],
        [1, 4],
        [13, 9],
        [0, 4],
      ] as Cell[]
    ).entries())
      turnAfter(all, 40 + 90 * (i % 4), to);
    smoothPet([...all, ...frames(all.at(-1) as Walk)]);
  });

  it('hops the pet from square to square as it goes, and not while it stays', () => {
    const all = frames(from([0, 0], [8, 0])).map((w) => posed(w).pet);
    expect(Math.max(...all.map((p) => p.hop))).toBeGreaterThan(HOP - 0.5);
    // Off from beside, then once a square: seven on the way to the square behind the end.
    expect(all.filter((p, i) => p.hop > 0 && all[i - 1]?.hop === 0)).toHaveLength(8);
    for (let i = 1; i < all.length; i++) {
      const [a, b] = [all[i - 1] as (typeof all)[number], all[i] as (typeof all)[number]];
      if (a.at[0] === b.at[0] && a.at[1] === b.at[1] && a.beside === b.beside)
        expect(b.hop).toBe(a.hop);
    }
  });

  it('lands the pet where the walk ends, and a new way midway doesn’t jolt it', () => {
    let walk = standing([0, 0]);
    expect(posed(walk).pet.hop).toBe(0);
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
      expect(posed(last(go(walk, to))).pet.hop).toBe(0);
      expect(posed(arrive(go(walk, to))).pet.hop).toBe(0);
      for (const mid of frames(go(walk, to), 40).slice(0, 12)) {
        const turned = go(mid, to);
        expect(Math.abs(posed(turned).pet.hop - posed(mid).pet.hop)).toBeLessThan(0.5);
      }
      const all = frames(go(walk, to));
      for (let i = 1; i < all.length; i++)
        expect(
          Math.abs(posed(all[i] as Walk).pet.hop - posed(all[i - 1] as Walk).pet.hop),
        ).toBeLessThan(1.5);
      walk = all[Math.floor(all.length / 2)] as Walk;
    }
  });

  it('forgets the way behind without moving anyone', () => {
    const walk = last(from([0, 0], [13, 9]));
    const next = go(walk, [0, 9]);
    expect(next.route.cells.length).toBeLessThan(walk.route.cells.length + 13);
    expect(posed(next).pet.at).toEqual(posed(walk).pet.at);
    expect(sole(next, 'legL')).toEqual(sole(walk, 'legL'));
  });
});
