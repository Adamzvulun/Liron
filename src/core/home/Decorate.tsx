// Decorating your room (task 7.7, docs/game/the-home.md §6): the grid over the room, a tray of
// the pieces you own and haven't placed, and one piece held at a time. A piece is picked up by
// a tap (in the room or the tray) and set down by a tap on a cell; dragging works too, and the
// arrows and Enter do the same on a keyboard. Each place is checked with the room's rules as you
// go; Done saves the whole room at once and Cancel leaves it as it was.
import type { Look } from '../avatar/looks.ts';
import { useState } from 'react';
import { clamp, floorAt, pieceAt, placeFor, towardMiddle, wallAt } from './decorate.ts';
import {
  cellsOf,
  isFloor,
  isTurn,
  ROOMS,
  type Layout,
  type Placed,
  type RoomId,
} from './layout.ts';
import type { Cell } from './path.ts';
import { Room, type Decor } from './Room.tsx';
import { SampleMark, SampleNote } from './sampleMark.tsx';
import { StylePickers } from './StylePickers.tsx';
import { the, useDecorating } from './useDecorating.ts';

const MOVES: Record<string, Cell> = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
};

export function Decorate({
  layout,
  look,
  owned,
  onSave,
  onDone,
  onCancel,
  where = 'home',
  elsewhere,
  samples = [],
  sampleRoof,
}: {
  /** The keeper's samples among what is owned, to mark them (#1249). */
  samples?: readonly string[];
  /** On the keeper's sample of a roof that isn't open: nothing set out is saved. */
  sampleRoof?: boolean;
  layout: Layout;
  look: Look;
  /** The item ids the player owns: the furniture among them can be placed. */
  owned: readonly string[];
  /** Which room is being decorated: the house, or the roof (task 8.4, §16). */
  where?: RoomId;
  /** The pieces standing in the player's other room, which stay out of the tray. */
  elsewhere?: readonly string[];
  onSave: (layout: Layout) => Promise<void>;
  onDone: (layout: Layout) => void;
  onCancel: () => void;
}) {
  const ROOM = ROOMS[where];
  const {
    styles,
    draft,
    held,
    setHeld,
    say,
    setSay,
    refusal,
    shown,
    tray,
    emptyTray,
    pickUp,
    fromTray,
    setDown,
    putBack,
    turnable,
    spin,
    storable,
    store,
    finish,
    setStyle,
  } = useDecorating({ layout, owned, where, elsewhere });
  const [focus, setFocus] = useState(0);
  const [saving, setSaving] = useState(false);
  // A press that picked a piece up: let go where it was, it stays held; dragged, it is set down.
  const [grab, setGrab] = useState<Placed | null>(null);

  const onPress: Decor['onPress'] = (spot, phase) => {
    if (!held) {
      if (phase !== 'down') return;
      const p = pieceAt(draft, spot);
      if (p) {
        pickUp(p);
        setGrab(p);
      }
      return;
    }
    const at = placeFor(held.def, spot, held.at && isFloor(held.at) ? held.at.facing : undefined);
    if (phase !== 'up') {
      if (at) setHeld({ ...held, at });
      return;
    }
    // Let go where it was just picked up: still held, for a tap on where it goes.
    if (grab && at && JSON.stringify(at) === JSON.stringify(grab)) {
      setGrab(null);
      return;
    }
    setGrab(null);
    if (at) setDown(at);
  };

  const onKey: Decor['onKey'] = (key) => {
    if (!held) return false;
    if (key === 'Escape') {
      putBack();
      return true;
    }
    if (key === 'Enter' || key === ' ') {
      setDown();
      return true;
    }
    if (key === 'r' || key === 'R') {
      spin();
      return true;
    }
    const d = MOVES[key];
    if (!d) return false;
    const def = held.def;
    const now = held.at;
    let next: Placed | null;
    if (def.place === 'wall') {
      const slot = now && !isFloor(now) ? now.slot + d[0] : ROOM.slots[0]?.slot;
      next = slot === undefined ? null : wallAt(def, slot);
    } else if (now && isFloor(now)) {
      const [w, dd] = def.size;
      const x = clamp(now.at[0] + d[0], 0, ROOM.cols - w);
      const y = clamp(now.at[1] + d[1], 0, ROOM.rows - dd);
      next = { ...now, at: [x, y], facing: isTurn(now.facing) ? now.facing : towardMiddle(x, w) };
    } else {
      next = floorAt(def, [Math.floor(ROOM.cols / 2), Math.floor(ROOM.rows / 2)]);
    }
    if (next) setHeld({ ...held, at: next });
    return true;
  };

  const marks: Decor['marks'] =
    held?.at && isFloor(held.at)
      ? [
          {
            cells: cellsOf(held.at, held.def).map(([x, y]): [number, number] => [x, y]),
            tone: refusal(held.at) ? 'no' : 'ok',
          },
        ]
      : [];

  const done = async () => {
    const room = finish();
    if (!room) return;
    setSaving(true);
    try {
      await onSave(room);
      onDone(room);
    } catch {
      setSaving(false);
      setSay(`Couldn’t save your ${where === 'roof' ? 'roof' : 'room'}. Try again in a moment.`);
    }
  };

  return (
    <>
      <Room
        layout={shown}
        look={look}
        where={where}
        decor={{ marks, onPress, onKey, holding: !!held, focus }}
      />
      <section className="decorate" aria-label="Decorate">
        <p className="decorate__say" role="status">
          {say}
        </p>
        <div className="decorate__actions">
          {turnable && held && (
            <button type="button" className="decorate__button" onClick={spin}>
              Turn {the(held.def)}
            </button>
          )}
          {held && storable && (
            <button type="button" className="decorate__button" onClick={store}>
              Store {the(held.def)}
            </button>
          )}
          {held && (
            <button type="button" className="decorate__button" onClick={putBack}>
              Put it back
            </button>
          )}
          <button
            type="button"
            className="decorate__button decorate__button--main"
            onClick={() => void done()}
            disabled={saving}
          >
            {saving ? 'Saving…' : 'Done'}
          </button>
          <button type="button" className="decorate__button" onClick={onCancel} disabled={saving}>
            Cancel
          </button>
        </div>
        <StylePickers styles={styles} draft={draft} onPick={setStyle} samples={samples} />
        <h2 className="decorate__title">In the tray</h2>
        {(sampleRoof || samples.length > 0) && <SampleNote roof={sampleRoof} />}
        {tray.length === 0 ? (
          <p className="decorate__empty">{emptyTray}</p>
        ) : (
          <ul className="decorate__tray">
            {tray.map((d) => (
              <li key={d.id}>
                <button
                  type="button"
                  className="decorate__piece"
                  onClick={() => {
                    fromTray(d);
                    setFocus((n) => n + 1);
                  }}
                >
                  Pick up {the(d)}
                  {samples.includes(d.id) && (
                    <>
                      {' '}
                      <SampleMark />
                    </>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
