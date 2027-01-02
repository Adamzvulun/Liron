// The Market’s third board, “Rare things” (#1910).
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import guide from '../../../content/core/guide.json';
import homeData from '../../../content/core/home.json';
import { DEFAULT_LOOK } from '../avatar/looks.ts';
import { WarePicture } from '../home/corner/WarePicture.tsx';
import { memoryStore, NO_ANSWER, Refused, type MarketStall, type Ware } from '../progress/store.ts';
import { Market } from './Market.tsx';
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
  const slot = (first: unknown) => {
    const i = h.at++;
    if (!(i in h.slots)) h.slots[i] = typeof first === 'function' ? first() : first;
    return i;
  };
  const effect = (run: () => undefined, deps?: unknown[]) => {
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
      const i = slot(first);
      const slots = h.slots;
      return [
        slots[i],
        (next: unknown) => (slots[i] = typeof next === 'function' ? next(slots[i]) : next),
      ];
    },
    useRef: (first: unknown) => (h.on ? h.slots[slot({ current: first })] : r.useRef(first)),
    useCallback: (f: () => void, d: unknown[]) => (h.on ? f : r.useCallback(f, d)),
    useId: () => (h.on ? 'id' : r.useId()),
    useEffect: (f: () => undefined, d?: unknown[]) => (h.on ? effect(f, d) : r.useEffect(f, d)),
    useLayoutEffect: (f: () => undefined, d?: unknown[]) =>
      h.on ? effect(f, d) : r.useLayoutEffect(f, d),
  };
});

/** One screen that stays: each `draw()` is a render, then the effects whose deps moved. */
function mount<P>(Screen: (props: P) => unknown, props: () => P) {
  Object.assign(h, { slots: [], ran: [] });
  return (before?: (tree: ReactElement) => void) => {
    Object.assign(h, { at: 0, effects: [], on: true });
    const tree = Screen(props()) as ReactElement;
    before?.(tree);
    h.effects.forEach((run) => run());
    h.on = false;
    return tree;
  };
}

type Props = {
  children?: ReactNode;
  className?: string;
  ware?: Ware;
  lazy?: boolean;
  onLost?: () => void;
  says?: string;
  onRedraw?: () => void;
  onClick?: (e: { detail: number }) => void;
  onKeyDownCapture?: (e: object) => void;
  'aria-label'?: string;
};
function find(node: unknown, is: (p: Props) => boolean): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap((n) => find(n, is));
  if (!isValidElement<Props>(node)) return [];
  return [...(is(node.props) ? [node] : []), ...find(node.props.children, is)];
}
const rareList = (tree: ReactElement) =>
  find(tree, (p) => !!p.className?.includes('rare__things'))[0] as ReactElement<Props>;
const buyOf = (tree: ReactElement, name: string) =>
  find(tree, (p) => !!p['aria-label']?.startsWith(`Buy ${name} `))[0]?.props as Props;
const lines = (tree: ReactElement) => find(tree, (p) => 'onRedraw' in p).map((e) => e.props);

const ware = (id: string, price: number, more: Partial<Ware> = {}): Ware => ({
  id,
  kind: 'treasure',
  slot: null,
  rarity: 'epic',
  price,
  owned: false,
  affordable: false,
  ...more,
});
const RARE = [
  ware('home-fountain', 3000),
  ware('home-canopy-bed', 2500),
  ware('home-divan', 2000),
  ware('home-pearl-cabinet', 1800),
  ware('home-lamp-tree', 1500),
  ware('home-screen', 1200),
  ware('home-lemon-tree', 1000),
  ware('home-loom', 1000),
];
const DYE = ware('indigo-dye', 60, { kind: 'color', rarity: 'common' });

const market = (
  stall: MarketStall,
  gold = 1060,
  onBuy: (id: string) => Promise<string | null> = async () => null,
) => ({
  stall,
  look: DEFAULT_LOOK,
  gold,
  onLoad: async () => true,
  onBuy,
  onRoom: async () => null,
});
const html = (rare?: Ware[], gold?: number) =>
  renderToStaticMarkup(<Market {...market({ day: 'd', wares: [DYE], rare }, gold)} />);
