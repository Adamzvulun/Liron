import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NumberCard, NumberTeller } from '../numbers.ts';
import {
  Unreachable,
  WARE_GONE,
  type Haggle,
  type MarketStall,
  type Ware,
} from '../progress/store.ts';
import {
  answer,
  chosen,
  createVoice,
  dealRound,
  finishRound,
  HAGGLED,
  isOver,
  keepChoices,
  NOT_OPEN,
  nextPrice,
  openHaggle,
  OWNED,
  pickPrices,
  readChoices,
  SIGNED_OUT,
  UNANSWERED,
  underWay,
  UNDONE,
  UNREAD,
  UNSAID,
  type HaggleCounter,
  type Round,
  type Speaker,
} from './haggle.ts';
import { reportError } from '../errorReport.ts';

vi.mock('../errorReport.ts', () => ({ reportError: vi.fn() }));

const robe: Ware = {
  id: 'robe',
  kind: 'gear',
  slot: 'body',
  rarity: 'rare',
  price: 180,
  owned: false,
  affordable: true,
};
const rules: Haggle = { prices: 5, need: 3, off: 20, done: null };
const stall = (ware: Partial<Ware> = {}, haggle: Partial<Haggle> = {}): MarketStall => ({
  day: '2027-01-02',
  wares: [{ ...robe, ...ware }],
  haggle: { ...rules, ...haggle },
});

const card = (n: number, play: NumberCard['play'] = async () => {}): NumberCard => ({
  n,
  written: String(n),
  lang: 'ar',
  dir: 'rtl',
  play,
});

const teller = (id: string, met: number[]): NumberTeller => ({
  id,
  name: id,
  load: async () => ({
    met: async () => met,
    cards: async (ns) => ns.map((n) => card(n)),
  }),
});

const counter = (over: Partial<HaggleCounter> = {}): HaggleCounter => ({
  stall: vi.fn(async () => stall()),
  finish: vi.fn(async () => ({ item: 'robe', won: true, now: 144 })),
  ...over,
});

const deal = async (): Promise<Round> => {
  const numbers = await teller('arabic', [1, 2, 3, 4, 5]).load();
  return dealRound({ teller: teller('arabic', []), numbers, met: [1, 2, 3, 4, 5] }, robe, rules);
};

/** Answers all five, the first `right` of them correctly. */
const play = (round: Round, right: number) =>
  round.prices.reduce(
    (r, price, i) => nextPrice(answer(r, String(i < right ? price.n : 977))),
    round,
  );

const kept = new Map<string, string>();
const storage = {
  getItem: (k: string) => kept.get(k) ?? null,
  setItem: (k: string, v: string) => void kept.set(k, v),
};

