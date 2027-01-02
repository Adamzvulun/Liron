import { isValidElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { SaveStatus, SubjectApi } from '../subject.ts';

// NotSaved is called as a function: its state and refs kept here, its effects run by hand.
const kept = vi.hoisted(() => ({
  slots: [] as unknown[],
  next: 0,
  effects: [] as (() => void)[],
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
    useEffect: (f: () => void) => void kept.effects.push(f),
    useLayoutEffect: (f: () => void) => void kept.effects.push(f),
  };
});
const desk = vi.hoisted(() => ({ spot: null as unknown, place: vi.fn() }));
vi.mock('./noticeSpot.ts', () => ({
  useNoticeSpot: () => desk.spot,
  placeNotice: desk.place,
  leaveSpot: () => {},
}));
const { NotSaved } = await import('./NotSaved.tsx');

function screen() {
  kept.slots = [];
  let told: (status: SaveStatus) => void = () => {};
  const api = { watchSaves: (f: typeof told) => ((told = f), () => {}) } as unknown as SubjectApi;
  const draw = () => {
    kept.next = 0;
    kept.effects = [];
    const tree = NotSaved({ api });
    // React hands the warning’s element to its ref before the effects run.
    const refs = kept.slots.filter(
      (s): s is { current: unknown } => !!s && typeof s === 'object' && 'current' in s,
    );
    const warning = refs[2];
    if (warning && (kept.slots[0] === 'kept' || kept.slots[0] === 'open')) warning.current = 'box';
    kept.effects.forEach((effect) => effect());
    return tree;
  };
  return { draw, told: (status: SaveStatus) => told(status) };
}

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
});
