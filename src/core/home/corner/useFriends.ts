// Friends walking in the corner room (#1026): each walks to the square they last said, with your
// own walk (walk.ts), and sits where their seat's square and facing say.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Look } from '../../avatar/looks.ts';
import { blockedCells, type Layout } from '../layout.ts';
import type { Seat } from '../liveLink.ts';
import { cellKey, findPath, type Cell, type Open } from '../path.ts';
import { DEFS } from '../uses.ts';
import { isFull, sitAt, type Places } from './friends.ts';
import { floorPoint, type Grid } from './grid.ts';
import { walkable } from './pictures.ts';
import { besideSeat, seatOn, standsFor, toWaitOn } from './use.ts';
import { advance, ahead, arrive, faceTo, pose, standing, walkTo, type Walk } from './walk.ts';

export interface Friend {
  id: string;
  name: string;
  look: Look;
  at: Cell;
  seat: Seat | null;
  /** Whose house this is, when you are the guest. */
  host?: boolean;
  /** Not home: stands by the window, and in the way. */
  still?: boolean;
}

/** What of a friend React draws; where they are is set on the element, frame by frame. */
export interface FriendPose {
  id: string;
  on: Cell;
  side: 'front' | 'back';
  flip: boolean;
  /** The seat they're on, once they've got there. */
  sat: { id: string; front: boolean; y: number } | null;
  /** As `Friend.still`, of the friend this was drawn from: React draws one render behind them. */
  still: boolean;
}

/**
 * The squares beside yours a friend steps aside to, first choice first: on the screen's left, then
 * its right. A whole square, so nobody is ever drawn between squares.
 */
const LEFT: readonly Cell[] = [
  [0, 1],
  [-1, 0],
];
const RIGHT: readonly Cell[] = [
  [1, 0],
  [0, -1],
];

/** Where a friend who stopped on a taken square is drawn: the first free square beside it. */
function aside([col, row]: Cell, petSide: 1 | -1, open: Open): Cell {
  const beside = petSide > 0 ? [...LEFT, ...RIGHT] : [...RIGHT, ...LEFT];
  const free = beside.map(([x, y]): Cell => [col + x, row + y]).find(([x, y]) => open(x, y));
  return free ?? [col, row];
}

/** The seat on a square, if one is there. */
function seatAt(layout: Layout, blocked: ReadonlyMap<string, string>, square: Cell) {
  const piece = layout.pieces.find((q) => q.id === blocked.get(cellKey(square)));
  const def = piece && DEFS.get(piece.id);
  const on = piece && def ? seatOn(piece, def) : null;
  return piece && def && on ? { piece, def, on } : null;
}

/** How far apart two squares are, squared: across a chair is farther than beside it. */
const apart = ([x, y]: Cell, [a, b]: Cell) => (x - a) ** 2 + (y - b) ** 2;

