// Your House seen from the corner (#1015, ADR 0069), shown at /house?view=corner: look only,
// with today's saved room. The walls, the floor and the furniture are pictures laid on the grid's
// stage, the figure walks where you tap, around the furniture, and the view follows it.
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { Avatar } from '../../avatar/Avatar.tsx';
import type { Look } from '../../avatar/looks.ts';
import { AVATAR_BOX } from '../../avatar/paint.ts';
import { BackLink } from '../../ui/BackLink.tsx';
import { Button } from '../../ui/Button.tsx';
import { PlaceWait } from '../../ui/PlaceWait.tsx';
import { parseLayout, ROOM, STARTER, type Layout } from '../layout.ts';
import { findPath, type Cell } from '../path.ts';
import type { Pt } from '../projection.ts';
import { cellAt, floorPoint } from './grid.ts';
import {
  FLOOR_OUTLINE,
  GLOW,
  ROOM_BOX,
  ROOM_OUTLINE,
  roomScene,
  walkable,
  withFigure,
  type Drawn,
} from './pictures.ts';
import { advance, afterStep, SPEED, viewBoxFor } from './view.ts';
import './corner-room.css';

const feet = ([c, r]: Pt) => floorPoint(c + 0.5, r + 0.5);
/** The figure's size on the stage: about a fifth of the view's height. */
const FIGURE = 0.75;
/** The lamp's light, across. */
const POOL = 520;

const STEPS: Record<string, Cell> = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  w: [0, -1],
  s: [0, 1],
  a: [-1, 0],
  d: [1, 0],
};

