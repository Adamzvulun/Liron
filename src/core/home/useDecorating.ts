// What decorating a room holds and says (task 7.7, docs/game/the-home.md §6), for
// corner/CornerDecorate.tsx (#1025): the room as it is being changed, the one piece held, the
// tray, and the line that says what happened.
import { useMemo, useState } from 'react';
import { ALL, FACING_WORDS, ownedPieces, turn, without } from './decorate.ts';
import {
  checkLayout,
  isFloor,
  ownedStyles,
  PANELS,
  refusalText,
  ROOMS,
  type Layout,
  type PieceDef,
  type Placed,
  type RoomId,
} from './layout.ts';
import type { Cell } from './path.ts';

export const the = (def: PieceDef) => `the ${def.name}`;
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const holding = (def: PieceDef) =>
  `Holding ${the(def)}. Tap where it goes, or use the arrow keys and Enter.`;

/** A saved room the rule for the way to a piece won’t take (#1029): which to move. */
const noWay = (id: string) => {
  const def = ALL.get(id);
  return `There’s no way to ${def ? the(def) : 'one piece'} now. Move it, or what stands in front of it.`;
};

const NONE: readonly string[] = [];

export interface Held {
  def: PieceDef;
  /** Where it would go now; null until it is first moved (a piece just taken from the tray). */
  at: Placed | null;
  /** Where it was picked up from, to go back to on Escape; null from the tray. */
  was: Placed | null;
  /** The corner view's diamond `at` stands for: a press there again keeps it where it is. */
  cell?: Cell | null;
}

