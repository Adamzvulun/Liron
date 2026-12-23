// Your House seen from the corner (#1015, ADR 0069), shown at /house?view=corner: look only,
// with today's saved room. The walls, the floor and the furniture are pictures laid on the grid's
// stage, the figure walks where you tap, around the furniture, with its pet behind it, and the
// view follows it. walk.ts says where everything is; here it is put on the page.
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { Figure } from '../../avatar/Figure.tsx';
import { paintPet } from '../../avatar/figure.ts';
import type { Look } from '../../avatar/looks.ts';
import { AVATAR_BOX } from '../../avatar/paint.ts';
import { shapes } from '../../avatar/shapes.ts';
import { BackLink } from '../../ui/BackLink.tsx';
import { Button } from '../../ui/Button.tsx';
import { PlaceWait } from '../../ui/PlaceWait.tsx';
import { parseLayout, ROOM, STARTER, type Layout } from '../layout.ts';
import { findPath, type Cell } from '../path.ts';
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
import { viewBoxFor } from './view.ts';
import {
  advance,
  ahead,
  arrive,
  FIGURE,
  pose,
  standing,
  UNIT,
  walkTo,
  type Pose,
  type Walk,
} from './walk.ts';
import './corner-room.css';

/** Puts the middle of the avatar box's ground at the group's own 0,0. */
const STOOD = `translate(${(-AVATAR_BOX.width / 2) * FIGURE} ${-AVATAR_BOX.feetY * FIGURE}) scale(${FIGURE})`;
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