export function CornerRoom({
  onLoad,
  look,
}: {
  onLoad: (where: 'home') => Promise<unknown>;
  look: Look;
}) {
  // A room that can't be read shows the starter's, and says so: it isn't the player's own.
  const [layout, setLayout] = useState<Layout | null>(null);
  const [unread, setUnread] = useState(false);
  useEffect(() => {
    let live = true;
    onLoad('home').then(
      (raw) => live && setLayout(parseLayout(raw) ?? STARTER),
      (error: unknown) => {
        console.warn('The room couldn’t be read; showing the starter’s.', error);
        if (!live) return;
        setLayout(STARTER);
        setUnread(true);
      },
    );
    return () => {
      live = false;
    };
  }, [onLoad]);

  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus();
    document.title = 'Your House – Waymark';
    return () => {
      document.title = 'Waymark';
    };
  }, []);

  const svg = useRef<SVGSVGElement>(null);
  const figure = useRef<SVGGElement>(null);
  const walk = useRef<{ at: Pt; path: readonly Cell[]; frame: number }>({
    at: ROOM.door,
    path: [],
    frame: 0,
  });
  // The square you are on, or walking to.
  const [to, setTo] = useState<Cell>(ROOM.door);
  // The square the figure is on now, also mid-walk: what it goes behind and in front of.
  const [on, setOn] = useState<Cell>(ROOM.door);

  // Set on the elements themselves: a frame of walking draws nothing else again.
  const show = () => {
    const el = svg.current;
    if (!el) return;
    const [x, y] = feet(walk.current.at);
    figure.current?.setAttribute('transform', `translate(${x} ${y})`);
    const [c = 0, r = 0] = walk.current.at.map(Math.round);
    // The same cell kept: nothing is drawn again until the figure reaches another square.
    setOn((was) => (was[0] === c && was[1] === r ? was : [c, r]));
    const { width, height } = el.getBoundingClientRect();
    el.setAttribute('viewBox', viewBoxFor([x, y - 100], width, height, ROOM_BOX).join(' '));
  };

  useEffect(() => {
    const state = walk.current;
    show();
    const observer = new ResizeObserver(show);
    if (svg.current) observer.observe(svg.current);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(state.frame);
      state.frame = 0;
    };
  }, [layout]);

  const go = (cell: Cell) => {
    if (!layout) return;
    const state = walk.current;
    const from = state.path[0] ?? (state.at as Cell);
    const path = findPath(walkable(layout), from, cell);
    if (!path) return;
    setTo(cell);
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      state.at = cell;
      state.path = [];
      show();
      return;
    }
    state.path = afterStep(state.path, path);
    if (state.frame) return;
    let last: number | null = null;
    const step = (now: number) => {
      // A tab that was away doesn't leap: at most a tenth of a second at once.
      const passed = last === null ? 0 : Math.min(now - last, 100);
      last = now;
      Object.assign(state, advance(state.at, state.path, (SPEED * passed) / 1000));
      show();
      state.frame = state.path.length ? requestAnimationFrame(step) : 0;
    };
    state.frame = requestAnimationFrame(step);
  };

  const tap = (e: MouseEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const [x = 0, y = 0, w = 0, h = 0] = (e.currentTarget.getAttribute('viewBox') ?? '')
      .split(' ')
      .map(Number);
    const cell = cellAt(
      x + ((e.clientX - box.left) / box.width) * w,
      y + ((e.clientY - box.top) / box.height) * h,
    );
    if (cell) go(cell);
  };

  const key = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const d = STEPS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (!d) return;
    e.preventDefault();
    // No room to walk in yet: the walk would be cut off as the room arrives.
    if (!layout) return;
    // A square off the floor or taken has no way to it, so nothing happens.
    go([to[0] + d[0], to[1] + d[1]]);
  };

  const scene = layout && roomScene(layout);
  // Each picture by its address: in (true) or failed (false). A failed one is hidden, or the
  // browser stretches its broken-picture icon over the room.
  const [pictures, setPictures] = useState<Record<string, boolean>>({});
  const picture = (href: string) => ({
    href,
    visibility: pictures[href] === false ? 'hidden' : undefined,
    onLoad: () => setPictures((all) => ({ ...all, [href]: true })),
    onError: () => setPictures((all) => ({ ...all, [href]: false })),
  });
  // The figure waits for the walls and the floor, so it never stands in the dark.
  const ready = !!scene && scene.floor in pictures && scene.walls in pictures;
  const shown = !!scene && !!pictures[scene.floor] && !!pictures[scene.walls];
  const lost =
    !!scene &&
    [scene.floor, scene.walls, ...[...scene.hung, ...scene.standing].map((p) => p.href)].some(
      (href) => pictures[href] === false,
    );
  const [boxX, boxY, boxW, boxH] = ROOM_BOX;
  const piece = ({ id, href, box: [x, y, width, height], state }: Drawn) => (
    <image
      key={id}
      data-piece={id}
      data-state={state}
      {...picture(href)}
      // Nothing hangs or stands on a room that isn't there.
      {...(!shown && { visibility: 'hidden' })}
      x={x}
      y={y}
      width={width}
      height={height}
    />
  );
  const order = scene ? withFigure(scene.standing, on) : [];
  // One path, so shadows that cross are no darker; none for a picture that isn't there.
  const shadows = scene?.standing
    .flatMap((p) => (p.shadow && pictures[p.href] ? [p.shadow] : []))
    .join('');

  return (
    <main className="corner">
      <h1 className="corner__title" tabIndex={-1} ref={title}>
        Your House
      </h1>
      <BackLink className="corner__back" href="/house">
        ← Back to your house
      </BackLink>
      <div
        className="corner__room"
        role="group"
        aria-label="Your room, seen from the corner. Tap the floor, or use the arrow keys, to walk."
        aria-busy={!layout}
        tabIndex={0}
        onKeyDown={key}
      >
        {scene && (
          <svg
            ref={svg}
            className="corner__scene"
            data-at={to.join(',')}
            onClick={tap}
            aria-hidden="true"
          >
            <clipPath id="corner-outline">
              <polygon points={ROOM_OUTLINE} />
            </clipPath>
            <image {...picture(scene.floor)} x={boxX} y={boxY} width={boxW} height={boxH} />
            <image {...picture(scene.walls)} x={boxX} y={boxY} width={boxW} height={boxH} />
            <image
              {...picture(GLOW)}
              // Light with no room under it would be all there is to see.
              {...(!shown && { visibility: 'hidden' })}
              clipPath="url(#corner-outline)"
              x={(scene.light?.[0] ?? 0) - POOL / 2}
              y={(scene.light?.[1] ?? 0) - POOL / 2}
              width={POOL}
              height={POOL}
              opacity={scene.light ? 1 : 0}
            />
            {scene.hung.map(piece)}
            {order.flatMap((p) => (p?.flat ? [piece(p)] : []))}
            <clipPath id="corner-floor">
              <polygon points={FLOOR_OUTLINE} />
            </clipPath>
            {shown && shadows && (
              <path d={shadows} clipPath="url(#corner-floor)" fill="#2a1810" fillOpacity={0.22} />
            )}
            {order.map((p) =>
              p ? (
                !p.flat && piece(p)
              ) : (
                <g key="figure" ref={figure} visibility={ready ? undefined : 'hidden'}>
                  <g
                    transform={`translate(${(-AVATAR_BOX.width / 2) * FIGURE} ${-AVATAR_BOX.feetY * FIGURE})`}
                  >
                    <Avatar
                      look={look}
                      width={AVATAR_BOX.width * FIGURE}
                      height={(AVATAR_BOX.height + 10) * FIGURE}
                    />
                  </g>
                </g>
              ),
            )}
          </svg>
        )}
      </div>
      {/* Outside the room: a busy group holds back what its live regions say. */}
      {/* The alert has its own way to reload, and would cover this one. */}
      {!ready && !lost && !unread && (
        <PlaceWait of="answer" className="place__loading corner__loading">
          Opening the doors…
        </PlaceWait>
      )}
      {(lost || unread) && (
        <p className="place__loading corner__failed" role="alert">
          {lost
            ? 'The room’s pictures couldn’t be loaded.'
            : 'Your room couldn’t be read, so this one is plain.'}{' '}
          Check your connection.{' '}
          <Button kind="plain" onClick={() => window.location.reload()}>
            Reload
          </Button>
        </p>
      )}
    </main>
  );
}