export function useDecorating({
  layout,
  owned,
  where = 'home',
  elsewhere = NONE,
  roofUnread,
  placeWords,
}: {
  layout: Layout;
  /** Words for where a piece was set down, for a screen reader. */
  placeWords?: (room: Layout, at: Placed) => string;
  /** The item ids the player owns: the furniture among them can be placed. */
  owned: readonly string[];
  /** Which room is being decorated: the house, or the roof (task 8.4, §16). */
  where?: RoomId;
  /** The pieces standing in the player's other room, which stay out of the tray. */
  elsewhere?: readonly string[];
  /** The roof couldn’t be read, or not yet: `elsewhere` is only what may be up there. */
  roofUnread?: boolean | 'loading';
}) {
  const room = ROOMS[where];
  const mine = useMemo(() => ownedPieces(owned, where), [owned, where]);
  const styles = useMemo(() => ownedStyles(owned, ROOMS[where]), [owned, where]);
  const away = useMemo(() => new Set(elsewhere), [elsewhere]);
  const [changed, setDraft] = useState(layout);
  const [held, setHeld] = useState<Held | null>(null);
  // A saved room is never rewritten, so one may open with a piece that can’t be reached.
  const [atOpen] = useState(() => checkLayout(layout, mine, room, styles, away));
  const stuck = atOpen?.why === 'cut-off';
  // `heard` follows the line out of sight; `said` counts, so the same words again are still news.
  const [line, setLine] = useState({
    say: atOpen?.why === 'cut-off' ? noWay(atOpen.id) : '',
    heard: '',
    said: 0,
    same: 0,
  });
  const { say, heard, said, same } = line;
  const setSay = (say: string, heard = '') =>
    setLine((was) => ({
      say,
      heard,
      said: was.said + 1,
      // Unmoved while only the verdict after it is news, so the words aren’t read again.
      same: heard && say === was.say ? was.same : was.said + 1,
    }));

  // What may be used can shrink while this is open (the samples taken away, in another tab): the
  // changes to your own pieces stay, and Decorate stays open.
  const usable = [
    ...mine.keys(),
    ...styles.wallpapers.map((s) => `wallpaper-${s}`),
    ...styles.floors.map((s) => `floor-${s}`),
  ];
  const [had, setHad] = useState(usable.join());
  if (had !== usable.join()) {
    setHad(usable.join());
    const gone = new Set(had.split(',').filter((id) => !usable.includes(id)));
    if (gone.size) {
      setDraft((l) => without(l, gone));
      if (held && gone.has(held.def.id)) {
        setHeld(null);
        setSay('');
      }
    }
  }
  // A style that went is the saved room's again, which may arrive a moment after.
  const style = (part: 'wallpaper' | 'floor') =>
    changed[part] ||
    (styles[`${part}s`].includes(layout[part])
      ? layout[part]
      : (ROOMS[where][`${part}s`][0] ?? ''));
  const draft = { ...changed, wallpaper: style('wallpaper'), floor: style('floor') };

  const with_ = (at: Placed) => ({ ...draft, pieces: [...draft.pieces, at] });
  const check = (l: Layout) => checkLayout(l, mine, room, styles, away);
  // In a room that opened blocked, a move isn’t refused for the way: a second blocked spot would
  // hold the first one shut. Done still refuses until every way is open.
  const refusal = (at: Placed) => {
    const no = check(with_(at));
    return stuck && no?.why === 'cut-off' ? null : no;
  };
  /** Whether the held piece fits at `at`, in words. */
  const verdict = (at: Placed) => {
    const no = refusal(at);
    return no ? refusalText(no, ALL, where) : 'It fits here.';
  };
  const tray = [...mine.values()].filter(
    (d) => d.id !== held?.def.id && !away.has(d.id) && !draft.pieces.some((p) => p.id === d.id),
  );

  const pickUp = (p: Placed, cell?: Cell | null) => {
    const def = ALL.get(p.id);
    if (!def) return;
    setDraft((l) => ({ ...l, pieces: l.pieces.filter((q) => q.id !== p.id) }));
    setHeld({ def, at: p, was: p, cell });
    setSay(holding(def));
  };

  /** The held piece goes back where it was picked up, or to the tray. */
  const putBack = () => {
    if (!held) return;
    if (held.was) setDraft((l) => ({ ...l, pieces: [...l.pieces, held.was as Placed] }));
    setHeld(null);
    setSay(held.was ? `Put ${the(held.def)} back.` : `${cap(the(held.def))} is back in the tray.`);
  };

  const fromTray = (def: PieceDef) => {
    if (held) putBack();
    setHeld({ def, at: null, was: null });
    setSay(holding(def));
  };

  /** Sets the held piece down where it would go; says why not when it can't. */
  const setDown = (at: Placed | null = held?.at ?? null) => {
    if (!held) return;
    if (!at) {
      setSay(`Move ${the(held.def)} first: tap a cell, or use the arrow keys.`);
      return;
    }
    const no = refusal(at);
    if (no) {
      // Refused elsewhere: the square it was picked up by no longer stands for where it is. Tried
      // where it already was (the same object), it still does, so a second Enter doesn't move it.
      setHeld({ ...held, at, cell: at === held.at ? held.cell : null });
      setSay(refusalText(no, ALL, where));
      return;
    }
    // The pieces alone: a style shown while the room is read again is not the keeper's choice.
    setDraft((l) => ({ ...l, pieces: [...l.pieces, at] }));
    setHeld(null);
    const still = stuck ? check(with_(at)) : null;
    const line = still?.why === 'cut-off' ? ` ${noWay(still.id)}` : '';
    setSay(`Set down ${the(held.def)}.${line}`, placeWords?.(with_(at), at));
  };

  // Turn the held piece (task 8.3, §15): only one that turns, and only once it is on the floor.
  const turnable = held?.at && isFloor(held.at) && held.def.turns?.length ? held.at : null;
  const spin = () => {
    if (!held || !turnable) return;
    const next = turn(held.def, turnable, room);
    if (!next) return;
    setHeld({ ...held, at: next });
    setSay(`${cap(the(held.def))}, ${FACING_WORDS[next.facing]}.`);
  };

  /** The four panels can be moved but never stored (§6). */
  const storable = !!held && !(PANELS as readonly string[]).includes(held.def.does);
  const store = () => {
    if (!held) return;
    setHeld(null);
    setSay(`Stored ${the(held.def)} in the tray.`);
  };

  /** The room to keep on Done, a held piece back where it was; null, with why, if refused. */
  const finish = (): Layout | null => {
    // A style went with the samples and the saved room's isn't read yet: there is none to send.
    if (
      (['wallpaper', 'floor'] as const).some(
        (p) => !changed[p] && !styles[`${p}s`].includes(layout[p]),
      )
    ) {
      setSay(
        'Your room hasn’t loaded yet. Try Done again in a moment, or press Cancel and reload the page.',
      );
      return null;
    }
    const done = held?.was ? with_(held.was) : draft;
    const no = check(done);
    if (!no) return done;
    setSay(refusalText(no, ALL, where));
    return null;
  };

  const setStyle = (part: 'wallpaper' | 'floor', style: string) => {
    setDraft((l) => ({ ...l, [part]: style }));
    setSay('');
  };

  // Said under a tray with pieces in it too: some of yours may be left out of it.
  const unoffered =
    away.size > 0 && roofUnread
      ? `Your roof ${roofUnread === 'loading' ? 'is still being read' : 'couldn’t be read'}, so what may be up there isn’t offered.`
      : '';

  const emptyTray =
    mine.size === 0
      ? 'No furniture yet. The Market sells it, and chests hold some.'
      : unoffered ||
        (away.size > 0
          ? `Everything else you own is ${where === 'roof' ? 'downstairs' : 'up on the roof'}.`
          : `Everything you own is ${where === 'roof' ? 'on the roof' : 'in the room'}.`);

  return {
    styles,
    draft,
    held,
    setHeld,
    say,
    heard,
    said,
    same,
    setSay,
    refusal,
    verdict,
    /** The room with the held piece where it would go, to draw it there. */
    shown: held?.at ? with_(held.at) : draft,
    tray,
    emptyTray,
    unoffered,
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
  };
}
