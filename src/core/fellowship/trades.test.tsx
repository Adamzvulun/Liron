// Trading with a friend (#1948): reading the answers, what is said, and one press at a time.
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import guide from '../../../content/core/guide.json' with { type: 'json' };
import type { Db } from '../auth/db.ts';
import { DEFAULT_LOOK } from '../avatar/looks.ts';
import { createPlayer } from '../player/player.ts';
import { memoryStore } from '../progress/store.ts';
import { answeredWords, onePress, tradeWords, UNREACHED, yesWords } from './tradeWords.ts';
import { TradeCard, TradeFriend, TradeLists, TradePicker } from './Trades.tsx';
import {
  readOffer,
  readThings,
  supabaseTrades,
  TradeError,
  waitingForYou,
  type Offer,
} from './trades.ts';
import type { Trading } from './useTrades.ts';

const ME = '00000000-0000-0000-0000-0000000000a1';
const BO = '00000000-0000-0000-0000-0000000000b2';
const row = (more: Record<string, unknown> = {}) => ({
  id: '00000000-0000-0000-0000-000000000701',
  from: BO,
  to: ME,
  name: 'Basma',
  give: 'tarboosh',
  want: 'home-chair',
  until: '2027-11-09T12:00:00Z',
  state: 'open',
  why: null,
  whose: null,
  ...more,
});
const read = (more: Record<string, unknown> = {}) => readOffer(row(more), ME) as Offer;

/** A database that answers each function by `answers`, and records what it was asked. */
function fake(answers: Record<string, () => unknown>) {
  const asked: { fn: string; args?: Record<string, unknown> }[] = [];
  const client = {
    rpc: async (fn: string, args?: Record<string, unknown>) => {
      asked.push({ fn, ...(args && { args }) });
      try {
        return { data: answers[fn]?.() ?? null, error: null };
      } catch (error) {
        return { data: null, error };
      }
    },
    auth: { getSession: async () => ({ data: { session: { user: { id: ME } } } }) },
  } as unknown as Db;
  const onSwap = vi.fn(async () => true);
  const trades = supabaseTrades(client, onSwap);
  const keys = () => asked.filter((a) => a.fn === 'offer_trade').map((a) => a.args?.p_key);
  return { trades, asked, onSwap, keys };
}
const fails = (error: unknown) => () => {
  throw error;
};

describe('reading what the database answers', () => {
  it('drops a row that isn’t an offer, and reads whose it is', () => {
    expect(readOffer(null, ME)).toBeNull();
    expect(readOffer(row({ state: 'maybe' }), ME)).toBeNull();
    expect(readOffer(row({ until: 'soon' }), ME)).toBeNull();
    expect(read().mine).toBe(false);
    expect(read({ from: ME, to: BO }).mine).toBe(true);
  });

  it('names one who is no longer a friend in plain words', () => {
    expect(read({ name: null }).name).toBe('Someone who was your friend');
  });

  it('leaves what this build can’t name out of what you can choose', () => {
    expect(
      readThings({
        mine: [{ id: 'treasure-owl', why: null }, { id: 'turban' }],
        theirs: [{ id: 'treasure-owl' }, { id: 'oud' }, 7],
        left: 2,
      }),
    ).toEqual({ mine: [{ id: 'turban', why: null }], theirs: ['oud'], left: 2 });
  });

  it('puts mail in the letterbox for an open offer to you, not for your own', () => {
    expect(waitingForYou([read()])).toBe(true);
    expect(waitingForYou([read({ from: ME, to: BO }), read({ state: 'no' })])).toBe(false);
  });
});

describe('what is said', () => {
  it('says each reason with whose thing it is', () => {
    const said = (hint: string) => [
      tradeWords(hint, 'yours', 'Basma'),
      tradeWords(hint, 'theirs', 'Basma'),
    ];
    expect(said('gone')).toEqual([
      'You don’t have that any more.',
      'Basma doesn’t have that any more.',
    ]);
    expect(said('worn')).toEqual(['You’re wearing it.', 'Basma is wearing it.']);
    expect(said('placed')).toEqual(['It’s in your house.', 'It’s in Basma’s house.']);
    expect(said('owned')[0]).toBe('One of you already has that.');
    expect(said('earned')[0]).toMatch(/earned/);
    expect(said('shield')[0]).toMatch(/shield/);
    expect(said('not-friends')[0]).toBe('Basma isn’t in your Fellowship any more.');
    expect(said('daily-limit')[0]).toBe('That’s three offers today. Try again tomorrow.');
    expect(said('closed')[0]).toBe('That offer is closed.');
    expect(said('something-new')[0]).toBe(UNREACHED);
  });

  it('says where a thing is found, and how an offer of yours was answered', () => {
    expect(yesWords(read())).toBe('You got the Red tarboosh. It’s in your wardrobe.');
    expect(yesWords(read({ give: 'home-clock' }))).toBe(
      'You got the Clock. At your house, press Decorate.',
    );
    const mine = { from: ME, to: BO, want: 'oud' };
    expect(answeredWords(read({ ...mine, state: 'yes' }))).toBe('Basma said yes. You got the Oud.');
    expect(answeredWords(read({ ...mine, state: 'no' }))).toBe('Basma said no.');
  });
});

