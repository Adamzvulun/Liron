import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  memoryStore,
  type DayResult,
  Refused,
  Unreachable,
  type MyBet,
  type PlacedBet,
  type ProgressStore,
} from '../progress/store.ts';
import { supabaseStore } from '../progress/supabaseStore.ts';
import { roundWaits } from '../progress/unsavedStore.ts';
import { BetCard } from './BetCard.tsx';
import { GoalReached } from './GoalReached.tsx';
import { forgetUnsaid, leaveResult, onResult, paidLine, tellPaid } from './paidContracts.ts';
import { BET_ALREADY, BET_UNANSWERED, betSays, createPlayer } from './player.ts';
import { ignoredTap } from './tapGuard.ts';

vi.mock('../errorReport.ts', () => ({ reportError: vi.fn() }));

// A bet on yourself (#1912).
const offer: MyBet = { price: 50, pays: 75, starts: 'today', goal: 15, bet: null };
const running: NonNullable<MyBet['bet']> = {
  state: 'on',
  goal: 15,
  firstDay: '2027-01-04',
  today: '2027-01-06',
  days: [true, true, false, false, false, false, false],
};
const placed = (gold = 10): PlacedBet => ({
  ...offer,
  bet: running,
  wallet: { gold, gems: 0, shields: 0 },
});

const card = (data: MyBet, more: Partial<Parameters<typeof BetCard>[0]> = {}) =>
  renderToStaticMarkup(
    <BetCard
      data={data}
      gold={100}
      pending={false}
      busy={false}
      waiting={false}
      onPlace={async () => null}
      {...more}
    />,
  );

describe('the bet’s card', () => {
  it('offers the bet with the answer’s numbers', () => {
    const html = card({ price: 40, pays: 66, starts: 'tomorrow', goal: 20, bet: null });
    expect(html).toContain('Put down 40 gold, and get 66 back.');
    expect(html).toContain('Your goal now is 20 minutes. The seven days start tomorrow.');
    expect(html).toContain('Put down 40 gold</button>');
    expect(html).not.toContain('disabled');
  });

  it('turns the button off when gold is short, and says by how much; not for a kept try', () => {
    expect(card(offer, { gold: 31 })).toContain('disabled=""');
    expect(card(offer, { gold: 31 })).toContain('19 more gold');
    const kept = card(offer, { gold: 0, pending: true });
    expect(kept).not.toContain('disabled=""');
    expect(kept).toContain(BET_UNANSWERED);
    expect(card(offer, { pending: true, busy: true })).not.toContain(BET_UNANSWERED);
  });

  it('marks the days done, each with its words, and says when the goal has changed', () => {
    const html = card({ ...offer, goal: 30, bet: running });
    expect(html.match(/is-done/g)).toHaveLength(2);
    expect(html).toContain('Day 2 of 7, done');
    expect(html).toContain('Day 3 of 7, not done yet');
    expect(html).toContain('This bet keeps 15 minutes.');
    expect(html).not.toContain('<button');
    expect(card({ ...offer, bet: running })).not.toContain('This bet keeps');
    expect(card({ ...offer, bet: running })).not.toContain('start tomorrow');
    const early = { ...running, firstDay: '2027-01-07' };
    expect(card({ ...offer, bet: early })).toContain('The seven days start tomorrow.');
    // The number of days is the answer’s.
    const five = card({ ...offer, bet: { ...running, days: [true, true, true, false, false] } });
    expect(five).toContain('Day 3 of 5, done');
    expect(five).toContain('5 days running');
  });

  it('says a bet was lost or won, and offers a new one', () => {
    const lost = card({ ...offer, bet: { ...running, state: 'lost' } });
    expect(lost).toContain('The seven days weren’t full this time. The 50 gold is spent.');
    expect(lost).toContain('Put down 50 gold</button>');
    expect(card({ ...offer, bet: { ...running, state: 'won' } })).toContain(
      'You won your last bet.',
    );
  });

  it('says “on” only while it is, and no answer only while not', () => {
    expect(betSays('Your bet is on.', true, false, false)).toBe('Your bet is on.');
    expect(betSays('Your bet is on.', false, false, false)).toBe('');
    expect(betSays('', false, true, false)).toBe(BET_UNANSWERED);
    expect(betSays('', true, true, false)).toBe('');
  });

  it('says a kept round counts on the day it is saved, only while one waits', () => {
    expect(card(offer, { waiting: true })).toContain('counts on the day it’s saved');
    expect(card(offer)).not.toContain('counts on the day it’s saved');
    const round = (minutes: number) =>
      JSON.stringify([
        {
          id: 's1',
          subject: 'morse',
          refused: 0,
          round: { reviews: [], results: [], events: [], xp: 1, minutes, at: new Date() },
        },
      ]);
    for (const [raw, waits] of [
      [null, false],
      [round(0), false],
      [round(3), true],
    ] as const) {
      vi.stubGlobal('localStorage', {
        getItem: () => raw,
        setItem: () => {},
        removeItem: () => {},
      });
      expect(roundWaits('me')).toBe(waits);
    }
    vi.unstubAllGlobals();
  });

  it('takes no first tap as the board is seen, as with other prices', () => {
    const at = { moved: { current: -Infinity }, seen: { current: 1000 } };
    const closest = vi.fn((selector: string) => (selector.includes('.bet__put') ? {} : null));
    expect(ignoredTap({ detail: 1, timeStamp: 1200, target: { closest } }, at)).toBe(true);
  });
});

