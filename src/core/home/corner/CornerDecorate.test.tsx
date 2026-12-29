// Decorate, run without a DOM: what its line and its tray say (#1387).
import type { ReactElement, ReactNode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import {
  FURNITURE_PIECES,
  STARTER,
  STARTER_PIECES,
  type Layout,
  type PieceDef,
} from '../layout.ts';
import { CornerDecorate } from './CornerDecorate.tsx';

// The component is called as a function; its state is kept here from one call to the next.
const kept = vi.hoisted(() => ({ slots: [] as unknown[], next: 0 }));
vi.mock('react', async (real) => {
  const slot = (first: () => unknown) => {
    const i = kept.next++;
    if (i === kept.slots.length) kept.slots.push(first());
    return i;
  };
  return {
    ...(await real<object>()),
    useState: (first: unknown) => {
      const i = slot(() => (typeof first === 'function' ? first() : first));
      const set = (v: unknown) => (kept.slots[i] = typeof v === 'function' ? v(kept.slots[i]) : v);
      return [kept.slots[i], set];
    },
    useRef: (current: unknown) => kept.slots[slot(() => ({ current }))],
    useMemo: (make: () => unknown) => make(),
    useCallback: (f: unknown) => f,
    useEffect: () => {},
    useLayoutEffect: () => {},
    useSyncExternalStore: (_: unknown, get: () => unknown) => get(),
  };
});

type El = ReactElement<Record<string, unknown> & { children?: ReactNode }>;
const all = (node: unknown): El[] => {
  if (Array.isArray(node)) return node.flatMap(all);
  if (!node || typeof node !== 'object' || !('props' in node)) return [];
  const el = node as El;
  return [el, ...all(el.props.children)];
};
const text = (node: unknown): string => {
  if (Array.isArray(node)) return node.map(text).join('');
  if (typeof node === 'string') return node;
  return node && typeof node === 'object' && 'props' in node
    ? text((node as El).props.children)
    : '';
};

const hung = [...STARTER_PIECES, ...FURNITURE_PIECES].filter((d) => d.place === 'wall');
const spare = FURNITURE_PIECES.find((d) => d.place === 'wall') as PieceDef;
// Room on the wall: only what always stays is left hanging.
const KEPT = ['home-cupboard', 'home-shelf', 'home-desk', 'home-letterbox'];
const bare: Layout = {
  ...STARTER,
  pieces: STARTER.pieces.filter((p) => KEPT.includes(p.id) || !hung.some((d) => d.id === p.id)),
};

let props: Parameters<typeof CornerDecorate>[0];
const draw = () => {
  kept.next = 0;
  return all(CornerDecorate(props));
};
const open = (layout: Layout, extra: Partial<typeof props> = {}) => {
  props = {
    where: 'home',
    layout,
    owned: [spare.id],
    pictures: {},
    picture: (href) => ({ href }),
    onSave: async () => {},
    onDone: () => {},
    onLanded: () => {},
    onCancel: () => {},
    ...extra,
  } as typeof props;
};
const pickUp = () => {
  const button = draw().find((el) => el.props['data-id'] === spare.id) as El;
  (button.props.onClick as (e: unknown) => void)({ detail: 1 });
};
const line = () =>
  text(draw().find((el) => el.props.className === 'deco__say' && el.props.role === 'status'));

// Pictures are fetched for a tap to read.
vi.stubGlobal('Image', Object);

beforeEach(() => {
  kept.slots = [];
});

it('says every wall place is taken as a wall piece is picked up', () => {
  open(STARTER);
  pickUp();
  expect(line()).toContain('Every wall place is taken');
});

it('takes the arrows from a floor square while a wall piece is held', () => {
  open(bare);
  pickUp();
  const before = line();
  const room = draw().find(
    (el) => el.props.onKeyDown && el.props.className === 'corner__room',
  ) as El;
  const preventDefault = vi.fn();
  // A floor diamond has the focus: it names no wall place.
  (room.props.onKeyDown as (e: unknown) => void)({
    key: 'ArrowRight',
    target: { getAttribute: () => null },
    currentTarget: {},
    preventDefault,
  });
  expect(preventDefault).toHaveBeenCalled();
  // On a wall place now, and told what that place is worth.
  expect(line().length).toBeGreaterThan(before.length);
});

it('says under a tray with pieces in it that some may be missing (#1387)', () => {
  const [away, here] = FURNITURE_PIECES as [PieceDef, PieceDef];
  for (const [unread, words] of [
    [true, 'couldn’t be read'],
    ['loading', 'is still being read'],
  ] as const) {
    kept.slots = [];
    open(STARTER, { owned: [away.id, here.id], elsewhere: [away.id], roofUnread: unread });
    const tray = draw();
    expect(tray.some((el) => el.props['data-id'] === here.id)).toBe(true);
    expect(text(tray.filter((el) => el.props.className === 'deco__empty'))).toBe(
      `Your roof ${words}, so what may be up there isn’t offered.`,
    );
  }
});

it('draws a refused piece’s crossed outline over every piece (#1387)', () => {
  const chair = FURNITURE_PIECES.find((d) => d.place === 'floor') as PieceDef;
  const desk = STARTER.pieces.find((p) => p.id === 'home:desk') as { at: [number, number] };
  open(STARTER, { owned: [chair.id] });
  const tray = draw().find((el) => el.props['data-id'] === chair.id) as El;
  (tray.props.onClick as (e: unknown) => void)({ detail: 1 });
  // A key on the square the desk stands on.
  const room = draw().find((el) => el.props.className === 'corner__room') as El;
  (room.props.onClick as (e: unknown) => void)({
    detail: 0,
    target: {
      closest: (s: string) =>
        s === '[data-cell]' ? { getAttribute: () => desk.at.join(',') } : null,
    },
  });
  const tree = draw();
  const mark = tree.findIndex((el) => el.props['data-refused'] !== undefined);
  const pieces = tree.flatMap((el, i) => (el.props['data-piece'] ? [i] : []));
  expect(mark).toBeGreaterThan(-1);
  expect(pieces.length).toBeGreaterThan(1);
  expect(Math.max(...pieces)).toBeLessThan(mark);
});
