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
    useCallback: (f: unknown) => kept.slots[slot(() => f)],
    useContext: () => null,
    useEffect: () => {},
    useSyncExternalStore: () => false,
  };
});
vi.stubGlobal('requestAnimationFrame', () => 0);

type El = ReactElement<Record<string, unknown> & { children?: ReactNode }>;
const all = (node: unknown): El[] => {
  if (Array.isArray(node)) return node.flatMap(all);
  if (!node || typeof node !== 'object' || !('props' in node)) return [];
  return [node as El, ...all((node as El).props.children)];
};
const press = () => (draw().button.props.onClick as () => void)();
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
 * A look with gear pieces that didn’t come, and the keyboard on its “Try again”. A file arrives
 * once it is `up`, never answers while it is `slow`, and fails otherwise. Pieces stay loaded from
 * one test to the next, so each test loses its own.
 */
async function lose(piece: string, second = piece, also?: string) {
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
  const keyboard = { on: true };
  const button = { matches: (what: string) => what === ':focus-visible' && keyboard.on };
  const worn = [piece, also].filter((id): id is string => !!id);
  const look = {
    ...DEFAULT_LOOK,
    gear: Object.fromEntries(worn.map((id) => [gear(id).slot, id])),
  };
  const tree = () => {
    kept.next = 0;
    const owned = [...worn, second];
    return all(Wardrobe({ look, owned, name: '', onSave: async () => true }));
  };
  await shapes.load(shapesOf(look));
  const focus = { save: vi.fn(), choice: vi.fn() };
  const first = tree();
  const again = first.find((el) => el.props.children === 'Try again') as El;
  // The button as React mounts it; `went` is set once its cleanup has run.
  const cleanup = (again.props.ref as (el: unknown) => () => void)(button);
  let went = false;
  ((first[0] as El).props.ref as { current: unknown }).current = {
    querySelector: (what: string) => {
      if (what === 'input:checked') return null;
      const save = tree().find((el) => el.props.children === 'Save my look') as El;
      return { focus: save.props.disabled ? focus.choice : focus.save };
    },
  };
  /** Lets what is on its way end, and takes the button out if the line has gone. */
  const settled = async () => {
    await new Promise((done) => setTimeout(done));
    if (went || tree().some((el) => el.props.children === 'Try again')) return;
    went = true;
    cleanup();
    await new Promise((done) => setTimeout(done));
  };
  return {
    up,
    slow,
    keyboard,
    focus,
    settled,
    press: () => (again.props.onClick as () => void)(),
    /** `undefined` takes the slot’s piece off. */
    async pick(id: string | undefined, slot = id && gear(id).slot) {
      const name = id ? gear(id).name : 'Plain';
      const group = id ? undefined : `gear-${slot}`;
      const option = tree().find(
        (el) => el.props.label === name && (!group || el.props.group === group),
      ) as El;
      (option.props.onChange as () => void)();
      // What `useShapes` does for a piece just picked.
      if (id) await Promise.race([shapes.load([id]), settled()]);
      await settled();
    },
    /** The lost piece comes by itself. */
    async arrive(id = piece) {
      up.add(id);
      await shapes.load([id]);
      await settled();
    },
  };
}

it('hands on the keyboard when what failed once more arrives by itself (#1907)', async () => {
  const wardrobe = await lose('kufi');
  wardrobe.press();
  await wardrobe.settled();
  expect(wardrobe.focus.choice).not.toHaveBeenCalled();
  await wardrobe.arrive();
  expect(wardrobe.focus.choice).toHaveBeenCalledTimes(1);
});

it('hands it on when the piece arrives and nothing was pressed (#1418)', async () => {
  const wardrobe = await lose('vest');
  await wardrobe.arrive();
  expect(wardrobe.focus.choice).toHaveBeenCalledTimes(1);
});

it('hands it to Save when the other piece arrives after a lost one was taken off', async () => {
  const wardrobe = await lose('tarboosh', 'tarboosh', 'ridingboots');
  wardrobe.press();
  await wardrobe.settled();
  await wardrobe.pick(undefined, 'feet');
  await wardrobe.arrive();
  expect(wardrobe.focus.save).toHaveBeenCalledTimes(1);
});

it('hands it to Save when a piece picked since fails too and arrives last', async () => {
  const wardrobe = await lose('sunhat', 'bedroll');
  wardrobe.press();
  await wardrobe.settled();
  await wardrobe.pick('bedroll');
  await wardrobe.arrive();
  expect(wardrobe.focus.save).not.toHaveBeenCalled();
  await wardrobe.arrive('bedroll');
  expect(wardrobe.focus.save).toHaveBeenCalledTimes(1);
});

it('stays on the button while a piece picked since is still failing', async () => {
  const wardrobe = await lose('satchel', 'staff');
  wardrobe.press();
  await wardrobe.settled();
  await wardrobe.pick('staff');
  await wardrobe.arrive();
  expect(wardrobe.focus.save).not.toHaveBeenCalled();
  expect(wardrobe.focus.choice).not.toHaveBeenCalled();
});

it('leaves a mouse, a finger or a keyboard that has gone elsewhere where it is', async () => {
  const wardrobe = await lose('sirwal');
  wardrobe.press();
  wardrobe.keyboard.on = false;
  await wardrobe.arrive();
  expect(wardrobe.focus.save).not.toHaveBeenCalled();
  expect(wardrobe.focus.choice).not.toHaveBeenCalled();
});

it('hands it on when the button goes with a piece picked since still loading', async () => {
  const wardrobe = await lose('boots', 'cloak');
  wardrobe.up.add('boots');
  wardrobe.slow.add('cloak');
  wardrobe.press();
  await wardrobe.pick('cloak');
  expect(wardrobe.focus.save).toHaveBeenCalledTimes(1);
});