async function shop(read: () => MyBet = () => offer) {
  const keys: string[] = [];
  const answers: ((key: string) => Promise<PlacedBet>)[] = [];
  const store: ProgressStore = {
    ...memoryStore(),
    wallet: async () => ({ xp: 0, gold: 60, gems: 0 }),
    myBet: async () => read(),
    placeBet: (key) => {
      keys.push(key);
      return (answers.shift() ?? (async () => placed()))(key);
    },
  };
  const player = createPlayer(store);
  await player.load();
  await player.loadBet();
  return { player, keys, answers, state: () => player.getSnapshot() };
}

describe('placing a bet', () => {
  it('shows the bet and the purse the answer brings', async () => {
    const { player, state } = await shop();
    expect(await player.placeBet()).toBeNull();
    expect(state().bet?.bet?.state).toBe('on');
    expect(state().wallet?.gold).toBe(10);
    expect(state()).toMatchObject({ betTry: null, betting: false });
  });

  it('keeps the press’s key until an answer comes', async () => {
    const { player, keys, answers, state } = await shop();
    answers.push(async () => {
      throw new Unreachable('lost');
    });
    expect(await player.placeBet()).toBe(BET_UNANSWERED);
    expect(state().betTry).toBe(keys[0]);
    await player.placeBet();
    expect(keys[1]).toBe(keys[0]);
    expect(state().betTry).toBeNull();
  });

  it('drops the key once the bet is read as on, so the next bet gets a new one', async () => {
    let on = false;
    const { player, answers, state } = await shop(() => (on ? placed() : offer));
    answers.push(async () => {
      on = true;
      throw new Unreachable('lost');
    });
    expect(await player.placeBet()).toBeNull();
    expect(state().betTry).toBeNull();
    expect(state().bet?.bet?.state).toBe('on');
  });

  it('drops the key when a later read is the first to show the bet on', async () => {
    let reads: MyBet | 'broken' = offer;
    const { player, answers, state } = await shop(() => {
      if (reads === 'broken') throw new Error('offline');
      return reads;
    });
    answers.push(async () => {
      reads = 'broken';
      throw new Unreachable('lost');
    });
    expect(await player.placeBet()).toBe(BET_UNANSWERED);
    expect(state().betTry).not.toBeNull();
    reads = placed();
    await player.loadBet();
    expect(state().betTry).toBeNull();
  });

  it('drops a read that started before the bet was placed and answers after', async () => {
    let release = () => {};
    let held = false;
    const slow = createPlayer({
      ...memoryStore(),
      myBet: () =>
        held ? Promise.resolve(offer) : new Promise((done) => (release = () => done(offer))),
      placeBet: async () => placed(),
      wallet: async () => ({ xp: 0, gold: 60, gems: 0 }),
    });
    const read = slow.loadBet();
    held = true;
    await slow.placeBet();
    release();
    await read;
    expect(slow.getSnapshot().bet?.bet?.state).toBe('on');
  });

  it('frees the button after ten seconds, and still takes the late answer', async () => {
    vi.useFakeTimers();
    try {
      const { player, answers, state } = await shop();
      let answer = () => {};
      answers.push(() => new Promise((done) => (answer = () => done(placed()))));
      const pressed = player.placeBet();
      expect(state().betting).toBe(true);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(state()).toMatchObject({ betting: false, betTry: expect.any(String) });
      answer();
      await pressed;
      expect(state()).toMatchObject({ betTry: null, betting: false });
      expect(state().bet?.bet?.state).toBe('on');
    } finally {
      vi.useRealTimers();
    }
  });

  it('asks with the same key after a late answer, and the first answer counts', async () => {
    vi.useFakeTimers();
    try {
      const { player, keys, answers, state } = await shop();
      let answer = () => {};
      answers.push(() => new Promise((done) => (answer = () => done(placed(10)))));
      answers.push(() => new Promise(() => {}));
      const first = player.placeBet();
      await vi.advanceTimersByTimeAsync(10_000);
      void player.placeBet();
      expect(keys[1]).toBe(keys[0]);
      answer();
      await first;
      expect(state().bet?.bet?.state).toBe('on');
      expect(state().wallet?.gold).toBe(10);
    } finally {
      vi.useRealTimers();
    }
  });

  it('puts no card back on a board that was left while a press was on its way', async () => {
    const { player, answers, state } = await shop();
    let answer = () => {};
    answers.push(() => new Promise((done) => (answer = () => done(placed()))));
    const pressed = player.placeBet();
    player.leaveBet?.();
    answer();
    expect(await pressed).toBeNull();
    expect(state().bet).toBeNull();
    expect(state()).toMatchObject({ betTry: null, betting: false });
    expect(state().wallet?.gold).toBe(10);
    // Lost instead: the key is kept, and the return asks with it.
    await player.loadBet();
    answers.push(async () => {
      player.leaveBet?.();
      throw new Unreachable('lost');
    });
    expect(await player.placeBet()).toBe(BET_UNANSWERED);
    expect(state().bet).toBeNull();
    expect(state().betTry).not.toBeNull();
  });

  it('drops a read still out when the board is left, and shows the bet placed after a return', async () => {
    let release = () => {};
    let held = true;
    const player = createPlayer({
      ...memoryStore(),
      myBet: () =>
        held ? new Promise((done) => (release = () => done(offer))) : Promise.resolve(offer),
      placeBet: async () => placed(),
    });
    const read = player.loadBet();
    player.leaveBet();
    release();
    await read;
    expect(player.getSnapshot().bet).toBeNull();
    held = false;
    await player.loadBet();
    await player.placeBet();
    expect(player.getSnapshot().bet?.bet?.state).toBe('on');
  });

  it('has no card when the database says it has no such function', async () => {
    const rpc = async () => ({
      data: null,
      error: { code: 'PGRST202', message: 'no function' },
      status: 404,
    });
    const player = createPlayer({ ...memoryStore(), myBet: supabaseStore({ rpc } as never).myBet });
    await player.loadBet();
    expect(player.getSnapshot().bet).toBeNull();
  });

  it('reads the card again when another tab placed one', async () => {
    let on = false;
    const { player, answers, state } = await shop(() => (on ? placed() : offer));
    answers.push(async () => {
      on = true;
      throw new Refused('a bet is on');
    });
    expect(await player.placeBet()).toBe(BET_ALREADY);
    expect(state().bet?.bet?.state).toBe('on');
    expect(state().betTry).toBeNull();
  });

  it('makes a new key after any answer, and never starts with another player’s', async () => {
    const { player, keys, answers } = await shop();
    answers.push(async () => {
      throw new Refused('too little gold');
    });
    await player.placeBet();
    await player.placeBet();
    await player.placeBet();
    expect(new Set(keys).size).toBe(3);
    answers.length = 0;
    const other = await shop();
    await other.player.placeBet();
    expect(keys).not.toContain(other.keys[0]);
  });

  it('says a refusal for gold plainly and forgets its key', async () => {
    const { player, answers, state } = await shop();
    answers.push(async () => {
      throw new Refused('too little gold');
    });
    expect(await player.placeBet()).toBe('Not enough gold yet.');
    expect(state().betTry).toBeNull();
    expect(state().bet).toEqual(offer);
  });

  it('has no card on a database that knows no bets, and keeps the card if a read fails', async () => {
    let broken = true;
    const { player, state } = await shop(() => {
      if (broken) throw new Error('no function');
      return offer;
    });
    expect(state().bet).toBeNull();
    broken = false;
    await player.loadBet();
    broken = true;
    await player.loadBet();
    expect(state().bet).toEqual(offer);
  });
});

