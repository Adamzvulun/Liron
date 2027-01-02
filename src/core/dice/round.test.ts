import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Refused, Unreachable, type DiceTable, type DiceThrow } from '../progress/store.ts';
import type { DiceApi } from './api.ts';
import { createRound } from './round.ts';

vi.mock('../errorReport.ts', () => ({ reportError: vi.fn() }));

const table = (more: Partial<DiceTable> = {}): DiceTable => ({
  closed: null,
  minutes: 15,
  goal: 15,
  roundsLeft: 7,
  down: 0,
  ...more,
});
const won: DiceThrow = {
  dice: [5, 3],
  bet: 'over',
  stake: 10,
  paid: 20,
  wallet: { gold: 150, gems: 0, shields: 0 },
  table: table({ roundsLeft: 6, down: -10 }),
};
const settle = () => vi.advanceTimersByTimeAsync(0);

async function atTable(throws: DiceApi['throw'], opens?: DiceApi['open']) {
  const api = {
    open: vi.fn(opens ?? (async () => ({ table: table(), gold: 140 }))),
    throw: vi.fn(throws),
    show: vi.fn(),
  };
  const round = createRound(api);
  const leave = round.enter();
  await settle();
  round.choose('over');
  round.stakeOf(10);
  return { api, round, leave };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('a round of dice (#1964)', () => {
  it('starts at the bet', () => {
    const api = { open: vi.fn(), throw: vi.fn(), show: vi.fn() };
    expect(createRound(api)?.get().stage).toBe('bet');
  });

  it('shows the purse less the stake and the same rounds until the cup is lifted', async () => {
    const { api, round } = await atTable(async () => won);
    round.press();
    await settle();
    expect(round.get()).toMatchObject({ stage: 'called', gold: 130 });
    expect(round.get().table?.roundsLeft).toBe(7);
    expect(api.show).not.toHaveBeenCalled();
    // Nothing can be changed under the cup, and coming back to the page reads nothing over it.
    round.choose('under');
    round.stakeOf(20);
    round.back();
    await settle();
    expect(round.get()).toMatchObject({ bet: 'over', stake: 10, gold: 130 });
    round.press();
    expect(round.get()).toMatchObject({ stage: 'lifted', gold: 150 });
    expect(round.get().table?.roundsLeft).toBe(6);
    expect(api.show).toHaveBeenCalledExactlyOnceWith(150);
  });

  it('throws once for a double tap', async () => {
    const { api, round } = await atTable(async () => won);
    round.press();
    round.press();
    await settle();
    expect(api.throw).toHaveBeenCalledTimes(1);
    expect(api.throw.mock.calls[0]?.slice(1)).toEqual(['over', 10]);
  });

  it('asks a lost answer again with the same key, and a new round with a new one', async () => {
    let tries = 0;
    const { api, round } = await atTable(async () => {
      if (!tries++) throw new Unreachable('gone');
      return won;
    });
    round.press();
    await settle();
    expect(round.get()).toMatchObject({ stage: 'lost', gold: 140, result: null });
    round.press();
    await settle();
    expect(round.get().stage).toBe('called');
    const keys = api.throw.mock.calls.map((c) => c[0]);
    expect(keys[0]).toBe(keys[1]);
    round.press();
    round.press();
    await settle();
    expect(api.throw.mock.calls[2]?.[0]).not.toBe(keys[0]);
  });

  it('offers to ask again when no answer comes, and takes a late one once', async () => {
    const answers: ((r: DiceThrow) => void)[] = [];
    const { round } = await atTable(() => new Promise((done) => answers.push(done)));
    round.press();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(round.get().stage).toBe('lost');
    round.press();
    answers[0]?.(won);
    await settle();
    expect(round.get().stage).toBe('called');
    round.press();
    answers[1]?.(won);
    await settle();
    expect(round.get().stage).toBe('lifted');
  });

  it.each([
    ['too little gold', /another window/],
    ['too much for today', /another window/],
    ['something new', /couldn’t take that bet/],
  ])('says why “%s” was refused, and reads the table again', async (message, why) => {
    const { api, round } = await atTable(async () => {
      throw new Refused(`Couldn't throw the dice: ${message}`);
    });
    api.open.mockResolvedValueOnce({ table: table({ roundsLeft: 2 }), gold: 3 });
    round.press();
    await settle();
    expect(round.get()).toMatchObject({ stage: 'bet', gold: 3, result: null });
    expect(round.get().why).toMatch(why);
    expect(round.get().table?.roundsLeft).toBe(2);
  });

  it('asks for a bet and a stake before it throws', async () => {
    const { api, round } = await atTable(async () => won);
    const bare = createRound(api);
    bare.press();
    expect(bare.get().why).toMatch(/Choose/);
    expect(api.throw).not.toHaveBeenCalled();
    expect(round.get().why).toBeNull();
  });

  it('shows a table that couldn’t be read as failed, and reads it on the next try', async () => {
    let down = true;
    const { round } = await atTable(
      async () => won,
      async () => {
        if (down) throw new Error('offline');
        return { table: table(), gold: 140 };
      },
    );
    expect(round.get().failed).toBe(true);
    down = false;
    await round.read();
    expect(round.get()).toMatchObject({ failed: false, gold: 140 });
  });

  it('lets the round stand when you leave under the cup: the game’s purse is right', async () => {
    const { api, round, leave } = await atTable(async () => won);
    round.press();
    await settle();
    leave();
    expect(api.show).toHaveBeenCalledExactlyOnceWith(150);
  });

  it('shows the purse for an answer that comes after you left', async () => {
    let answer: (r: DiceThrow) => void = () => {};
    const { api, round, leave } = await atTable(() => new Promise((done) => (answer = done)));
    round.press();
    leave();
    await settle();
    expect(api.show).toHaveBeenLastCalledWith(140);
    answer(won);
    await settle();
    expect(api.show).toHaveBeenLastCalledWith(150);
  });
});
