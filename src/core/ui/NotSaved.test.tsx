import { isValidElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { SaveStatus, SubjectApi } from '../subject.ts';

// NotSaved is called as a function: its state and refs kept here, its effects run by hand.
const kept = vi.hoisted(() => ({
  slots: [] as unknown[],
  next: 0,
  effects: [] as (() => unknown)[],
}));
vi.mock('react', async (real) => {
  const slot = (first: unknown) => {
    const i = kept.next++;
    if (i === kept.slots.length) kept.slots.push(first);
    return i;
  };
  return {
    ...(await real<object>()),
    useState: (first: unknown) => {
      const i = slot(first);
      return [kept.slots[i], (v: unknown) => (kept.slots[i] = v)];
    },
    useRef: (current: unknown) => kept.slots[slot({ current })],
    useCallback: (f: unknown) => f,
    // No result is up to claim the box.
    useSyncExternalStore: (_: unknown, now: () => unknown) => now(),
    useEffect: (f: () => void) => void kept.effects.push(f),
    useLayoutEffect: (f: () => void) => void kept.effects.push(f),
  };
});
const desk = vi.hoisted(() => ({
  spot: null as unknown,
  place: vi.fn(),
  real: null as unknown as (box: HTMLElement, spot: HTMLElement) => void,
}));
vi.mock('./noticeSpot.ts', async (real) => {
  const spots = await real<typeof import('./noticeSpot.ts')>();
  desk.real = spots.placeNotice;
  return { ...spots, useNoticeSpot: () => desk.spot, placeNotice: desk.place };
});
const { NotSaved } = await import('./NotSaved.tsx');
const { claimSaves } = await import('./savesClaim.ts');

function screen(message: unknown = 'box') {
  kept.slots = [];
  let told: (status: SaveStatus) => void = () => {};
  const api = { watchSaves: (f: typeof told) => ((told = f), () => {}) } as unknown as SubjectApi;
  let cleanups: (() => void)[] = [];
  const draw = () => {
    kept.next = 0;
    kept.effects = [];
    const tree = NotSaved({ api });
    // React hands the warning’s element to its ref before the effects run.
    const refs = kept.slots.filter(
      (s): s is { current: unknown } => !!s && typeof s === 'object' && 'current' in s,
    );
    const warning = refs[2];
    if (warning && (kept.slots[0] === 'kept' || kept.slots[0] === 'open'))
      warning.current = message;
    // As React does: the last draw’s cleanups, then this draw’s effects. Unmount’s own stays.
    cleanups.forEach((cleanup) => cleanup());
    cleanups = kept.effects
      .slice(0, -1)
      .map((effect) => effect())
      .filter((c): c is () => void => typeof c === 'function');
    kept.effects.at(-1)?.();
    return tree;
  };
  return { draw, told: (status: SaveStatus) => told(status) };
}

// The rooms’ own box is there all along, hidden under a result’s (#1887).
it('a save a result has said is saved is not said again at the next desk', () => {
  const { draw, told } = screen();
  draw();
  told('kept');
  draw();
  const release = claimSaves();
  told('saved');
  draw();
  release();
  expect(JSON.stringify(draw())).not.toContain('It’s saved now.');
});

describe('a screen’s own spot for “Not saved yet” (#1413)', () => {
  it('a failure that comes after the first draw is laid over the spot', () => {
    vi.stubGlobal('window', new EventTarget());
    desk.spot = { parentElement: { children: [] } };
    desk.place.mockClear();
    const { draw, told } = screen();
    draw();
    expect(desk.place).not.toHaveBeenCalled();
    told('kept');
    draw();
    expect(desk.place).toHaveBeenCalledWith('box', desk.spot);
    vi.unstubAllGlobals();
  });

  // A message that is rebuilt is said again, and drops the keyboard’s place on “Try again”.
  it('is rendered where the screen has it, spot or none', () => {
    vi.stubGlobal('window', new EventTarget());
    const { draw } = screen();
    desk.spot = null;
    const without = draw();
    desk.spot = { parentElement: { children: [] } };
    const over = draw();
    expect(isValidElement(over)).toBe(true);
    expect((over as { type: unknown }).type).toBe((without as { type: unknown }).type);
    vi.unstubAllGlobals();
  });

  it('a desk that goes leaves the message without its styles', () => {
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('getComputedStyle', (el: { style: object }) => el.style);
    const rect = () => ({ top: 100, left: 10 });
    const box = {
      style: { position: '', width: '' },
      classList: { add() {}, remove() {} },
      offsetHeight: 60,
      offsetParent: { clientTop: 0, clientLeft: 0, getBoundingClientRect: rect },
    };
    desk.spot = {
      dataset: {},
      style: {},
      offsetWidth: 300,
      dispatchEvent: () => true,
      getBoundingClientRect: rect,
      parentElement: { children: [], scrollHeight: 600, clientHeight: 600 },
    };
    vi.stubGlobal('cancelAnimationFrame', () => {});
    desk.place.mockImplementation(desk.real);
    const { draw, told } = screen(box);
    draw();
    told('kept');
    draw();
    expect([box.style.position, box.style.width]).toEqual(['absolute', '300px']);
    desk.spot = null;
    draw();
    expect([box.style.position, box.style.width]).toEqual(['', '']);
    vi.unstubAllGlobals();
  });
});
