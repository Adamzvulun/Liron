// The merchant’s board at the Market (#1950).
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import guide from '../../../content/core/guide.json';
import { DEFAULT_LOOK } from '../avatar/looks.ts';
import {
  memoryStore,
  Refused,
  Unreachable,
  type MarketStall,
  type MerchantDay,
} from '../progress/store.ts';
import { Merchant } from './Merchant.tsx';
import { swapProblem } from './merchant.ts';
import { createPlayer } from './player.ts';

vi.mock('../errorReport.ts', () => ({ reportError: vi.fn() }));
vi.mock('../ui/backStep.ts', () => ({ useBackTidy: () => {}, useBackStep: () => {} }));

// No DOM here: a screen is called as the function it is, with its hooks kept between calls.
const h = vi.hoisted(() => ({
  on: false,
  slots: [] as unknown[],
  at: 0,
  effects: [] as (() => unknown)[],
  ran: [] as (unknown[] | undefined)[],
}));
vi.mock('react', async (real) => {
  const r = await real<typeof import('react')>();
  const slot = (first: () => unknown) => {
    const i = h.at++;
    if (!(i in h.slots)) h.slots[i] = first();
    return i;
  };
  const effect = (run: () => unknown, deps?: unknown[]) => {
    const i = h.effects.length;
    h.effects.push(() => {
      const was = h.ran[i];
      if (was && deps?.every((d, j) => Object.is(d, was[j]))) return;
      h.ran[i] = deps;
      run();
    });
  };
  return {
    ...r,
    useState: (first: unknown) => {
      if (!h.on) return r.useState(first);
      const i = slot(() => (typeof first === 'function' ? first() : first));
      const slots = h.slots;
      return [
        slots[i],
        (next: unknown) => (slots[i] = typeof next === 'function' ? next(slots[i]) : next),
      ];
    },
    useRef: (first: unknown) =>
      h.on ? h.slots[slot(() => ({ current: first }))] : r.useRef(first),
    useCallback: (f: () => void, d: unknown[]) =>
      h.on ? h.slots[slot(() => f)] : r.useCallback(f, d),
    useId: () => (h.on ? 'id' : r.useId()),
    useSyncExternalStore: (s: never, get: () => unknown, server: never) =>
      h.on ? get() : r.useSyncExternalStore(s, get, server),
    useEffect: (f: () => undefined, d?: unknown[]) => (h.on ? effect(f, d) : r.useEffect(f, d)),
    useLayoutEffect: (f: () => undefined, d?: unknown[]) =>
      h.on ? effect(f, d) : r.useLayoutEffect(f, d),
  };
});

type Props = {
  children?: ReactNode;
  'aria-label'?: string;
  onClick?: (e: object) => void;
};
function find(node: unknown, is: (p: Props) => boolean): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap((n) => find(n, is));
  if (!isValidElement<Props>(node)) return [];
  return [...(is(node.props) ? [node] : []), ...find(node.props.children, is)];
}

const TODAY: MerchantDay = {
  day: '2026-12-20',
  swapped: null,
  things: [
    { id: 'coat', price: 450, fee: 75, owned: false },
    { id: 'home-table', price: 180, fee: 30, owned: false },
    { id: 'sunhat', price: 60, fee: 10, owned: false },
  ],
  mine: [{ id: 'home-chair', price: 60, why: null }],
};

