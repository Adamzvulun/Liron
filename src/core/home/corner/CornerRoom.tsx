// Your House and its roof seen from the corner (#1015, #1027, ADR 0069), shown at
// /house and on a visit, with the saved rooms. The walls, the floor and the furniture are
// pictures laid on the grid's stage, the
// figure walks where you tap, around the furniture, with its pet behind it, and the view follows
// it; the pieces do what §5 of the-home.md says (#1024). walk.ts and use.ts say where everything
// is; here it is put on the page.
import {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { paintPet, petSide } from '../../avatar/figure.ts';
import type { Look } from '../../avatar/looks.ts';
import { AVATAR_BOX } from '../../avatar/paint.ts';
import { shapes, shapesOf, useShapes, useTryAgain } from '../../avatar/shapes.ts';
import { useTitle } from '../../useTitle.ts';
import { stoodAt, stoodIn } from '../../messages/lastPlace.ts';
import { BackLink } from '../../ui/BackLink.tsx';
import { Button } from '../../ui/Button.tsx';
import { Reload } from '../../ui/Reload.tsx';
import { StillSaving } from '../savesFirst.ts';
import { useMedia } from '../../useMedia.ts';
import { reloadWarning } from '../../ui/useSaveFirst.ts';
import { PlaceWait } from '../../ui/PlaceWait.tsx';
import {
  isFloor,
  blockedCells,
  parseLayout,
  STARTER,
  type Layout,
  type PieceDef,
  type RoomId,
} from '../layout.ts';
import { Cozy, PanelDialog } from '../panels.tsx';
import { coziness, toSetOut } from '../cozy.ts';
import { isPanel, TITLES, usePanels, type Panel } from '../usePanels.ts';
import { cellKey, findPath, type Cell, type Open } from '../path.ts';
import { DEFS, OPEN_AFTER_MS, STEPS, thingName, USES, VISITING } from '../uses.ts';
import type { Standing } from '../liveLink.ts';
import { guardPage, guardTap, meantForDialog } from '../../player/useDialogFocus.ts';
import { Figure } from './Figure.tsx';
import { seatAll, sitAt, type Places } from './friends.ts';
import { useFriends, type Friend } from './useFriends.ts';
import { cellAt, floorPoint, HALF_H, HALF_W } from './grid.ts';
import { GLOW, roomScene, walkable, withFigure, type Drawn } from './pictures.ts';
import { PLACES } from './places.ts';
import { useExtras, type Extras } from './useExtras.ts';
import { useLookLine } from './useLookLine.ts';
import { useSaid, type News } from './useNews.ts';
import { middleOf, uprightHeight, viewBoxFor, type Box } from './view.ts';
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
  TOP,
} from './walk.ts';
import { besideIn, pickStand, seatOn, standsFor } from './use.ts';
import { artOf, pieceAt, REACH, SMALL, SMALL_REACH, within } from './hit.ts';
import { CornerDecorate } from './CornerDecorate.tsx';
import { cellName } from './decorate.ts';
import { pendingSave, sendRoom, usePending, useLanded, useLostSave } from './lostSave.ts';
import { ROOF_OPENED, ROOF_YOURS, UNREAD_ROOF, UNREAD_ROOF_TOO, useTold } from '../useRoof.ts';
import { useCornerDecorate } from './useCornerDecorate.ts';
import { MessageIcon } from '../../messages/MessageIcon.tsx';
import './corner-room.css';

/** Where the room is seen from farther and dragged by finger: an upright phone or tablet. */
const UPRIGHT_BY_FINGER = '(orientation: portrait) and (pointer: coarse)';
/** A finger that has moved this far, screen px, is dragging, not tapping. */
const DRAG = 8;

/** As fast as a walk moves the view, stage px a ms. */
const PACE = (TOP * Math.hypot(HALF_W, HALF_H)) / 1000;

/** The most the view moves in a frame, on the stage: what following a walk takes. */
const GLIDE = 8;
const reducedMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Puts the middle of the avatar box's ground at the group's own 0,0. */
const STOOD = `translate(${(-AVATAR_BOX.width / 2) * FIGURE} ${-AVATAR_BOX.feetY * FIGURE}) scale(${FIGURE})`;
const NOBODY: readonly Friend[] = [];
type Sat = (NonNullable<ReturnType<typeof seatOn>> & { unsaid?: boolean }) | null;
/** The lamp's light, across. */
const POOL = 520;

/** How much taller the bar would be with the gold button’s place in it (corner-room.css). */
function unshown(bar: HTMLElement | null) {
  const place = bar?.querySelector<HTMLElement>('.corner__button-room');
  if (!bar || !place) return 0;
  const slot = bar.querySelector<HTMLElement>('.corner__slot')?.offsetHeight ?? 0;
  const gap = parseFloat(getComputedStyle(bar).rowGap) || 0;
  return place.offsetHeight + gap - (slot && slot + gap);
}

const lowest = (...all: { current: HTMLElement | null }[]) =>
  Math.max(0, ...all.map((ref) => ref.current?.getBoundingClientRect().bottom ?? 0));

/** Under this the list is no list: better over a button than gone. */
const LIST_LEAST = 96;

/** The open list starts under the ways out and ends over the gold button (#1332). */
function fit(list: HTMLElement, ways: HTMLElement | null, gold: Element | null | undefined) {
  list.style.margin = '';
  const box = list.getBoundingClientRect();
  // Only what is in its column: on a wide screen the list is beside them.
  const beside = (el: Element) => {
    const r = el.getBoundingClientRect();
    return r.right > box.left && r.left < box.right ? r : null;
  };
  // Its column ends where its own room does, whatever its length now.
  const end = list.parentElement?.getBoundingClientRect().bottom ?? box.bottom;
  const lowestWay = Math.max(0, ...[...(ways?.children ?? [])].map((w) => beside(w)?.bottom ?? 0));
  const under = Math.max(0, Math.min(lowestWay + 8 - box.top, end - box.top - LIST_LEAST));
  list.style.marginTop = `${under}px`;
  const button = gold && beside(gold);
  if (!button) return;
  const over = end + 8 - button.top;
  if (over > 0 && end - over - (box.top + under) >= LIST_LEAST)
    list.style.marginBottom = `${over}px`;
}

