// Your House seen from the corner (#1015, ADR 0069), shown at /house?view=corner with today's
// saved room. The walls, the floor and the furniture are pictures laid on the grid's stage, the
// figure walks where you tap, around the furniture, with its pet behind it, and the view follows
// it; the pieces do what they do in today's room (#1024). walk.ts and use.ts say where everything
// is; here it is put on the page.
import {
  Suspense,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { Avatar } from '../../avatar/Avatar.tsx';
import { paintPet, petSide } from '../../avatar/figure.ts';
import type { Look } from '../../avatar/looks.ts';
import { AVATAR_BOX } from '../../avatar/paint.ts';
import { shapes, shapesOf, useShapes } from '../../avatar/shapes.ts';
import { BackLink } from '../../ui/BackLink.tsx';
import { Button } from '../../ui/Button.tsx';
import { Reload } from '../../ui/Reload.tsx';
import { PlaceWait } from '../../ui/PlaceWait.tsx';
import { blockedCells, parseLayout, ROOM, STARTER, type Layout, type RoomId } from '../layout.ts';
import { Cozy, PanelDialog } from '../panels.tsx';
import { coziness, toSetOut } from '../cozy.ts';
import { isPanel, TITLES, usePanels, type Panel } from '../usePanels.ts';
import { cellKey, findPath, type Cell } from '../path.ts';
import { DEFS, OPEN_AFTER_MS, STEPS, thingName } from '../uses.ts';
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
  facedDir,
  faceTo,
  FIGURE,
  pose,
  standing,
  timeLeft,
  UNIT,
  walkTo,
  type Pose,
  type Walk,
} from './walk.ts';
import { besideIn, seatOn, SIT_DROP, standsFor } from './use.ts';
import { artOf, pieceAt } from './hit.ts';
import { CornerDecorate } from './CornerDecorate.tsx';
import { useCornerDecorate } from './useCornerDecorate.ts';
import './corner-room.css';

/** Puts the middle of the avatar box's ground at the group's own 0,0. */
const STOOD = `translate(${(-AVATAR_BOX.width / 2) * FIGURE} ${-AVATAR_BOX.feetY * FIGURE}) scale(${FIGURE})`;
/** The lamp's light, across. */
const POOL = 520;

const lowest = (...all: { current: HTMLElement | null }[]) =>
  Math.max(0, ...all.map((ref) => ref.current?.getBoundingClientRect().bottom ?? 0));

/** What of a pose is drawn by React, not set on the elements frame by frame. */
const drawnAs = ({ at, side, flip, pet, moving }: Pose) => ({
  moving,
  on: [Math.round(at[0]), Math.round(at[1])] as const,
  petOn: [Math.round(pet.at[0]), Math.round(pet.at[1])] as const,
  facing: { side, flip },
  petFacing: { side: pet.side, flip: pet.flip },
  petBehind: pet.farther,
});

