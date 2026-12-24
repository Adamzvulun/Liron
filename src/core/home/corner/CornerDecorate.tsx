// Decorating Your House from the corner (#1025): today's Decorate (useDecorating) on the 14 × 10
// floor of diamonds. A diamond is a button; a drag moves the view and never sets a piece down.
// It is a preview and saves nothing until #1029.
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type SVGProps,
} from 'react';
import { BackLink } from '../../ui/BackLink.tsx';
import { Button } from '../../ui/Button.tsx';
import { Panel } from '../../ui/Panel.tsx';
import { Reload } from '../../ui/Reload.tsx';
import { clamp, pieceAt as pieceOn, wallAt } from '../decorate.ts';
import { isFloor, type Layout, type PieceDef, type Placed } from '../layout.ts';
import type { Cell } from '../path.ts';
import { StylePickers } from '../StylePickers.tsx';
import { cap, holding, the, useDecorating } from '../useDecorating.ts';
import { DEFS, STEPS } from '../uses.ts';
import {
  cellName,
  cellsUnder,
  CORNER_ROOM,
  cornerStands,
  footOf,
  placeAt,
  wallName,
} from './decorate.ts';
import { cellAt, COLS, floorPoint, HALF_H, HALF_W, ROWS } from './grid.ts';
import { artOf, pieceAt } from './hit.ts';
import { FLOOR_OUTLINE, ROOM_BOX, roomScene, TOP, type Drawn } from './pictures.ts';
import { WALL_PLACES } from './walls.ts';
import './decorate.css';

const [BOX_X, BOX_Y, BOX_W, BOX_H] = ROOM_BOX;
const across = (x: number) => `${((x - BOX_X) / BOX_W) * 100}%`;
const down = (y: number) => `${((y - BOX_Y) / BOX_H) * 100}%`;
/** How tall a hanging piece’s button is, on the stage. */
const HUNG_HIGH = 90;
const ALL_CELLS: Cell[] = Array.from({ length: COLS * ROWS }, (_, i) => [
  i % COLS,
  Math.floor(i / COLS),
]);
const diamondPoints = ([c, r]: Cell) =>
  [floorPoint(c, r), floorPoint(c + 1, r), floorPoint(c + 1, r + 1), floorPoint(c, r + 1)].join(
    ' ',
  );

// The wall above each wall place's square, from the floor to the top: its shape on the stage, and
// the button over it.
const WALL_SHAPES = Object.entries(WALL_PLACES).map(([slot, { wall, square }]) => {
  const end = (n: number) => (wall === 'left' ? floorPoint(0, n) : floorPoint(n, 0));
  const [[ax, ay], [bx, by]] = [end(square), end(square + 1)];
  const [x, y] = [Math.min(ax, bx), Math.min(ay, by) - TOP];
  const high = TOP + HALF_H;
  const corners = [
    [ax, ay],
    [bx, by],
    [bx, by - TOP],
    [ax, ay - TOP],
  ] as const;
  return {
    slot: Number(slot),
    points: corners.join(' '),
    style: {
      left: across(x),
      top: down(y),
      width: `${(HALF_W / BOX_W) * 100}%`,
      height: `${(high / BOX_H) * 100}%`,
      clipPath: `polygon(${corners
        .map(([px, py]) => `${((px - x) / HALF_W) * 100}% ${((py - y) / high) * 100}%`)
        .join(', ')})`,
    },
  };
});
const onTheWall = (def: PieceDef) =>
  `${holding(def)} It goes on the wall, in one of the marked places; Tab reaches them too.`;
const notThere = (def: PieceDef) =>
  `${cap(the(def))} goes on the wall. Tap a marked place there, or press Tab to reach one, then Enter.`;