beforeEach(() => {
  kept.clear();
  vi.stubGlobal('localStorage', storage);
  vi.mocked(reportError).mockClear();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('the five prices', () => {
  it('are five different numbers of those met', () => {
    for (const random of [() => 0, () => 0.999, Math.random]) {
      const got = pickPrices([1, 2, 3, 4, 5, 6, 7, 20, 100, 100], 5, random);
      expect(new Set(got).size).toBe(5);
      for (const n of got ?? []) expect([1, 2, 3, 4, 5, 6, 7, 20, 100]).toContain(n);
    }
  });

  it('aren’t picked from fewer than five numbers', () => {
    expect(pickPrices([1, 2, 3, 4], 5)).toBeNull();
    expect(pickPrices([1, 1, 2, 3, 4], 5)).toBeNull();
    expect(pickPrices([], 5)).toBeNull();
  });
});

describe('as Haggle is pressed', () => {
  it('reads the stall afresh and finds who can say five', async () => {
    const at = counter();
    const got = await openHaggle(
      at,
      [teller('arabic', [1, 2]), teller('morse', [1, 2, 11, 12, 21])],
      'robe',
    );
    expect(at.stall).toHaveBeenCalledTimes(1);
    expect(got).toMatchObject({ kind: 'ready', ware: { id: 'robe' } });
    expect(got.kind === 'ready' && got.able.map((s) => s.teller.id)).toEqual(['morse']);
  });

  it('says what to learn when nobody has five', async () => {
    const tellers = [teller('arabic', [1, 2, 3, 4]), teller('morse', [])];
    expect(await openHaggle(counter(), tellers, 'robe')).toEqual({ kind: 'short', learn: tellers });
  });

  it.each([
    ['the stall can’t be read', null, UNREAD],
    ['the database has no haggle', { ...stall(), haggle: undefined }, NOT_OPEN],
    ['it is done today', stall({}, { done: { item: 'x', won: false } }), HAGGLED],
    ['the ware has left', stall({ id: 'tarboosh' }), WARE_GONE],
    ['the ware is owned', stall({ owned: true }), OWNED],
  ])('refuses when %s', async (_, seen, says) => {
    const got = await openHaggle(counter({ stall: async () => seen }), [], 'robe');
    expect(got).toEqual({ kind: 'refused', text: says });
  });

  it('goes on with the language that loads, and says so when neither can', async () => {
    const broken: NumberTeller = {
      id: 'arabic',
      name: 'Arabic',
      load: () => Promise.reject(new Error('offline')),
    };
    const ok = await openHaggle(counter(), [broken, teller('morse', [1, 2, 3, 4, 5])], 'robe');
    expect(ok.kind).toBe('ready');
    expect(await openHaggle(counter(), [broken, teller('morse', [1])], 'robe')).toEqual({
      kind: 'refused',
      text: UNSAID,
    });
  });
});

describe('the round', () => {
  it('has one answer a price, counts the caught and ends after five', async () => {
    let round = await deal();
    expect(round).toMatchObject({ item: 'robe', full: 180, need: 3, at: 0, caught: 0 });
    expect(underWay(round)).toBe(false);
    const first = round.prices[0] as NumberCard;
    // Not a number: not an answer.
    for (const junk of ['', ' ', 'five', '1.0', '-1']) expect(answer(round, junk)).toBe(round);
    expect(nextPrice(round)).toBe(round);
    round = answer(round, ` ${first.n} `);
    expect(round).toMatchObject({ right: true, caught: 1 });
    expect(underWay(round)).toBe(true);
    // A double tap answers once.
    expect(answer(round, String(first.n))).toBe(round);
    round = nextPrice(round);
    expect(round).toMatchObject({ at: 1, right: null });
    expect(answer(round, '977')).toMatchObject({ right: false, caught: 1 });

    const over = play(await deal(), 3);
    expect(over).toMatchObject({ at: 5, caught: 3 });
    expect(isOver(over)).toBe(true);
    expect(underWay(over)).toBe(false);
  });

  it('saves nothing before the end', async () => {
    const at = counter();
    const got = await openHaggle(at, [teller('arabic', [1, 2, 3, 4, 5])], 'robe');
    if (got.kind !== 'ready') throw new Error(got.kind);
    const round = await dealRound(got.able[0] as Speaker, got.ware, rules);
    answer(round, String(round.prices[0]?.n));
    expect(at.finish).not.toHaveBeenCalled();
  });
});

describe('recording it', () => {
  it('takes the new price from the stall, not from the answer', async () => {
    const at = counter({
      stall: async () => stall({ now: 144 }),
      finish: async () => ({ item: 'robe', won: true, now: 1 }),
    });
    expect(await finishRound(at, play(await deal(), 3))).toEqual({
      kind: 'done',
      won: true,
      now: 144,
    });
    // Asked again after the price was used: the answer still names it, the stall doesn’t.
    const used = counter({ finish: async () => ({ item: 'robe', won: true, now: 144 }) });
    expect(await finishRound(used, play(await deal(), 3))).toMatchObject({ now: null });
    const unread = counter({ stall: async () => null });
    expect(await finishRound(unread, play(await deal(), 3))).toEqual({
      kind: 'done',
      won: true,
      now: null,
    });
  });

  it('asks a lost answer again with the same key', async () => {
    const finish = vi
      .fn<HaggleCounter['finish']>()
      .mockRejectedValueOnce(new Unreachable('Couldn’t finish the haggle: TypeError'))
      .mockResolvedValue({ item: 'robe', won: false, now: null });
    const at = counter({ finish });
    const round = play(await deal(), 2);
    expect(await finishRound(at, round)).toEqual({ kind: 'again', text: UNANSWERED });
    expect(await finishRound(at, round)).toMatchObject({ kind: 'done', won: false });
    expect(finish.mock.calls).toEqual([
      [round.key, 'robe', 2],
      [round.key, 'robe', 2],
    ]);
    expect((await deal()).key).not.toBe(round.key);
  });

  it('counts no answer in time as lost', async () => {
    const round = play(await deal(), 5);
    vi.useFakeTimers();
    try {
      const asked = finishRound(counter({ finish: () => new Promise(() => {}) }), round);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(await asked).toEqual({ kind: 'again', text: UNANSWERED });
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ['haggled today', HAGGLED],
    ['not for sale today', WARE_GONE],
    ['already owned', OWNED],
    ['not signed in', SIGNED_OUT],
  ])('says “%s” plainly and reads the stall again', async (why, says) => {
    const at = counter({
      finish: async () => {
        throw new Error(`Couldn’t finish the haggle: ${why}`);
      },
    });
    expect(await finishRound(at, play(await deal(), 3))).toEqual({ kind: 'refused', text: says });
    expect(at.stall).toHaveBeenCalledTimes(1);
  });

  it('reports what it doesn’t know, and keeps the key to ask with', async () => {
    const at = counter({
      finish: async () => {
        throw new Error('Couldn’t finish the haggle: boom');
      },
    });
    expect(await finishRound(at, play(await deal(), 3))).toEqual({ kind: 'again', text: UNDONE });
    expect(reportError).toHaveBeenCalled();
  });
});

describe('the sound', () => {
  it('is never over itself, and stops on leaving', async () => {
    const signals: AbortSignal[] = [];
    const long = card(1, (stop) => {
      signals.push(stop);
      return new Promise((done) => stop.addEventListener('abort', () => done()));
    });
    const voice = createVoice();
    const first = voice.say(long);
    const second = voice.say(long);
    expect(signals.map((s) => s.aborted)).toEqual([true, false]);
    voice.stop();
    expect(signals[1]?.aborted).toBe(true);
    expect(await Promise.all([first, second])).toEqual([true, true]);
  });

  it('says when a price can’t be played', async () => {
    const broken = card(1, () => Promise.reject(new Error('no recording')));
    expect(await createVoice().say(broken)).toBe(false);
  });
});

describe('the choices', () => {
  const able = ['arabic', 'morse'].map((id) => ({
    teller: teller(id, []),
    numbers: { met: async () => [], cards: async () => [] },
    met: [],
  }));

  it('remembers the writing and the language, each by itself', () => {
    expect(readChoices()).toEqual({ writing: false, teller: null });
    expect(chosen(able)?.teller.id).toBe('arabic');
    keepChoices({ writing: true });
    keepChoices({ teller: 'morse' });
    expect(readChoices()).toEqual({ writing: true, teller: 'morse' });
    expect(chosen(able)?.teller.id).toBe('morse');
    // The one remembered can’t speak today.
    expect(chosen(able.slice(0, 1))?.teller.id).toBe('arabic');
  });

  it('falls back when what was kept can’t be read', () => {
    kept.set('waymark.haggle', '{');
    expect(readChoices()).toEqual({ writing: false, teller: null });
    vi.spyOn(storage, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    expect(() => keepChoices({ writing: true })).not.toThrow();
  });
});