export function CornerRoom({
  onLoad,
  look,
  panels = {},
  owned = [],
  samples,
  onHeld,
  onNotes,
  onTrophies,
  trophies = false,
}: {
  onLoad: (where: RoomId) => Promise<unknown>;
  look: Look;
  panels?: Partial<Record<Panel, ReactNode>>;
  /** The item ids the player owns, for the furniture they may place. */
  owned?: readonly string[];
  /** The keeper's samples among them, for Decorate to mark (#1249). */
  samples?: readonly string[];
  /** What the room has ever held, for its coziness; without it, none is shown. */
  onHeld?: () => Promise<string[]>;
  /** Friends' notes: any one puts mail in the letterbox. */
  onNotes?: () => Promise<readonly unknown[]>;
  /** Reads the achievements, so `trophies` can say whether any is earned. */
  onTrophies?: () => Promise<unknown>;
  trophies?: boolean;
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

  // Extras the room does without: unread, the shelf and letterbox stay plain and no line shows.
  const [held, setHeld] = useState<number | null>(null);
  const [mail, setMail] = useState(false);
  useEffect(() => {
    let live = true;
    const unreadable = (error: unknown) =>
      console.warn('Part of the room couldn’t be read.', error);
    onHeld?.().then((h) => live && setHeld(h.length), unreadable);
    onNotes?.().then((n) => live && setMail(n.length > 0), unreadable);
    return () => {
      live = false;
    };
  }, [onHeld, onNotes]);
  useEffect(() => {
    void onTrophies?.();
  }, [onTrophies]);

  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus();
    document.title = 'Your House – Waymark';
    return () => {
      document.title = 'Waymark';
    };
  }, []);

  const svg = useRef<SVGSVGElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLAnchorElement>(null);
  const listButton = useRef<HTMLButtonElement>(null);
  const figure = useRef<SVGGElement>(null);
  const pet = useRef<SVGGElement>(null);
  const shadow = useRef<SVGEllipseElement>(null);
  const petShadow = useRef<SVGEllipseElement>(null);
  const emptyHand = useRef<1 | -1>(1);
  const walk = useRef<Walk>(standing(ROOM.door));
  const frame = useRef(0);
  // The square you are on, or walking to.
  const [to, setTo] = useState<Cell>(ROOM.door);
  // What of the walk React draws: the squares the figure and the pet are on now, for what they go
  // behind and in front of, and which way each faces. Set only when one of them changes.
  const [seen, setSeen] = useState(() => drawnAs(pose(standing(ROOM.door))));
  const last = useRef(JSON.stringify(seen));
  // The way the figure is turned where it stands, if not the way it last walked.
  const turned = useRef<Cell | null>(null);
  const seat = useRef<ReturnType<typeof seatOn>>(null);
  const [seated, setSeated] = useState<ReturnType<typeof seatOn>>(null);
  const sit = (on: ReturnType<typeof seatOn>) => {
    seat.current = on;
    setSeated(on);
  };
  // What to do when the walk ends.
  const then = useRef<(() => void) | null>(null);

  // Set on the elements themselves: a frame of walking draws nothing else again.
  const show = () => {
    const el = svg.current;
    const p = pose(walk.current);
    if (!el) return p.moving;
    const { left, width, top, height, bottom } = el.getBoundingClientRect();
    const [x, y] = floorPoint(p.at[0] + 0.5, p.at[1] + 0.5);
    // A bar across the middle of the room (small screens) lies over it, as the buttons at the top
    // then do: the figure is kept between them. In a corner, or under the room, it covers none.
    const under = bar.current?.getBoundingClientRect();
    const middle = left + width / 2;
    const covered =
      under && under.left < middle && under.right > middle && under.top < bottom
        ? { bottom: bottom - under.top, top: Math.max(0, lowest(back, listButton) - top) }
        : {};
    // A sitter can be drawn a way off the square it sat down from (the bed): the view goes there.
    const sat = p.moving ? null : seat.current?.feet;
    const [fx, fy] = sat ?? [x, y];
    el.setAttribute(
      'viewBox',
      viewBoxFor([fx, fy - 100], width, height, ROOM_BOX, covered).join(' '),
    );
    el.toggleAttribute('data-walking', p.moving);
    figure.current?.setAttribute(
      'transform',
      sat ? `translate(${sat[0]} ${sat[1]})` : `translate(${x} ${y + p.bob})`,
    );
    shadow.current?.setAttribute('transform', `translate(${x} ${y}) scale(${UNIT})`);
    // A figure still painted the other way round gets its limbs in the next frame, which runs
    // before the repaint is shown; standing, a repaint is the rest pose already.
    if (figure.current?.dataset.facing === `${p.side} ${p.flip}`)
      for (const [part, transform] of Object.entries(p.limbs))
        figure.current
          .querySelector(`[data-part="${part}"] > g`)
          ?.setAttribute('transform', transform);
    const [px, py] = floorPoint(p.pet.at[0] + 0.5, p.pet.at[1] + 0.5);
    const petX = px + p.pet.beside * emptyHand.current;
    // The hop lifts the pet alone: its shadow stays on the floor under it.
    pet.current?.setAttribute('transform', `translate(${petX} ${py - p.pet.hop})`);
    petShadow.current?.setAttribute('transform', `translate(${petX} ${py}) scale(${UNIT})`);
    const next = drawnAs(turned.current && !p.moving ? { ...p, ...faceTo(turned.current) } : p);
    const key = JSON.stringify(next);
    if (key !== last.current) {
      last.current = key;
      setSeen(next);
    }
    return p.moving;
  };

  const arrived = () => {
    const act = then.current;
    then.current = null;
    act?.();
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
      if (!frame.current) arrived();
    };
    frame.current = requestAnimationFrame(step);
  };

  const {
    elsewhere,
    decorating,
    setDecorating,
    button: decorateButton,
  } = useCornerDecorate(onLoad);
  // What you last went to use: the gold button names it until you walk on or choose another.
  const [used, setUsed] = useState<string | null>(null);
  useEffect(() => {
    // A piece taken away (a sample, #1249): nobody sits on it, now or at the end of the walk.
    const gone = (id?: string | null) => !!id && !layout?.pieces.some((p) => p.id === id);
    if (gone(used)) then.current = null;
    if (gone(seat.current?.id)) sit(null);
    show();
    run();
    const resized = new ResizeObserver(show);
    if (svg.current) resized.observe(svg.current);
    if (bar.current) resized.observe(bar.current);
    const shownOrHidden = () => (document.hidden ? stop() : run());
    document.addEventListener('visibilitychange', shownOrHidden);
    return () => {
      resized.disconnect();
      document.removeEventListener('visibilitychange', shownOrHidden);
      stop();
    };
    // `show`, `run` and `stop` read refs alone, so those of the first render with a room serve.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, decorating]);

  const [lit, setLit] = useState(true);
  const { open, openPanel, closePanel } = usePanels(panels);
  const [say, setSay] = useState('');
  const hush = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(hush.current), []);
  const tell = (line: string) => {
    setSay(line);
    clearTimeout(hush.current);
    hush.current = setTimeout(() => setSay(''), 2500);
  };

  /** Walks to `cell`; false when there is no way. `end` is what to do there. */
  const go = (cell: Cell, end: (() => void) | null = null): boolean => {
    if (!layout) return false;
    const path = findPath(walkable(layout), ahead(walk.current), cell);
    if (!path) return false;
    then.current = end;
    // Any walk, even none at all, gets you up.
    sit(null);
    if (path.length) turned.current = null;
    setTo(cell);
    walk.current = walkTo(walk.current, path);
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      walk.current = arrive(walk.current);
      stop();
    }
    show();
    run();
    if (!pose(walk.current).moving) arrived();
    return true;
  };

  /**
   * Walks to the nearest square a piece can be used from, turns to it and uses it there, or as
   * the walk starts when it is a long one.
   */
  const visit = (id: string) => {
    const p = layout?.pieces.find((q) => q.id === id);
    const def = p && DEFS.get(p.id);
    if (!layout || !p || !def) return;
    const open = walkable(layout);
    const from = ahead(walk.current);
    const best = standsFor(p, def, blockedCells(layout, DEFS))
      .map((s) => ({ ...s, path: findPath(open, from, s.cell) }))
      .filter((s) => s.path)
      .sort((a, b) => (a.path?.length ?? 0) - (b.path?.length ?? 0))[0];
    if (!best) return tell('Can’t get there.');
    setUsed(id);
    const act = () => {
      const on = seatOn(p, def);
      if (on) {
        turned.current = on.dir;
        sit(on);
        show();
      } else if (def.does === 'light') setLit((was) => !was);
      else if (isPanel(def.does) && panels[def.does]) openPanel(def.does);
      else tell(def.line);
    };
    let early = false;
    go(best.cell, () => {
      turned.current = best.toward;
      show();
      if (!early) act();
    });
    // A long walk doesn't keep a panel or a line waiting; a seat and the lamp wait to be reached.
    if (def.does !== 'sit' && def.does !== 'light' && timeLeft(walk.current) > OPEN_AFTER_MS) {
      early = true;
      act();
    }
  };

  // The pet is painted apart from the figure, a square behind, once its shapes are in; a failed
  // file is asked for again, as the figure's are.
  const petId = look.gear.pet;
  const handId = look.gear.hand;
  // Asks for every file of the look, the pet's and the held piece's among them.
  const tried = useShapes(shapesOf(look));
  const petArt = petId ? paintPet(look, shapes.piece(petId), seen.petFacing) : '';
  // A pet never covers what is held: it starts beside the empty hand, as in today's room.
  const petTo = petSide(handId ? shapes.piece(handId) : undefined, look.build);
  useEffect(() => {
    emptyHand.current = petTo;
    show();
    // `show` reads refs alone, so this render's will do.
    // `petId`: a pet just chosen has a new element, with no place yet.
  }, [petTo, petId]);

  // Without its body or head the figure paints nothing, and says nothing: the room says it, until
  // a later try brings them.
  const noFigure = tried && !shapes.figure(look);

  /** Decorate takes the room's place: a walk under way ends first, with nothing left to do. */
  const startDecorating = () => {
    stop();
    then.current = null;
    walk.current = arrive(walk.current);
    setListed(false);
    setDecorating(true);
  };
  /** The changed room stays on screen until you leave; furniture may stand where you stood. */
  const decorated = (room: Layout) => {
    setLayout(room);
    walk.current = standing(ROOM.door);
    turned.current = null;
    sit(null);
    // At the door you have walked on: the gold button names nothing you went to use.
    setUsed(null);
    setTo(ROOM.door);
    setDecorating(false);
  };

  const tap = (e: MouseEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const [x = 0, y = 0, w = 0, h = 0] = (e.currentTarget.getAttribute('viewBox') ?? '')
      .split(' ')
      .map(Number);
    const at = [
      x + ((e.clientX - box.left) / box.width) * w,
      y + ((e.clientY - box.top) / box.height) * h,
    ] as const;
    setListed(false);
    const cell = cellAt(...at);
    const id =
      (layout && scene && pieceAt([...scene.hung, ...scene.standing], ...at)) ??
      (cell && layout && blockedCells(layout, DEFS).get(cellKey(cell)));
    if (id) visit(id);
    else if (cell) {
      setUsed(null);
      if (!go(cell)) tell('Can’t get there.');
    }
  };

  const key = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
      e.preventDefault();
      if (!seen.moving && beside) visit(beside);
      return;
    }
    const d = STEPS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (!d) return;
    e.preventDefault();
    // No room to walk in yet: the walk would be cut off as the room arrives.
    if (!layout) return;
    setUsed(null);
    // A held key keeps only just ahead of the figure, so letting go stops it there.
    const from = e.repeat ? ahead(walk.current) : to;
    // A square off the floor or taken has no way to it: you turn to face it, if you stand still.
    if (!go([from[0] + d[0], from[1] + d[1]]) && !seat.current && !pose(walk.current).moving) {
      turned.current = d;
      show();
    }
  };

  const states = {
    ...(lit && { 'home:lantern': 'lit' }),
    ...(mail && { 'home:letterbox': 'mail' }),
    ...(trophies && { 'home:shelf': 'trophies' }),
  };
  const scene = layout && roomScene(layout, states);
  // Fetched beside the scene's own, for a tap to read.
  for (const p of scene ? [...scene.hung, ...scene.standing] : []) artOf(p.href);
  // What the gold button names: the seat you’re on, or what you face or stand by.
  const beside =
    seated?.id ??
    layout?.pieces.find((p) => p.id === used)?.id ??
    (layout && besideIn(layout, seen.on, facedDir(seen.facing)));
  const near = beside ? DEFS.get(beside) : undefined;
  const things = (layout?.pieces ?? []).flatMap((p) => {
    const def = DEFS.get(p.id);
    return def && def.does !== 'look' ? [def] : [];
  });
  const [listed, setListed] = useState(false);
  const next = held === null ? null : coziness(held).next;
  const closeList = () => {
    setListed(false);
    // Focus goes to the list's button: what was pressed in the list is gone.
    listButton.current?.focus();
  };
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
    noFigure ||
    (!!scene &&
      [scene.floor, scene.walls, ...[...scene.hung, ...scene.standing].map((p) => p.href)].some(
        (href) => pictures[href] === false,
      ));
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
  // A sitter is drawn over a seat seen from the front, and behind one that faces away.
  if (seated) {
    order.splice(order.indexOf(null), 1);
    const at = order.findIndex((p) => p && p !== 'pet' && p.id === seated.id);
    order.splice(seated.dir[0] + seated.dir[1] > 0 ? at + 1 : at, 0, null);
  }
  const fromBehind = !!seated && seen.facing.side === 'back';
  // One path, so shadows that cross are no darker; none for a picture that isn't there.
  const shadows = scene?.standing
    .flatMap((p) => (p.shadow && pictures[p.href] ? [p.shadow] : []))
    .join('');

  if (layout && decorating && elsewhere)
    return (
      <CornerDecorate
        layout={layout}
        owned={owned}
        samples={samples}
        elsewhere={elsewhere}
        pictures={pictures}
        picture={picture}
        onDone={decorated}
        onCancel={() => setDecorating(false)}
      />
    );

  return (
    <>
      <main
        className="corner"
        // Tabbed past, the list would lie over what has the focus. Only the keyboard’s focus closes
        // it: at a pointer’s press it would move what is pressed, such as Reload.
        onFocus={(e) => {
          const list = listButton.current?.parentElement;
          if (e.target.matches(':focus-visible') && !list?.contains(e.target)) setListed(false);
        }}
      >
        <h1 className="corner__title" tabIndex={-1} ref={title}>
          Your House
        </h1>
        <BackLink ref={back} className="corner__back" href="/house">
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
              data-seated={seated && !seen.moving ? 'true' : undefined}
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
                visibility={shown && !seated ? undefined : 'hidden'}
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
                    data-behind={fromBehind || undefined}
                    visibility={ready ? undefined : 'hidden'}
                  >
                    <g
                      // No sitting pose from behind (avatar/figure.ts): the body comes down as far,
                      // and the legs, which the seat hides, aren't drawn.
                      transform={`translate(${(-AVATAR_BOX.width / 2) * FIGURE} ${-AVATAR_BOX.feetY * FIGURE + (fromBehind ? SIT_DROP : 0)})`}
                    >
                      <Avatar
                        look={look}
                        {...seen.facing}
                        shadow={false}
                        pet={false}
                        sit={!!seated}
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
        {/* Laid out only while a failure’s line shows: then all of this is under the room. */}
        <div className="corner__foot">
          {(lost || unread) && (
            <p className="place__loading corner__failed" role="alert">
              {lost
                ? 'The room’s pictures couldn’t be loaded.'
                : 'Your room couldn’t be read, so this one is plain and can’t be decorated.'}{' '}
              Check your connection. <Reload />
            </p>
          )}
          <div
            className="corner__things"
            onKeyDown={(e) => {
              if (e.key === 'Escape' && listed) closeList();
            }}
          >
            {/* Not over a room that isn’t yours, or isn’t all there. */}
            {layout && elsewhere && !unread && !lost && (
              <Button
                ref={decorateButton}
                kind="plain"
                onClick={(e) => {
                  if (e.detail < 2) startDecorating();
                }}
              >
                Decorate
              </Button>
            )}
            <Button
              ref={listButton}
              kind="plain"
              aria-expanded={listed}
              onClick={() => setListed((was) => !was)}
            >
              In this room
            </Button>
            {listed && (
              <nav className="corner__list" aria-label="In this room">
                <ul>
                  {things.map((def) => (
                    <li key={def.id}>
                      <Button
                        kind="plain"
                        onClick={() => {
                          closeList();
                          visit(def.id);
                        }}
                      >
                        {thingName(def)}
                      </Button>
                    </li>
                  ))}
                </ul>
                {next && <p className="corner__next">{toSetOut(next)}</p>}
              </nav>
            )}
          </div>
          <div ref={bar} className="corner__bar">
            <p className="corner__said" role="status">
              {say}
            </p>
            {held !== null && <Cozy n={held} />}
            {/* Keeps the button’s room while there is none, so the view doesn’t jump. */}
            <div className="corner__slot">
              {shown && near && !seen.moving && (
                <Button
                  onClick={() => {
                    setListed(false);
                    visit(near.id);
                  }}
                >
                  {thingName(near)}
                </Button>
              )}
            </div>
          </div>
        </div>
      </main>
      {open && (
        <PanelDialog title={TITLES[open]} onClose={closePanel}>
          <Suspense fallback={null}>{panels[open]}</Suspense>
        </PanelDialog>
      )}
    </>
  );
}
