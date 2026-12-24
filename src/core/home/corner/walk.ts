// The walk in the room seen from the corner (#1023, ADR 0069). Distance drives the steps, so a
// planted foot stays where it is on the floor. Pure: the caller's clock moves it, and the caller
// puts the pose on the page.
import type { LimbName, Side } from '../../avatar/figure.ts';
import type { Cell } from '../path.ts';
import type { Pt } from '../projection.ts';
import { floorPoint } from './grid.ts';

/** The figure's size on the stage, in `AVATAR_BOX` units. */
export const FIGURE = 0.75;
/** Stage px in one of the figure art's own (`paintFigure` draws its data at 0.7 in its box). */
export const UNIT = FIGURE * 0.7;

/** Top speed, squares a second: the longest way, 22 squares, takes about 4 s. */
const TOP = 5.5;
/** Squares a second, each second. 64 keeps one square at 0.25 s, as before. */
const PULL = 64;
/** The slice of time the walk is worked out in, so frame lengths don't change it. */
const TICK = 2;
const SECONDS = TICK / 1000;
/** How far before and after a square's middle a turn is rounded, in squares. */
const ROUND = 0.3;
/** How far behind the pet keeps, in squares of the way. */
const PET = 1;
/** Stage px a pet stands beside a figure on the same square, as `paintFigure` has it. */
const BESIDE = 100 * UNIT;
/** Stage px the pet hops, once from each square to the next. */
export const HOP = 12;
/** How near a square's middle, in squares, the pet is on the ground; it rests that near (a turn). */
const GROUND = 0.15;
/** Stage px a swinging foot lifts, and the body rises over a planted one. */
const LIFT = 10;
const BOB = 4;
/**
 * Stage px a second a boot rises or falls at most: a little over the steepest ordinary step (366,
 * the first and last of a walk), so only a step cut very short is held back.
 */
const FALL = 370;
/** How much of a leg's way a hand goes: more, and the arms flap. */
const SWING = 0.35;
/** From a shoulder down to its hand, in the art's px. */
const ARM = 110;

type Leg = 'legL' | 'legR';

/** Each leg in the art (parts/average.json): the hip it turns on, and the middle of its sole. */
export const LEGS: Record<Side, Record<Leg, { hip: Pt; sole: Pt }>> = {
  front: {
    legL: { hip: [-21, -111.5], sole: [-25, 12] },
    legR: { hip: [21, -117.1], sole: [29, 6] },
  },
  back: {
    legL: { hip: [21, -117.1], sole: [24, -5] },
    legR: { hip: [-21, -111.5], sole: [-29, 3] },
  },
};
/** The arms' shoulders, where they hang from. */
const SHOULDERS: Record<Side, { armL: Pt; armR: Pt }> = {
  front: { armL: [-36.2, -201.2], armR: [36.2, -210.9] },
  back: { armL: [36.2, -210.9], armR: [-36.2, -201.2] },
};

/** The squares walked over, and how far each is rounded. Distances below are along this way. */
interface Route {
  cells: readonly Cell[];
  round: readonly number[];
}
/** One foot in the air, from `from` to `to` while the body goes from `a` to `b`. */
interface Stride {
  foot: 0 | 1;
  from: number;
  to: number;
  a: number;
  b: number;
  /** Where the other foot is planted. */
  held: number;
}
export interface Walk {
  route: Route;
  /** How far along the way the body is, and how fast, in squares. */
  s: number;
  v: number;
  stride: Stride;
  /** Ms not yet walked, less than a `TICK`. */
  owed: number;
  /** Stage px each foot is off the floor: it follows its step, no faster than `FALL`. */
  up: readonly [number, number];
}

interface View {
  /** The floor, as column and row: a square's middle is its own numbers. */
  at: Pt;
  side: Side;
  flip: boolean;
}
export interface Pose extends View {
  /** Stage px to move the whole figure up (negative) as it steps. */
  bob: number;
  /** A `transform` for the inner group of each `data-part`; the legs' allow for `bob`. */
  limbs: Record<LimbName, string>;
  /**
   * `hop`: stage px the pet is off the floor. `beside`: stage px right of its place. `farther`:
   * from the eye than the figure, so it is drawn first on a shared square.
   */
  pet: View & { hop: number; beside: number; farther: boolean };
  /** False: this is the rest pose, and frames may stop. */
  moving: boolean;
}

interface Segment {
  from: Pt;
  to: Pt;
  start: number;
  length: number;
  dir: Pt;
}

const toward = (a: Cell, b: Cell): Pt => [Math.sign(b[0] - a[0]), Math.sign(b[1] - a[1])];