export function useFriends(
  layout: Layout | null,
  friends: readonly Friend[],
  /** The square you stand still on, and the side your pet leaves free. */
  mine: Cell | null,
  petSide: 1 | -1,
  grid: Grid,
  /** Who sits where, yours among them. */
  places: Places,
) {
  const walks = useRef(new Map<string, { walk: Walk; still: boolean }>());
  const els = useRef(new Map<string, SVGGElement>());
  const latest = useRef({ layout, friends, mine, petSide });
  const frame = useRef(0);
  const [drawn, setDrawn] = useState<FriendPose[]>([]);
  const last = useRef('[]');

  /** Puts everyone where their walk has them; true while someone is still walking. */
  const show = () => {
    const { layout, friends, mine, petSide } = latest.current;
    if (!layout) return false;
    let moving = false;
    // Who stands where (#1332): yours first, then each friend who has a square to themself; the
    // others step aside from it, as from yours.
    const taken = new Set(mine ? [cellKey(mine)] : []);
    const spot = new Map<string, Cell>();
    const blocked = blockedCells(layout, DEFS);
    // Whose walk is done and has a seat under the square they said.
    const seats = new Map(
      friends.flatMap((f) => {
        const walk = walks.current.get(f.id)?.walk;
        const square = f.seat?.square;
        if (!walk || pose(walk).moving || !square) return [];
        const seat = seatAt(layout, blocked, square);
        return seat ? [[f.id, seat] as const] : [];
      }),
    );
    // Places are given up first (left, got up, moved), so one who waits can have it at once.
    for (const [id, v] of places) if (id && seats.get(id)?.on.id !== v.seat) places.delete(id);
    const sitting = new Map(
      [...seats].flatMap(([id, { on }]) => {
        const feet = sitAt(places, id, on);
        return feet ? [[id, { ...on, feet }] as const] : [];
      }),
    );
    const resting = friends.flatMap((f) => {
      const walk = walks.current.get(f.id)?.walk;
      // At rest, on the square itself: a walk's end may be a hair off it. A sitter is on none.
      return walk && !pose(walk).moving && !sitting.has(f.id)
        ? [{ id: f.id, end: walk.route.cells.at(-1) as Cell }]
        : [];
    });
    const shared = resting.filter(({ id, end }) => {
      if (taken.has(cellKey(end))) return true;
      taken.add(cellKey(end));
      spot.set(id, end);
      return false;
    });
    const floor = walkable(layout, grid);
    for (const { id, end } of shared) {
      const free = (x: number, y: number) => floor(x, y) && !taken.has(cellKey([x, y]));
      // One too many on a seat stays beside it, where there is room (#1694).
      const seat = seats.get(id);
      const byIt =
        seat &&
        toWaitOn(
          standsFor(seat.piece, seat.def, blocked, grid),
          seat.piece,
          seat.on.holds,
          (s) => apart(s.cell, end),
          (c) => taken.has(cellKey(c)),
        ).find((s) => free(...s.cell))?.cell;
      const at = byIt ?? aside(end, petSide, free);
      taken.add(cellKey(at));
      spot.set(id, at);
    }
    const next = friends.flatMap((f): FriendPose[] => {
      const walk = walks.current.get(f.id)?.walk;
      if (!walk) return [];
      const p = pose(walk);
      moving ||= p.moving;
      const sat = sitting.get(f.id);
      const at = spot.get(f.id) ?? p.at;
      const on: Cell = [Math.round(at[0]), Math.round(at[1])];
      const [x, y] = floorPoint(at[0] + 0.5, at[1] + 0.5);
      const el = els.current.get(f.id);
      el?.setAttribute(
        'transform',
        sat ? `translate(${sat.feet[0]} ${sat.feet[1]})` : `translate(${x} ${y + p.bob})`,
      );
      if (el?.dataset.facing === `${p.side} ${p.flip}`)
        for (const [part, transform] of Object.entries(p.limbs))
          el.querySelector(`[data-part="${part}"] > g`)?.setAttribute('transform', transform);
      const { side, flip } = sat && f.seat?.facing ? faceTo(f.seat.facing) : p;
      return [
        {
          id: f.id,
          on,
          side,
          flip,
          sat: sat ? { id: sat.id, front: sat.dir[0] + sat.dir[1] > 0, y: sat.feet[1] } : null,
          still: !!f.still,
        },
      ];
    });
    const key = JSON.stringify(next);
    if (key !== last.current) {
      last.current = key;
      setDrawn(next);
    }
    return moving;
  };

  const stop = () => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
  };
  const run = () => {
    if (frame.current || document.hidden) return;
    let before: number | null = null;
    const step = (now: number) => {
      for (const w of walks.current.values())
        w.walk = advance(w.walk, before === null ? 0 : now - before);
      before = now;
      frame.current = show() ? requestAnimationFrame(step) : 0;
    };
    frame.current = requestAnimationFrame(step);
  };

  /** Sends each friend toward what they last said; one who is new, or was not home, is there. */
  const follow = (layout: Layout) => {
    const open = walkable(layout, grid);
    const blocked = blockedCells(layout, DEFS);
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const here = new Map<string, { walk: Walk; still: boolean }>();
    for (const f of latest.current.friends) {
      const was = walks.current.get(f.id);
      const kept = was && was.still === !!f.still ? was.walk : null;
      const end = (kept?.route.cells.at(-1) ?? f.at) as Cell;
      let to = (f.seat?.square && besideSeat(layout, f.seat.square, end, grid)) || f.at;
      const seat = f.seat?.square && seatAt(layout, blocked, f.seat.square);
      // One too many walks to the best square to wait on, off any that somebody stands on.
      if (seat && isFull(places, f.id, seat.on)) {
        const others = new Set(
          latest.current.friends.flatMap((g) => {
            const theirs = (here.get(g.id) ?? walks.current.get(g.id))?.walk;
            return g.id !== f.id && theirs && !places.has(g.id)
              ? [cellKey(theirs.route.cells.at(-1) as Cell)]
              : [];
          }),
        );
        if (latest.current.mine) others.add(cellKey(latest.current.mine));
        const reached = standsFor(seat.piece, seat.def, blocked, grid).filter(
          (s) => !kept || findPath(open, ahead(kept), s.cell),
        );
        to =
          toWaitOn(
            reached,
            seat.piece,
            seat.on.holds,
            (s) => apart(s.cell, end),
            (c) => others.has(cellKey(c)),
          )[0]?.cell ?? to;
      }
      let walk = kept ?? standing(to);
      if (kept && (end[0] !== to[0] || end[1] !== to[1])) {
        const path = findPath(open, ahead(walk), to);
        // No way there (their room has changed since yours was read): there at once.
        walk = path ? walkTo(walk, path) : standing(to);
        if (still) walk = arrive(walk);
      }
      here.set(f.id, { walk, still: !!f.still });
    }
    walks.current = here;
  };

  useLayoutEffect(() => {
    latest.current = { layout, friends, mine, petSide };
    if (!layout) return;
    follow(layout);
    if (show()) run();
  });
  useEffect(() => {
    const shownOrHidden = () => (document.hidden ? stop() : run());
    document.addEventListener('visibilitychange', shownOrHidden);
    return () => {
      document.removeEventListener('visibilitychange', shownOrHidden);
      stop();
    };
    // `run` and `stop` read refs alone, so those of the first render serve.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ref = (id: string) => (el: SVGGElement | null) => {
    if (el) els.current.set(id, el);
    else els.current.delete(id);
  };
  /** The square a friend is walked to, where a tap finds them. A sitter is off it, on their seat. */
  const squareOf = (id: string) =>
    drawn.some((p) => p.id === id && p.sat)
      ? undefined
      : walks.current.get(id)?.walk.route.cells.at(-1);
  return { drawn, ref, squareOf };
}
