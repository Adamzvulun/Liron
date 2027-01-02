// Decorating from the corner (#1025, #1027): Decorate (useDecorating) on the floor of
// diamonds of the room or the roof (places.ts). A diamond is a button; a drag moves the view and never sets a piece down.
// Done saves the room, and Decorate stays open until the save has landed.
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type SVGProps,
  type UIEvent,
} from 'react';
import { guardPage, guardTap } from '../../player/useDialogFocus.ts';
import { dropBackStep, useBackStep } from '../../ui/backStep.ts';
import { navigate } from '../../router.ts';
import { BackLink } from '../../ui/BackLink.tsx';
import { Button } from '../../ui/Button.tsx';
import { Panel } from '../../ui/Panel.tsx';
import { Reload } from '../../ui/Reload.tsx';
import { clamp, pieceAt as pieceOn, wallAt } from '../decorate.ts';
import {
  isFloor,
  ROOM,
  slotsOf,
  type Layout,
  type PieceDef,
  type Placed,
  type RoomId,
} from '../layout.ts';
import type { Cell } from '../path.ts';
import { SampleMark, SampleNote } from '../sampleMark.tsx';
import { StylePickers } from '../StylePickers.tsx';
import { SAVE_WAIT_MS } from '../savesFirst.ts';
import { cap, holding, the, useDecorating } from '../useDecorating.ts';
import { DEFS, STEPS } from '../uses.ts';
import { cellName, cellsUnder, footOf, placeAt, roomKey, wallName } from './decorate.ts';
import { cellAt, floorPoint, HALF_H, HALF_W, type Pt } from './grid.ts';
import { saveLost } from './lostSave.ts';
import { Unreachable } from '../../progress/store.ts';
import { artOf, pieceAt } from './hit.ts';
import { roomScene, TOP, type Drawn } from './pictures.ts';
import { PLACES, type Place } from './places.ts';
import { WALL_PLACES } from './walls.ts';
import { stoodAt } from '../../messages/lastPlace.ts';
import { MessageIcon } from '../../messages/MessageIcon.tsx';
import './decorate.css';

/** A wall place’s panel, from and to, above the floor: over the wainscot, under the top. */
const [PANEL_LOW, PANEL_HIGH] = [88, 224];
/** How tall a hanging piece’s button is, on the stage. */
const HUNG_HIGH = 90;
const diamondPoints = ([c, r]: Cell) =>
  [floorPoint(c, r), floorPoint(c + 1, r), floorPoint(c + 1, r + 1), floorPoint(c, r + 1)].join(
    ' ',
  );

// Each wall place twice: the panel drawn on the wall behind what hangs, about where a piece
// hangs, with a gap to its neighbor; and the button over its square, from the floor to the top.
const WALL_SHAPES = Object.entries(WALL_PLACES).map(([slot, { wall, square }]) => {
  const end = (n: number) => (wall === 'left' ? floorPoint(0, n) : floorPoint(n, 0));
  const quad = (from: number, to: number, low: number, high: number): Pt[] => {
    const [[ax, ay], [bx, by]] = [end(square + from), end(square + to)];
    return [
      [ax, ay - low],
      [bx, by - low],
      [bx, by - high],
      [ax, ay - high],
    ];
  };
  const tap = quad(0, 1, 0, TOP);
  const panel = quad(0.12, 0.88, PANEL_LOW, PANEL_HIGH);
  const x = Math.min(...tap.map(([px]) => px));
  const y = Math.min(...tap.map(([, py]) => py));
  const high = TOP + HALF_H;
  const clip = (points: Pt[]) =>
    `polygon(${points
      .map(([px, py]) => `${((px - x) / HALF_W) * 100}% ${((py - y) / high) * 100}%`)
      .join(', ')})`;
  return {
    slot: Number(slot),
    quad: panel,
    points: panel.join(' '),
    shape: clip(panel),
    // The button’s corner and size on the stage, and what of it takes the press.
    x,
    y,
    high,
    tap: clip(tap),
  };
});
/** The place a wall piece would hang from for a press on `slot`: a wide one is moved along. */
const wallSlot = (def: PieceDef, slot: number) => {
  const at = wallAt(def, slot);
  return isFloor(at) ? slot : at.slot;
};
const onTheWall = (def: PieceDef) =>
  `Holding ${the(def)}. Tap a marked place, or use the arrow keys and Enter.`;