/** What of a pose is drawn by React, not set on the elements frame by frame. */
const drawnAs = ({ at, side, flip, pet }: Pose) => ({
  on: [Math.round(at[0]), Math.round(at[1])] as const,
  petOn: [Math.round(pet.at[0]), Math.round(pet.at[1])] as const,
  facing: { side, flip },
  petFacing: { side: pet.side, flip: pet.flip },
  // Farther from the eye than the figure: on a shared square it is drawn first.
  petBehind: pet.at[0] + pet.at[1] < at[0] + at[1],
});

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
  const pet = useRef<SVGGElement>(null);
  const shadow = useRef<SVGEllipseElement>(null);
  const petShadow = useRef<SVGEllipseElement>(null);
  const walk = useRef<Walk>(standing(ROOM.door));
  const frame = useRef(0);
  // The square you are on, or walking to.
  const [to, setTo] = useState<Cell>(ROOM.door);
  // What of the walk React draws: the squares the figure and the pet are on now, for what they go
  // behind and in front of, and which way each faces. Set only when one of them changes.
  const [seen, setSeen] = useState(() => drawnAs(pose(standing(ROOM.door))));
  const last = useRef(JSON.stringify(seen));

  // Set on the elements themselves: a frame of walking draws nothing else again.
  const show = () => {
    const el = svg.current;
    const p = pose(walk.current);
    if (!el) return p.moving;
    const { width, height } = el.getBoundingClientRect();
    const [x, y] = floorPoint(p.at[0] + 0.5, p.at[1] + 0.5);
    el.setAttribute('viewBox', viewBoxFor([x, y - 100], width, height, ROOM_BOX).join(' '));
    el.toggleAttribute('data-walking', p.moving);
    figure.current?.setAttribute('transform', `translate(${x} ${y + p.bob})`);
    shadow.current?.setAttribute('transform', `translate(${x} ${y}) scale(${UNIT})`);
    // A figure still painted the other way round gets its limbs in the next frame, which runs
    // before the repaint is shown; standing, a repaint is the rest pose already.
    if (figure.current?.dataset.facing === `${p.side} ${p.flip}`)
      for (const [part, transform] of Object.entries(p.limbs))
        figure.current
          .querySelector(`[data-part="${part}"] > g`)
          ?.setAttribute('transform', transform);
    const [px, py] = floorPoint(p.pet.at[0] + 0.5, p.pet.at[1] + 0.5);
    // The hop lifts the pet alone: its shadow stays on the floor under it.
    pet.current?.setAttribute('transform', `translate(${px + p.pet.beside} ${py - p.pet.hop})`);
    petShadow.current?.setAttribute(
      'transform',
      `translate(${px + p.pet.beside} ${py}) scale(${UNIT})`,
    );
    const next = drawnAs(p);
    const key = JSON.stringify(next);
    if (key !== last.current) {
      last.current = key;
      setSeen(next);
    }
    return p.moving;
  };

  const stop = () => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
  };
  // Frames run only while someone walks in a tab that is looked at.
  const run = () => {
    if (frame.current || document.hidden || !pose(walk.current).moving) return;
    let before: number | null = null;
    const step = (now: number) => {
      walk.current = advance(walk.current, before === null ? 0 : now - before);
      before = now;
      frame.current = show() ? requestAnimationFrame(step) : 0;
    };
    frame.current = requestAnimationFrame(step);
  };

  useEffect(() => {
    show();
    run();
    const resized = new ResizeObserver(show);
    if (svg.current) resized.observe(svg.current);
    const shownOrHidden = () => (document.hidden ? stop() : run());
    document.addEventListener('visibilitychange', shownOrHidden);
    return () => {
      resized.disconnect();
      document.removeEventListener('visibilitychange', shownOrHidden);
      stop();
    };
    // `show`, `run` and `stop` read refs alone, so those of the first render with a room serve.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout]);

  const go = (cell: Cell) => {
    if (!layout) return;
    const path = findPath(walkable(layout), ahead(walk.current), cell);
    if (!path) return;
    setTo(cell);
    walk.current = walkTo(walk.current, path);
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      walk.current = arrive(walk.current);
      stop();
    }
    show();
    run();
  };

  // The pet is painted apart from the figure, a square behind, once its shapes are in.
  const petId = look.gear.pet;
  const [petIn, setPetIn] = useState('');
  useEffect(() => {
    let live = true;
    if (petId) void shapes.load([petId]).then(() => live && setPetIn(petId));
    return () => {
      live = false;
    };
  }, [petId]);
  const petArt =
    petId && (petIn === petId || shapes.ready([petId]))
      ? paintPet(look, shapes.piece(petId), seen.petFacing)
      : '';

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
    // A held key keeps only just ahead of the figure, so letting go stops it there.
    const from = e.repeat ? ahead(walk.current) : to;
    // A square off the floor or taken has no way to it, so nothing happens.
    go([from[0] + d[0], from[1] + d[1]]);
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
  const order = scene
    ? withFigure(scene.standing, seen.on, petId ? seen.petOn : undefined, seen.petBehind)
    : [];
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
            {order.flatMap((p) => (p && p !== 'pet' && p.flat ? [piece(p)] : []))}
            <clipPath id="corner-floor">
              <polygon points={FLOOR_OUTLINE} />
            </clipPath>
            {shown && shadows && (
              <path d={shadows} clipPath="url(#corner-floor)" fill="#2a1810" fillOpacity={0.22} />
            )}
            {/* The figure's own, which stays on the floor while the figure rises and falls. No clip:
                it would move with the ellipse's transform, and the figure keeps to the floor. */}
            <ellipse
              ref={shadow}
              data-shadow=""
              visibility={shown ? undefined : 'hidden'}
              cx={4}
              cy={4}
              rx={66}
              ry={14}
              fill="#2a1810"
              fillOpacity={0.3}
            />
            {petId && (
              <ellipse
                ref={petShadow}
                data-pet-shadow=""
                visibility={shown && petArt ? undefined : 'hidden'}
                cx={4}
                cy={4}
                rx={38}
                ry={9}
                fill="#2a1810"
                fillOpacity={0.3}
              />
            )}
            {order.map((p) => {
              if (p === 'pet')
                return (
                  <g key="pet" ref={pet} data-pet="" visibility={ready ? undefined : 'hidden'}>
                    <g transform={STOOD} dangerouslySetInnerHTML={{ __html: petArt }} />
                  </g>
                );
              if (p) return !p.flat && piece(p);
              return (
                <g
                  key="figure"
                  ref={figure}
                  data-facing={`${seen.facing.side} ${seen.facing.flip}`}
                  visibility={ready ? undefined : 'hidden'}
                >
                  <g
                    transform={`translate(${(-AVATAR_BOX.width / 2) * FIGURE} ${-AVATAR_BOX.feetY * FIGURE})`}
                  >
                    <Figure
                      look={look}
                      {...seen.facing}
                      shadow={false}
                      pet={false}
                      width={AVATAR_BOX.width * FIGURE}
                      height={(AVATAR_BOX.height + 10) * FIGURE}
                    />
                  </g>
                </g>
              );
            })}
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