describe('a won bet', () => {
  const day = async (betPaid: number, goalReachedNow: boolean) => {
    const award = await memoryStore().record('morse', 10, 1);
    return { ...award, today: { ...award.today, betPaid, goalReachedNow } };
  };

  it('is said on the goal’s celebration, and not again on the result', async () => {
    leaveResult();
    const player = createPlayer(memoryStore());
    player.applyAward(await day(75, true));
    expect(paidLine()).toBe('');
    const reached = player.getSnapshot().goalReached as DayResult;
    const html = renderToStaticMarkup(<GoalReached day={reached} onDone={() => {}} />);
    expect(html.replace(/<!-- -->/g, '')).toContain('You won your bet: +75 gold');
    expect(
      renderToStaticMarkup(<GoalReached day={{ ...reached, betPaid: 0 }} onDone={() => {}} />),
    ).not.toContain('bet');
  });

  it('is said on the round’s result when the day’s goal wasn’t reached by it', async () => {
    const player = createPlayer(memoryStore());
    player.applyAward(await day(0, false));
    expect(paidLine()).toBe('');
    player.applyAward(await day(75, false));
    expect(paidLine()).toBe('You won your bet: +75 gold.');
    onResult()();
    await Promise.resolve();
    expect(paidLine()).toBe('');
  });

  it('waits for the next result when none is up as the save answers, and is told once', async () => {
    leaveResult();
    const player = createPlayer(memoryStore());
    player.applyAward(await day(75, false));
    tellPaid([10]);
    // The next round's save, and a door opened: the contract is forgotten, the win is not.
    forgetUnsaid();
    leaveResult();
    expect(paidLine()).toBe('You won your bet: +75 gold.');
    const off = onResult();
    off();
    await Promise.resolve();
    expect(paidLine()).toBe('');
    onResult()();
    await Promise.resolve();
    expect(paidLine()).toBe('');
  });

  it('is told once when it arrives while a result is up', async () => {
    const player = createPlayer(memoryStore());
    const off = onResult();
    player.applyAward(await day(75, false));
    expect(paidLine()).toBe('You won your bet: +75 gold.');
    off();
    await Promise.resolve();
    expect(paidLine()).toBe('');
  });

  it('comes with every save’s answer, 0 from a database that says none', async () => {
    const today = { day: 'd', minutes: 1, goal_minutes: 15, goal_reached: false, streak: 0 };
    const answer = async (more: object) => {
      const rpc = vi.fn(async () => ({
        data: { today: { ...today, ...more } },
        error: null,
        status: 200,
      }));
      return (await supabaseStore({ rpc } as never).record('morse', 1, 1)).today.betPaid;
    };
    expect(await answer({ bet_paid: 75 })).toBe(75);
    expect(await answer({})).toBe(0);
  });
});