/** The board, kept between draws, its reads answered by `read`. */
async function board(read: () => Promise<MerchantDay>, gold = 500) {
  Object.assign(h, { slots: [], ran: [] });
  const props = {
    stall: { day: TODAY.day, wares: [] } as MarketStall,
    gold,
    look: DEFAULT_LOOK,
    home: null,
    purse: null,
    onRead: read,
    onSwap: async () => {},
  };
  const draw = () => {
    Object.assign(h, { at: 0, effects: [], on: true });
    const tree = Merchant(props) as unknown as ReactElement;
    h.effects.forEach((run) => run());
    h.on = false;
    return tree;
  };
  const settle = async () => {
    draw();
    await new Promise((done) => setTimeout(done));
    return draw();
  };
  await settle();
  const words = () => {
    const tree = draw();
    return tree ? renderToStaticMarkup(tree) : '';
  };
  const choose = (name: string) =>
    find(draw(), (p) => p['aria-label'] === `Choose what to give for ${name}`)[0]?.props.onClick?.({
      currentTarget: { focus: () => {} },
    });
  return { props, draw, settle, words, choose };
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal('document', {
    activeElement: null,
    body: null,
    querySelector: () => null,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
});
afterEach(() => {
  h.on = false;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('a refused swap', () => {
  it.each([
    ['one-a-day', 'vest', 'You’ve already swapped today.'],
    ['not-here', 'vest', 'He doesn’t have that today.'],
    ['other-price', 'vest', 'He only takes a thing of the same price.'],
    ['worn', 'indigo-dye', 'You’re wearing it.'],
    ['placed', 'home-bench', 'It stands in your house.'],
    ['placed', 'floor-terracotta', 'It’s up in your house.'],
    ['earned', 'vest', 'You earned that one, so it stays yours.'],
    ['gone', 'vest', 'You don’t have that anymore.'],
    ['owned', 'vest', 'You already have this.'],
    ['gold', 'vest', 'Not enough gold yet.'],
    ['something-new', 'vest', null],
  ])('“%s” of %s says so', (hint, give, words) => {
    expect(swapProblem(new Refused(`Couldn't swap it: swap refused: ${hint}`), give)).toBe(words);
  });

  it('says so when no answer came', () => {
    expect(swapProblem(new Unreachable('x'), 'vest')).toBe(
      'We couldn’t reach the Market. Check your connection and try again.',
    );
  });
});

describe('the board', () => {
  it('says why a placed wallpaper or floor, a roof’s piece and a worn dye can’t go', async () => {
    const { words, choose } = await board(async () => ({
      ...TODAY,
      mine: [
        { id: 'wallpaper-zellige', price: 60, why: 'placed' },
        { id: 'floor-terracotta', price: 60, why: 'placed' },
        { id: 'home-cushion', price: 60, why: 'placed' },
        { id: 'indigo-dye', price: 60, why: 'worn' },
      ],
    }));
    choose('Straw sun hat');
    const shown = words();
    expect(shown.match(/It’s up in your house\./g)).toHaveLength(2);
    expect(shown.match(/It stands in your house\./g)).toHaveLength(1);
    expect(shown).toContain('You’re wearing it.');
    expect(shown.match(/type="radio"[^>]*disabled/g)).toHaveLength(4);
    expect(shown).not.toContain('checked=""');
  });

  it('is done for today until midnight, which also closes an open list', async () => {
    let day = TODAY;
    const { props, words, settle, choose } = await board(async () => day);
    choose('Straw sun hat');
    expect(words()).toContain('Swap for Straw sun hat');

    day = { ...TODAY, swapped: { gave: 'vest', got: 'sunhat', fee: 10 } };
    props.stall = { ...props.stall };
    await settle();
    expect(words()).toContain('The merchant is done for today.');
    expect(words()).not.toContain('Choose what to give');

    day = { ...TODAY, day: '2026-12-21' };
    props.stall = { ...props.stall, day: '2026-12-21' };
    await settle();
    expect(words()).toContain('Choose what to give for Straw sun hat');
    expect(words()).not.toContain('done for today');
    expect(words()).not.toContain('Swap for Straw sun hat');
  });

  it('with too little gold turns the button off and says how much is missing', async () => {
    const { words } = await board(async () => TODAY, 4);
    expect(words()).toMatch(/disabled=""[^>]*aria-label="Choose what to give for Straw sun hat"/);
    expect(words()).toContain('6 more gold');
  });

  it('with no connection says so, with another go', async () => {
    let down = true;
    const { words, draw, settle } = await board(async () => {
      if (down) throw new Unreachable('no answer');
      return TODAY;
    });
    expect(words()).toContain('We couldn’t reach the Market.');
    down = false;
    find(draw(), (p) => p.children === 'Try again')[0]?.props.onClick?.({});
    await settle();
    expect(words()).toContain('Straw sun hat');
    expect(words()).not.toContain('couldn’t reach');
  });

  it('is not there for a database that doesn’t know him', async () => {
    const { words } = await board(async () => {
      throw new Error('no function');
    });
    expect(words()).toBe('');
  });

  it('leaves out an id this build doesn’t know', async () => {
    const { words, choose } = await board(async () => ({
      ...TODAY,
      things: [{ id: 'thing-of-tomorrow', price: 450, fee: 75, owned: false }, ...TODAY.things],
      mine: [...TODAY.mine, { id: 'other-of-tomorrow', price: 60, why: null }],
    }));
    choose('Straw sun hat');
    expect(words()).toContain('Straw sun hat');
    expect(words()).not.toContain('of-tomorrow');
  });
});

describe('a swap on the player', () => {
  async function player(swapItem: () => Promise<{ gold: number }>) {
    const base = memoryStore();
    const server = { owned: ['home-chair'], gold: 500 };
    const made = createPlayer(
      {
        ...base,
        wallet: async () => ({ ...(await base.wallet()), gold: server.gold }),
        profile: async () => ({ ...(await base.profile()), owned: [...server.owned] }),
        market: async () => ({ day: 'd', wares: [] }),
        swapItem: async (give, get) => ({
          gave: give,
          got: get,
          fee: 10,
          ...(await swapItem()),
        }),
      },
      () => 'UTC',
    );
    await made.load();
    await made.loadMarket();
    return { made, server };
  }

  it('changes the purse and what is yours, with no Market on screen to do it', async () => {
    let answer = () => {};
    const held = new Promise<void>((done) => (answer = done));
    const { made, server } = await player(async () => {
      await held;
      Object.assign(server, { owned: ['sunhat'], gold: 490 });
      return { gold: 490 };
    });
    const swapped = (async () => made.swap('home-chair', 'sunhat'))();
    answer();
    await expect(swapped).resolves.toBeUndefined();
    expect(made.getSnapshot().wallet?.gold).toBe(490);
    expect(made.getSnapshot().profile?.owned).toEqual(['sunhat']);
  });

  it('refused, passes the no on and leaves what you have', async () => {
    const { made } = await player(async () => {
      throw new Refused('swap refused: gold');
    });
    await expect((async () => made.swap('home-chair', 'sunhat'))()).rejects.toThrow(
      'swap refused: gold',
    );
    expect(made.getSnapshot().profile?.owned).toEqual(['home-chair']);
    expect(made.getSnapshot().wallet?.gold).toBe(500);
  });
});

describe('the guidebook', () => {
  it('tells of the merchant on the Market’s page', () => {
    const page = JSON.stringify(guide).match(/"id":"market".*?"place":"market"/)?.[0];
    expect(page).toContain('"title":"The merchant"');
  });
});