/** The way as straight pieces, with where each square's turn begins (`enter`) and middles (`mid`). */
function lay({ cells, round }: Route) {
  const segments: Segment[] = [];
  const enter = [0];
  const mid = [0];
  let at: Pt = cells[0] as Cell;
  let length = 0;
  const line = (to: Pt, dir: Pt) => {
    const d = Math.hypot(to[0] - at[0], to[1] - at[1]);
    if (d > 0) segments.push({ from: at, to, start: length, length: d, dir });
    length += d;
    at = to;
  };
  for (let i = 1; i < cells.length; i++) {
    const c = cells[i] as Cell;
    const into = toward(cells[i - 1] as Cell, c);
    const after = cells[i + 1];
    const out = after ? toward(c, after) : into;
    // A turn is a quarter one; straight on and straight back have no corner to round.
    const r = into[0] * out[0] + into[1] * out[1] === 0 ? (round[i] ?? 0) : 0;
    if (!r) {
      line(c, into);
      enter.push(length);
      mid.push(length);
      continue;
    }
    const a: Pt = [c[0] - into[0] * r, c[1] - into[1] * r];
    const b: Pt = [c[0] + out[0] * r, c[1] + out[1] * r];
    line(a, into);
    enter.push(length);
    for (let k = 1; k <= 8; k++) {
      const t = k / 8;
      const q = (n: 0 | 1) => (1 - t) ** 2 * a[n] + 2 * t * (1 - t) * c[n] + t ** 2 * b[n];
      line([q(0), q(1)], k <= 4 ? into : out);
      if (k === 4) mid.push(length);
    }
  }
  return { segments, enter, mid, length };
}

/** The floor and the grid direction at `s` of the way; before the start is the start. */
function along(route: Route, s: number): { at: Pt; dir: Pt } {
  const { segments } = lay(route);
  const g = segments.find((p) => s <= p.start + p.length) ?? segments.at(-1);
  if (!g) return { at: route.cells[0] as Cell, dir: [1, 0] };
  const t = Math.min(Math.max((s - g.start) / g.length, 0), 1);
  return {
    at: [g.from[0] + (g.to[0] - g.from[0]) * t, g.from[1] + (g.to[1] - g.from[1]) * t],
    dir: g.dir,
  };
}

// The art's front faces down and right, its back up and left (art/people/model.py's `VIEWS`);
// mirrored, they are the two directions along the rows.
export const faceTo = ([x, y]: Pt): Pick<View, 'side' | 'flip'> => ({
  side: x + y > 0 ? 'front' : 'back',
  flip: y !== 0,
});
/** The grid direction a figure facing so looks. */
export const facedDir = ({ side, flip }: Pick<View, 'side' | 'flip'>): Cell => {
  const ahead = side === 'front' ? 1 : -1;
  return flip ? [0, ahead] : [ahead, 0];
};
const view = ({ at, dir }: { at: Pt; dir: Pt }): View => ({ at, ...faceTo(dir) });

/** Standing on `cell`, nowhere come from. */
export const standing = (cell: Cell): Walk => ({
  route: { cells: [cell], round: [0] },
  s: 0,
  v: 0,
  stride: { foot: 0, from: 0, to: 0, a: 0, b: 0, held: 0 },
  owed: 0,
  up: [0, 0],
});

// The first square the body can still stop at, so a new way never brakes it at once, with both
// feet short of its turn, so neither boot is moved.
function turnAt(enter: readonly number[], walk: Walk) {
  const stop = Math.max(walk.s + (walk.v * walk.v) / (2 * PULL), reached(walk));
  const i = enter.findIndex((e) => e >= stop - 1e-2);
  return i < 0 ? enter.length - 1 : i;
}

/** The next square the way can change at: find a new path from here. */
export const ahead = (walk: Walk): Cell =>
  walk.route.cells[turnAt(lay(walk.route).enter, walk)] as Cell;

const progress = ({ a, b }: Stride, s: number) =>
  s >= b ? 1 : Math.min(Math.max((s - a) / (b - a), 0), 1);
const footAt = (stride: Stride, s: number) => {
  const u = progress(stride, s);
  return stride.from + (stride.to - stride.from) * u * u * (3 - 2 * u);
};

/** Each foot's height a `TICK` on. */
const raise = (up: Walk['up'], stride: Stride, s: number): Walk['up'] => {
  const u = progress(stride, s);
  const most = FALL * SECONDS;
  const next = (foot: 0 | 1) => {
    const aim = stride.foot === foot && u < 1 ? Math.sin(Math.PI * u) * LIFT : 0;
    return Math.min(up[foot] + most, Math.max(up[foot] - most, aim));
  };
  return [next(0), next(1)];
};

