// The mirror’s “Try again” (#1694), run without a DOM.
import type { ReactElement, ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import { DEFAULT_LOOK } from './looks.ts';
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
      return [kept.slots[i], (v: unknown) => (kept.slots[i] = v)];
    },
    useRef: (current: unknown) => kept.slots[slot(() => ({ current }))],
    useContext: () => null,
    useEffect: () => {},
    useSyncExternalStore: () => false,
  };
});
// The files have been tried and aren’t here.
vi.mock('./shapes.ts', async (real) => ({ ...(await real<object>()), useShapes: () => true }));
vi.stubGlobal('document', { activeElement: null });

type El = ReactElement<Record<string, unknown> & { children?: ReactNode }>;
const all = (node: unknown): El[] => {
  if (Array.isArray(node)) return node.flatMap(all);
  if (!node || typeof node !== 'object' || !('props' in node)) return [];
  return [node as El, ...all((node as El).props.children)];
};
const draw = () => {
  kept.next = 0;
  const tree = all(Wardrobe({ look: DEFAULT_LOOK, name: '', onSave: async () => true }));
  const line = tree.find((el) => el.props.className === 'wardrobe__status');
  return {
    line: JSON.stringify(line?.props.children),
    button: tree.find((el) => el.props.children === 'Try again') as El,
  };
};

it('asks again after a try that was already failing, and says that it is trying', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const down: (() => void)[] = [];
  const fetched = vi.fn(() => new Promise((_, no) => void down.push(() => no(new Error('down')))));
  vi.stubGlobal('fetch', fetched);
  const fail = () => down.splice(0).forEach((one) => one());
  // A try of the page’s own is on its way.
  void shapes.load(shapesOf(DEFAULT_LOOK));
  const files = fetched.mock.calls.length;
  (draw().button.props.onClick as () => void)();
  expect(draw().line).toContain('Trying again…');
  expect(draw().button.props.busy).toBe(true);
  fail();
  await vi.waitFor(() => expect(fetched).toHaveBeenCalledTimes(files * 2));
  fail();
  // It failed again: said again.
  await vi.waitFor(() => expect(draw().line).toContain('couldn’t be loaded'));
  expect(draw().button.props.busy).toBe(false);
});
