import type { ReactElement, ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { SubjectApi } from '../../../core/subject.ts';
import { MORSE_CHARS } from '../code.ts';
import { NEW_PROGRESS } from '../lesson/progress.ts';
import { scoreCopy } from '../lesson/score.ts';
import { MORSE_RANKS, morseMet } from '../ranks.ts';
import { decode, type Decoded, type Mark } from './decoder.ts';
import { applyDrill } from './drill.ts';
import { analyseFist } from './fist.ts';

// The tap guard listens on the window from the moment it is loaded: a bare one will do.
vi.hoisted(() => vi.stubGlobal('window', new EventTarget()));
afterAll(() => vi.unstubAllGlobals());

// SendDrill is called as a function, its state kept here; anything else renders as usual.
const kept = vi.hoisted(() => ({
  on: false,
  slots: [] as unknown[],
  next: 0,
  effects: [] as (() => unknown)[],
}));
const focused = vi.hoisted(() => vi.fn());
vi.mock('../../../core/ui/screenFocus.ts', async (real) => ({
  ...(await real<object>()),
  moveFocus: focused,
}));
const round = vi.hoisted(() => vi.fn());
vi.mock('../../../core/ui/leaveRound.ts', () => ({ useRound: round }));
vi.mock('react', async (real) => {
  const react = await real<typeof import('react')>();
  const slot = (first: unknown) => {
    const i = kept.next++;
    if (i === kept.slots.length)
      kept.slots.push(typeof first === 'function' ? (first as () => unknown)() : first);
    return i;
  };
  return {
    ...react,
    useState: (first: unknown) => {
      if (!kept.on) return react.useState(first);
      const i = slot(first);
      return [kept.slots[i], (v: unknown) => (kept.slots[i] = v)];
    },
    useRef: (current: unknown) => (kept.on ? kept.slots[slot({ current })] : react.useRef(current)),
    useCallback: (f: () => void, d: unknown[]) => (kept.on ? f : react.useCallback(f, d)),
    useEffect: (f: () => void, d?: unknown[]) =>
      kept.on ? void kept.effects.push(f) : react.useEffect(f, d),
    useLayoutEffect: (f: () => void, d?: unknown[]) =>
      kept.on ? undefined : react.useLayoutEffect(f, d),
    useContext: (c: React.Context<unknown>) => (kept.on ? null : react.useContext(c)),
  };
});
const { Keying, Result, SendDrill } = await import('./SendDrill.tsx');
const { guardTap } = await import('../../../core/player/useDialogFocus.ts');

/** K, keyed three times over, with these dots and dashes. */
function keyed(dit: number, dah: number): Decoded {
  let at = 0;
  const marks: Mark[] = [];
  for (let k = 0; k < 3; k++) {
    for (const ms of [dah, dit, dah]) {
      marks.push({ down: at, up: at + ms });
      at += ms + dit;
    }
    at += 2 * dit;
  }
  return decode(marks);
}

describe('the drill’s card (#1703)', () => {
  it('shows the speed the records keep, so it agrees with the Keyer', () => {
    const keyer = MORSE_RANKS.find((r) => r.id === 'keyer');
    if (!keyer) throw new Error('no Keyer');
    for (const decoded of [
      keyed(80, 240),
      // Long dashes: the dots alone say 15, the speed that is saved says 14.
      keyed(80, 280),
      // Saved whole, as 83 ms: the card rounds the same way.
      { ...keyed(80, 240), ditMs: 82.6 },
    ]) {
      const score = scoreCopy(['K'], ['K']);
      const fist = analyseFist(decoded);
      const card = renderToStaticMarkup(
        <Result
          stage={{ kind: 'result', text: 'K', decoded, score, fist, xp: 1 }}
          onAgain={() => {}}
        />,
      );
      const shown = Number(/ (\d+) wpm/.exec(card)?.[1]);
      const counts = morseMet(keyer, applyDrill(NEW_PROGRESS, decoded.ditMs))[1];
      expect([decoded.ditMs, shown >= 15]).toEqual([decoded.ditMs, counts]);
    }
  });
});

type El = ReactElement<Record<string, unknown> & { children?: ReactNode }>;
const all = (node: unknown): El[] => {
  if (Array.isArray(node)) return node.flatMap(all);
  if (!node || typeof node !== 'object' || !('props' in node)) return [];
  const el = node as El;
  return [el, ...all(el.props.children)];
};

/** A finger's click on one spot, and whether it may press anything. */
function tap() {
  const click = Object.assign(new Event('click', { cancelable: true }), {
    detail: 1,
    clientX: 200,
    clientY: 500,
  });
  window.dispatchEvent(click);
  return !click.defaultPrevented;
}

describe('leaving a sending drill asks first (#1413)', () => {
  /** The desk after one press, as `useRound` last heard of it. */
  function desk(extra: object) {
    kept.on = true;
    kept.slots = [];
    const draw = () => {
      kept.next = 0;
      kept.effects = [];
      round.mockClear();
      return all(Keying({ text: 'K M', startDitMs: 60, audio: () => null, onDone() {}, ...extra }));
    };
    const fresh = draw();
    const asked = () => round.mock.calls.at(-1)?.[0];
    const before = asked();
    // The first state is the marks keyed so far.
    kept.slots[0] = [{ down: 0, up: 60 }];
    draw();
    const keyed = asked();
    const over = fresh.find((el) => el.key === 'over')?.props.onClick as () => void;
    over();
    draw();
    const after = asked();
    kept.on = false;
    return [before, keyed, after];
  }

  it('a drill asks once something is keyed, and not after Start over', () => {
    expect(desk({ asks: true })).toEqual([false, true, false]);
  });

  it('the wire never asks, nor does a radio room’s turn, which has its own rule', () => {
    expect(desk({ onEdge() {} })).toEqual([false, false, false]);
    expect(desk({})).toEqual([false, false, false]);
  });

  it.each([
    ['a drill', { kind: 'keying', text: 'K M' }],
    ['a word drill', { kind: 'keying', text: 'MUSE SURE', words: true }],
    ['the lamp', { kind: 'keying', text: 'LIVE YEAR', lamp: true }],
  ])('%s is a desk that asks', (_, stage) => {
    const never = () => new Promise<never>(() => {});
    const api = { loadState: never, wire: { friends: never } } as unknown as SubjectApi;
    const draw = () => {
      kept.next = 0;
      kept.effects = [];
      return all(SendDrill({ api }));
    };
    kept.on = true;
    kept.slots = [];
    draw();
    kept.slots[1] = { ...NEW_PROGRESS };
    draw();
    kept.slots[kept.slots.findIndex((v) => !!v && typeof v === 'object' && 'kind' in v)] = stage;
    const keying = draw().find((el) => el.type === Keying);
    kept.on = false;
    expect(keying?.props.asks).toBe(true);
  });
});

describe('a double tap on a way to the desk (#1413)', () => {
  it('the second tap is keyed, and alone is nothing to ask about', () => {
    const down = vi.fn();
    const audio = () => ({ tone: { down, up() {}, unlock: async () => {} } }) as never;
    kept.on = true;
    kept.slots = [];
    const draw = () => {
      kept.next = 0;
      kept.effects = [];
      round.mockClear();
      return all(Keying({ text: 'K M', startDitMs: 60, audio, onDone() {}, asks: true }));
    };
    const key = draw().find((el) => el.props['aria-label'] === 'Morse key: hold to key');
    kept.on = false;
    vi.spyOn(Event.prototype, 'timeStamp', 'get').mockReturnValue((now += 10_000));
    expect(tap()).toBe(true);
    guardTap();
    kept.on = true;
    (key?.props.onPointerDown as (e: object) => void)({
      timeStamp: now + 100,
      clientX: 200,
      clientY: 500,
      pointerId: 1,
      preventDefault() {},
      currentTarget: { setPointerCapture() {} },
    });
    expect(down).toHaveBeenCalledTimes(1);
    const asked = (marks: number) => {
      kept.slots[0] = Array.from({ length: marks }, () => ({ down: 0, up: 60 }));
      draw();
      return round.mock.calls.at(-1)?.[0];
    };
    expect([asked(1), asked(2)]).toEqual([false, true]);
    kept.on = false;
    vi.restoreAllMocks();
  });
});

describe('the second tap of a double tap on a way to the desk presses nothing there', () => {
  it.each([
    ['Sit at the key', { kind: 'intro' }],
    ['Key 5 words', { kind: 'intro' }],
    ['Work the lamp', { kind: 'lamp-intro' }],
  ])('after “%s”', (name, stage) => {
    const never = () => new Promise<never>(() => {});
    const api = { loadState: never, wire: { friends: never } } as unknown as SubjectApi;
    const draw = () => {
      kept.next = 0;
      kept.effects = [];
      return all(SendDrill({ api }));
    };
    kept.on = true;
    kept.slots = [];
    draw();
    kept.slots[1] = { ...NEW_PROGRESS, unlocked: MORSE_CHARS.length };
    draw();
    kept.slots[kept.slots.findIndex((v) => !!v && typeof v === 'object' && 'kind' in v)] = stage;
    const els = draw();
    const press = (
      name === 'Work the lamp'
        ? els.find((el) => el.props.onBegin)?.props.onBegin
        : els.find((el) => [el.props.children].flat().join('') === name)?.props.onClick
    ) as () => void;
    kept.on = false;
    vi.spyOn(Event.prototype, 'timeStamp', 'get').mockReturnValue((now += 10_000));
    expect(tap()).toBe(true);
    kept.on = true;
    press();
    kept.on = false;
    expect(tap()).toBe(false);
    vi.restoreAllMocks();
  });
});

describe('a double tap on a way between practice and the trial (#1737)', () => {
  const never = () => new Promise<never>(() => {});
  const api = { loadState: never, wire: { friends: never } } as unknown as SubjectApi;
  const draw = () => {
    kept.next = 0;
    kept.effects = [];
    return all(SendDrill({ api }));
  };
  // The second state is the player’s progress: every letter learned, so the trial is offered.
  const open = (stage: object) => {
    kept.on = true;
    kept.slots = [];
    draw();
    kept.slots[1] = { ...NEW_PROGRESS, unlocked: MORSE_CHARS.length };
    draw();
    const at = kept.slots.findIndex((v) => !!v && typeof v === 'object' && 'kind' in v);
    kept.slots[at] = stage;
    return draw();
  };
  const trial = (els: El[]) =>
    els.find((el) => el.props.children === 'Trial · The Lamp Signal')?.props.onClick;
  const practice = (els: El[]) => els.find((el) => el.props.onPractice)?.props.onPractice;

  const ways = [
    ['Trial · The Lamp Signal', { kind: 'intro' }, trial],
    ['Practice sending, at the lamp’s door', { kind: 'lamp-intro' }, practice],
    ['Practice sending, under the lamp’s result', { kind: 'lamp-result' }, practice],
  ] as const;

  it.each(ways)('%s: the focus that fell goes to the new heading', (_, stage, find) => {
    const press = find(open(stage)) as () => void;
    press();
    draw();
    const body = {};
    const heading = {};
    vi.stubGlobal('document', { body, activeElement: body, querySelector: () => heading });
    focused.mockClear();
    kept.effects.forEach((effect) => effect());
    kept.on = false;
    vi.stubGlobal('document', undefined);
    expect(focused).toHaveBeenCalledWith(heading);
  });

  it.each(ways)('%s: the second tap presses nothing', (_, stage, find) => {
    const press = find(open(stage)) as () => void;
    kept.on = false;
    // Elsewhere and later than the taps of the test before.
    vi.spyOn(Event.prototype, 'timeStamp', 'get').mockReturnValue((now += 10_000));
    expect(tap()).toBe(true);
    kept.on = true;
    press();
    kept.on = false;
    expect(tap()).toBe(false);
    vi.restoreAllMocks();
  });
});
let now = 0;