const card = (offer: Offer) =>
  renderToStaticMarkup(
    <TradeCard
      offer={offer}
      look={DEFAULT_LOOK}
      busy={false}
      onAnswer={() => {}}
      onWithdraw={() => {}}
    />,
  );
const button = (html: string, words: string) =>
  new RegExp(`<button([^>]*)>${words}</button>`).exec(html)?.[1];

describe('an offer on the board', () => {
  it('with a reason says it, and only the yes is off', () => {
    const html = card(read({ why: 'gone', whose: 'theirs' }));
    expect(html).toContain('Basma doesn’t have that any more.');
    expect(button(html, 'Yes, trade')).toContain('disabled');
    expect(button(html, 'No, thanks')).not.toContain('disabled');
  });

  it('of a thing this build can’t name shows no id, and can be turned down or taken back', () => {
    const html = card(read({ give: 'treasure-owl' }));
    expect(html).toContain('Something new');
    expect(html).not.toContain('treasure-owl');
    expect(button(html, 'Yes, trade')).toContain('disabled');
    expect(button(html, 'No, thanks')).not.toContain('disabled');
    const mine = card(read({ from: ME, to: BO, want: 'treasure-owl' }));
    expect(button(mine, 'Take it back')).not.toContain('disabled');
  });
});

describe('the picker', () => {
  const picker = (mine: string[], theirs: string[], left = 3) =>
    renderToStaticMarkup(
      <TradePicker
        name="Basma"
        things={{ mine: mine.map((id) => ({ id, why: null })), theirs, left }}
        look={DEFAULT_LOOK}
        busy={false}
        onPicked={() => {}}
        onSend={() => {}}
        onCancel={() => {}}
      />,
    );

  it('says there is nothing to trade, on either side, with no empty list', () => {
    const none = picker([], ['oud']);
    expect(none).toContain('You have nothing Basma doesn’t already have.');
    expect(none).not.toContain('<ul');
    const theirs = picker(['turban'], []);
    expect(theirs).toContain('Basma has nothing you can trade for right now.');
    expect(theirs).not.toContain('<ul');
  });

  it('says there are no offers left before anything is chosen', () => {
    const html = picker(['turban'], ['oud'], 0);
    expect(html).toContain('That’s three offers today. Try again tomorrow.');
    expect(html).not.toContain('<ul');
  });
});

describe('a database without trades', () => {
  it('rejects the list, so no button or list is drawn', async () => {
    const { trades, onSwap } = fake({ my_trades: fails({ code: 'PGRST202' }) });
    await expect(trades.list(true)).rejects.toThrow('failed');
    expect(onSwap).not.toHaveBeenCalled();
    const trading = { offers: null, open: null } as unknown as Trading;
    const html = renderToStaticMarkup(
      <>
        <TradeLists trading={trading} look={DEFAULT_LOOK} />
        <TradeFriend friend={{ id: BO, name: 'Basma' }} trading={trading} look={DEFAULT_LOOK} />
      </>,
    );
    expect(html).toBe('');
  });
});

describe('the same offer again', () => {
  const made = () => row({ from: ME, to: BO });

  it('keeps its key while no answer has come, and takes a new one after', async () => {
    let answers = false;
    const { trades, keys } = fake({
      offer_trade: () => (answers ? made() : fails({ code: '' })()),
    });
    const send = () => trades.offer(BO, 'tarboosh', 'home-chair');
    await expect(send()).rejects.toThrow('failed');
    answers = true;
    await send();
    await send();
    expect(keys()[1]).toBe(keys()[0]);
    expect(keys()[2]).not.toBe(keys()[1]);
  });

  it('takes a new key after a refusal, which carries whose thing it was', async () => {
    const { trades, keys } = fake({
      offer_trade: fails({ code: 'P0001', hint: 'gone', details: 'theirs' }),
    });
    const send = () => trades.offer(BO, 'tarboosh', 'home-chair').catch((e: unknown) => e);
    expect(await send()).toEqual(new TradeError('gone', 'theirs'));
    await send();
    expect(keys()[1]).not.toBe(keys()[0]);
  });

  it('takes a new key once that offer is taken back', async () => {
    let answers = false;
    const { trades, keys } = fake({
      offer_trade: () => (answers ? made() : fails({ code: '' })()),
      withdraw_trade: () => row({ from: ME, to: BO, state: 'back' }),
    });
    const send = () => trades.offer(BO, 'tarboosh', 'home-chair');
    await expect(send()).rejects.toThrow();
    await trades.withdraw('00000000-0000-0000-0000-000000000701');
    answers = true;
    await send();
    expect(keys()[1]).not.toBe(keys()[0]);
  });
});