/** A warning that nothing is saved starts in sight, in a strip too small for all of it. */
const startInSight = (el: HTMLElement | null) => {
  // After `Reload`'s own look at its button.
  if (el) requestAnimationFrame(() => el.scrollIntoView({ block: 'start' }));
};
/** The list opens with its first thing in sight, also in a strip that scrolls (large text). */
const showFirst = (list: HTMLElement | null) => {
  // After `fit` has set its margins.
  if (list)
    requestAnimationFrame(() => list.querySelector('button')?.scrollIntoView({ block: 'nearest' }));
};
const warning = (lesson: string) => (
  <span ref={startInSight} className="corner__unsaved">
    {reloadWarning(lesson)}{' '}
  </span>
);

/** What of a pose is drawn by React, not set on the elements frame by frame. */
const drawnAs = ({ at, side, flip, pet, moving }: Pose) => ({
  moving,
  on: [Math.round(at[0]), Math.round(at[1])] as const,
  petOn: [Math.round(pet.at[0]), Math.round(pet.at[1])] as const,
  facing: { side, flip },
  petFacing: { side: pet.side, flip: pet.flip },
  petBehind: pet.farther,
});

/** Its holder gives it `key={where}`: a climb starts everything afresh at the other room's door. */
export function CornerRoom({
  where = 'home',
  elsewhere = null,
  roofUnread,
  roofLine = '',
  roofAsked = false,
  onSave,
  onReread,
  notice,
  onDecorated,
  onStep,
  over,
  note,
  sampleRoof,
  extras,
  onLoad,
  look,
  panels = {},
  owned = [],
  samples,
  traded,
  onHeld,
  onNotes,
  onOffers,
  onTrophies,
  trophies = false,
  friends = NOBODY,
  onMove,
  whoIsHome,
  news,
  visit: visiting,
  more,
}: {
  where?: RoomId;
  /** What is in the player's other room. Without it there is no Decorate: null while it is being
   * read, 'unread' when it can't be, which is said here. */
  elsewhere?: readonly string[] | 'unread' | null;
  /** The roof couldn’t be read, or not yet, so `elsewhere` is only what may be up there. */
  roofUnread?: boolean | 'loading';
  /** Why the roof isn’t here: it stays said for as long as that is so. */
  roofLine?: string;
  /** The player has asked for the roof again, so its answer is said whatever else is. */
  roofAsked?: boolean;
  /** Saves a decorated room (§6). */
  onSave?: (room: Layout, where: RoomId) => Promise<void>;
  /** A round with samples was saved: read the rooms again (#1249). */
  onReread?: () => void;
  /** Lines and cards of the app's own, under the room: it covers none of them. */
  notice?: ReactNode;
  /** You walked on or pressed Decorate: an older line is done with. */
  onStep?: () => void;
  /** The room as Decorate left it, to be shown again after a climb. */
  onDecorated?: (room: Layout) => void;
  /** Lies over the room (the roof's offer). */
  over?: ReactNode;
  /** A line that stays until you walk or climb. */
  note?: string;
  /** The keeper's sample of a roof that isn't open (#1249): said where the coziness is. */
  sampleRoof?: boolean;
  extras?: Extras;
  onLoad: (where: RoomId) => Promise<unknown>;
  look: Look;
  panels?: Partial<Record<Panel, ReactNode>>;
  /** The item ids the player owns, for the furniture they may place. */
  owned?: readonly string[];
  /** The keeper's samples among them, for Decorate to mark (#1249). */
  samples?: readonly string[];
  /** Which owned items came by trade: they make no room cozier (#1947). */
  traded?: readonly string[] | undefined;
  /** What the room has ever held, for its coziness; without it, none is shown. */
  onHeld?: () => Promise<string[]>;
  /** Friends' notes: any one puts mail in the letterbox. */
  onNotes?: () => Promise<readonly unknown[]>;
  /** Is a friend's offer of a trade waiting (#1948)? It puts mail there too. */
  onOffers?: (() => Promise<boolean>) | undefined;
  /** Reads the achievements, so `trophies` can say whether any is earned. */
  onTrophies?: () => Promise<unknown>;
  trophies?: boolean;
  /** Friends in this room, live (§17, #1026): walking through them is fine. */
  friends?: readonly Friend[];
  /** Hears where you are, whenever it changes, for the friends in the house. */
  onMove?: (spot: Standing) => void;
  /** Who else is home, written under the room. */
  whoIsHome?: string;
  /** Who has come or gone, for a screen reader. */
  news?: readonly News[];
  /** A friend's house: named theirs, only `panels` open, and nothing to decorate. */
  visit?: { name: string; titles: Partial<Record<Panel, string>> };
  /** More buttons under the way back: the stairs. */
  more?: ReactNode;
}) {
  const place = PLACES[where];
  const { grid, door, box } = place;
  const whose = visiting ? `${visiting.name}’s` : 'Your';
  const heading = `${whose} ${where === 'roof' ? 'roof' : visiting ? 'house' : 'House'}`;
  const uses = visiting ? VISITING : USES;
  // A room that can't be read shows walls and floor, and says so: no furniture is made up (#1387).
  const [landedRoom, setLayout] = useState<Layout | null>(null);
  const [unreadHere, setUnread] = useState<boolean | 'saving'>(false);
  // A save on its way is the room shown (#1441); should it fail, the last that landed is.
  const coming = usePending(where);
  const layout = (!visiting && !unreadHere && landedRoom && coming) || landedRoom;
  const wasRead = useRef(false);
  useEffect(() => {
    let live = true;
    onLoad(where).then(
      (raw) => {
        if (!live) return;
        wasRead.current = true;
        setUnread(false);
        setLayout(parseLayout(raw) ?? STARTER);
      },
      (error: unknown) => {
        console.warn('The room couldn’t be read.', error);
        // A later read that failed keeps the room that was read; before one, an empty one.
        if (!live || wasRead.current) return;
        setLayout({ ...STARTER, pieces: [] });
        setUnread(error instanceof StillSaving ? 'saving' : true);
      },
    );
    return () => {
      live = false;
    };
  }, [onLoad, where]);
  const unread = unreadHere || elsewhere === 'unread';

  // A holder that keeps the extras across a climb hands them in; else they are read here.
  const own = useExtras(
    extras ? undefined : onHeld,
    extras ? undefined : onNotes,
    extras ? undefined : onTrophies,
    traded,
    extras ? undefined : onOffers,
  );
  const { held, mail, offer: offered, saved } = extras ?? own;
  const [cozier, setCozier] = useState('');

  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus();
  }, []);
  useTitle(heading);
  const theirs = !!visiting;
  useEffect(
    () => stoodIn(theirs ? `A friend’s ${where === 'roof' ? 'roof' : 'house'}` : heading),
    [theirs, where, heading],
  );

  const svg = useRef<SVGSVGElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const ways = useRef<HTMLDivElement>(null);
  const listButton = useRef<HTMLButtonElement>(null);
  // A friend's house, on a small screen: whose it is, said where the title would be.
  const whoseLine = useRef<HTMLParagraphElement>(null);
  const figure = useRef<SVGGElement>(null);
  const pet = useRef<SVGGElement>(null);
  const shadow = useRef<SVGEllipseElement>(null);
  const petShadow = useRef<SVGEllipseElement>(null);
  const emptyHand = useRef<1 | -1>(1);
  const walk = useRef<Walk>(standing(door));
  const frame = useRef(0);
  // How far the view looks from your square, onto the seat, and the frame that takes it there.
  const aside = useRef<readonly [number, number]>([0, 0]);
  const glide = useRef(0);
  // Upright (#1473), `dragTo` is where a finger has slid the view, until the next walk; `middle`
  // is what it shows now.
  const byFinger = useMedia(UPRIGHT_BY_FINGER);
  const uprightNow = useRef(byFinger);
  const dragTo = useRef<readonly [number, number] | null>(null);
  const middle = useRef<readonly [number, number]>([0, 0]);
  // Where `middle` is when the view follows the figure, and the frame that takes it back there.
  const home = useRef<readonly [number, number]>([0, 0]);
  const back = useRef(0);
  // When and where the last tap of a finger was.
  const lastTap = useRef<readonly [number, number, number]>([-Infinity, 0, 0]);
  // The square you are on, or walking to.
  const [to, setTo] = useState<Cell>(door);
  // What of the walk React draws: the squares the figure and the pet are on now, for what they go
  // behind and in front of, and which way each faces. Set only when one of them changes.
  const [seen, setSeen] = useState(() => drawnAs(pose(standing(door))));
  const last = useRef(JSON.stringify(seen));
  // The way the figure is turned where it stands, if not the way it last walked.
  const turned = useRef<Cell | null>(null);
  const seat = useRef<Sat>(null);
  const [seated, setSeated] = useState<Sat>(null);
  const [places] = useState<Places>(() => new Map());
  /** Sits you on `on`, or gets you up; false when the seat has all it holds. */
  const sit = (on: Sat) => {
    if (!on) places.delete('');
    const feet = on && sitAt(places, '', on);
    const mine = on && feet ? { ...on, feet } : null;
    seat.current = mine;
    setSeated(mine);
    return !!mine;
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
    const halfway = left + width / 2;
    const covered =
      under && under.left < halfway && under.right > halfway && under.top < bottom
        ? {
            bottom: bottom - under.top,
            kept: bottom - under.top + unshown(bar.current),
            top: Math.max(0, lowest(ways, listButton, whoseLine) - top),
          }
        : {};
    // A sitter can be drawn a way off the square it sat down from (the bed): the view goes there.
    const sat = p.moving ? null : seat.current?.feet;
    // It goes there no faster than it follows a walk: GLIDE stage px a frame.
    const [ax, ay] = aside.current;
    const [dx, dy] = sat ? [sat[0] - x - ax, sat[1] - y - ay] : [-ax, -ay];
    const far = Math.hypot(dx, dy);
    const part = far <= GLIDE || reducedMotion() ? 1 : GLIDE / far;
    aside.current = [ax + dx * part, ay + dy * part];
    const [fx, fy] = [x + aside.current[0], y + aside.current[1]];
    const byHand = uprightNow.current;
    // By finger, the view is held to the room itself, so a drag stays on it. The gold button's
    // place is counted in the distance while it isn't there, so that stays.
    const upright = (focus: readonly [number, number]) =>
      viewBoxFor(focus, width, height, place.span, {
        ...covered,
        shows: uprightHeight(place.span, width, height, {
          top: covered.top,
          bottom: covered.kept,
        }),
      });
    let view: Box;
    if (byHand) {
      const own = upright([fx, fy - 100]);
      home.current = middleOf(own, height, covered);
      view = dragTo.current ? upright(dragTo.current) : own;
      middle.current = middleOf(view, height, covered);
    } else
      view = viewBoxFor([fx, fy - 100], width, height, box, {
        ...covered,
        fill: place.fill,
        floorEnd: floorPoint(grid.cols, grid.rows)[1],
      });
    el.setAttribute('viewBox', view.join(' '));
    // A walk's own frames carry it on; standing, it asks for its own.
    cancelAnimationFrame(glide.current);
    if (part < 1 && !p.moving) glide.current = requestAnimationFrame(show);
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

  const viewNow = () =>
    (svg.current?.getAttribute('viewBox') ?? '0 0 0 0').split(' ').map(Number) as unknown as Box;
  useLayoutEffect(() => {
    uprightNow.current = byFinger;
    show();
    // `show` reads refs alone, so this render's will do.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [byFinger]);

  /** The view goes back from where a finger left it, no faster than a walk moves it (#1473). */
  const comeBack = () => {
    let before: number | null = null;
    const step = (now: number) => {
      const by = PACE * (before === null ? 0 : Math.min(now - before, 100));
      before = now;
      const [mx, my] = middle.current;
      const [hx, hy] = home.current;
      const far = Math.hypot(hx - mx, hy - my);
      // Not let go mid-walk: the step it takes over at would be two in one.
      const there = !uprightNow.current || (far <= by && !pose(walk.current).moving);
      const part = far > by ? by / far : 1;
      dragTo.current = there ? null : [mx + (hx - mx) * part, my + (hy - my) * part];
      show();
      back.current = there ? 0 : requestAnimationFrame(step);
    };
    back.current = requestAnimationFrame(step);
  };

  const arrived = () => {
    const act = then.current;
    then.current = null;
    act?.();
  };

  const stop = () => {
    cancelAnimationFrame(frame.current);
    cancelAnimationFrame(glide.current);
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

  const { decorating, setDecorating, button: decorateButton, wayOutRef } = useCornerDecorate();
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
      // Cut short, the view follows the figure again.
      if (back.current) {
        cancelAnimationFrame(back.current);
        back.current = 0;
        dragTo.current = null;
      }
    };
    // `show`, `run` and `stop` read refs alone, so those of the first render with a room serve.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, decorating]);

  const [lit, setLit] = useState(true);
  const lamp = useRef(true);
  // What only a screen reader needs to be told (#1387): your own doings, and friends'.
  const [heard, hear] = useSaid();
  // An arrow held down has moved you: where you are is said when it is let go.
  const holding = useRef(false);
  const { open, openPanel, closePanel } = usePanels(panels);
  // The panel's own name, never a friend's title for it (#1555).
  useEffect(() => (open ? stoodAt(TITLES[open]) : undefined), [open]);
  const [say, setSay] = useState('');
  // Apart, so a line that comes second leaves the first as it is, and it isn't read again.
  const [lostRoom, hushRoom] = useTold(cozier, decorating);
  const [noted, hushNoted] = useTold(note ?? '', decorating);
  const [roofTold] = useTold(roofLine, decorating);
  const hush = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(hush.current), []);
  const tell = (line: string) => {
    setSay(line);
    clearTimeout(hush.current);
    hush.current = setTimeout(() => setSay(''), 2500);
  };

  /** Where you can walk: a friend who isn't home stands in the way. */
  const floorOf = (room: Layout): Open => {
    const open = walkable(room, grid);
    const host = friends.find((f) => f.still)?.at;
    // You may have stood there while they were home: then you can walk off it.
    const from = ahead(walk.current);
    const blocks = host && !(host[0] === from[0] && host[1] === from[1]) ? host : null;
    return (x, y) => open(x, y) && !(blocks && blocks[0] === x && blocks[1] === y);
  };

  /** Walks to `cell`; false when there is no way. `end` is what to do there. */
  const go = (cell: Cell, end: (() => void) | null = null): boolean => {
    if (!layout) return false;
    const path = findPath(floorOf(layout), ahead(walk.current), cell);
    if (!path) return false;
    then.current = end;
    // Any walk, even none at all, gets you up.
    if (seat.current) hear('You get up.');
    sit(null);
    if (path.length) {
      turned.current = null;
      hushRoom();
      hushNoted();
      onStep?.();
    }
    setTo(cell);
    // A walk brings a slid view back to the figure: at once only with reduced motion.
    cancelAnimationFrame(back.current);
    if (dragTo.current && uprightNow.current && !reducedMotion()) comeBack();
    else dragTo.current = null;
    walk.current = walkTo(walk.current, path);
    if (reducedMotion()) {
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
    // A tap on the seat you're on leaves you there.
    if (!layout || !p || !def || seat.current?.id === id) return;
    const open = floorOf(layout);
    const from = ahead(walk.current);
    const stands = standsFor(p, def, blockedCells(layout, DEFS), grid)
      .map((s) => ({ ...s, path: findPath(open, from, s.cell) }))
      .filter((s) => s.path);
    const on = seatOn(p, def);
    const waiting = friends.flatMap((f) => {
      const square = squareOf(f.id);
      return square ? [square] : [];
    });
    const best = pickStand(stands, p, on, places, waiting);
    if (!best) return tell('Can’t get there.');
    setUsed(id);
    const act = () => {
      if (on) {
        // Said or not as it was when you sat: marks go before the piece does.
        if (!sit({ ...on, unsaid: samples?.includes(p.id) }))
          return tell(`The ${def.name} is taken.`);
        turned.current = on.dir;
        show();
        hear(`You sit down on the ${def.name}.`);
      } else if (def.does === 'light') {
        lamp.current = !lamp.current;
        setLit(lamp.current);
        hear(lamp.current ? 'The lantern is lit.' : 'The lantern is out.');
      } else if (isPanel(def.does) && panels[def.does]) openPanel(def.does);
      else tell((visiting && def.visit) || def.line);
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

  /** The gold button, the list's entry and Enter: on the seat you're on, they get you up. */
  const press = (id: string) => {
    const does = DEFS.get(id)?.does;
    // With no room read there is nothing to walk to: what opens, opens.
    if (unreadHere && does && isPanel(does)) openPanel(does);
    else if (seat.current?.id === id) go(ahead(walk.current));
    else visit(id);
  };
  /** Where an arrow has brought you: what the gold button names, or the square. */
  const sayWhere = () => {
    if (!layout) return;
    const p = pose(walk.current);
    const on: Cell = [Math.round(p.at[0]), Math.round(p.at[1])];
    const def = DEFS.get(besideIn(layout, on, facedDir(p), grid) ?? '');
    hear(def ? `By the ${def.name}.` : cellName(layout, on, door));
  };
  /** Why an arrow didn't take you to `cell`. */
  const whyNot = (room: Layout, [x, y]: Cell) => {
    const def = DEFS.get(blockedCells(room, DEFS).get(cellKey([x, y])) ?? '');
    if (def) return `The ${def.name} is in the way.`;
    const off = x < 0 || y < 0 || x >= grid.cols || y >= grid.rows;
    return off ? 'You can’t go any farther that way.' : 'Can’t get there.';
  };
  const keyUp = (e: KeyboardEvent) => {
    if (!holding.current || !STEPS[e.key.length === 1 ? e.key.toLowerCase() : e.key]) return;
    holding.current = false;
    if (pose(walk.current).moving) then.current = sayWhere;
    else sayWhere();
  };

  // The pet is painted apart from the figure, a square behind, once its shapes are in; a failed
  // file is asked for again, as the figure's are.
  // Asks for every file of the look, the pet's and the held piece's among them.
  const tried = useShapes(shapesOf(look));
  // The look that is drawn, by Avatar's own rule: the old one until the new is whole, and a first
  // one without a piece that failed. The figure is given it, so the pet goes by what is seen.
  const [worn, setWorn] = useState<Look>();
  const whole = shapes.ready(shapesOf(look)) || (tried && !worn);
  if (worn !== look && whole && shapes.figure(look)) setWorn(look);
  const dressed = worn ?? look;
  const petId = dressed.gear.pet;
  const handId = dressed.gear.hand;
  // And for what is held by itself: the pet moves as it comes, whatever else is still missing.
  useShapes(look.gear.hand ? [look.gear.hand] : []);
  const handPiece = handId ? shapes.piece(handId) : undefined;
  // The pet waits for what is held, or the try for it, which says what side is free.
  const handKnown = !!worn || !handId || tried || !!handPiece;
  const petArt = petId && handKnown ? paintPet(dressed, shapes.piece(petId), seen.petFacing) : '';
  // A pet never covers what is held: it starts beside the empty hand.
  // While what is held isn’t in, the figure may still hold the last thing: the side stays.
  const [petTo, setPetTo] = useState<1 | -1>(1);
  const free = handId && !handPiece ? petTo : petSide(handPiece, dressed.build);
  if (free !== petTo) setPetTo(free);
  // Before the paint: what is held is never shown with the pet still on its side.
  useLayoutEffect(() => {
    emptyHand.current = petTo;
    show();
    // `show` reads refs alone, so this render's will do.
    // `petId`: a pet just chosen has a new element, with no place yet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [petTo, petId]);

  const {
    drawn: inRoom,
    ref: friendRef,
    squareOf,
  } = useFriends(layout, friends, seen.moving || seated ? null : seen.on, petTo, grid, places);
  const [col, row] = seen.on;
  // A friend has no sample: told of a seat on one, they'd see you sit in the air.
  const onSeatId = seen.moving || seated?.unsaid ? undefined : seated?.id;
  useEffect(() => {
    // While decorating you aren't walking in the room.
    if (!onMove || decorating) return;
    const p = layout?.pieces.find((q) => q.id === onSeatId);
    const def = p && DEFS.get(p.id);
    // Only a piece on the floor is sat on.
    const facing = p && def && isFloor(p) ? seatOn(p, def)?.dir : undefined;
    const seat = p && isFloor(p) && facing ? { square: p.at, facing } : null;
    onMove({ room: where, at: [col, row], seat });
  }, [onMove, layout, col, row, onSeatId, decorating, where]);
  const host = friends.find((f) => f.host);

  // A friend sitting down or getting up, as they are drawn; how they were first seen isn't news.
  const sitting = useRef(new Map<string, boolean>());
  useEffect(() => {
    const now = new Map<string, boolean>();
    for (const f of friends) {
      const c = inRoom.find((c) => c.id === f.id);
      if (!c || f.still || c.still) continue;
      const sat = !!c.sat;
      now.set(f.id, sat);
      const was = sitting.current.get(f.id);
      if (was !== undefined && was !== sat) hear(`${f.name} ${sat ? 'sits down' : 'gets up'}.`);
    }
    sitting.current = now;
  }, [friends, inRoom, hear]);

  // Without its body or head the figure paints nothing, and says nothing: the room says it, until
  // a later try brings them.
  const friendsTried = useShapes(friends.flatMap((f) => shapesOf(f.look)));
  // Stays said while that friend is missing: another’s load starting would say it again.
  const [lostId, setLostId] = useState<string>();
  const lostNow = friends.find(
    (f) => (friendsTried || f.id === lostId) && !shapes.figure(f.look),
  )?.id;
  if (lostNow !== lostId) setLostId(lostNow);
  const lookLine = useLookLine(look, tried);
  const room = useRef<HTMLDivElement>(null);
  const [trying, tryAgain] = useTryAgain(shapesOf(look));
  // “Try again” goes with its line, at a press or at a later try: the focus it had goes to the room.
  const tryLook = useCallback((button: HTMLButtonElement | null) => {
    if (!button) return;
    return () => {
      if (document.activeElement === button) room.current?.focus();
    };
  }, []);

  // Too little room for a friend’s line among the bar’s (large text): it takes the strip.
  const [cramped, setCramped] = useState(false);
  if (cramped && !lostNow && lookLine !== 'lost') setCramped(false);
  const fitLine = useCallback((line: HTMLElement | null) => {
    if (!line) return;
    const sized = new ResizeObserver(() => {
      if (line.scrollHeight > line.clientHeight + 1) setCramped(true);
    });
    sized.observe(line);
    // A turned screen may have the room again: the line goes back, and is measured anew.
    const turned = () => setCramped(false);
    window.addEventListener('resize', turned);
    return () => {
      sized.disconnect();
      window.removeEventListener('resize', turned);
    };
  }, []);

  useLostSave(where, !visiting && !!layout && !decorating, (unanswered) =>
    setCozier(
      `Your last changes to the ${place.word} ${unanswered ? 'may not have been' : 'couldn’t be'} saved.`,
    ),
  );
  const save = (room: Layout) => sendRoom(where, room, async () => onSave?.(room, where));
  // What Decorate starts from, when that is a save still unanswered and not the room shown.
  const [from, setFrom] = useState<Layout>();

  /** Decorate takes the room's place: a walk under way ends first, with nothing left to do. */
  const startDecorating = () => {
    // Not over a room about to change: the next save would undo this one. With no answer for too
    // long, from what was sent: never from anything older.
    const coming = pendingSave(where);
    if (coming && !coming.late) return tell(`Your ${place.word} is still being saved.`);
    setFrom(coming?.room);
    stop();
    then.current = null;
    walk.current = arrive(walk.current);
    setListed(false);
    setCozier('');
    onStep?.();
    setDecorating(true);
  };
  /** The saved room is the room now; furniture may stand where you stood. */
  const landed = (room: Layout) => {
    setLayout(room);
    onDecorated?.(room);
    // Nothing set out on a sample roof is saved, so none of it counts.
    if (!sampleRoof) setCozier(saved(room, samples ?? []));
    // Samples taken away while it saved are not put back by it.
    if (samples?.length || sampleRoof) onReread?.();
  };
  const toDoor = () => {
    walk.current = standing(door);
    turned.current = null;
    sit(null);
    // At the door you have walked on: the gold button names nothing you went to use.
    setUsed(null);
    setTo(door);
  };
  /**
   * The room has changed under you: your walk is left alone, if it still can be. Off a seat, or a
   * walk to one, that moved or went: you’d sit in the air.
   */
  const settle = (room: Layout, old: Layout) => {
    const id = seat.current?.id ?? (then.current && used);
    const where = (l: Layout | null) => JSON.stringify(l?.pieces.find((p) => p.id === id));
    const moved = !!id && where(room) !== where(old);
    if (moved) then.current = null;
    const [x, y] = walk.current.route.cells.at(-1) ?? door;
    if (!moved && walkable(room, grid)(x, y)) return;
    if (seat.current) hear('You get up.');
    toDoor();
  };
  // Sent from a room that has since gone (a climb, a Back): this one takes it too.
  useLanded(where, (room) => {
    // Never your furniture in a friend’s house.
    if (visiting || !wasRead.current) return;
    setLayout(room);
  });
  // The room shown changes as a save is sent, lands or fails: each time it is walked in anew.
  const walkedIn = useRef(layout);
  useEffect(() => {
    if (decorating) return;
    const was = walkedIn.current;
    walkedIn.current = layout;
    if (!was || !layout || was === layout) return;
    settle(layout, was);
    show();
    // `settle` and `show` are this render’s own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, decorating]);
  const decorated = (room: Layout) => {
    // Late, you may have gone to the way out meanwhile: the focus stays on it.
    wayOutRef.current = !!document.activeElement?.closest('.deco__head a');
    landed(room);
    toDoor();
    setDecorating(false);
  };

  // The fingers on the room, and what they have done: a drag never walks, nor do two fingers.
  const fingers = useRef(new Map<number, readonly [number, number]>());
  const pressed = useRef<readonly [number, number]>([0, 0]);
  const dragged = useRef(false);
  /** The point of the stage under a point of the screen. */
  const onStage = (el: SVGSVGElement, cx: number, cy: number) => {
    const box = el.getBoundingClientRect();
    const [x, y, w, h] = viewNow();
    const scale = w / box.width;
    return [x + (cx - box.left) * scale, y + ((cy - box.top) / box.height) * h, scale] as const;
  };
  const down = (e: PointerEvent<SVGSVGElement>) => {
    // Cleared first: turned on its side, a phone must not keep a slide’s “that was no tap”.
    if (e.isPrimary) {
      fingers.current.clear();
      dragged.current = false;
    }
    if (!byFinger) return;
    fingers.current.set(e.pointerId, [e.clientX, e.clientY]);
    pressed.current = [e.clientX, e.clientY];
    // Two fingers are never a tap.
    if (fingers.current.size > 1) dragged.current = true;
  };
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const from = fingers.current.get(e.pointerId);
    if (!from) return;
    fingers.current.set(e.pointerId, [e.clientX, e.clientY]);
    // Nor do they drag.
    if (fingers.current.size > 1) return;
    const [px, py] = pressed.current;
    if (!dragged.current && Math.hypot(e.clientX - px, e.clientY - py) < DRAG) {
      // Kept where it was pressed, so the drag starts from there.
      fingers.current.set(e.pointerId, from);
      return;
    }
    // Held, so a drag that leaves the room is still heard to its end.
    if (!dragged.current) e.currentTarget.setPointerCapture?.(e.pointerId);
    dragged.current = true;
    cancelAnimationFrame(back.current);
    back.current = 0;
    const [, , scale] = onStage(e.currentTarget, 0, 0);
    const [mx, my] = middle.current;
    dragTo.current = [mx - (e.clientX - from[0]) * scale, my - (e.clientY - from[1]) * scale];
    show();
  };
  const lift = (e: PointerEvent<SVGSVGElement>) => fingers.current.delete(e.pointerId);

  /** On the middle half of a square: that square is meant, whatever small thing is beside it. */
  const onMiddle = ([x, y]: readonly [number, number], [c, r]: Cell) => {
    const [mx, my] = floorPoint(c + 0.5, r + 0.5);
    return Math.abs(x - mx) / HALF_W + Math.abs(y - my) / HALF_H <= 0.5;
  };
  /**
   * A tap that met no piece. The square under it is walked to. Upright, where that can't be, and
   * beside a small piece, what is within a finger's reach is meant (#1473).
   */
  const tapFloor = (at: readonly [number, number], cell: Cell | null, scale: number) => {
    const pieces = scene ? [...scene.hung, ...scene.standing] : [];
    const walked = (to: Cell | null) => {
      if (!to || !go(to)) return false;
      setUsed(null);
      return true;
    };
    if (byFinger) {
      const small = pieces.filter((p) => Math.min(p.box[2], p.box[3]) < SMALL * scale);
      const id =
        !(cell && onMiddle(at, cell)) &&
        within(...at, SMALL_REACH * scale, (x, y) => pieceAt(small, x, y));
      if (id) return visit(id);
    }
    if (walked(cell)) return;
    if (!byFinger) {
      if (cell) tell('Can’t get there.');
      return;
    }
    const met = within(...at, REACH * scale, (x, y) => {
      const id = pieceAt(pieces, x, y);
      if (id) {
        visit(id);
        return true;
      }
      return walked(cellAt(x, y, grid));
    });
    if (!met && cell) tell('Can’t get there.');
  };

  const tap = (e: MouseEvent<SVGSVGElement>) => {
    if (dragged.current) return;
    // A double tap is one tap: the view may have moved the square from under the second.
    if (byFinger) {
      const [when, wasX, wasY] = lastTap.current;
      lastTap.current = [e.timeStamp, e.clientX, e.clientY];
      const near = Math.hypot(e.clientX - wasX, e.clientY - wasY) < 12;
      if (e.timeStamp - when < 350 && near) return;
    }
    const [x, y, scale] = onStage(e.currentTarget, e.clientX, e.clientY);
    const at = [x, y] as const;
    setListed(false);
    const cell = cellAt(...at, grid);
    const id =
      (layout && scene && pieceAt([...scene.hung, ...scene.standing], ...at)) ??
      (cell && layout && blockedCells(layout, DEFS).get(cellKey(cell)));
    // A friend's painted body, or their square where no piece is painted: they wave.
    const over = (el: Element) => el.closest('[data-friend]')?.getAttribute('data-friend');
    const friend =
      over(e.target as Element) ??
      (id && pieceAt(scene?.standing ?? [], ...at)
        ? undefined
        : (document.elementsFromPoint(e.clientX, e.clientY).map(over).find(Boolean) ??
          friends.find((f) => cell && squareOf(f.id)?.join() === cell.join())?.name));
    if (friend) {
      const away = friends.some((f) => f.name === friend && f.still);
      tell(away ? `${friend} is glad you came by.` : `${friend} waves.`);
    } else if (id) visit(id);
    else tapFloor(at, cell, scale);
  };

  const key = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
      e.preventDefault();
      // A key held or doubled on a panel’s way back arrives here too: it uses nothing.
      if (!e.repeat && !meantForDialog(e.nativeEvent) && !seen.moving && beside) press(beside);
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
    const cell: Cell = [from[0] + d[0], from[1] + d[1]];
    if (go(cell, e.repeat ? null : sayWhere)) {
      holding.current ||= e.repeat;
      return;
    }
    if (!e.repeat) hear(whyNot(layout, cell));
    if (!seat.current && !pose(walk.current).moving) {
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
    (layout && besideIn(layout, seen.on, facedDir(seen.facing), grid));
  const near = beside ? DEFS.get(beside) : undefined;
  // Unread, the list keeps what opens something: nothing else on the screen leads there.
  const things = ((unreadHere ? STARTER : layout)?.pieces ?? []).flatMap((p) => {
    const def = DEFS.get(p.id);
    const opens = def && isPanel(def.does) && panels[def.does];
    return def && (unreadHere ? opens : def.does !== 'look') ? [def] : [];
  });
  /** A thing by what pressing it does now: the seat you're on says “get up”. */
  const named = (def: PieceDef) =>
    thingName(def, seated?.id === def.id && !seen.moving ? { ...uses, sit: 'get up' } : uses);
  const [listed, setListed] = useState(false);
  const listName = where === 'roof' ? 'On the roof' : 'In this room';
  const cozy = held === null ? null : coziness(held);
  const listHigh = useRef(0);
  useLayoutEffect(() => {
    if (!listed) return;
    const refit = () => {
      const list = listButton.current?.parentElement?.querySelector<HTMLElement>('.corner__list');
      if (!list) return;
      // Without its margins, for the measuring, the list is taller and its scroll is pulled back.
      const top = list.scrollTop;
      fit(list, ways.current, bar.current?.querySelector('.corner__slot button'));
      list.scrollTop = top;
      // A turned screen changes the list's height and can leave what the keyboard is on outside.
      // Only then: a friend's step must not pull you from where you scrolled.
      if (list.clientHeight === listHigh.current) return;
      listHigh.current = list.clientHeight;
      const on = document.activeElement;
      if (on && list.contains(on)) on.scrollIntoView({ block: 'nearest' });
    };
    refit();
    window.addEventListener('resize', refit);
    return () => window.removeEventListener('resize', refit);
  });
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
  const tall = byFinger ? place.tall : undefined;
  const backs = !scene ? [] : tall ? [tall.href] : place.backs(scene);
  const [backX, backY, backW, backH] = tall?.box ?? box;
  const ready = !!scene && backs.every((href) => href in pictures);
  const shown = !!scene && backs.every((href) => pictures[href]);
  // Your own room has failed. A friend’s missing figure is only said, and changes nothing of it.
  const lost =
    (tried && !shapes.figure(look)) ||
    (!!scene &&
      [...backs, ...[...scene.hung, ...scene.standing].map((p) => p.href)].some(
        (href) => pictures[href] === false,
      ));
  const strip = lost || unread || cramped;
  // Nothing is listed or counted until there is a room to speak of.
  const loading = !layout || (!ready && !lost && !unreadHere);
  const canDecorate = !visiting && !!layout && !!elsewhere && !unread && !lost;
  // Upright, the guide’s card has a strip of its own; wider, it lies over the room.
  const upright = useMedia('(orientation: portrait)');
  const failed = (className: string, ref?: typeof fitLine) => (
    <p ref={ref} className={className} role="alert">
      {lost
        ? `The ${place.word}’s pictures couldn’t be loaded. Check your connection.`
        : !unread
          ? `${friends.find((f) => f.id === lostNow)?.name}’s figure couldn’t be loaded. Check your connection.`
          : unreadHere === 'saving'
            ? 'Your last change may not be saved yet, so your room couldn’t be loaded. Check your connection, then reload to see what was saved.'
            : unreadHere
              ? 'Your room couldn’t be loaded, so it can’t be decorated now. Try again later.'
              : 'Your room couldn’t be read, so the roof can’t be decorated.'}{' '}
      <Reload warning={warning} />
    </p>
  );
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
    ? withFigure(
        scene.standing,
        seen.on,
        petId ? seen.petOn : undefined,
        seen.petBehind,
        inRoom.map((c) => c.on),
      )
    : [];
  // A sitter is drawn over a seat seen from the front, and behind one that faces away.
  const sitters = inRoom.flatMap((c, i) => (c.sat ? [{ who: i as number | null, ...c.sat }] : []));
  if (seated) {
    const front = seated.dir[0] + seated.dir[1] > 0;
    sitters.push({ who: null, id: seated.id, front, y: seated.feet[1] });
  }
  seatAll(order, sitters);
  const fromBehind = !!seated && seen.facing.side === 'back';
  const friendAt = (i: number) => {
    const c = inRoom[i];
    const f = friends.find((f) => f.id === c?.id);
    return (
      c &&
      f && (
        <g
          key={f.id}
          ref={friendRef(f.id)}
          data-friend={f.name}
          data-facing={`${c.side} ${c.flip}`}
          data-behind={(c.sat && c.side === 'back') || undefined}
          visibility={ready ? undefined : 'hidden'}
        >
          {!c.sat && <ellipse cx={3} cy={3} rx={50} ry={11} fill="#2a1810" fillOpacity={0.3} />}
          <Figure look={f.look} facing={c} sit={!!c.sat} />
        </g>
      )
    );
  };
  // One path, so shadows that cross are no darker; none for a picture that isn't there.
  const shadows = scene?.standing
    .flatMap((p) => (p.shadow && pictures[p.href] ? [p.shadow] : []))
    .join('');

  if (landedRoom && decorating && elsewhere && elsewhere !== 'unread')
    return (
      <CornerDecorate
        where={where}
        layout={from ?? landedRoom}
        owned={owned}
        samples={samples}
        tall={byFinger ? place.tall : undefined}
        sampleRoof={sampleRoof}
        elsewhere={elsewhere}
        roofUnread={roofUnread}
        onSave={save}
        pictures={pictures}
        picture={picture}
        onDone={decorated}
        onLanded={landed}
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
        <h1
          className={`corner__title${where === 'roof' ? ' corner__title--roof' : ''}`}
          tabIndex={-1}
          ref={title}
        >
          {heading}
        </h1>
        {/* The ways out, top left: the stairs under the way back, so the right side stays short. */}
        <div ref={ways} className="corner__ways">
          <BackLink className="corner__back" href={visiting ? '/house' : '/'}>
            {visiting ? '← Back to your house' : '← Back to the square'}
          </BackLink>
          {!strip && more}
        </div>
        <MessageIcon />
        <div
          ref={room}
          className="corner__room"
          role="group"
          aria-label={`${whose} ${place.word}, seen from the corner. Tap the floor, or use the arrow keys, to walk.`}
          aria-busy={!layout}
          tabIndex={0}
          onKeyDown={key}
          onKeyUp={keyUp}
        >
          {scene && (
            <svg
              ref={svg}
              className="corner__scene"
              data-room={where}
              data-at={to.join(',')}
              data-seated={seated && !seen.moving ? 'true' : undefined}
              data-host={host && `${host.still ? 'still' : 'live'}:${cellKey(host.at)}`}
              data-guests={
                friends
                  .filter((f) => !f.host)
                  .map((f) => `${f.name}:${cellKey(f.at)}`)
                  .join(' ') || undefined
              }
              data-drag={byFinger || undefined}
              onClick={tap}
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={lift}
              onPointerCancel={lift}
              aria-hidden="true"
            >
              {place.outline && (
                <clipPath id="corner-outline">
                  <polygon points={place.outline} />
                </clipPath>
              )}
              {/* Very large text can step an upright phone's view past the picture's top. */}
              {place.sky && shown && (
                <rect
                  x={backX}
                  y={backY - backH}
                  width={backW}
                  height={backH}
                  fill={tall?.sky ?? place.sky}
                />
              )}
              {backs.map((href) => (
                <image
                  key={href}
                  {...picture(href)}
                  x={backX}
                  y={backY}
                  width={backW}
                  height={backH}
                />
              ))}
              <image
                {...picture(GLOW)}
                // Light with no room under it would be all there is to see.
                {...(!shown && { visibility: 'hidden' })}
                clipPath={place.outline ? 'url(#corner-outline)' : undefined}
                x={(scene.light?.[0] ?? 0) - POOL / 2}
                y={(scene.light?.[1] ?? 0) - POOL / 2}
                width={POOL}
                height={POOL}
                opacity={scene.light ? 1 : 0}
              />
              {scene.hung.map(piece)}
              {order.flatMap((p) => (p && typeof p === 'object' && p.flat ? [piece(p)] : []))}
              <clipPath id="corner-floor">
                <polygon points={place.floor} />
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
                if (typeof p === 'number') return friendAt(p);
                if (p) return !p.flat && piece(p);
                return (
                  <g
                    key="figure"
                    ref={figure}
                    data-facing={`${seen.facing.side} ${seen.facing.flip}`}
                    data-behind={fromBehind || undefined}
                    visibility={ready ? undefined : 'hidden'}
                  >
                    <Figure look={dressed} facing={seen.facing} sit={!!seated} />
                  </g>
                );
              })}
            </svg>
          )}
        </div>
        {/* Outside the room: a busy group holds back what its live regions say. */}
        {/* The alert has its own way to reload, and would cover this one. */}
        {!ready && !lost && !lostNow && !unread && (
          <PlaceWait of="answer" className="place__loading corner__loading">
            Opening the doors…
          </PlaceWait>
        )}
        {/* Laid out only while a failure’s line shows: then all of this is under the room. */}
        <div className={upright ? 'corner__foot corner__foot--upright' : 'corner__foot'}>
          {notice}
          {(lost || unread) && failed('place__loading corner__failed')}
          <div
            className="corner__things"
            onKeyDown={(e) => {
              if (e.key === 'Escape' && listed) closeList();
            }}
          >
            {/* Not over a room that isn’t yours, or isn’t all there. */}
            {canDecorate && (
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
            {/* With a failure’s line up they go under the room, where the strip scrolls. */}
            {strip && more}
            {!loading && (where === 'home' || things.length > 0) && (
              <Button
                ref={listButton}
                kind="plain"
                aria-expanded={listed}
                onClick={() => setListed((was) => !was)}
              >
                {listName}
              </Button>
            )}
            {visiting && (
              // The title says it too, out of sight where this shows.
              <p ref={whoseLine} className="corner__whose" aria-hidden="true">
                {heading}
              </p>
            )}
            {listed && (
              <nav ref={showFirst} className="corner__list" aria-label={listName}>
                <ul>
                  {things.map((def) => (
                    <li key={def.id}>
                      <Button
                        kind="plain"
                        onClick={() => {
                          closeList();
                          press(def.id);
                        }}
                      >
                        {named(def)}
                        {offered && def.does === 'fellowship' && (
                          <span className="visually-hidden">. A trade is waiting for you.</span>
                        )}
                      </Button>
                    </li>
                  ))}
                </ul>
                {cozy && !sampleRoof && !unreadHere && (
                  <p className="corner__next">
                    {/* With very large text the line at the foot gives way (corner-room.css). */}
                    Coziness now: {cozy.tier.name}. {cozy.next && toSetOut(cozy.next)}
                  </p>
                )}
              </nav>
            )}
          </div>
          <div ref={bar} className="corner__bar">
            {/* With your own room whole, the line is one of the bar’s: the view keeps you above. */}
            {!!lostNow &&
              !lost &&
              !unread &&
              failed(cramped ? 'place__loading corner__failed' : 'corner__friend-lost', fitLine)}
            {lookLine === 'lost' && !lost && (
              <p
                ref={fitLine}
                className={cramped ? 'place__loading corner__failed' : 'corner__look-lost'}
                role="alert"
              >
                {trying
                  ? 'Trying again…'
                  : 'Part of your look couldn’t be loaded. Check your connection.'}{' '}
                <Button ref={tryLook} kind="plain" busy={trying} onClick={() => void tryAgain()}>
                  Try again
                </Button>
              </p>
            )}
            <p className="corner__said" role="status" aria-atomic={false}>
              {say || (
                <>
                  {lookLine === 'slow' && <span>Your look is still loading. </span>}
                  {lostRoom && <span>{lostRoom}</span>}
                  {lostRoom && noted && ' '}
                  {noted && (
                    // “Decorate it” only where there is a Decorate to press.
                    <span>{canDecorate ? noted : noted.replace(ROOF_OPENED, ROOF_YOURS)}</span>
                  )}
                  {/* Under the room’s own failure line, the roof’s would only move it: said
                      there only once asked for. */}
                  {roofTold &&
                    (roofAsked || (!unreadHere && (layout || roofTold === UNREAD_ROOF))) && (
                      <span>
                        {(lostRoom || noted) && ' '}
                        {unreadHere && roofTold === UNREAD_ROOF ? UNREAD_ROOF_TOO : roofTold}
                      </span>
                    )}
                </>
              )}
            </p>
            {/* Nothing set out on a sample roof counts, so it takes the coziness line's place. */}
            {sampleRoof ? (
              <p className="room-cozy__line corner__sample">
                Sample roof. It isn’t open yet
                {/* Heard only where the line would cover you; Decorate says it too. */}
                <span className="corner__more">: what you set out here stays on this device</span>.
              </p>
            ) : (
              held !== null && !loading && !unreadHere && <Cozy n={held} />
            )}
            {whoIsHome !== undefined && <p className="corner__company">{whoIsHome}</p>}
            {/* Out of sight and of the flow: the height the button’s place takes, for the scale. */}
            <i className="corner__button-room" aria-hidden="true" />
            {/* Keeps the button’s room while there is none, so the view doesn’t jump. */}
            <div className="corner__slot">
              {shown && near && !seen.moving && (
                <Button
                  onClick={() => {
                    setListed(false);
                    press(near.id);
                    // Sit down, get up: a double tap, or a held key, is one press.
                    guardTap();
                    guardPage();
                  }}
                >
                  {named(near)}
                </Button>
              )}
            </div>
          </div>
        </div>
        {/* In the page from the start, so what is added is read. */}
        <div className="corner__news" role="log">
          {news?.map((n) => (
            <span key={n.key}>{n.text} </span>
          ))}
          {heard.map((n) => (
            <span key={`own${n.key}`}>{n.text} </span>
          ))}
        </div>
        {over}
      </main>
      {open && (
        <PanelDialog title={visiting?.titles[open] ?? TITLES[open]} onClose={closePanel}>
          <Suspense fallback={null}>{panels[open]}</Suspense>
        </PanelDialog>
      )}
    </>
  );
}