/** Still on the way, or a boot still coming down. */
const going = (s: number, end: number, [left, right]: Walk['up']) => s < end || left + right > 0;

/** The farthest along the way of the body and its two feet. */
const reached = ({ s, stride }: Walk) => Math.max(s, stride.held, footAt(stride, s));

/** Plants the foot that has landed and lifts the other, until one is still in the air. */
function step(stride: Stride, s: number, end: number): Stride {
  let now = stride;
  while (s >= now.b && !(now.to === end && now.held === end)) {
    // About a square a step, evened out so the last one comes out at the end.
    const left = end - now.to;
    const to = left > 1e-9 ? now.to + left / Math.max(1, Math.ceil(left - 0.25)) : end;
    now = {
      foot: now.foot ? 0 : 1,
      from: now.held,
      to,
      a: now.b,
      b: Math.min(end, Math.max(now.b, (now.to + to) / 2)),
      held: now.to,
    };
  }
  return now;
}

/**
 * The walk, now going along `path` (`findPath`'s, from `ahead(walk)`). It keeps its place and
 * speed: the way up to `ahead` stays as it was, but for the rounding of the turn there.
 */
export function walkTo(walk: Walk, path: readonly Cell[]): Walk {
  const { route, s } = walk;
  const was = lay(route);
  // Standing, and no way on: laid again, rounding would make a moment’s walk of it.
  if (!path.length && !going(s, was.length, walk.up)) return walk;
  const i = turnAt(was.enter, walk);
  // A turn there now begins `round` before its square's middle; a square walked straight over
  // begins at the middle, whatever its `round`.
  const [enter = 0, middle = 0] = [was.enter[i], was.mid[i]];
  const radius = Math.min(
    ROUND,
    enter - reached(walk) + (enter < middle ? (route.round[i] ?? 0) : 0),
  );
  let cells = [...route.cells.slice(0, i + 1), ...path];
  let round = [
    ...route.round.slice(0, i),
    path.length ? Math.max(0, radius) : 0,
    ...path.map((_, k) => (k < path.length - 1 ? ROUND : 0)),
  ];

  // Forget the way well behind the pet and the feet, so it doesn't grow walk after walk.
  const low = Math.min(s - PET, walk.stride.held, walk.stride.from) - 1;
  const cut = Math.max(0, was.mid.filter((m) => m < low).length - 2);
  let back = 0;
  if (cut) {
    cells = cells.slice(cut);
    round = [0, ...round.slice(cut + 1)];
    back = (was.mid[cut + 1] ?? 0) - (lay({ cells, round }).mid[1] ?? 0);
  }

  const next = { cells, round };
  const end = lay(next).length;
  const at = s - back;
  const { foot } = walk.stride;
  let { from, to, a, b, held } = walk.stride;
  [from, to, a, b, held] = [from - back, to - back, a - back, b - back, held - back];
  // A shorter way than the foot in the air was aimed along: it comes down at the new end instead,
  // from the height and place it has now. If the other foot is behind, it lands early enough for that
  // one to step up.
  const u = progress(walk.stride, s);
  if (to > end && u < 1) {
    const k = u * u * (3 - 2 * u);
    from = (footAt(walk.stride, s) - back - end * k) / (1 - k);
    to = end;
    b = Math.min(b, (Math.max(at, held) + end) / 2);
    a = b - (b - at) / (1 - u);
  }
  return { ...walk, route: next, s: at, stride: step({ foot, from, to, a, b, held }, at, end) };
}

/** `ms` of the caller's clock later. At most a tenth of a second: a tab that was away doesn't leap. */
export function advance(walk: Walk, ms: number): Walk {
  const end = lay(walk.route).length;
  let { s, v, stride, up } = walk;
  let owed = walk.owed + Math.min(Math.max(ms, 0), 100);
  while (owed >= TICK && going(s, end, up)) {
    owed -= TICK;
    // There already, with a boot still coming down: the speed it got there with is kept till then.
    if (s < end) {
      v = Math.min(TOP, v + PULL * SECONDS, Math.sqrt(2 * PULL * (end - s)));
      s += v * SECONDS;
      if (end - s < 1e-3) s = end;
      stride = step(stride, s, end);
    }
    up = raise(up, stride, s);
  }
  if (!going(s, end, up)) [v, owed] = [0, 0];
  return { ...walk, s, v, stride, owed, up };
}