describe('what you own is read again', () => {
  const swaps = (state: string) =>
    fake({ my_trades: () => [row({ from: ME, to: BO, state })], answer_trade: () => row() });

  it('when a yes is seen later, once', async () => {
    const { trades, onSwap } = swaps('yes');
    await trades.list();
    await trades.list();
    expect(onSwap).toHaveBeenCalledTimes(1);
  });

  it('when the screen opens, whatever is listed, and only once for a new yes', async () => {
    const open = swaps('open');
    await open.trades.list();
    expect(open.onSwap).not.toHaveBeenCalled();
    await open.trades.list(true);
    expect(open.onSwap).toHaveBeenCalledTimes(1);
    const yes = swaps('yes');
    await yes.trades.list(true);
    expect(yes.onSwap).toHaveBeenCalledTimes(1);
  });

  it('and asked again if the read failed', async () => {
    const { trades, onSwap } = swaps('yes');
    onSwap.mockResolvedValueOnce(null as unknown as boolean);
    await trades.list();
    await trades.list();
    expect(onSwap).toHaveBeenCalledTimes(2);
  });
});

describe('the profile after a trade', () => {
  it('reads what you own and what came by trade together', async () => {
    const store = memoryStore();
    const player = createPlayer(store, () => 'UTC');
    await player.load();
    const before = await store.profile();
    store.profile = async () => ({ ...before, owned: ['oud'], traded: ['oud'] });
    await player.reread();
    expect(player.getSnapshot().profile).toMatchObject({ owned: ['oud'], traded: ['oud'] });
  });
});

describe('one press at a time', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function setup() {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const busy = vi.fn();
    const press = onePress(1000, busy);
    const on = { late: vi.fn(), done: vi.fn(), failed: vi.fn() };
    /** A press whose answer the test gives. */
    const held = (what = 'offer') => {
      const answer = {
        yes: (() => {}) as (v: string) => void,
        no: (() => {}) as (e: unknown) => void,
      };
      const call = vi.fn(
        () =>
          new Promise<string>((yes, no) => {
            Object.assign(answer, { yes, no });
          }),
      );
      return { started: press(what, call, on), call, answer };
    };
    return { busy, on, held };
  }
  const settle = () => vi.advanceTimersByTimeAsync(0);

  it('refuses a second press until the answer or the wait is over', async () => {
    const { busy, on, held } = setup();
    held();
    const second = held();
    expect(second.call).not.toHaveBeenCalled();
    expect(second.started).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(on.late).toHaveBeenCalledTimes(1);
    expect(busy).toHaveBeenLastCalledWith(null);
    expect(held().started).toBe(true);
  });

  it('counts a late answer, and says nothing of a late failure after it', async () => {
    const { on, held } = setup();
    const first = held();
    await vi.advanceTimersByTimeAsync(1000);
    const second = held();
    first.answer.yes('made');
    await settle();
    expect(on.done).toHaveBeenLastCalledWith('made');
    second.answer.no(new Error('late'));
    await settle();
    expect(on.failed).not.toHaveBeenCalled();
  });

  it('says nothing of an older try’s failure after a newer success', async () => {
    const { on, held } = setup();
    const first = held();
    await vi.advanceTimersByTimeAsync(1000);
    held().answer.yes('made');
    await settle();
    first.answer.no(new Error('old'));
    await settle();
    expect(on.failed).not.toHaveBeenCalled();
  });

  it('says a failure, and the buttons work again', async () => {
    const { busy, on, held } = setup();
    held().answer.no(new Error('refused'));
    await settle();
    expect(on.failed).toHaveBeenCalledTimes(1);
    expect(busy).toHaveBeenLastCalledWith(null);
  });
});

describe('the guidebook', () => {
  it('says how trades work', () => {
    const text = JSON.stringify(guide);
    expect(text).toContain('Offer a trade under a friend');
    expect(text).toContain('three offers a day, each open for a week');
  });
});
