import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { holdReloadWhile } from '../staleTab.ts';
import { PlaceWait } from './PlaceWait.tsx';

// There is no DOM here: the hooks are kept by hand, so the component is called again as React would.
const hooks = vi.hoisted(() => ({
  values: [] as unknown[],
  at: 0,
  effects: [] as (() => (() => void) | undefined)[],
}));
vi.mock('react', async (real) => ({
  ...(await real<typeof import('react')>()),
  useState: (first: unknown) => {
    const i = hooks.at++;
    if (!(i in hooks.values)) hooks.values[i] = first;
    return [hooks.values[i], (next: unknown) => (hooks.values[i] = next)];
  },
  useRef: () => ({ current: null }),
  useEffect: (run: () => (() => void) | undefined) => hooks.effects.push(run),
  useLayoutEffect: () => {},
}));

const reload = vi.fn();
let busy = false;
holdReloadWhile(() => busy);

let quiet = false;
const draw = () => {
  hooks.at = 0;
  hooks.effects = [];
  return PlaceWait({
    of: 'answer',
    className: 'arena__note',
    quiet,
    children: 'Opening the gates…',
  });
};
const html = () => renderToStaticMarkup(draw());
/** The button's press, straight from the element tree. */
const press = () => {
  const [, button] = draw().props.children as [unknown, { props: { onClick: () => void } }];
  button.props.onClick();
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', { location: { reload } });
  hooks.values = [];
  hooks.effects = [];
  busy = false;
  quiet = false;
  reload.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Mounts it and lets `ms` pass. */
const after = (ms: number) => {
  draw();
  const stop = hooks.effects[0]?.();
  vi.advanceTimersByTime(ms);
  return stop;
};

describe('a place’s waiting line', () => {
  it('says only its words for the first 10 seconds, in a status with the place’s class', () => {
    after(9999);
    expect(html()).toBe(
      '<div class="place-wait"><p class="arena__note place-wait__line place-wait--answer" role="status">Opening the gates…</p></div>',
    );
  });

  it('then says it is late, with a button outside the status that reloads', () => {
    after(10_000);
    expect(html()).toContain(
      'Opening the gates… This is taking longer than it should.</p><button type="button"',
    );
    expect(html()).toContain('>Try again</button>');
    press();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('keeps the page while a save is unsent, and says why and what to do', () => {
    after(10_000);
    busy = true;
    press();
    expect(reload).not.toHaveBeenCalled();
    expect(html()).toContain(
      'Your progress isn’t all saved yet, and reloading now would lose it. Go back to the square and finish another round where you last played to save it.</p>',
    );
    busy = false;
    press();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('drops that sentence once the save has gone through', () => {
    after(10_000);
    busy = true;
    press();
    draw();
    hooks.effects[1]?.();
    vi.advanceTimersByTime(3000);
    expect(html()).toContain('isn’t all saved');
    busy = false;
    vi.advanceTimersByTime(1000);
    expect(html()).not.toContain('isn’t all saved');
    expect(html()).toContain('>Try again</button>');
  });

  it('can keep its words from the eye until it is late, where nothing showed before', () => {
    quiet = true;
    after(9999);
    expect(html()).toContain('visually-hidden" role="status">Opening the gates…</p>');
    vi.advanceTimersByTime(1);
    expect(html()).not.toContain('visually-hidden');
  });

  it('stops counting when the place opens first', () => {
    const stop = after(5000);
    stop?.();
    expect(vi.getTimerCount()).toBe(0);
  });
});