const notThere = (def: PieceDef) =>
  `${cap(the(def))} goes on the wall. Tap a marked place, or use the arrow keys and Enter.`;

const UNSAVED =
  'Your changes aren’t saved. Press Done to keep them, or go back again to leave without them.';
const TAKEN = 'Every wall place is taken. Put it back, then store one from the wall.';

/** Whether all of `el` is seen: inside the window and each box that scrolls it. */
function inSight(el: HTMLElement) {
  const a = el.getBoundingClientRect();
  return ['.deco__more', '.deco__side'].every((box) => {
    const b = el.closest(box)?.getBoundingClientRect();
    return !!b && a.top >= Math.max(b.top, 0) && a.bottom <= Math.min(b.bottom, window.innerHeight);
  });
}

/**
 * The free place a picked wall piece is shown at, and its number: where it hung, else the first
 * already whole in view, else the first, which the room is scrolled to. Null with none free.
 */
function showPlace(
  room: HTMLElement,
  { def, at, check }: { def: PieceDef; at: Placed | null; check: (at: Placed) => boolean },
) {
  const seen = () => {
    const r = room.getBoundingClientRect();
    return {
      left: Math.max(r.left, 0),
      top: Math.max(r.top, 0),
      right: Math.min(r.right, window.innerWidth),
      bottom: Math.min(r.bottom, window.innerHeight),
    };
  };
  const panel = (slot: number) =>
    room.querySelector(`[data-panel="${slot}"]`)?.getBoundingClientRect();
  const whole = (slot: number) => {
    const [a, b] = [panel(slot), seen()];
    return !!a && a.left >= b.left && a.top >= b.top && a.right <= b.right && a.bottom <= b.bottom;
  };
  const free = [...new Set(WALL_SHAPES.map((w) => wallSlot(def, w.slot)))].filter((slot) =>
    check(wallAt(def, slot)),
  );
  const own = at && !isFloor(at) ? at.slot : null;
  const slot = own ?? free.find(whole) ?? free[0] ?? null;
  const box = slot === null ? undefined : panel(slot);
  if (slot !== null && box && !whole(slot)) {
    const b = seen();
    room.scrollBy({
      left: (box.left + box.right - b.left - b.right) / 2,
      top: (box.top + box.bottom - b.top - b.bottom) / 2,
      behavior: 'instant',
    });
  }
  return slot;
}

/** A double tap’s reach here: the next square’s middle is as near as 27 px, at the smallest scale. */
const NEAR = 24;

