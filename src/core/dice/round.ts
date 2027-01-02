// A round at the dice table (#1964), apart from the screen: choose, throw, called, cup lifted.
// Until the cup is lifted, the purse and the rounds left stay as they were before the throw.
import { reportError } from '../errorReport.ts';
import { ANSWER_WAIT_MS } from '../player/player.ts';
import {
  Refused,
  Unreachable,
  type DiceBet,
  type DiceTable,
  type DiceThrow,
} from '../progress/store.ts';
import type { DiceApi } from './api.ts';

export interface DiceState {
  /** As shown: before the throw until the cup is lifted. Null while first loading. */
  table: DiceTable | null;
  gold: number | null;
  /** The table couldn’t be read at all. */
  failed: boolean;
  bet: DiceBet | null;
  stake: number | null;
  /** `lost`: no answer to the throw yet; the same key is asked again. */
  stage: 'bet' | 'throwing' | 'lost' | 'called' | 'lifted';
  /** Set only once called. */
  result: DiceThrow | null;
  /** Why the last throw was refused, in the player’s words. */
  why: string | null;
}

const REFUSALS: readonly [RegExp, string][] = [
  [/too little gold/, 'You don’t have enough gold for that stake.'],
  [
    /too much for today/,
    'That stake could put you further down than a day allows. Choose a smaller one.',
  ],
  [/no rounds left/, 'Today’s rounds are all played.'],
  [/table closed/, 'The table opens once you reach today’s goal.'],
];

export function createRound(api: DiceApi) {
  let state: DiceState = {
    table: null,
    gold: null,
    failed: false,
    bet: null,
    stake: null,
    stage: 'bet',
    result: null,
    why: null,
  };
  const watchers = new Set<() => void>();
  const set = (next: Partial<DiceState>) => {
    state = { ...state, ...next };
    watchers.forEach((tell) => tell());
  };
  /** The throw not yet answered. */
  let key: string | null = null;
  let left = false;
  let reads = 0;
  let late: ReturnType<typeof setTimeout> | undefined;
  const idle = () => state.stage === 'bet' || state.stage === 'lifted';

  /** Reads the table and the purse afresh; not over a round that is on. */
  const read = async () => {
    const mine = ++reads;
    set({ failed: false });
    try {
      const { table, gold } = await api.open();
      if (mine !== reads || left || !idle()) return;
      set({ table, gold });
    } catch (e) {
      console.warn('dice: the table couldn’t be read', e);
      if (mine === reads && !state.table) set({ failed: true });
    }
  };

  /** Off the table with an answer on its way or lost: the purse is read as it now is. */
  const showPurse = () =>
    api.open().then(
      ({ gold }) => api.show(gold),
      (e: unknown) => console.warn('dice: the purse couldn’t be read', e),
    );

  const ask = async (mine: string, bet: DiceBet, stake: number) => {
    set({ stage: 'throwing', result: null, why: null });
    clearTimeout(late);
    late = setTimeout(() => {
      if (key === mine && state.stage === 'throwing') set({ stage: 'lost' });
    }, ANSWER_WAIT_MS);
    try {
      const result = await api.throw(mine, bet, stake);
      // A second ask of the same try answers after the first.
      if (key !== mine) return;
      key = null;
      clearTimeout(late);
      if (left) return api.show(result.wallet.gold);
      set({ stage: 'called', result, gold: result.wallet.gold - result.paid });
    } catch (e) {
      console.warn('dice: throw', e);
      if (key !== mine) return;
      clearTimeout(late);
      if (e instanceof Refused) {
        key = null;
        const why = REFUSALS.find(([message]) => message.test(e.message))?.[1];
        if (!why) reportError(e);
        set({ stage: 'bet', why: why ?? 'Abu Sami couldn’t take that bet. Try again.' });
        await read();
        return;
      }
      if (!(e instanceof Unreachable)) reportError(e);
      set({ stage: 'lost' });
    }
  };

  return {
    get: () => state,
    subscribe(tell: () => void) {
      watchers.add(tell);
      return () => void watchers.delete(tell);
    },
    read,
    /** On coming to the table; returns the way to leave it. The round stands either way. */
    enter() {
      left = false;
      void read();
      return () => {
        left = true;
        clearTimeout(late);
        if (state.stage === 'called' && state.result) api.show(state.result.wallet.gold);
        else if (key) void showPurse();
      };
    },
    /** Back to the page, perhaps on a new day. */
    back() {
      if (idle()) void read();
    },
    choose(bet: DiceBet) {
      if (idle()) set({ bet, why: null });
    },
    stakeOf(stake: number) {
      if (idle()) set({ stake, why: null });
    },
    /** The one button: throws, asks again with the same key, or lifts the cup. */
    press() {
      const { stage, bet, stake, result } = state;
      if (stage === 'throwing') return;
      if (stage === 'called' && result) {
        api.show(result.wallet.gold);
        set({ stage: 'lifted', gold: result.wallet.gold, table: result.table });
        return;
      }
      if (!bet || !stake) return set({ why: 'Choose a bet and a stake first.' });
      if (stage !== 'lost') key = crypto.randomUUID();
      if (key) void ask(key, bet, stake);
    },
  };
}