export function CornerDecorate({
  layout,
  owned,
  elsewhere,
  pictures,
  picture: load,
  onDone,
  onCancel,
}: {
  layout: Layout;
  owned: readonly string[];
  elsewhere: readonly string[];
  /** The walking room's: each picture's address, in or failed, and what to set on its image. */
  pictures: Readonly<Record<string, boolean>>;
  picture: (href: string) => SVGProps<SVGImageElement>;
  onDone: (layout: Layout) => void;
  onCancel: () => void;
}) {
  const d = useDecorating({
    layout,
    owned,
    elsewhere,
    room: CORNER_ROOM,
    stands: cornerStands,
  });
  const { held, draft } = d;
  const wallHeld = held?.def.place === 'wall' ? held.def : null;
  const room = useRef<HTMLDivElement>(null);
  const tray = useRef<HTMLDivElement>(null);
  // The one diamond in the Tab order; the arrows move it.
  const [cursor, setCursor] = useState<Cell>([Math.floor(COLS / 2), Math.floor(ROWS / 2)]);
  const diamond = ([c, r]: Cell) =>
    room.current?.querySelector<HTMLElement>(`[data-cell="${c},${r}"]`);

  // Where the focus goes once a control it was on is gone: the diamond, or a piece in the tray.
  const next = useRef<'cell' | { tray: string } | null>(null);
  useEffect(() => {
    const to = next.current;
    if (!to) return;
    next.current = null;
    if (to === 'cell') diamond(cursor)?.focus();
    else tray.current?.querySelector<HTMLElement>(`[data-id="${to.tray}"]`)?.focus();
  });

  useEffect(() => {
    const el = room.current;
    if (!el) return;
    // Opens on the middle of the floor.
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
    el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
    el.focus({ preventScroll: true });
  }, []);

  // A press by finger or mouse: its focus must not move the view from under it.
  const pressing = useRef(false);
  const drag = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(
    null,
  );
  const pointerDown = (e: PointerEvent<HTMLDivElement>) => {
    pressing.current = true;
    // A finger pans by the browser's own scrolling; a mouse is moved here.
    const el = e.currentTarget;
    drag.current =
      e.pointerType === 'mouse' && e.button === 0
        ? { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop, moved: false }
        : null;
  };
  const pointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const from = drag.current;
    if (!from || !(e.buttons & 1)) return;
    const [dx, dy] = [e.clientX - from.x, e.clientY - from.y];
    if (!from.moved && Math.hypot(dx, dy) < 6) return;
    if (!from.moved) e.currentTarget.setPointerCapture(e.pointerId);
    from.moved = true;
    e.currentTarget.scrollLeft = from.left - dx;
    e.currentTarget.scrollTop = from.top - dy;
  };

  const scene = roomScene(d.shown);
  const drawn = [...scene.hung, ...scene.standing];
  // Fetched beside the scene's own, for a tap to read.
  for (const p of drawn) artOf(p.href);

  const lift = (p: Placed, cell: Cell | null) => {
    d.pickUp(p, cell);
    if (!isFloor(p)) d.setSay(onTheWall(DEFS.get(p.id) as PieceDef));
    if (cell) setCursor(cell);
  };

  /** A press on a diamond: sets the held piece there, or picks up what is on it. */
  const press = (cell: Cell) => {
    setCursor(cell);
    if (!held) {
      const p = pieceOn(draft, { cell });
      if (p) lift(p, cell);
      return;
    }
    // Where it already stands for, it stays: a double tap doesn't shift it.
    const kept = held.cell && held.cell[0] === cell[0] && held.cell[1] === cell[1];
    const facing = held.at && isFloor(held.at) ? held.at.facing : undefined;
    const at = kept ? held.at : placeAt(held.def, cell, facing);
    // Out on the floor there is no wall above.
    if (at) d.setDown(at);
    else d.setSay(notThere(held.def));
  };

  // Whether the last click hung a piece on a wall place.
  const justHung = useRef(false);
  /** A press on a wall place: hangs the held piece there, or says why not. */
  const hang = (slot: number, pressed: HTMLElement | null) => {
    if (!held) return;
    const at = wallAt(held.def, slot);
    const no = d.refusal(at);
    d.setDown(at);
    // The wall places go with the piece: the focus must be on something that stays.
    if (no || isFloor(at)) return;
    const foot = footOf(at.slot);
    if (foot) setCursor(foot);
    justHung.current = true;
    if (pressed) pressed.focus({ preventScroll: true });
    else next.current = 'cell';
  };

  const click = (e: MouseEvent<HTMLDivElement>) => {
    pressing.current = false;
    if (e.detail > 0 && drag.current?.moved) return;
    const second = justHung.current && e.detail > 1;
    justHung.current = false;
    const target = e.target as Element;
    const wall = draft.pieces.find(
      (p) => p.id === target.closest('[data-wall]')?.getAttribute('data-wall'),
    );
    const place = target.closest('[data-slot]')?.getAttribute('data-slot');
    if (place) return hang(Number(place), e.detail ? e.currentTarget : null);
    const own = target.closest('[data-cell]')?.getAttribute('data-cell');
    const named = own ? (own.split(',').map(Number) as [number, number]) : null;
    // A key or a screen reader has no point: the button pressed says which.
    if (e.detail === 0) {
      if (wall && !held) {
        lift(wall, isFloor(wall) ? null : footOf(wall.slot));
        next.current = 'cell';
      } else if (named) press(named);
      return;
    }
    const box = e.currentTarget.firstElementChild?.getBoundingClientRect();
    if (!box) return;
    const x = BOX_X + ((e.clientX - box.left) / box.width) * BOX_W;
    const y = BOX_Y + ((e.clientY - box.top) / box.height) * BOX_H;
    const cell = cellAt(x, y);
    if (!held) {
      // The second press of a double tap on a wall place, over what the first hung: nothing.
      if (second) return;
      // The piece painted there, front one first; else what its square or button holds.
      const painted = pieceAt(drawn, x, y);
      const p = draft.pieces.find((q) => q.id === painted) ?? wall;
      if (p) {
        // A hanging piece’s button goes as it is picked up: the room takes the focus it had.
        // So does one a floor piece was drawn over.
        if (!isFloor(p) || wall) e.currentTarget.focus({ preventScroll: true });
        return lift(p, cell);
      }
    }
    if (cell) press(cell);
    else if (wallHeld) d.setSay(notThere(wallHeld));
  };

  const key = (e: KeyboardEvent) => {
    pressing.current = false;
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (held && (e.key === 'r' || e.key === 'R')) return d.spin();
    if (e.target === e.currentTarget && held && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      return wallHeld && !held.at ? d.setSay(notThere(wallHeld)) : d.setDown();
    }
    const step = e.key.startsWith('Arrow') ? STEPS[e.key] : undefined;
    if (!step) return;
    e.preventDefault();
    const go = ([x, y]: Cell) => {
      const to: Cell = [clamp(cursor[0] + x, 0, COLS - 1), clamp(cursor[1] + y, 0, ROWS - 1)];
      setCursor(to);
      diamond(to)?.focus();
      return to;
    };
    if (!held) return void go(step);
    const from = held.at && isFloor(held.at) ? held.at : null;
    if (!from) {
      const to = go(step);
      const at = placeAt(held.def, to);
      if (at) d.setHeld({ ...held, at, cell: to });
      return;
    }
    // A square from where the piece is, whichever of its squares holds the focus: `placeAt` is
    // asked for the middle of its front row, moved a step.
    const [w, deep] = held.def.size;
    const front: Cell = [from.at[0] + Math.floor((w - 1) / 2), from.at[1] + deep - 1];
    const at = placeAt(held.def, [front[0] + step[0], front[1] + step[1]], from.facing);
    if (!at || !isFloor(at)) return;
    const moved: Cell = [at.at[0] - from.at[0], at.at[1] - from.at[1]];
    if (!moved[0] && !moved[1])
      return d.setSay(`${cap(the(held.def))} can’t go any farther that way.`);
    d.setHeld({ ...held, at, cell: go(moved) });
    d.setSay(holding(held.def));
  };

  const putBack = () => {
    if (!held) return;
    next.current = held.was ? 'cell' : { tray: held.def.id };
    d.putBack();
  };
  const store = () => {
    if (!held) return;
    next.current = { tray: held.def.id };
    d.store();
  };
  // The second press of a double tap lands on whatever moved under it: it does nothing.
  const first = (e: MouseEvent) => e.detail < 2;

  const marked = held?.at ? cellsUnder(held.at, held.def) : [];
  const tone = held?.at && d.refusal(held.at) ? 'no' : 'ok';

  const picture = ({ id, href, box: [x, y, width, height] }: Drawn) => (
    <image key={id} data-piece={id} {...load(href)} x={x} y={y} width={width} height={height} />
  );
  const lost = [scene.floor, scene.walls, ...drawn.map((p) => p.href)].some(
    (href) => pictures[href] === false,
  );

  return (
    <main
      className="corner corner--decorating"
      onKeyDown={(e) => {
        if (e.key === 'Escape') putBack();
      }}
    >
      <div className="deco__head">
        <BackLink href="/house">← Back to your house</BackLink>
        <h1 className="deco__title">Your House</h1>
      </div>
      <div className="deco__body">
        <div
          ref={room}
          className="corner__room"
          role="group"
          aria-label="Your room, decorating. Tap a piece to pick it up, then where it goes. Drag to look around."
          tabIndex={-1}
          onKeyDown={key}
          onClick={click}
          onPointerDown={pointerDown}
          onPointerMove={pointerMove}
          onPointerCancel={() => {
            pressing.current = false;
          }}
          onFocus={(e) => {
            if (e.target !== e.currentTarget && !pressing.current)
              e.target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          }}
        >
          <div className="deco__plane" style={{ '--w': BOX_W, '--h': BOX_H } as CSSProperties}>
            <svg className="corner__scene" viewBox={ROOM_BOX.join(' ')} aria-hidden="true">
              <image {...load(scene.floor)} x={BOX_X} y={BOX_Y} width={BOX_W} height={BOX_H} />
              <image {...load(scene.walls)} x={BOX_X} y={BOX_Y} width={BOX_W} height={BOX_H} />
              <clipPath id="deco-floor">
                <polygon points={FLOOR_OUTLINE} />
              </clipPath>
              {ALL_CELLS.map((c) => (
                <polygon key={c.join()} className="deco__line" points={diamondPoints(c)} />
              ))}
              {scene.hung.map(picture)}
              {scene.standing.filter((p) => p.flat).map(picture)}
              {wallHeld &&
                WALL_SHAPES.map((w) => (
                  <polygon key={w.slot} className="deco__place-line" points={w.points} />
                ))}
              {marked.map((c) => (
                <polygon
                  key={c.join()}
                  className={`deco__mark deco__mark--${tone}`}
                  points={diamondPoints(c)}
                />
              ))}
              <path
                d={scene.standing
                  .map((p) => (pictures[p.href] === false ? '' : (p.shadow ?? '')))
                  .join('')}
                clipPath="url(#deco-floor)"
                fill="#2a1810"
                fillOpacity={0.22}
              />
              {scene.standing.filter((p) => !p.flat).map(picture)}
            </svg>
            {/* What hangs, each a button, so a keyboard can take it down (WCAG 2.1.1). */}
            {!held &&
              draft.pieces.map((p) => {
                const def = DEFS.get(p.id);
                const art = scene.hung.find((q) => q.id === p.id);
                if (!def || !art || isFloor(p)) return null;
                const [x, y, w, h] = art.box;
                // As wide as its wall places, around the middle of its picture.
                const wide = def.size[0] * HALF_W;
                return (
                  <button
                    key={p.id}
                    type="button"
                    className="deco__hung"
                    data-wall={p.id}
                    aria-label={`The ${def.name}, on the wall`}
                    style={{
                      left: across(x + w / 2 - wide / 2),
                      top: down(y + h / 2 - HUNG_HIGH / 2),
                      width: `${(wide / BOX_W) * 100}%`,
                      height: `${(HUNG_HIGH / BOX_H) * 100}%`,
                    }}
                  />
                );
              })}
            {ALL_CELLS.map((c) => {
              const [x, y] = floorPoint(c[0] + 0.5, c[1] + 0.5);
              return (
                <button
                  key={c.join()}
                  type="button"
                  className="deco__cell"
                  data-cell={c.join()}
                  aria-label={cellName(draft, c)}
                  tabIndex={c[0] === cursor[0] && c[1] === cursor[1] ? 0 : -1}
                  style={{
                    left: across(x - HALF_W),
                    top: down(y - HALF_H),
                    width: `${((2 * HALF_W) / BOX_W) * 100}%`,
                    height: `${(HALF_W / BOX_H) * 100}%`,
                  }}
                />
              );
            })}
            {/* After the diamonds, so a Tab from the floor reaches them. */}
            {wallHeld &&
              WALL_SHAPES.map((w) => (
                <button
                  key={w.slot}
                  type="button"
                  className="deco__place"
                  data-slot={w.slot}
                  aria-label={wallName(draft, w.slot)}
                  style={w.style}
                />
              ))}
          </div>
        </div>
        <section className="deco__side" aria-label="Decorate">
          <div className="deco__actions">
            <Button
              onClick={(e) => {
                const done = first(e) && d.finish();
                if (done) onDone(done);
              }}
            >
              Done
            </Button>
            <Button kind="plain" onClick={(e) => first(e) && onCancel()}>
              Cancel
            </Button>
          </div>
          {lost && (
            <p className="deco__say" role="alert">
              The room’s pictures couldn’t be loaded. Check your connection.{' '}
              <Reload calm="Reloading clears this preview." />
            </p>
          )}
          <div className="deco__actions deco__actions--piece">
            {d.turnable && held && (
              <Button kind="plain" onClick={d.spin}>
                Turn {the(held.def)}
              </Button>
            )}
            {held && d.storable && (
              <Button kind="plain" onClick={(e) => first(e) && store()}>
                Store {the(held.def)}
              </Button>
            )}
            {held && (
              <Button kind="plain" onClick={(e) => first(e) && putBack()}>
                Put it back
              </Button>
            )}
          </div>
          <p className="deco__say" role="status">
            {d.say}
          </p>
          <p className="deco__preview">This is a preview: changes here aren’t saved yet.</p>
          <StylePickers styles={d.styles} draft={draft} onPick={d.setStyle} />
          <Panel title="In the tray">
            <div ref={tray}>
              {d.tray.length === 0 ? (
                <p className="deco__empty">{d.emptyTray}</p>
              ) : (
                <ul className="deco__tray">
                  {d.tray.map((def) => (
                    <li key={def.id}>
                      <Button
                        kind="plain"
                        data-id={def.id}
                        onClick={(e) => {
                          if (!first(e)) return;
                          d.fromTray(def);
                          if (def.place === 'wall') d.setSay(onTheWall(def));
                          next.current = 'cell';
                        }}
                      >
                        Pick up {the(def)}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Panel>
        </section>
      </div>
    </main>
  );
}