/** At the end of the way at once: reduced motion. */
export function arrive(walk: Walk): Walk {
  const end = lay(walk.route).length;
  const stride = { foot: 0 as const, from: end, to: end, a: end, b: end, held: end };
  return { ...walk, s: end, v: 0, owed: 0, up: [0, 0], stride };
}

/** Milliseconds until it arrives: ask after `walkTo`, to open a piece then or at once. */
export function timeLeft({ route, s, v }: Walk): number {
  const left = lay(route).length - s;
  if (left <= 0) return 0;
  const peak = Math.min(TOP, Math.sqrt(PULL * left + (v * v) / 2));
  const cruise = Math.max(0, left - (2 * peak * peak - v * v) / (2 * PULL));
  return (Math.max(0, 2 * peak - v) / PULL + cruise / peak) * 1000;
}

const n = (value: number) => Number(value.toFixed(4));

// By where the pet is, not by time or the way's length: it stops when the pet does, and a new way
// can't move it.
function hopAt([x, y]: Pt) {
  const off = Math.hypot(x - Math.round(x), y - Math.round(y));
  return HOP * Math.sin(((Math.PI / 2) * Math.max(0, off - GROUND)) / (0.5 - GROUND)) ** 2;
}

export function pose({ route, s, v, stride, up }: Walk): Pose {
  const here = along(route, s);
  const { dir } = here;
  const body = view(here);
  const { at, side, flip } = body;
  const end = lay(route).length;
  const moving = going(s, end, up);
  const [x, y] = floorPoint(...at);
  const near = Math.min(Math.abs(s - stride.held), 0.5);
  const bob = moving ? -BOB * (v / TOP) * Math.cos(Math.PI * near) ** 2 : 0;
  const places = [0, 1].map((foot) =>
    stride.foot === foot ? footAt(stride, s) : moving ? stride.held : end,
  );

  // A part hung from `joint`, `tall` to its end, that end moved by `dx`, `dy`: the joint and level
  // lines stay, so it is a lean and a stretch.
  const hung = ([, py]: Pt, tall: number, dx: number, dy: number) => {
    const lean = dx / tall;
    const stretch = 1 + dy / tall;
    return `matrix(1 0 ${n(lean)} ${n(stretch)} ${n(-lean * py)} ${n(py * (1 - stretch))})`;
  };
  // A way over the floor, in stage px, as the art's own px (which may be mirrored).
  const mirror = flip ? -1 : 1;
  const inArt = (to: Pt): Pt => {
    const [tx, ty] = floorPoint(...to);
    return [((tx - x) / UNIT) * mirror, (ty - y) / UNIT];
  };
  const leg = (name: Leg, foot: 0 | 1) => {
    const { hip, sole } = LEGS[side][name];
    const [dx, dy] = inArt(along(route, places[foot] as number).at);
    return hung(hip, sole[1] - hip[1], dx, dy - (up[foot] + bob) / UNIT);
  };
  // Each arm goes with the other side's leg, the way you walk.
  const onward = inArt([at[0] + dir[0], at[1] + dir[1]]);
  const arm = (name: 'armL' | 'armR', other: 0 | 1) => {
    const far = moving
      ? Math.max(-0.5, Math.min(0.5, (places[other] as number) - s)) * (v / TOP) * SWING
      : 0;
    return hung(SHOULDERS[side][name], ARM, onward[0] * far, onward[1] * far);
  };

  const behind = view(along(route, s - PET));
  // The pet starts beside the figure. As the figure walks its first square, the pet hops from there
  // to the middle of the square it leaves, then follows. By the way gone, which grows as the figure
  // walks; forgetting old way shortens it but leaves more than 2, so `setOff` stays 1.
  const setOff = Math.min(1, Math.max(0, (s - GROUND) / (1 - 2 * GROUND)));
  const aside = setOff < 1 ? HOP * Math.sin(Math.PI * setOff) ** 2 : 0;

  // Foot 0 is the boot on the screen's left, so a turn, which mirrors the art, leaves the standing
  // boot where it was.
  const l = (side === 'front') !== flip ? 0 : 1;
  const r = l ? 0 : 1;

  return {
    ...body,
    bob,
    limbs: {
      legL: leg('legL', l),
      legR: leg('legR', r),
      armL: arm('armL', r),
      armR: arm('armR', l),
    },
    pet: {
      ...behind,
      hop: Math.max(aside, hopAt(behind.at)),
      beside: BESIDE * (1 - setOff),
      farther: behind.at[0] + behind.at[1] < at[0] + at[1],
    },
    moving,
  };
}