/** The third board’s markup, or nothing. */
const board = (markup: string) =>
  markup.split('<section').find((s) => s.includes('>Rare things<')) ?? '';

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal('document', {
    activeElement: null,
    body: null,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  vi.stubGlobal('window', { addEventListener: () => {}, removeEventListener: () => {} });
});
afterEach(() => {
  h.on = false;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('the board', () => {
  it('names and describes from the content, and prices from the database', () => {
    const shown = board(html(RARE.map((w) => ({ ...w, price: w.price + 7 }))));
    for (const w of RARE) {
      const data = homeData.items.find((i) => i.id === w.id)?.data as {
        name: string;
        line: string;
      };
      expect(shown.toLowerCase()).toContain(data.name);
      expect(shown).toContain(data.line);
      expect(shown).toContain(`for ${(w.price + 7).toLocaleString('en-US')} gold`);
      expect(shown).toContain(`See it at home: ${data.name[0]?.toUpperCase()}`);
    }
    expect(shown).toContain('Always here. Save up for the one you want.');
    expect(shown).toContain('1,947 more gold');
    expect(shown).not.toContain('Give');
  });

  it('says “Yours” for what is owned, with no price or Buy, and stays with all eight', () => {
    const shown = board(html(RARE.map((w) => ({ ...w, owned: true }))));
    expect(shown.match(/>Yours</g)).toHaveLength(8);
    expect(shown).not.toContain('Buy ');
    expect(shown).not.toContain('3,000');
    expect(shown).not.toContain('Give');
    expect(shown).not.toContain('See it at home');
  });

  it('is not there with no rare things, and the Market is as before', () => {
    for (const rare of [undefined, []]) {
      const shown = html(rare);
      expect(shown).toContain('Buy Indigo dye for 60 gold');
      expect(shown).not.toContain('Rare things');
    }
  });

  it('leaves out an id this build doesn’t know', () => {
    const shown = html([ware('home-of-tomorrow', 5000), RARE[0] as Ware]);
    expect(shown).not.toContain('home-of-tomorrow');
    expect(board(shown)).toContain('Buy Courtyard fountain');
    expect(html([ware('home-of-tomorrow', 5000)])).not.toContain('Rare things');
  });

  it('has no countdown and no pressing words', () => {
    const words = board(html(RARE)).replace(/<[^>]*>/g, ' ');
    expect(words).toContain('Always here');
    expect(words).not.toMatch(/only today|today only|hurry|last chance|ends in|left\b|buy more/i);
    expect(words).not.toMatch(/\d+ ?(h|min|hours?|minutes?)\b/);
  });

  it('says so when a picture can’t load, and “Try again” draws them anew', () => {
    const stall = { day: 'd', wares: [DYE], rare: RARE };
    const draw = mount(Market, () => market(stall));
    const pictures = (tree: ReactElement) => find(rareList(tree), (p) => !!p.onLost);
    pictures(draw())[1]?.props.onLost?.();
    draw();
    const [, line] = lines(draw());
    expect(line?.says).toBe(
      'The pictures for your house couldn’t be loaded. Check your connection.',
    );
    const before = pictures(draw())[1]?.key;
    line?.onRedraw?.();
    const after = draw();
    expect(lines(after)[1]?.says).not.toContain('couldn’t be loaded');
    expect(pictures(after)[1]?.key).not.toBe(before);
  });

  it('takes a held Enter as one press', () => {
    const draw = mount(Market, () => market({ day: 'd', wares: [DYE], rare: RARE }));
    const press = (repeat: boolean) => {
      const preventDefault = vi.fn();
      rareList(draw()).props.onKeyDownCapture?.({ key: 'Enter', repeat, preventDefault });
      return preventDefault;
    };
    expect(press(false)).not.toHaveBeenCalled();
    expect(press(true)).toHaveBeenCalled();
  });

  it('asks for a picture only when it comes near', () => {
    let see: (near: boolean) => void = () => {};
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(told: (entries: { isIntersecting: boolean }[]) => void) {
          see = (isIntersecting) => told([{ isIntersecting }]);
        }
        observe() {}
        disconnect() {}
      },
    );
    const draw = mount(WarePicture, () => ({
      id: 'home-loom',
      home: { wallpaper: 'plaster', floor: 'planks' } as never,
      onLost: () => {},
      lazy: true,
      bare: true,
    }));
    const attached = (tree: ReactElement) => {
      (tree.props as { ref: { current: object } }).ref.current = {};
    };
    const asked = () => renderToStaticMarkup(draw(attached)).match(/ href="/g)?.length ?? 0;
    expect(asked()).toBe(0);
    see(false);
    expect(asked()).toBe(0);
    see(true);
    // The piece alone: no walls or floor behind it, and the picture is its own size.
    const shown = renderToStaticMarkup(draw(attached));
    expect(asked()).toBe(1);
    expect(shown).not.toMatch(/floor-planks|walls-plaster/);
    const [, x, y, w, h2] = /viewBox="(\S+) (\S+) (\S+) (\S+)"/.exec(shown) ?? [];
    expect(shown).toContain(`x="${x}" y="${y}" width="${w}" height="${h2}"`);

    // On the Market only the rare things stand bare and wait: the day’s wares are as they were.
    const tree = mount(Market, () =>
      market({
        day: 'd',
        wares: [ware('home-chair', 60, { kind: 'furniture' })],
        rare: RARE,
      }),
    )();
    const drawnAs = (rare: boolean) =>
      find(tree, (p) => !!p.onLost && (p.ware?.kind === 'treasure') === rare).map((e) => {
        const art = (e.type as (p: Props) => ReactElement<{ lazy?: boolean; bare?: boolean }>)(
          e.props,
        );
        return [art.props?.lazy ?? false, art.props?.bare ?? false];
      });
    expect(drawnAs(true)).toEqual(Array(8).fill([true, true]));
    // The day’s chair still waits for your room.
    expect(drawnAs(false)).toEqual([[false, false]]);
  });
});

/** A player at a Market whose database sells rare things. */
async function shop(buyItem: (id: string) => Promise<{ gold: number }>) {
  const server = { owned: [] as string[], gold: 1060, asked: [] as string[] };
  const base = memoryStore();
  const player = createPlayer(
    {
      ...base,
      wallet: async () => ({ ...(await base.wallet()), gold: server.gold }),
      profile: async () => ({ ...(await base.profile()), owned: [...server.owned] }),
      market: async () => ({
        day: 'd',
        wares: [],
        rare: RARE.map((w) => ({ ...w, owned: server.owned.includes(w.id) })),
      }),
      buyItem: async (id) => {
        server.asked.push(id);
        return { gems: 0, shields: 0, ...(await buyItem(id)) };
      },
    },
    () => 'UTC',
  );
  await player.load();
  await player.loadMarket();
  const draw = mount(Market, () => {
    const state = player.getSnapshot();
    return market(state.market as MarketStall, state.wallet?.gold, player.buy);
  });
  /** What a ware’s own status says, and the words of its price’s place. */
  const words = (id: string) => {
    const li = find(rareList(draw()), () => true).filter((e) => e.type === 'li');
    const at = player.getSnapshot().market?.rare?.findIndex((w) => w.id === id) as number;
    return renderToStaticMarkup(li[at] as ReactElement);
  };
  return { player, server, draw, words };
}

describe('buying a rare thing', () => {
  it('follows into the board, the purse and what you own', async () => {
    const { player } = await shop(async () => ({ gold: 60 }));
    expect(await player.buy('home-lemon-tree')).toBeNull();
    const { market: stall, wallet, profile } = player.getSnapshot();
    expect(stall?.rare?.find((w) => w.id === 'home-lemon-tree')?.owned).toBe(true);
    expect(stall?.rare?.find((w) => w.id === 'home-loom')?.affordable).toBe(false);
    expect(wallet?.gold).toBe(60);
    expect(profile?.owned).toContain('home-lemon-tree');
  });

  it('after 10 seconds says no answer came, sends no second buy, and counts the late one', async () => {
    let answer: (w: { gold: number }) => void = () => {};
    const { server, draw, words } = await shop(() => new Promise((res) => (answer = res)));
    vi.useFakeTimers();
    const press = () => buyOf(draw(), 'Lemon tree').onClick?.({ detail: 0 });
    press();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(words('home-lemon-tree')).toContain(NO_ANSWER);
    press();
    expect(server.asked).toEqual(['home-lemon-tree']);
    server.owned.push('home-lemon-tree');
    answer({ gold: 60 });
    await vi.advanceTimersByTimeAsync(0);
    expect(words('home-lemon-tree')).toContain('Lemon tree is yours.');
    expect(words('home-lemon-tree')).toContain('At your house, press Decorate.');
    expect(words('home-lemon-tree')).toContain('href="/house"');
  });

  it('refused as already owned: says why, reads the board again and shows it as yours', async () => {
    const { server, draw, words } = await shop(async (id) => {
      server.owned.push(id);
      throw new Refused('already owned');
    });
    buyOf(draw(), 'Lemon tree').onClick?.({ detail: 0 });
    await new Promise((done) => setTimeout(done));
    expect(words('home-lemon-tree')).toContain('You already have this.');
    expect(words('home-lemon-tree')).toContain('>Yours<');
    expect(words('home-lemon-tree')).not.toContain('Buy Lemon tree');
  });
});

describe('the guidebook', () => {
  it('tells of the rare things on the Market’s page', () => {
    const page = JSON.stringify(guide).match(/"id":"market".*?"place":"market"/)?.[0];
    expect(page).toContain('"title":"Rare things"');
  });
});
