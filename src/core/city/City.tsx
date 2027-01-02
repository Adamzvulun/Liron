import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { Avatar } from '../avatar/Avatar.tsx';
import { AVATAR_BOX, isTall } from '../avatar/paint.ts';
import { DEFAULT_LOOK, type Look } from '../avatar/looks.ts';
import { Link } from '../Link.tsx';
import { cameFrom, navigate } from '../router.ts';
import { guardPage, guardTap } from '../player/useDialogFocus.ts';
import { firstSeen, isLost, moveFocus } from '../ui/screenFocus.ts';
import { visitPath } from '../fellowship/fellowship.ts';
import type { SubjectInfo } from '../subject.ts';
import {
  AVATAR_SPOT,
  FRIEND_SCALE,
  FRIEND_SPOTS,
  computerSeats,
  ROOMY,
  SHORT,
  STRIP,
  STRIP_FRIEND_SPOTS,
  SHORT_FRIEND_SPOTS,
  SMALL_FRIEND_SPOTS,
  NOUR_SPOT,
  stepToward,
  WALK_MS,
  PLACE_LABELS,
  PLACE_PATHS,
  PLAQUES,
  SIGN_SPOTS,
  UPRIGHT_SIGN_SPOTS,
  nameScale,
  residentsOf,
  markScale,
  signScale,
  TINY,
  TINY_WIDE,
  SQUARE,
  STAGE,
  START_X,
  type PlaceId,
} from './layout.ts';
import { useStage } from './useStage.ts';
import { useMedia } from '../useMedia.ts';
import type { Spot } from '../guide/introductions.ts';
import { PLACE_ICONS } from '../ui/icons.ts';
import { NOUR, NOUR_LOOK } from '../guide/nour.ts';
import { fetchPlaceCode, headingFor } from '../placeCode.ts';
import { PlacePicture } from '../places/PlacePicture.tsx';
import { fetchPicturesAhead, fileUrl } from '../places/pictures.ts';
import { SquareLife } from './SquareLife.tsx';
import { onScreen } from '../messages/lastPlace.ts';
import './city.css';

/** The dock: the word under each picture, and the name read out, which begins with it. */
const DOCK_NAMES: Record<PlaceId, readonly [word: string, rest: string]> = {
  tower: ['Tower', ', the Signal Tower'],
  caravanserai: ['Khan', ', the Caravanserai'],
  board: ['Quests', ', the Notice Board'],
  house: ['House', ', your house'],
  market: ['Market', ''],
};

/** The new mark: a small lit lamp with "New", on the place Nour is introducing. */
function NewMark() {
  return (
    <span className="city__new">
      <span className="visually-hidden">, </span>New
    </span>
  );
}

type Point = readonly number[];
const points = (ring: readonly Point[]) => ring.map((p) => p.join(',')).join(' ');

