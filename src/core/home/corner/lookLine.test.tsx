// What the room says of a piece of your look that is slow or didn't come (#1694).
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Look } from '../../avatar/looks.ts';
import { shapes } from '../../avatar/shapes.ts';
import { CornerRoom } from './CornerRoom.tsx';
import { SLOW_MS, useLookLine } from './useLookLine.ts';

const hooks = vi.hoisted(() => ({
  on: false,
  late: false,
  effect: undefined as undefined | (() => undefined | (() => void)),
  tried: true,
  trying: false,
}));
// The hook is run by hand: there is no DOM to render it in.
vi.mock('react', async (real) => {
  const react = await real<typeof import('react')>();
  return {
    ...react,
    useState: (first: unknown) =>
      hooks.on ? [hooks.late, (v: boolean) => (hooks.late = v)] : react.useState(first),
    // `usePending` names no server snapshot.
    useSyncExternalStore: (on: () => () => void, get: () => unknown, server?: () => unknown) =>
      react.useSyncExternalStore(on, get, server ?? get),
    useEffect: (run: () => undefined, deps?: unknown[]) =>
      hooks.on ? void (hooks.effect = run) : react.useEffect(run, deps),
  };
});
vi.mock('../../avatar/shapes.ts', async (real) => {
  const actual = await real<typeof import('../../avatar/shapes.ts')>();
  const file = (load: () => Promise<{ default: unknown }>) => () => load().then((m) => m.default);
  return {
    ...actual,
    shapes: actual.shapeStore({
      average: file(() => import('../../avatar/parts/average.json')),
      head: file(() => import('../../avatar/parts/head.json')),
      'sand-cat': file(() => import('../../avatar/pieces/sand-cat.json')),
      lamp: file(() => import('../../avatar/pieces/lamp.json')),
      turban: () => Promise.reject(new Error('down')),
    }),
    useShapes: () => hooks.tried,
    useTryAgain: () => [hooks.trying, vi.fn()],
  };
});

// The room reads the address for a panel to open.
vi.stubGlobal('window', { location: { hash: '' } });

const look = (gear: Look['gear']): Look => ({ build: 'average', gear }) as Look;
const PET = look({ pet: 'sand-cat' });
const HAND = look({ hand: 'lamp' });
// Not named as a hook: the lint would hold the test to a component’s rules.
const lineOf = useLookLine;
const ask = (of: Look, tried: boolean) => {
  hooks.on = true;
  const line = lineOf(of, tried);
  hooks.on = false;
  return line;
};

beforeEach(async () => {
  hooks.late = false;
  hooks.tried = true;
  await shapes.load(['average', 'head']);
});

describe('the line about your look', () => {
  it('says nothing of a quick load, and speaks of a slow one', () => {
    vi.useFakeTimers();
    for (const of of [PET, HAND]) {
      expect(ask(of, false)).toBeUndefined();
      const stop = hooks.effect?.();
      vi.advanceTimersByTime(SLOW_MS - 1);
      expect(ask(of, false)).toBeUndefined();
      vi.advanceTimersByTime(1);
      expect(ask(of, false)).toBe('slow');
      stop?.();
    }
    // In before the time was up: the wait is dropped with it.
    ask(PET, false);
    hooks.effect?.()?.();
    vi.advanceTimersByTime(SLOW_MS);
    expect(hooks.late).toBe(false);
    vi.useRealTimers();
  });

  it('says a pet or a held item that didn’t come, and nothing once it is here', async () => {
    expect(ask(PET, true)).toBe('lost');
    expect(ask(HAND, true)).toBe('lost');
    await shapes.load(['sand-cat', 'lamp']);
    expect(ask(PET, true)).toBeUndefined();
    expect(ask(HAND, true)).toBeUndefined();
  });

  it('keeps saying a piece that failed while another is still loading', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await shapes.load(['turban']);
    expect(ask(look({ head: 'turban', hand: 'lamp' }), false)).toBe('lost');
  });
});

describe('where the line shows', () => {
  const rooms = {
    home: {},
    roof: { where: 'roof' as const },
    'a friend’s house': { visit: { name: 'Basma', titles: {} } },
  };
  for (const [name, props] of Object.entries(rooms))
    it(`says a lost hat in ${name}, with a way to try again`, async () => {
      const real = shapes.ready;
      vi.spyOn(shapes, 'ready').mockImplementation((keys) => !keys.includes('cap') && real(keys));
      const html = renderToStaticMarkup(
        <CornerRoom {...props} look={look({ head: 'cap' })} onLoad={vi.fn()} />,
      );
      expect(html).toMatch(/role="alert">Part of your look couldn’t be loaded\..*Try again/);
      // The press is seen and heard: the line changes, and the button stays, busy.
      hooks.trying = true;
      const busy = renderToStaticMarkup(
        <CornerRoom {...props} look={look({ head: 'cap' })} onLoad={vi.fn()} />,
      );
      expect(busy).toMatch(/role="alert">Trying again….*aria-busy="true".*Try again/);
      hooks.trying = false;
      vi.restoreAllMocks();
    });
});
