// The mirror’s “Try again” (#1694), run without a DOM.
import type { ReactElement, ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import { DEFAULT_LOOK, GEAR } from './looks.ts';
import { shapes, shapesOf } from './shapes.ts';
import { Wardrobe } from './Wardrobe.tsx';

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
    useContext: () => null,
    useEffect: () => {},
    useSyncExternalStore: () => false,
  };
});
vi.stubGlobal('document', { activeElement: null });

type El = ReactElement<Record<string, unknown> & { children?: ReactNode }>;
const all = (node: unknown): El[] => {
  if (Array.isArray(node)) return node.flatMap(all);
  if (!node || typeof node !== 'object' || !('props' in node)) return [];
  return [node as El, ...all((node as El).props.children)];
};
/** By keyboard: a press with no click count. */
const press = () => (draw().button.props.onClick as (e: unknown) => void)({ detail: 0 });
const draw = () => {
  kept.next = 0;
  const tree = all(
    Wardrobe({ look: DEFAULT_LOOK, owned: ['sand-cat'], name: '', onSave: async () => true }),
  );
  const line = tree.find((el) => el.props.className === 'wardrobe__status');
  return {
    line: JSON.stringify(line?.props.children),
    button: tree.find((el) => el.props.children === 'Try again') as El,
    cat: tree.find((el) => el.props.label === 'Sand cat') as El,
  };
};

it('asks again after a try that was already failing, and says that it is trying', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const down: (() => void)[] = [];
  const fetched = vi.fn(() => new Promise((_, no) => void down.push(() => no(new Error('down')))));
  vi.stubGlobal('fetch', fetched);
  const fail = () => down.splice(0).forEach((one) => one());
  // The page’s own try failed, and its next one is on its way.
  const first = shapes.load(shapesOf(DEFAULT_LOOK));
  fail();
  await first;
  fetched.mockClear();
  void shapes.load(shapesOf(DEFAULT_LOOK));
  const files = fetched.mock.calls.length;
  // Known to be missing, though asked for again: said.
  expect(draw().line).toContain('couldn’t be loaded');
  press();
  expect(draw().line).toContain('Trying again…');
  expect(draw().button.props.busy).toBe(true);
  fail();
  await vi.waitFor(() => expect(fetched).toHaveBeenCalledTimes(files * 2));
  fail();
  // It failed again: said again.
  await vi.waitFor(() => expect(draw().line).toContain('couldn’t be loaded'));
  expect(draw().button.props.busy).toBe(false);
});

it('says it is trying only of the pieces that were pressed for', async () => {
  kept.slots = [];
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const down: (() => void)[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise((_, no) => void down.push(() => no(new Error('down'))))),
  );
  const own = shapes.load(shapesOf(DEFAULT_LOOK));
  down.splice(0).forEach((one) => one());
  await own;
  expect(draw().line).toContain('couldn’t be loaded');
  press();
  const first = down.splice(0);
  // Another piece, still on its way: what is known to be missing is still said.
  (draw().cat.props.onChange as () => void)();
  expect(draw().line).toContain('Trying again…');
  // It failed, and was not in the press: its line can be pressed for itself.
  const cat = shapes.load(['sand-cat']);
  down.splice(0).forEach((one) => one());
  await cat;
  expect(draw().line).toContain('couldn’t be loaded');
  expect(draw().button.props.busy).toBe(false);
  // And its own press stays said when the first one ends.
  press();
  first.forEach((one) => one());
  await new Promise((done) => setTimeout(done));
  expect(draw().line).toContain('Trying again…');
  // Nothing is left on its way for the next test: a try that joined asks once more.
  while (down.length) {
    down.splice(0).forEach((one) => one());
    await new Promise((done) => setTimeout(done));
  }
});

const gear = (id: string) => GEAR.find((g) => g.id === id) as (typeof GEAR)[number];

/**
 * A look with one gear piece that didn’t come, and the keyboard on its “Try again”. A file arrives
 * once it is `up`, never answers while it is `slow`, and fails otherwise. Pieces stay loaded from
 * one test to the next, so each test loses its own.
 */
async function lose(piece: string, second = piece) {
  kept.slots = [];
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const up = new Set([DEFAULT_LOOK.build, 'head']);
  const slow = new Set<string>();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const id = /([\w-]+)\.json/.exec(url)?.[1] ?? '';
      if (slow.has(id)) return new Promise(() => {});
      if (!up.has(id)) throw new Error('down');
      return { ok: true, json: async () => ({}) };
    }),
  );
  vi.stubGlobal('requestAnimationFrame', () => 0);
  const button = {};
  const page = { activeElement: button as object };
  vi.stubGlobal('document', page);
  const { slot } = gear(piece);
  const look = { ...DEFAULT_LOOK, gear: { [slot]: piece } };
  const tree = () => {
    kept.next = 0;
    const owned = [piece, second];
    return all(Wardrobe({ look, owned, name: '', onSave: async () => true }));
  };
  await shapes.load(shapesOf(look));
  const focus = vi.fn();
  const first = tree();
  const again = first.find((el) => el.props.children === 'Try again') as El;
  (again.props.ref as { current: unknown }).current = button;
  ((first[0] as El).props.ref as { current: unknown }).current = {
    querySelector: (what: string) => (what === 'input:checked' ? null : { focus }),
  };
  const settled = () => new Promise((done) => setTimeout(done));
  return {
    up,
    slow,
    page,
    focus,
    settled,
    /** By keyboard. */
    press: () => (again.props.onClick as (e: unknown) => void)({ detail: 0 }),
    pick: (id: string) => {
      const { name } = gear(id);
      const option = tree().find((el) => el.props.label === name) as El;
      (option.props.onChange as () => void)();
      // What `useShapes` does for a piece just picked.
      return shapes.load([id]);
    },
    /** The lost piece comes by itself. */
    async arrive() {
      up.add(piece);
      await shapes.load(shapesOf(look));
      await settled();
    },
  };
}

it('hands on the keyboard when what failed once more arrives by itself (#1907)', async () => {
  const wardrobe = await lose('kufi');
  wardrobe.press();
  await wardrobe.settled();
  expect(wardrobe.focus).not.toHaveBeenCalled();
  await wardrobe.arrive();
  expect(wardrobe.focus).toHaveBeenCalledTimes(1);
});

it('hands it on once after two presses that both failed', async () => {
  const wardrobe = await lose('wrap');
  wardrobe.press();
  await wardrobe.settled();
  wardrobe.press();
  await wardrobe.settled();
  await wardrobe.arrive();
  expect(wardrobe.focus).toHaveBeenCalledTimes(1);
});

it('stays on the button while a piece picked since is still failing', async () => {
  const wardrobe = await lose('satchel', 'staff');
  wardrobe.press();
  await wardrobe.settled();
  await wardrobe.pick('staff');
  await wardrobe.arrive();
  expect(wardrobe.focus).not.toHaveBeenCalled();
});

it('leaves a keyboard that has gone elsewhere where it is', async () => {
  const wardrobe = await lose('sirwal');
  wardrobe.press();
  await wardrobe.settled();
  wardrobe.page.activeElement = {};
  await wardrobe.arrive();
  expect(wardrobe.focus).not.toHaveBeenCalled();
});

it('hands it on when the button goes with a piece picked since still loading', async () => {
  const wardrobe = await lose('boots', 'cloak');
  wardrobe.up.add('boots');
  wardrobe.slow.add('cloak');
  wardrobe.press();
  void wardrobe.pick('cloak');
  await wardrobe.settled();
  expect(wardrobe.focus).toHaveBeenCalledTimes(1);
});