/** The box around a place's outline, in stage pixels: what its link covers. */
function boxOf(id: Spot) {
  const { outline } = SQUARE.places[id];
  const xs = outline.map((p) => p[0] ?? 0);
  const ys = outline.map((p) => p[1] ?? 0);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  return { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
}

/** The dock's order, left to right as a thumb knows it. */
const DOCK = Object.keys(PLAQUES) as PlaceId[];

/** The places as drawn and as Tab visits them. Outlines can overlap, and the later one is on
 * top: the Arena goes first, under the House. */
const SPOTS: Spot[] = ['arena', ...DOCK];

/** A building's lit windows, cut out of the picture and faded in over it (a road step). */
function Lit({ id, box }: { id: Spot; box: { left: number; top: number } }) {
  const place = SQUARE.places[id];
  if (!('lit' in place)) return null;
  const { file, x, y, width, height } = place.lit;
  return (
    <img
      className="city__lit"
      src={fileUrl(file)}
      // The fade starts when there is something to fade: on a slow line too.
      onLoad={(e) => e.currentTarget.classList.add('city__lit--in')}
      alt=""
      width={width}
      height={height}
      style={{ left: x - box.left, top: y - box.top }}
    />
  );
}

/** One string: the curve, and a pennant every 44 pixels along it, in turn of the colors. */
function bunting(s: (typeof SQUARE.bunting)[number], colors: readonly string[]) {
  const [x0 = 0, y0 = 0] = s.from;
  const [x1 = 0, y1 = 0] = s.to;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2 + s.sag * 2;
  const at = (t: number): [number, number] => [
    (1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t ** 2 * x1,
    (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t ** 2 * y1,
  ];
  const n = Math.max(3, Math.round(Math.hypot(x1 - x0, y1 - y0) / 44));
  let flags = '';
  for (let i = 1; i < n; i += 1) {
    const [x, y] = at(i / n);
    flags += `<path d="M${x - 15} ${y} L${x + 15} ${y} L${x} ${y + 36} Z" fill="${colors[i % colors.length]}" stroke="#2A170C" stroke-width="3" stroke-linejoin="round"/>`;
  }
  return `<path d="M${x0} ${y0} Q${cx} ${cy} ${x1} ${y1}" fill="none" stroke="#2A170C" stroke-width="4"/>${flags}`;
}

/** The square dressed for a world event (task 4.4): bunting strung across it. */
function Bunting({ name, colors }: { name: string; colors: readonly string[] }) {
  const svg = SQUARE.bunting.map((s) => bunting(s, colors)).join('');
  return (
    <svg
      className="city__bunting"
      viewBox={`0 0 ${STAGE.width} ${STAGE.height}`}
      width={STAGE.width}
      height={STAGE.height}
      role="img"
      aria-label={`The square is dressed for ${name}`}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

/**
 * The city square (issue #24): one picture (ADR 0071, #1041) scaled to fit the window. Each
 * place is a link over its outline to its screen (#25). `children` (the HUD) sit on top,
 * outside the scaled stage.
 */
export function City({
  subjects,
  look = DEFAULT_LOOK,
  children,
  bar,
  lit = [],
  event = null,
  friends = [],
  fresh,
  next,
  onNour,
  chests = 0,
}: {
  subjects: readonly SubjectInfo[];
  /** The player's avatar; the default traveller until the profile loads. */
  look?: Look;
  children?: ReactNode;
  /** The next step's bar: over the square's foot, and on a phone in its own row above the dock. */
  bar?: ReactNode;
  /** Buildings whose lamps light up now: a step on their road was just done (task 4.6). */
  lit?: readonly PlaceId[];
  /** The world event on today, which dresses the square (task 4.4). */
  event?: { name: string; colors: readonly string[] } | null;
  /** Friends standing in the square (task 3.3); each is a way to their house. */
  friends?: readonly { id: string; name: string; look: Look }[];
  /** The place Nour is introducing, which wears the new mark (the-guide.md §3.3, #410). */
  fresh?: Spot | undefined;
  /** The hall the next step is in, whose sign is gold. */
  next?: PlaceId | undefined;
  /** Tapping Nour, who stands by the compass (the-guide.md §2, #406); no Nour without it. */
  onNour?: (() => void) | undefined;
  /** Unopened chests at the Notice Board: the dock's Quests button says how many (#1403). */
  chests?: number;
}) {
  // The avatar walks a few steps toward the door before the place opens (task 4.6).
  const [walk, setWalk] = useState<{ dx: number; dy: number } | null>(null);
  const walkTo = (id: PlaceId, href: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || walk) return;
    fetchPlaceCode(href, subjects); // at the tap, not after the walk (#137)
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    e.preventDefault();
    setWalk(stepToward(SQUARE.places[id].path));
    // Only if the player is still in the square: Back or another link during the walk wins
    // (review, 2026-11-19).
    // The path only: sign-in tidying the hash or query isn't leaving. A walk that doesn't
    // arrive ends, so the avatar stands back in place and the next click walks again.
    const from = window.location.pathname;
    walking.current = setTimeout(() => {
      if (window.location.pathname !== from) return setWalk(null);
      navigate(href);
      guardTap();
    }, WALK_MS);
  };
  const walking = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(walking.current), []);
  useEffect(() => onScreen('the square'), []);
  // The window picks the layout: the phone's bar and dock change the view's own height. The root
  // element's box, unlike innerHeight, holds while a phone's address bar or keyboard comes and goes.
  const [ref, { scale, x, y, pan, more, bar: topBoards, box: covers, words }, center] = useStage(
    START_X,
    document.documentElement,
    fresh === 'arena',
  );
  const short = useMedia(SHORT) && !pan;
  const strip = useMedia(STRIP);
  const roomy = useMedia(ROOMY);
  const narrow = useMedia('(max-width: 899px)');
  const sideways = strip ? STRIP_FRIEND_SPOTS : SHORT_FRIEND_SPOTS;
  const seats = pan ? FRIEND_SPOTS : short ? sideways : computerSeats(scale, roomy);
  const youAt = {
    left: AVATAR_SPOT.x - (AVATAR_BOX.width / 2) * AVATAR_SPOT.scale,
    top: AVATAR_SPOT.feetY - AVATAR_BOX.feetY * AVATAR_SPOT.scale,
    ...(walk && { transform: `translate(${walk.dx}px, ${walk.dy}px)` }),
  };
  // Turning the phone takes four friends off the square: focus on one of them goes to the heading.
  const heading = useRef<HTMLHeadingElement>(null);
  const leaving = useCallback((friend: HTMLAnchorElement | null) => {
    if (!friend) return;
    return () => {
      if (document.activeElement === friend) heading.current?.focus();
    };
  }, []);
  // The upright phone has no quests button (the dock has Quests): focus on it, or in its list,
  // goes to the bar's Go rather than dropping to the page.
  const city = useRef<HTMLElement>(null);
  // Back from a screen by key: the way in to the place just left, or the first one.
  useEffect(() => {
    // A frame later: the stage has taken its size by then, and stays where the focus scrolls it.
    const frame = requestAnimationFrame(() => {
      if (!cameFrom || !isLost(document.activeElement)) return;
      moveFocus(city.current?.querySelector(`.city__place[href="${cameFrom}"]`) ?? firstSeen(null));
      // The key that came back, held or doubled, doesn’t go in again.
      guardPage();
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  useLayoutEffect(() => {
    if (!pan || !document.activeElement?.closest('.square-quests')) return;
    const go = city.current?.querySelector<HTMLElement>('.hall-next__go');
    (go ?? heading.current)?.focus();
  }, [pan]);
  // Upright, a sign that isn't wholly in the view hides: the dock still names the place.
  useEffect(() => {
    const view = ref.current;
    if (!pan || !view || typeof IntersectionObserver === 'undefined') return;
    const signs = view.querySelectorAll('.city__plaque');
    const seen = new IntersectionObserver(
      (entries) => {
        for (const e of entries) e.target.toggleAttribute('data-cut', e.intersectionRatio < 0.99);
      },
      { root: view, threshold: [0, 0.99] },
    );
    signs.forEach((sign) => seen.observe(sign));
    return () => {
      seen.disconnect();
      signs.forEach((sign) => sign.removeAttribute('data-cut'));
    };
  }, [pan, ref]);
  // Where the picture lies on the stage (places.json).
  const [left, top, width, height] = covers;
  const signs = pan ? UPRIGHT_SIGN_SPOTS : SIGN_SPOTS[short ? 'small' : 'wide'];
  const k = signScale(scale, words);
  const residents = residentsOf(subjects);
  // The pointer over a place's way in, a press or the keyboard's focus: its code and rooms are
  // wanted now.
  // The rooms are not fetched from the idle square: the first visit's load limit (ADR 0071).
  // A move, not an enter: that also fires when the square arrives under a resting pointer.
  const headingTo = (id: Spot) => {
    const code = headingFor(id === 'arena' ? '/arena' : PLACE_PATHS[id], subjects);
    const go = () => {
      if (id !== 'arena') fetchPicturesAhead(residents.get(id)?.hallPlaces ?? []);
      code.onFocus();
    };
    return { onPointerMove: go, onPointerDown: go, onFocus: go };
  };
  return (
    <main
      ref={city}
      // So large against the picture, a sign is its badge alone (under an ordinary phone’s width).
      className={`city${pan ? ' city--pan' : ''}${short ? ' city--short' : ''}${seats === SMALL_FRIEND_SPOTS ? ' city--small' : ''}${k > (pan ? TINY : TINY_WIDE) ? ' city--tiny' : ''}${pan || short || narrow ? ' city--slim' : ''}`}
    >
      {/* Focusable for a dialog that closes with nowhere to go back to (useDialogFocus). */}
      <h1 ref={heading} className="visually-hidden" tabIndex={-1}>
        Waymark
      </h1>
      <div
        className="city__view"
        ref={ref}
        // Large text: the view slides down too, and a focused sign stops under the top boards.
        style={more ? { overflowY: 'auto', scrollPaddingTop: topBoards } : undefined}
      >
        {/* Always here, so a turned phone keeps the stage; upright it is the picture's size. */}
        <div
          className="city__sizer"
          style={
            pan
              ? { width: (width ?? 0) * scale, height: more ? `calc(100% + ${more}px)` : undefined }
              : undefined
          }
        >
          <div
            className="city__stage"
            style={{
              width: STAGE.width,
              height: STAGE.height,
              transform: `translate(${x}px, ${y}px) scale(${scale})`,
              ...({
                '--k': k,
                '--kn': nameScale(scale),
                '--km': markScale(scale, k),
                '--pic-x': `${left}px`,
                '--pic-y': `${top}px`,
                '--pic-w': `${width}px`,
                '--pic-h': `${height}px`,
              } as CSSProperties),
            }}
          >
            <PlacePicture place="square" />
            <SquareLife />
            {SQUARE.plots.map((plot, i) => (
              <svg
                key={i}
                className="city__plot"
                role="img"
                aria-label="An empty plot, where a new guild can build"
                width={STAGE.width}
                height={STAGE.height}
              >
                <title>An empty plot: a new guild can build here</title>
                <polygon points={points(plot)} />
              </svg>
            ))}
            {SPOTS.map((id) => {
              const { outline } = SQUARE.places[id];
              const sign = signs[id];
              const box = boxOf(id);
              const resident = id === 'arena' ? undefined : residents.get(id);
              const name = resident?.place ?? (id === 'arena' ? 'The Arena' : PLAQUES[id].title);
              const ahead = headingTo(id);
              return (
                <Link
                  key={id}
                  {...ahead}
                  href={id === 'arena' ? '/arena' : PLACE_PATHS[id]}
                  onClick={id === 'arena' ? undefined : walkTo(id, PLACE_PATHS[id])}
                  className={`city__place city__place--${id}`}
                  // Upright, a keyboard brings the sign into the view: the outline alone may leave it cut.
                  onFocus={(e) => {
                    ahead.onFocus();
                    if (!pan || !e.currentTarget.matches(':focus-visible')) return;
                    const plaque = e.currentTarget.querySelector('.city__plaque');
                    plaque?.scrollIntoView({ inline: 'center', block: 'nearest' });
                    // A new size before the scroll is heard would put the view back.
                    const view = ref.current;
                    if (view) center.current = (view.scrollLeft + view.clientWidth / 2 - x) / scale;
                  }}
                  // Named here too: an upright phone hides a cut sign, words and all.
                  aria-label={`${id === 'arena' ? name : `${name}: ${resident?.tagline ?? PLACE_LABELS[id]}`}${fresh === id ? ', new' : ''}`}
                  style={box}
                >
                  {/* Fetched only when a road step lights it. */}
                  {id !== 'arena' && lit.includes(id) && <Lit id={id} box={box} />}
                  <svg
                    className="city__outline"
                    aria-hidden="true"
                    width={box.width}
                    height={box.height}
                    viewBox={`${box.left} ${box.top} ${box.width} ${box.height}`}
                  >
                    <polygon points={points(outline)} />
                  </svg>
                  <h2
                    className={`city__plaque city__plaque--${id}${next === id ? ' city__plaque--next' : ''}`}
                    style={
                      {
                        left: sign.x + sign.mid - box.left,
                        top: sign.y + (sign.foot ?? 0) - box.top,
                        '--mid': `${sign.mid}px`,
                        '--drop': sign.foot === undefined ? '0px' : '-100%',
                        '--from': sign.foot === undefined ? '0px' : `calc(100% - ${sign.foot}px)`,
                      } as CSSProperties
                    }
                  >
                    <span className="city__badge">
                      <svg
                        viewBox="0 0 24 24"
                        fill="currentColor"
                        fillRule="evenodd"
                        aria-hidden="true"
                      >
                        <path d={PLACE_ICONS[id]} />
                      </svg>
                    </span>
                    <span className="city__board">
                      {name}
                      {id === 'caravanserai' && (
                        <span className="city__plaque-sub" lang="ar" dir="rtl">
                          الخان
                        </span>
                      )}
                    </span>
                    <span className="city__post" />
                    {fresh === id && <NewMark />}
                  </h2>
                </Link>
              );
            })}
            {event && <Bunting name={event.name} colors={event.colors} />}
            {friends.slice(0, seats.length).map((f, i) => {
              const spot = seats[i] as (typeof seats)[number];
              return (
                <Link
                  key={f.id}
                  ref={leaving}
                  href={visitPath(f.id)}
                  className="city__friend"
                  aria-label={`${f.name}, a friend: visit their house`}
                  style={{
                    left: spot.x - (AVATAR_BOX.width / 2) * FRIEND_SCALE,
                    top: spot.feetY - AVATAR_BOX.feetY * FRIEND_SCALE,
                  }}
                >
                  {isTall(f.look) && (
                    <Avatar
                      look={f.look}
                      aloft
                      shadow={false}
                      className="city__aloft"
                      width={AVATAR_BOX.width * FRIEND_SCALE}
                      height={(AVATAR_BOX.height + 10) * FRIEND_SCALE}
                    />
                  )}
                  <Avatar
                    look={f.look}
                    aloft={isTall(f.look) ? false : undefined}
                    shadow
                    width={AVATAR_BOX.width * FRIEND_SCALE}
                    height={(AVATAR_BOX.height + 10) * FRIEND_SCALE}
                  />
                  <span className="city__friend-name">{f.name}</span>
                </Link>
              );
            })}
            {onNour && (
              <button
                type="button"
                className="city__nour"
                aria-label={`${NOUR}, the lamplighter: hear what ${NOUR} has to say`}
                onClick={() => {
                  // The Guidebook comes under the finger: a double tap’s second opens no page (#1458).
                  guardTap();
                  onNour();
                }}
                style={{
                  left: NOUR_SPOT.x - (AVATAR_BOX.width / 2) * NOUR_SPOT.scale,
                  top: NOUR_SPOT.feetY - AVATAR_BOX.feetY * NOUR_SPOT.scale,
                }}
              >
                <Avatar
                  look={NOUR_LOOK}
                  pole
                  shadow
                  width={AVATAR_BOX.width * NOUR_SPOT.scale}
                  height={(AVATAR_BOX.height + 10) * NOUR_SPOT.scale}
                />
              </button>
            )}
            {/* Apart from you, so what you hold up passes under the signs. */}
            {isTall(look) && (
              <Avatar
                look={look}
                aloft
                shadow={false}
                className={`city__aloft city__aloft--you${walk ? ' city__figure--walking' : ''}`}
                width={AVATAR_BOX.width * AVATAR_SPOT.scale}
                height={(AVATAR_BOX.height + 10) * AVATAR_SPOT.scale}
                style={youAt}
              />
            )}
            <div className="city__avatar" role="img" aria-label="Your character">
              <Avatar
                look={look}
                aloft={isTall(look) ? false : undefined}
                shadow
                className={`city__figure${walk ? ' city__figure--walking' : ''}`}
                width={AVATAR_BOX.width * AVATAR_SPOT.scale}
                height={(AVATAR_BOX.height + 10) * AVATAR_SPOT.scale}
                style={youAt}
              />
            </div>
          </div>
        </div>
      </div>
      {pan && (
        <nav className="city__dock" aria-label="Places">
          {DOCK.map((id) => {
            const [word, rest] = DOCK_NAMES[id];
            const waiting = id === 'board' ? chests : 0;
            const told = waiting ? `, ${waiting} chest${waiting > 1 ? 's' : ''} waiting` : '';
            return (
              <Link
                key={id}
                href={PLACE_PATHS[id]}
                {...headingTo(id)}
                className={`city__dockitem city__dockitem--${id}`}
                aria-label={`${word}${rest}${fresh === id ? ', new' : ''}${told}`}
              >
                <span className="city__badge">
                  <svg
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    fillRule="evenodd"
                    aria-hidden="true"
                  >
                    <path d={PLACE_ICONS[id]} />
                  </svg>
                </span>
                {word}
                {fresh === id && <NewMark />}
                {waiting > 0 && (
                  <span className="city__slot">
                    <span className="city__count">{waiting}</span>
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      )}
      <div className="city__overlay">{children}</div>
      {bar}
    </main>
  );
}