export function CornerDecorate({
  where,
  layout,
  owned,
  elsewhere,
  roofUnread,
  pictures,
  picture: load,
  onSave,
  onDone,
  onLanded,
  onCancel,
  samples = [],
  sampleRoof,
  tall,
}: {
  where: RoomId;
  /** The keeper's samples among what is owned, to mark them (#1249). */
  samples?: readonly string[];
  /** On the keeper's sample of a roof that isn't open: nothing set out is saved. */
  sampleRoof?: boolean;
  /** The walking room's taller picture, where it draws that one (#1473). */
  tall?: Place['tall'];
  layout: Layout;
  owned: readonly string[];
  elsewhere: readonly string[];
  roofUnread?: boolean | 'loading';
  /** The walking room's: each picture's address, in or failed, and what to set on its image. */
  pictures: Readonly<Record<string, boolean>>;
  picture: (href: string) => SVGProps<SVGImageElement>;
  /** Saves the room (§6); it rejects when it couldn’t. */
  onSave: (layout: Layout) => Promise<void>;
  onDone: (layout: Layout) => void;
  /** A save answered too late to close anything: the room under it is this one now. */
  onLanded: (layout: Layout) => void;
  onCancel: () => void;
}) {
  const place = PLACES[where];
  const { cols, rows } = place.grid;
  const box = tall?.box ?? place.box;
  const [boxX, boxY, boxW, boxH] = box;
  const [spanX, spanY, spanW, spanH] = place.span;
  const across = (x: number) => `${((x - boxX) / boxW) * 100}%`;
  const down = (y: number) => `${((y - boxY) / boxH) * 100}%`;
  const cells: Cell[] = Array.from({ length: cols * rows }, (_, i) => [
    i % cols,
    Math.floor(i / cols),
  ]);
  const d = useDecorating({
    layout,
    owned,
    where,
    elsewhere,
    roofUnread,
    placeWords: (room, at) =>
      isFloor(at) ? cellName(room, at.at, place.room.door) : wallName(room, at.slot),
  });
  const { held, draft } = d;
  const [saving, setSaving] = useState(false);
  const doneButton = useRef<HTMLButtonElement>(null);
  const wallHeld = held?.def.place === 'wall' ? held.def : null;
  const room = useRef<HTMLDivElement>(null);
  const tray = useRef<HTMLDivElement>(null);
  // The one diamond in the Tab order; the arrows move it.
  const [cursor, setCursor] = useState<Cell>([Math.floor(cols / 2), Math.floor(rows / 2)]);
  // The floor is a diamond: at a drag’s top corners only what is past the walls would show. The
  // view stops while the floor still fills the bottom third of its height there.
  const keepFloor = ({ currentTarget: el }: UIEvent<HTMLDivElement>) => {
    const plane = el.querySelector('.deco__plane')?.getBoundingClientRect();
    if (!plane) return;
    const view = el.getBoundingClientRect();
    const s = plane.width / boxW;
    const left = boxX + (view.left - plane.left) / s;
    const bottom = boxY + (view.top + el.clientHeight - plane.top) / s;
    // The highest the floor comes in what is seen: nearest the back corner.
    const [backX, backY] = floorPoint(0, 0);
    const x = clamp(backX, left, left + el.clientWidth / s);
    const edge = backY + (Math.abs(x - backX) * HALF_H) / HALF_W;
    const short = (edge - bottom) * s + el.clientHeight / 3;
    if (short > 0) el.scrollTop += Math.ceil(short);
  };
  const diamond = ([c, r]: Cell) =>
    room.current?.querySelector<HTMLElement>(`[data-cell="${c},${r}"]`);

  const fits = (at: Placed) => !d.refusal(at);
  const tell = d.setSay;

  // Where the focus goes once a control it was on is gone: the diamond, a piece in the tray, or
  // a wall place the held piece can go to.
  const next = useRef<'cell' | 'place' | 'done' | { tray: string; finger?: boolean } | null>(null);
  const line = useRef<HTMLParagraphElement>(null);
  // Said again, the same words are still brought into view.
  const shown = useRef<readonly unknown[]>([d.said, held]);
  /** Scrolls the controls from their top to the line: the buttons above it stay where they fit. */
  const showLine = () => {
    const el = line.current;
    if (!d.say || !el?.parentElement) return;
    el.parentElement.scrollTop = 0;
    el.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  };
  // After every render, and each part acts only on what changed, so setCursor can’t loop.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    const to = next.current;
    next.current = null;
    if (to === 'cell') diamond(cursor)?.focus();
    // Only focus that dropped: an Enter meant for the way out mustn't send again.
    if (to === 'done' && document.activeElement === document.body)
      doneButton.current?.focus({ preventScroll: true });
    const now = [d.said, held];
    if (now.some((v, i) => v !== shown.current[i])) {
      shown.current = now;
      showLine();
    }
    // Only a pick from the tray or by keyboard moves the view (the-home.md): never one by finger.
    if (to === 'place' && held && room.current) {
      const slot = showPlace(room.current, { ...held, check: fits });
      const button = room.current.querySelector<HTMLElement>(`[data-slot="${slot}"]`);
      const foot = slot === null ? null : footOf(slot);
      if (foot) setCursor(foot);
      if (button) {
        button.focus({ preventScroll: true });
        // The focus brought the whole button up: the place itself has the last word.
        showLine();
        showPlace(room.current, { ...held, check: fits });
      } else diamond(cursor)?.focus();
    }
    if (to && typeof to === 'object') {
      const button = tray.current?.querySelector<HTMLElement>(`[data-id="${to.tray}"]`);
      // Only where it is in sight already: the focus mustn’t pull the line away.
      if (button && inSight(button)) button.focus({ preventScroll: true });
      else {
        // A finger moved nothing: the room takes the focus, which a diamond would scroll to.
        if (to.finger) room.current?.focus({ preventScroll: true });
        else diamond(cursor)?.focus();
        showLine();
      }
    }
  });

  useEffect(() => {
    const el = room.current;
    if (!el) return;
    // Opens on the middle of the place’s span: on the roof, not of the whole picture.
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
    // WebKit sends a double tap as two single clicks (#981): the second mustn't set it back.
    guardTap(NEAR);
    d.pickUp(p, cell);
    if (!isFloor(p)) tell(onTheWall(DEFS.get(p.id) as PieceDef));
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
    const at = kept ? held.at : placeAt(held.def, cell, facing, place.room);
    // Out on the floor there is no wall above.
    if (at) d.setDown(at);
    else tell(full ? TAKEN : notThere(held.def));
  };

  // The second press of a double tap lands on whatever moved under it: it does nothing.
  const first = (e: MouseEvent) => e.detail < 2;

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
    if (pressed) pressed.focus({ preventScroll: true });
    else next.current = 'cell';
  };

  const click = (e: MouseEvent<HTMLDivElement>) => {
    pressing.current = false;
    // While Done is on its way the room takes no moves: the answer would drop them (#1441).
    if (saving) return;
    // The browser’s own count of a double tap: only its second is dropped here.
    if ((e.detail > 0 && drag.current?.moved) || e.detail === 2) return;
    // Nor pick up again what this tap sets down.
    if (held) guardTap(NEAR);
    const target = e.target as Element;
    const wall = draft.pieces.find(
      (p) => p.id === target.closest('[data-wall]')?.getAttribute('data-wall'),
    );
    const slot = target.closest('[data-slot]')?.getAttribute('data-slot');
    if (slot) return hang(Number(slot), e.detail ? e.currentTarget : null);
    const own = target.closest('[data-cell]')?.getAttribute('data-cell');
    const named = own ? (own.split(',').map(Number) as [number, number]) : null;
    // A key or a screen reader has no point: the button pressed says which.
    if (e.detail === 0) {
      if (wall && !held) {
        lift(wall, isFloor(wall) ? null : footOf(wall.slot));
        next.current = 'place';
      } else if (named) press(named);
      return;
    }
    const box = e.currentTarget.querySelector('.deco__plane')?.getBoundingClientRect();
    if (!box) return;
    const x = boxX + ((e.clientX - box.left) / box.width) * boxW;
    const y = boxY + ((e.clientY - box.top) / box.height) * boxH;
    const cell = cellAt(x, y, place.grid);
    if (!held) {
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
    else if (wallHeld) tell(full ? TAKEN : notThere(wallHeld));
  };

  /** A wall piece held: the arrows step along the places it fits, left to right on the screen. */
  const stepAlong = (focused: string | null, [x, y]: Cell) => {
    if (!held) return;
    const fits = [...new Set(WALL_SHAPES.map((w) => wallSlot(held.def, w.slot)))];
    const now = focused ?? (held.at && !isFloor(held.at) ? held.at.slot : null);
    // Not on a place yet: the first one.
    const i = now === null ? 0 : fits.indexOf(wallSlot(held.def, Number(now))) + x + y;
    const slot = fits[i];
    if (slot === undefined) return tell(`${cap(the(held.def))} can’t go any farther that way.`);
    const foot = footOf(slot);
    if (foot) setCursor(foot);
    d.setHeld({ ...held, at: wallAt(held.def, slot), cell: null });
    tell(onTheWall(held.def), d.verdict(wallAt(held.def, slot)));
    room.current?.querySelector<HTMLElement>(`[data-slot="${slot}"]`)?.focus();
  };

  const key = (e: KeyboardEvent) => {
    pressing.current = false;
    if (saving || e.altKey || e.ctrlKey || e.metaKey) return;
    if (held && (e.key === 'r' || e.key === 'R')) return d.spin();
    if (e.target === e.currentTarget && held && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      return wallHeld && !held.at ? tell(notThere(wallHeld)) : d.setDown();
    }
    const step = e.key.startsWith('Arrow') ? STEPS[e.key] : undefined;
    if (!step) return;
    e.preventDefault();
    const go = ([x, y]: Cell) => {
      const to: Cell = [clamp(cursor[0] + x, 0, cols - 1), clamp(cursor[1] + y, 0, rows - 1)];
      setCursor(to);
      diamond(to)?.focus();
      return to;
    };
    if (!held) return void go(step);
    if (wallHeld) return stepAlong((e.target as Element).getAttribute('data-slot'), step);
    const from = held.at && isFloor(held.at) ? held.at : null;
    if (!from) {
      const to = go(step);
      const at = placeAt(held.def, to, undefined, place.room);
      if (at) {
        d.setHeld({ ...held, at, cell: to });
        tell(holding(held.def), d.verdict(at));
      }
      return;
    }
    // A square from where the piece is, whichever of its squares holds the focus: `placeAt` is
    // asked for the middle of its front row, moved a step.
    const [w, deep] = held.def.size;
    const front: Cell = [from.at[0] + Math.floor((w - 1) / 2), from.at[1] + deep - 1];
    const next: Cell = [front[0] + step[0], front[1] + step[1]];
    const at = placeAt(held.def, next, from.facing, place.room);
    if (!at || !isFloor(at)) return;
    const moved: Cell = [at.at[0] - from.at[0], at.at[1] - from.at[1]];
    if (!moved[0] && !moved[1]) return tell(`${cap(the(held.def))} can’t go any farther that way.`);
    d.setHeld({ ...held, at, cell: go(moved) });
    tell(holding(held.def), d.verdict(at));
  };

  const putBack = () => {
    if (!held) return;
    next.current = held.was ? 'cell' : { tray: held.def.id };
    d.putBack();
  };
  const store = (finger: boolean) => {
    if (!held) return;
    next.current = { tray: held.def.id, finger };
    d.store();
  };
  // Gone before the save answers: by a second Back, or by leaving the house.
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  // The room as it would be saved now, for a late answer to look at.
  const now = roomKey(held?.was ? { ...draft, pieces: [...draft.pieces, held.was] } : draft);
  // A piece in the hand counts as something done.
  const latest = useRef(now);
  useEffect(() => stoodAt('decorating'), []);
  useEffect(() => {
    latest.current = held ? '' : now;
  });
  // What leaving has already asked about: the room as it was then, or that it is still saving.
  const asked = useRef('');
  /** Back, or the way to the square: true keeps you here, and says why. */
  const stays = () => {
    const about = saving ? 'saving' : now;
    if (about === asked.current || (!saving && now === roomKey(layout))) return false;
    asked.current = about;
    tell(saving ? `Your ${place.word} is still being saved. Go back again to leave.` : UNSAVED);
    return true;
  };
  useBackStep(() => {
    if (stays()) return true;
    onCancel();
    return false;
  });
  /** A press that closes Decorate, held or doubled, takes nothing in the room it opens on. */
  const closing = () => {
    guardPage();
    guardTap();
  };
  const toSquare = (e: MouseEvent) => {
    // Another tab or window leaves this one as it is.
    if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    // Staying or leaving, a double tap or a held key is one press: Link’s own guard is skipped
    // here, and a second step back would pass the square.
    closing();
    if (stays()) return;
    dropBackStep(() => navigate('/'));
  };
  // Which press of Done is the latest.
  const attempt = useRef(0);
  const save = async (room: Layout) => {
    setSaving(true);
    asked.current = '';
    const turn = ++attempt.current;
    let late = false;
    const unanswered = setTimeout(() => {
      late = true;
      if (!here.current) return;
      setSaving(false);
      // Done was disabled meanwhile, which drops its focus.
      next.current = 'done';
      tell(`Your ${place.word} may not be saved yet. Check your connection.`);
    }, SAVE_WAIT_MS);
    try {
      await onSave(room);
    } catch (error) {
      console.warn('The room couldn’t be saved.', error);
      // A newer press has its own answer to come.
      if (turn !== attempt.current) return;
      // With no answer it may have landed: don’t say it didn’t (#1700). Done again is harmless.
      const silent = error instanceof Unreachable;
      if (!here.current) return saveLost(where, silent);
      setSaving(false);
      if (!late) next.current = 'done';
      tell(
        silent
          ? `No answer came, so your ${place.word} may not be saved. Check your connection, then press Done again.`
          : `Couldn’t save your ${place.word}. Try again in a moment.`,
      );
      return;
    } finally {
      clearTimeout(unanswered);
    }
    // Late, it closes Decorate only if nothing was done since.
    const untouched = !late || (turn === attempt.current && latest.current === roomKey(room));
    if (here.current && untouched) {
      // Here, not at the press: after a failed save, the next Done is a real one.
      closing();
      onDone(room);
    } else onLanded(room);
  };
  const marked = held?.at ? cellsUnder(held.at, held.def) : [];
  // The wall places under a held wall piece, drawn stronger.
  const under =
    wallHeld && held?.at && !isFloor(held.at)
      ? (slotsOf(held.at, wallHeld, ROOM) ?? []).map((s) => s.slot)
      : [];
  const tone = held?.at && d.refusal(held.at) ? 'no' : 'ok';
  const full =
    !!wallHeld &&
    WALL_SHAPES.every((w) => d.refusal(wallAt(wallHeld, w.slot))?.why === 'slot-taken');
  // What is refused, outlined and crossed out over every piece: a bigger one can hide its mark.
  const crossed: Pt[][] = [];
  if (tone === 'no' && wallHeld)
    for (const w of WALL_SHAPES) {
      if (under.includes(w.slot)) crossed.push(w.quad);
    }
  else if (tone === 'no' && marked.length) {
    const cs = marked.map(([c]) => c);
    const rs = marked.map(([, r]) => r);
    const [c0, r0] = [Math.min(...cs), Math.min(...rs)];
    const [c1, r1] = [Math.max(...cs) + 1, Math.max(...rs) + 1];
    crossed.push([floorPoint(c0, r0), floorPoint(c1, r0), floorPoint(c1, r1), floorPoint(c0, r1)]);
  }
  const cross = crossed
    .map(([a, b, c, e]) => `M${a} L${b} L${c} L${e}Z M${a} L${c} M${b} L${e}`)
    .join(' ');

  const picture = ({ id, href, box: [x, y, width, height] }: Drawn) => (
    <image key={id} data-piece={id} {...load(href)} x={x} y={y} width={width} height={height} />
  );
  const backs = tall ? [tall.href] : place.backs(scene);
  const lost = [...backs, ...drawn.map((p) => p.href)].some((href) => pictures[href] === false);

  return (
    <main
      // A held Enter presses once: not again on what the focus goes to next (#1458).
      onKeyDownCapture={(e) => {
        if (e.repeat && e.key === 'Enter' && (e.target as Element).closest('button'))
          e.preventDefault();
      }}
      className="corner corner--decorating"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !saving) putBack();
      }}
    >
      <div className="deco__head">
        <BackLink href="/" onClick={toSquare}>
          ← Back to the square
        </BackLink>
        <h1 className="deco__title">{place.title}</h1>
        <MessageIcon />
      </div>
      <div className="deco__body">
        <div
          ref={room}
          className="corner__room"
          role="group"
          aria-label={`Your ${place.word}, decorating. Tap a piece to pick it up, then where it goes. Drag to look around.`}
          tabIndex={-1}
          onKeyDown={key}
          onClick={click}
          onScroll={keepFloor}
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
          {/* What a drag reaches: the span. The picture goes on past it. */}
          <div
            className="deco__reach"
            style={
              {
                '--w': boxW,
                '--h': boxH,
                '--fw': spanW,
                '--fh': spanH,
                '--cx': spanX + spanW / 2 - boxX,
                '--cy': spanY + spanH / 2 - boxY,
              } as CSSProperties
            }
          >
            <div className="deco__plane">
              <svg className="corner__scene" viewBox={box.join(' ')} aria-hidden="true">
                {backs.map((href) => (
                  <image key={href} {...load(href)} x={boxX} y={boxY} width={boxW} height={boxH} />
                ))}
                <clipPath id="deco-floor">
                  <polygon points={place.floor} />
                </clipPath>
                {cells.map((c) => (
                  <polygon key={c.join()} className="deco__line" points={diamondPoints(c)} />
                ))}
                {wallHeld &&
                  WALL_SHAPES.map((w) => (
                    <g key={w.slot} data-panel={w.slot}>
                      <polygon className="deco__place-rim" points={w.points} />
                      <polygon
                        className={
                          under.includes(w.slot)
                            ? `deco__mark deco__mark--${tone}`
                            : 'deco__place-mark'
                        }
                        points={w.points}
                      />
                    </g>
                  ))}
                {scene.hung.map(picture)}
                {scene.standing.filter((p) => p.flat).map(picture)}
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
                {cross && (
                  <g data-refused="">
                    <path className="deco__cross-rim" d={cross} />
                    <path className="deco__cross" d={cross} />
                  </g>
                )}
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
                        width: `${(wide / boxW) * 100}%`,
                        height: `${(HUNG_HIGH / boxH) * 100}%`,
                      }}
                    />
                  );
                })}
              {cells.map((c) => {
                const [x, y] = floorPoint(c[0] + 0.5, c[1] + 0.5);
                return (
                  <button
                    key={c.join()}
                    type="button"
                    className="deco__cell"
                    data-cell={c.join()}
                    aria-label={cellName(draft, c, place.room.door)}
                    tabIndex={c[0] === cursor[0] && c[1] === cursor[1] ? 0 : -1}
                    style={{
                      left: across(x - HALF_W),
                      top: down(y - HALF_H),
                      width: `${((2 * HALF_W) / boxW) * 100}%`,
                      height: `${(HALF_W / boxH) * 100}%`,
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
                    style={{
                      left: across(w.x),
                      top: down(w.y),
                      width: `${(HALF_W / boxW) * 100}%`,
                      height: `${(w.high / boxH) * 100}%`,
                      clipPath: w.tap,
                    }}
                  >
                    <span style={{ clipPath: w.shape }} />
                  </button>
                ))}
            </div>
          </div>
        </div>
        <section className="deco__side" aria-label="Decorate">
          <div className="deco__actions">
            <Button
              ref={doneButton}
              disabled={saving}
              onClick={(e) => {
                const done = first(e) && d.finish();
                if (done) void save(done);
              }}
            >
              {saving ? 'Saving…' : 'Done'}
            </Button>
            <Button
              kind="plain"
              disabled={saving}
              onClick={(e) => {
                if (!first(e)) return;
                closing();
                onCancel();
              }}
            >
              Cancel
            </Button>
          </div>
          {lost && (
            <p className="deco__say" role="alert">
              The {place.word}’s pictures couldn’t be loaded. Check your connection.{' '}
              <Reload calm="Reloading loses your changes." />
            </p>
          )}
          <div className="deco__actions deco__actions--piece">
            {d.turnable && held && (
              <Button kind="plain" busy={saving} onClick={d.spin}>
                Turn {the(held.def)}
              </Button>
            )}
            {held && d.storable && (
              <Button kind="plain" busy={saving} onClick={(e) => first(e) && store(e.detail > 0)}>
                Store {the(held.def)}
              </Button>
            )}
            {held && (
              <Button kind="plain" busy={saving} onClick={(e) => first(e) && putBack()}>
                Put it back
              </Button>
            )}
          </div>
          <p ref={line} className="deco__say" role="status" aria-atomic="false">
            {/* Put in afresh each time, or the same words again aren't read. */}
            <span key={d.same}>
              {/* Only in place of the holding line: a refusal or another answer is still heard. */}
              {full && d.say === onTheWall(wallHeld)
                ? TAKEN
                : d.say || (!held && 'Tap a piece to pick it up.')}
            </span>
            {d.heard && (
              <span key={-d.said} className="deco__unseen">
                {' '}
                {d.heard}
              </span>
            )}
          </p>
          {/* Scrolls by itself, so the tray keeps its place while the line above is shown. */}
          <div className="deco__more">
            <StylePickers
              styles={d.styles}
              draft={draft}
              onPick={d.setStyle}
              samples={samples}
              waits={saving}
            />
            <Panel title="In the tray">
              <div ref={tray}>
                {(sampleRoof || samples.length > 0) && <SampleNote roof={sampleRoof} />}
                {d.tray.length === 0 ? (
                  <p className="deco__empty">{d.emptyTray}</p>
                ) : (
                  <ul className="deco__tray">
                    {d.tray.map((def) => (
                      <li key={def.id}>
                        <Button
                          kind="plain"
                          busy={saving}
                          data-id={def.id}
                          onClick={(e) => {
                            if (!first(e)) return;
                            d.fromTray(def);
                            if (def.place === 'wall') tell(onTheWall(def));
                            next.current = def.place === 'wall' ? 'place' : 'cell';
                          }}
                        >
                          Pick up {the(def)}
                          {samples.includes(def.id) && (
                            <>
                              {' '}
                              <SampleMark />
                            </>
                          )}
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
                {d.tray.length > 0 && d.unoffered && <p className="deco__empty">{d.unoffered}</p>}
              </div>
            </Panel>
          </div>
        </section>
      </div>
    </main>
  );
}
