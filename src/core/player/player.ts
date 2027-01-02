import { useSyncExternalStore } from 'react';
import { tellBet, tellPaid } from './paidContracts.ts';
import { DEFAULT_LOOK, type Look } from '../avatar/looks.ts';
import {
  MAX_NAME_LENGTH,
  cleanName,
  cost,
  type Award,
  type BoughtChest,
  type Chest,
  type ChestContents,
  type DayResult,
  type MarketStall,
  type MyBet,
  type Profile,
  type ProgressStore,
  type Today,
  type TodaysContracts,
  type Wallet,
  type Ware,
  Refused,
  Unreachable,
  MARKET_UNREACHED,
  WARE_GONE,
  type PairsPaid,
} from '../progress/store.ts';
import { reportError } from '../errorReport.ts';
import { plaques, type MyAchievements } from '../achievements/achievements.ts';

/** What the level-up card shows. Several level-ups before it's dismissed merge into one. */
export type LevelUpInfo = Pick<
  Award,
  'level' | 'levelBefore' | 'xpEarned' | 'goldEarned' | 'gemsEarned'
>;

export interface PlayerState {
  /** null while loading. */
  wallet: Wallet | null;
  today: Today | null;
  profile: Profile | null;
  error: string | null;
  /** The level-up waiting to be celebrated, if any. */
  levelUp: LevelUpInfo | null;
  /** The daily goal just reached, waiting to be celebrated, if any. */
  goalReached: DayResult | null;
  /** Today's contracts (ADR 0032); null until loaded. */
  contracts: TodaysContracts | null;
  /** Unopened chests (ADR 0033), oldest first; empty until loaded. */
  chests: Chest[];
  /** Today's Market stall (#49); null until the Market is visited. */
  market: MarketStall | null;
  /** The key of each kind's try to buy a chest that has no answer yet (#1898). */
  chestTries: Readonly<Record<string, string>>;
  /**
   * The kind whose press is still waited for, null when none is. Kept here so that leaving the
   * Market and coming back finds its button busy, not “no answer”.
   */
  chestBuying: string | null;
  /** Chests bought and not yet collected, the one to show first. */
  bought: BoughtChest[];
  /** The bet on yourself (#1912); null until read, and on a database that has none. */
  bet: MyBet | null;
  /** The key of a try to place one that has no answer yet. */
  betTry: string | null;
  /** A press to place one is still waited for. */
  betting: boolean;
  /** The player's achievements (#177); null until Your House is visited. */
  achievements: MyAchievements | null;
}

export const ANSWER_WAIT_MS = 10_000;
/** `asked`’s answer, or 'late' when none comes: a dead connection may never give one. */
export const inTime = <T>(asked: Promise<T>) =>
  Promise.race([
    asked,
    new Promise<'late'>((late) => setTimeout(late, ANSWER_WAIT_MS, 'late' as const)),
  ]);

/** What the Market says when a ware costs more than was shown (#1961): the full price. */
export const priceChanged = (price: number) =>
  `Nothing was bought: the price is ${price.toLocaleString('en-US')} gold again.`;

/** What the chest board says of a try with no answer: its key is kept, so it is paid once. */
export const CHEST_UNANSWERED = 'No answer came. Press again for your chest: it won’t cost twice.';

/** What the bet’s card says of a try with no answer: its key is kept, so it is paid once. */
export const BET_UNANSWERED = 'No answer came. Press again: it won’t take the gold twice.';

/** Another tab placed one: the card shows it, and this says why nothing more was taken. */
export const BET_ALREADY = 'You already have a bet on.';

export const BET_PLACED = 'Your bet is on.';

/** The status line. “On” isn’t said of a bet that has since ended. */
export const betSays = (said: string, on: boolean, pending: boolean, busy: boolean) =>
  (said === BET_PLACED && !on ? '' : said) || (!on && pending && !busy ? BET_UNANSWERED : '');

const CHEST_REFUSED: [RegExp, string][] = [
  [/too little gold/, 'Not enough gold yet.'],
  [/too few gems/, 'Not enough gems yet.'],
  [/enough for today/, 'You’ve bought all of today’s chests.'],
  [/not for sale/, 'That chest isn’t for sale now.'],
];

/** The browser's time zone, e.g. "Asia/Jerusalem". */
export const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * The signed-in player's wallet, day and streak, kept current as awards come in. The platform
 * passes `applyAward` to every subject's API (ADR 0019), so the HUD updates and level-ups and
 * daily goals are celebrated wherever they happen.
 */
export function createPlayer(store: ProgressStore, timeZone: () => string = browserTimeZone) {
  let state: PlayerState = {
    wallet: null,
    today: null,
    profile: null,
    error: null,
    levelUp: null,
    goalReached: null,
    contracts: null,
    chests: [],
    market: null,
    chestTries: {},
    chestBuying: null,
    bought: [],
    bet: null,
    betTry: null,
    betting: false,
    achievements: null,
  };
  const listeners = new Set<() => void>();
  // In the order typed: the saved name, then each newer one not known to have failed.
  let names: { name: string }[] = [];
  const set = (next: Partial<PlayerState>) => {
    state = { ...state, ...next };
    listeners.forEach((l) => l());
  };
  const fail = (e: unknown) => set({ error: (e as Error).message });
  // Purchases and chests can overlap. Each takes a ticket, and an older one's purse that
  // answers late doesn't overwrite a newer one's (the database's purse is always right).
  // Loading the wallet and the contracts take tickets too: a purse read before a purchase must
  // not undo it (review, 2026-11-19). `newestGold` is the purse last shown.
  let purseTicket = 0;
  // The newest save of the look: an older one's read-back, answering late, is dropped.
  let lookTicket = 0;
  // The looks as `names` above: a failed save goes back to the newest one still out or saved.
  let looks: { look: Look }[] = [];
  let purseShown = 0;
  let newestGold: number | null = null;
  let lastAward: Award | null = null;
  const newerPurse = (ticket: number, gold: number) => {
    if (ticket < purseShown) return false;
    purseShown = ticket;
    newestGold = gold;
    return true;
  };
  /** Shows the purse a call elsewhere answered with, unless a newer one is shown. */
  const takePurse = () => {
    const ticket = ++purseTicket;
    return (gold: number) => {
      if (!newerPurse(ticket, gold) || !state.wallet) return;
      set({
        wallet: { ...state.wallet, gold },
        market: state.market && {
          ...state.market,
          wares: state.market.wares.map((x) => ({ ...x, affordable: gold >= cost(x) })),
        },
      });
    };
  };
  // A read of the bet that a newer read or a placed bet has passed is dropped.
  let betTicket = 0;
  let betPresses = 0;
  // The board was left: nothing puts a card back until `loadBet` opens it again.
  let betLeft = false;
  const showBet = (bet: MyBet) =>
    // A bet seen on, with no press waited for, ends the try: its key must not reach the next bet.
    set({ bet, ...(bet.bet?.state === 'on' && !state.betting && { betTry: null }) });
  /** Reads the bet again; a failure leaves the card as it was, or with no card. */
  const loadBet = async () => {
    const ticket = ++betTicket;
    try {
      const bet = await store.myBet();
      if (ticket === betTicket) showBet(bet);
    } catch (e) {
      console.warn('bet: not read', e);
    }
  };
  const rereadBet = async () => {
    const show = takePurse();
    await Promise.all([
      !betLeft && loadBet(),
      store.wallet().then(
        (w) => show(w.gold),
        (e: unknown) => console.warn('bet: purse not read', e),
      ),
    ]);
  };
  /** Reads the stall, purse, shields and wardrobe again; null if it couldn't, changing nothing. */
  const reread = async (): Promise<{ shields: number; owned: string[] } | null> => {
    const ticket = ++purseTicket;
    try {
      const [market, wallet, today, profile] = await Promise.all([
        store.market(),
        store.wallet(),
        store.today(),
        store.profile(),
      ]);
      // Something newer was shown while this read: its stall and wardrobe stand, so read again.
      if (!newerPurse(ticket, wallet.gold)) return reread();
      const next: Partial<PlayerState> = { market, wallet, today };
      if (state.profile) next.profile = { ...state.profile, owned: profile.owned };
      set(next);
      return { shields: today.shields, owned: profile.owned };
    } catch (e) {
      console.warn('market: couldn’t read it again', e);
      return null;
    }
  };
  // The shields held before a shield buy that got no answer and isn't seen yet. A shield is the
  // one ware a second call charges for again, so the next press reads before it buys.
  // shortcut: a lost buy the server still hasn’t applied when we read again can be paid a second
  // time; give `buy_item` a key per try to close it.
  let lostShield: number | null = null;
  // The buys on their way: the Market forgets “Buying…” when you leave it, so a second press of
  // the same ware gets the first one’s answer.
  const buys = new Map<string, Promise<string | null>>();
  const buyOnce = async (id: string): Promise<string | null> => {
    const ware = [...(state.market?.wares ?? []), ...(state.market?.rare ?? [])].find(
      (w) => w.id === id,
    );
    const shield = ware?.kind === 'functional';
    if (shield && lostShield !== null) {
      const now = await reread();
      if (!now) return MARKET_UNREACHED;
      const landed = now.shields > lostShield;
      lostShield = null;
      if (landed) return null;
    }
    const shields = state.today?.shields;
    const ticket = ++purseTicket;
    try {
      // The price shown: the database refuses if the ware costs more by now (#1961).
      const w = await store.buyItem(id, ware && cost(ware));
      const next: Partial<PlayerState> = {};
      const newer = newerPurse(ticket, w.gold);
      if (state.wallet && newer) next.wallet = { ...state.wallet, gold: w.gold, gems: w.gems };
      if (state.today && newer) next.today = { ...state.today, shields: w.shields };
      if (ware?.kind !== 'functional' && state.profile && !state.profile.owned.includes(id)) {
        next.profile = { ...state.profile, owned: [...state.profile.owned, id] };
      }
      const gold = newer ? w.gold : (state.wallet?.gold ?? w.gold);
      if (state.market) {
        const bought = (x: Ware): Ware => {
          // A haggled price buys one: what is bought loses it.
          const { now, ...full } = x;
          const after = x.id === id || now === undefined ? full : x;
          return {
            ...after,
            owned: x.id === id ? x.kind !== 'functional' || w.shields >= 2 : x.owned,
            affordable: gold >= cost(after),
          };
        };
        const { wares, rare } = state.market;
        next.market = {
          ...state.market,
          wares: wares.map(bought),
          ...(rare && { rare: rare.map(bought) }),
        };
      }
      set(next);
      return null;
    } catch (e) {
      console.warn('buy', e);
      if (e instanceof Unreachable) {
        const now = await reread();
        if (shield) {
          if (shields === undefined) return MARKET_UNREACHED;
          if (now && now.shields > shields) return null;
          lostShield = shields;
        } else if (now?.owned.includes(id)) return null;
        return MARKET_UNREACHED;
      }
      const m = (e as Error).message;
      const why = /too little gold/.test(m)
        ? 'Not enough gold yet.'
        : /already owned/.test(m)
          ? 'You already have this.'
          : /not for sale today/.test(m)
            ? WARE_GONE
            : /price changed/.test(m) && ware
              ? priceChanged(ware.price)
              : null;
      if (why) {
        // The purse or the stall moved elsewhere: show them as they are (#1418).
        await reread();
        return why;
      }
      reportError(e);
      return 'The Market couldn’t do that. Try again in a moment.';
    }
  };
  /** What the purse, shields, wardrobe and stall become with a chest's contents. */
  const withChest = (
    c: ChestContents & { left?: number },
    ticket: number,
  ): Partial<PlayerState> => {
    const next: Partial<PlayerState> = {};
    // A shield from a chest isn’t the lost buy landing.
    if (lostShield !== null && c.shield && !c.shieldGold) lostShield++;
    const item = c.itemGold ? null : c.item;
    if (item && state.profile && !state.profile.owned.includes(item)) {
      next.profile = { ...state.profile, owned: [...state.profile.owned, item] };
    }
    const w = c.wallet && newerPurse(ticket, c.wallet.gold) ? c.wallet : null;
    if (w && state.wallet) next.wallet = { ...state.wallet, gold: w.gold, gems: w.gems };
    if (w && state.today) next.today = { ...state.today, shields: w.shields };
    if (state.market) {
      const shop = state.market.chests;
      next.market = {
        ...state.market,
        // Buying only lowers how many are left, so the smaller count is the newer one.
        ...(shop &&
          c.left !== undefined && { chests: { ...shop, left: Math.min(shop.left, c.left) } }),
        wares: state.market.wares.map((x) => ({
          ...x,
          owned: x.owned || x.id === item || (x.kind === 'functional' && !!w && w.shields >= 2),
          affordable: w ? w.gold >= cost(x) : x.affordable,
        })),
        ...(w &&
          state.market.rare && {
            rare: state.market.rare.map((x) => ({ ...x, affordable: w.gold >= x.price })),
          }),
      };
    }
    return next;
  };
  // The presses to buy a chest: only the newest one ends the wait.
  let chestPresses = 0;
  // The chests already shown: two presses of one try may both be answered.
  const shown = new Set<string>();
  /** Forgets a try once it has its answer. */
  const answered = (kind: string, key: string) => {
    if (state.chestTries[kind] !== key) return;
    set({
      chestTries: Object.fromEntries(Object.entries(state.chestTries).filter(([k]) => k !== kind)),
    });
  };
  function tellContracts(ids: string[]) {
    const board = state.contracts?.contracts;
    tellPaid(ids.map((id) => board?.find((c) => c.id === id)?.gold));
  }

  /**
   * Loads today's contracts; finished ones are paid on the way, so the purse follows. A
   * failure leaves the board as it was: contracts never block the rest of the game.
   */
  async function loadContracts() {
    const ticket = ++purseTicket;
    try {
      const contracts = await store.todaysContracts();
      const newer = newerPurse(ticket, contracts.gold);
      set({
        contracts,
        wallet: state.wallet && newer ? { ...state.wallet, gold: contracts.gold } : state.wallet,
      });
      // Claiming contracts also grants any chests now earned (ADR 0033).
      set({ chests: await store.chests() });
    } catch {
      // Shown again on the next move.
    }
  }
  // The newest switch of a story: an older one's answer, coming late, is dropped.
  let storyTicket = 0;
  // How many choices have been shown: a profile read from before one mustn't undo it.
  let storyShown = 0;
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => state,
    async load() {
      const ticket = ++purseTicket;
      const shown = storyShown;
      const awarded = lastAward;
      try {
        // The day follows the browser's time zone, so today waits for it (if saving it fails,
        // the last one still works). The wallet and profile don't: they load meanwhile (#137).
        const [wallet, today, profile] = await Promise.all([
          store.wallet(),
          store
            .setTimeZone(timeZone())
            .catch(() => {})
            .then(() => store.today()),
          store.profile(),
        ]);
        // Contracts, a purchase or a chest may have moved the purse while this loaded.
        if (!newerPurse(ticket, wallet.gold) && newestGold !== null) wallet.gold = newestGold;
        // A save paid while this loaded, as a kept round sent on opening is (#1698): a read from
        // before it mustn't take it off the screen.
        const late = lastAward !== awarded && lastAward;
        const paid = late && late.xp > wallet.xp ? late : null;
        const kept = shown !== storyShown && state.profile?.subjectsOff;
        set({
          wallet: paid ? { xp: paid.xp, gold: paid.gold, gems: paid.gems } : wallet,
          today: paid ? paid.today : today,
          profile: kept ? { ...profile, subjectsOff: kept } : profile,
          error: null,
        });
      } catch (e) {
        fail(e);
      }
    },
    loadContracts,
    /**
     * Reports a finished game of Pairs (#1913). The purse follows what the database says; a
     * failure changes nothing and is the caller’s to show.
     */
    async finishPairs(key: string): Promise<PairsPaid> {
      const ticket = ++purseTicket;
      const r = await store.finishPairs(key);
      const { gold, gems, shields } = r.wallet;
      if (newerPurse(ticket, gold))
        set({
          ...(state.wallet && { wallet: { ...state.wallet, gold, gems } }),
          ...(state.today && { today: { ...state.today, shields } }),
        });
      return r;
    },
    /**
     * Opens a chest: the database rolls and pays it. The purse, shields and wardrobe follow,
     * and the chest leaves the shelf. Returns what it held, or null if it couldn't be opened.
     */
    async openChest(id: string): Promise<ChestContents | null> {
      const ticket = ++purseTicket;
      try {
        const c = await store.openChest(id);
        set({ ...withChest(c, ticket), chests: state.chests.filter((x) => x.id !== id) });
        return c;
      } catch {
        // The shelf says it couldn't; the rest of the game carries on.
        return null;
      }
    },
    /**
     * Buys a chest at the Market, which opens at once (#1898): it joins `bought`. The key is made
     * at the press and kept until an answer comes, so pressing again never pays twice. Returns
     * the chest it added, why it was refused, CHEST_UNANSWERED, or null when another press of the
     * same try was answered first.
     */
    async buyChest(kind: string): Promise<BoughtChest | string | null> {
      const key = state.chestTries[kind] ?? crypto.randomUUID();
      set({ chestTries: { ...state.chestTries, [kind]: key }, chestBuying: kind });
      const ticket = ++purseTicket;
      const press = ++chestPresses;
      const done = () => {
        clearTimeout(late);
        if (press === chestPresses) set({ chestBuying: null });
      };
      // No answer yet: the buttons work again, and a late answer still counts (#1418).
      const late = setTimeout(done, ANSWER_WAIT_MS);
      try {
        const c = await store.buyChest(kind, key);
        answered(kind, key);
        if (shown.has(c.id)) return null;
        shown.add(c.id);
        set({ ...withChest(c, ticket), bought: [...state.bought, c] });
        return c;
      } catch (e) {
        console.warn('buy chest', e);
        // Another press of this try was answered meanwhile.
        if (state.chestTries[kind] !== key) return null;
        if (e instanceof Refused) {
          answered(kind, key);
          await reread();
          const why = CHEST_REFUSED.find(([message]) => message.test(e.message))?.[1];
          if (why) return why;
          reportError(e);
          return 'The Market couldn’t do that. Try again in a moment.';
        }
        // It may have been paid: the key stays, and the purse is read as it is now.
        if (!(e instanceof Unreachable)) reportError(e);
        await reread();
        return CHEST_UNANSWERED;
      } finally {
        done();
      }
    },
    loadBet() {
      betLeft = false;
      return loadBet();
    },
    /** The board was left: an offer read before the goal changed must not be there to press. */
    leaveBet() {
      betLeft = true;
      betTicket++;
      set({ bet: null });
    },
    /**
     * Places the bet (#1912). The key is made at the press and kept until an answer comes, so
     * pressing again never takes the gold twice. Returns why it didn’t, BET_UNANSWERED, or null
     * when the card shows the bet or an earlier press was answered.
     */
    async placeBet(): Promise<string | null> {
      const key = state.betTry ?? crypto.randomUUID();
      set({ betTry: key, betting: true });
      const ticket = ++purseTicket;
      const press = ++betPresses;
      const done = () => {
        clearTimeout(late);
        if (press === betPresses) set({ betting: false });
      };
      // No answer yet: the button works again, and a late answer still counts.
      const late = setTimeout(done, ANSWER_WAIT_MS);
      try {
        const { wallet, ...bet } = await store.placeBet(key);
        // Another press of this try was answered first.
        if (state.betTry !== key) return null;
        betTicket++;
        const next: Partial<PlayerState> = { betTry: null, ...(!betLeft && { bet }) };
        if (newerPurse(ticket, wallet.gold) && state.wallet)
          next.wallet = { ...state.wallet, gold: wallet.gold, gems: wallet.gems };
        set(next);
        return null;
      } catch (e) {
        console.warn('place bet', e);
        if (state.betTry !== key) return null;
        if (e instanceof Refused) {
          set({ betTry: null });
          await rereadBet();
          if (/a bet is on/.test(e.message)) return BET_ALREADY;
          if (/too little gold/.test(e.message)) return 'Not enough gold yet.';
          reportError(e);
          return 'The bet couldn’t be placed. Try again in a moment.';
        }
        // It may have been placed: the key stays, and the card is read as it is now.
        if (!(e instanceof Unreachable)) reportError(e);
        await rereadBet();
        if (state.bet?.bet?.state !== 'on') return BET_UNANSWERED;
        set({ betTry: null });
        return null;
      } finally {
        done();
      }
    },
    /** The chest shown first has been collected. */
    collectChest() {
      set({ bought: state.bought.slice(1) });
    },
    /**
     * Reads today's Market stall. Resolves false if it couldn't, leaving the stall as it was:
     * the Market says so and offers to try again, and the rest of the game carries on.
     */
    async loadMarket(): Promise<boolean> {
      try {
        set({ market: await store.market() });
        return true;
      } catch {
        return false;
      }
    },
    /** Haggle's counter (#1962): the stall afresh, and the day's one haggle. */
    haggle: {
      async stall(): Promise<MarketStall | null> {
        try {
          const market = await store.market();
          set({ market });
          return market;
        } catch (e) {
          console.warn('haggle: stall not read', e);
          return null;
        }
      },
      finish: (key: string, item: string, caught: number) => store.finishHaggle(key, item, caught),
    },
    /** For a gift that got no answer (#1305): shows what the database now says. */
    reread,
    /**
     * Buys a ware or a rare thing: the database takes the gold and gives the item. The purse,
     * shields and wardrobe follow. Returns null, or why it couldn't be bought. With no answer it
     * reads again, and returns null if the ware turns out to be yours.
     */
    buy(id: string): Promise<string | null> {
      let running = buys.get(id);
      if (!running) {
        running = buyOnce(id).finally(() => buys.delete(id));
        buys.set(id, running);
      }
      return running;
    },
    /**
     * Opens the roof (task 8.4): the database takes the gems and gives an empty roof. The purse
     * follows. Returns null, or why it couldn't be opened.
     */
    async openRoof(): Promise<string | null> {
      const ticket = ++purseTicket;
      try {
        const w = await store.openRoof();
        if (state.wallet && newerPurse(ticket, w.gold))
          set({ wallet: { ...state.wallet, gold: w.gold, gems: w.gems } });
        return null;
      } catch (e) {
        const m = (e as Error).message;
        if (/too few gems/.test(m)) return 'Not enough gems yet.';
        if (/already open/.test(m)) {
          // A reread that failed earlier may have left the gems unspent here.
          await reread();
          return null;
        }
        console.warn('openRoof', e);
        if (e instanceof Unreachable) {
          // It may have been done: show the purse as it is now before another try.
          // '' when the purse couldn’t be read either: the gems shown are old (useRoof.ts).
          return (await reread())
            ? 'We couldn’t reach Waymark. Check your connection and try again.'
            : '';
        }
        reportError(e);
        return 'Your roof couldn’t be opened. Try again in a moment.';
      }
    },
    /** Says on the result which daily contracts its save paid. */
    tellContracts,
    applyAward(award: Award) {
      if (award.contractsPaid?.length) tellContracts(award.contractsPaid);
      // With the day’s goal reached by this save, its celebration says it instead.
      if (award.today.betPaid && !award.today.goalReachedNow) tellBet(award.today.betPaid);
      // A save's purse is shown as it comes, but takes no ticket: a purchase or chest already on
      // its way most likely reached the database after the save, so its purse still wins when it
      // answers (third review, 2026-11-19).
      newestGold = award.gold;
      lastAward = award;
      const wallet = { xp: award.xp, gold: award.gold, gems: award.gems };
      // An uncelebrated level-up stays until it's dismissed; a second one merges into it.
      const prev = state.levelUp;
      let levelUp = prev;
      if (award.level > award.levelBefore) {
        levelUp = prev
          ? {
              level: award.level,
              levelBefore: prev.levelBefore,
              xpEarned: prev.xpEarned + award.xpEarned,
              goldEarned: prev.goldEarned + award.goldEarned,
              gemsEarned: prev.gemsEarned + award.gemsEarned,
            }
          : award;
      }
      set({
        wallet,
        today: award.today,
        levelUp,
        goalReached: award.today.goalReachedNow ? award.today : state.goalReached,
      });
    },
    /** Sets the daily goal. Resolves false, keeping the old goal, if it couldn't be saved. */
    async setDailyGoal(minutes: number): Promise<boolean> {
      try {
        const { wallet, today } = await store.setDailyGoal(minutes);
        set({ wallet, today, goalReached: today.goalReachedNow ? today : state.goalReached });
        return true;
      } catch {
        return false;
      }
    },
    /** Saves the player's name (trimmed, at most 40 characters). Returns false if refused. */
    async setDisplayName(name: string): Promise<boolean> {
      const clean = cleanName(name);
      if (clean.length > MAX_NAME_LENGTH) return false;
      const before = state.profile;
      // With no save running, the name shown is the saved one.
      if (names.length < 2) names = [{ name: before?.displayName ?? '' }];
      const mine = { name: clean };
      names.push(mine);
      set({
        profile: {
          ...(before ?? {
            avatar: DEFAULT_LOOK,
            owned: [],
            title: '',
            guideSeen: [],
            subjectsOff: [],
          }),
          displayName: clean,
        },
      });
      try {
        await store.setDisplayName(clean);
        // Saved: what was typed before it no longer counts (-1, already passed: removes nothing).
        names.splice(0, names.indexOf(mine));
        return true;
      } catch {
        names = names.filter((n) => n !== mine);
        const displayName = names.at(-1)?.name ?? '';
        set({ profile: before && { ...(state.profile ?? before), displayName } });
        return false;
      }
    },
    /**
     * Reads the achievements; any just met are given, and the gems they paid show at once.
     * Resolves false if they couldn't be read, keeping what was shown.
     */
    async loadAchievements(): Promise<boolean> {
      try {
        const achievements = await store.achievements();
        const titles = plaques(achievements).flatMap((p) => (p.sample && p.title ? [p.title] : []));
        set({
          achievements,
          wallet: state.wallet && { ...state.wallet, gems: achievements.gems },
          profile: state.profile && {
            ...state.profile,
            title: achievements.title,
            ...(state.profile.sample && { sample: { ...state.profile.sample, titles } }),
          },
        });
        return true;
      } catch {
        // Your House still works without them; the wall says it couldn't load.
        return false;
      }
    },
    /** Wears an earned title, or none with ''. Returns false, keeping the old one, if refused. */
    async setTitle(title: string): Promise<boolean> {
      const before = state.profile;
      if (before) set({ profile: { ...before, title } });
      try {
        await store.setTitle(title);
        return true;
      } catch {
        set({ profile: before });
        return false;
      }
    },
    /**
     * Remembers that the guide has shown these lines (the-guide.md §4, #407). Shown at once and
     * kept for this visit even if saving fails: at worst a line shows once more next time, and
     * the screen never waits for it.
     */
    async markGuideSeen(ids: readonly string[]): Promise<void> {
      const before = state.profile;
      const fresh = ids.filter((id) => !before?.guideSeen.includes(id));
      if (!before || fresh.length === 0) return;
      set({ profile: { ...before, guideSeen: [...before.guideSeen, ...fresh] } });
      try {
        await store.markGuideSeen(fresh);
      } catch {
        // Kept in memory; the next visit may show it again.
      }
    },
    /**
     * Switches a subject's story off or on (#1487), then reads the contracts again: one already met
     * is paid there. Resolves false, leaving the choice as the server has it, if it was refused or
     * no answer came in 10 s.
     */
    async setSubject(subjectId: string, on: boolean): Promise<boolean> {
      const ticket = ++storyTicket;
      const show = (subjectsOff: string[]) => {
        if (ticket !== storyTicket || !state.profile) return;
        storyShown++;
        set({ profile: { ...state.profile, subjectsOff } });
        void loadContracts();
      };
      // An answer that comes after the wait still counts.
      const write = store.setSubject(subjectId, on).then(
        (off) => {
          show(off);
          return off;
        },
        (e: unknown) => {
          console.warn('stories: not saved', e);
          return null;
        },
      );
      if (Array.isArray(await inTime(write))) return true;
      // Only the answer may be lost, or another device moved on: ask what is held.
      const held = await inTime(
        store.profile().then(
          (p) => p.subjectsOff,
          (e: unknown) => {
            console.warn('stories: couldn’t read them back', e);
            return null;
          },
        ),
      );
      if (!Array.isArray(held)) return false;
      show(held);
      return held.includes(subjectId) !== on;
    },
    /** Saves the avatar's look (#29). Returns false, keeping the old look, if it couldn't. */
    async setAvatar(look: Look): Promise<boolean> {
      const before = state.profile;
      const ticket = ++lookTicket;
      // With no save running, the look shown is the saved one.
      if (looks.length < 2) looks = [{ look: before?.avatar ?? DEFAULT_LOOK }];
      const mine = { look };
      looks.push(mine);
      set({
        profile: {
          ...(before ?? { displayName: '', owned: [], title: '', guideSeen: [], subjectsOff: [] }),
          avatar: look,
        },
      });
      try {
        await store.setAvatar(look);
        looks.splice(0, looks.indexOf(mine));
        // With the keeper's samples, what was saved may not be what was picked: they may have
        // gone meanwhile (#1216). Read back what the square should wear.
        if (before?.sample)
          try {
            const { avatar, sample } = await store.profile();
            if (ticket === lookTicket && state.profile)
              set({ profile: { ...state.profile, avatar, sample } });
          } catch (e) {
            console.warn('samples: the saved look couldn’t be read back', e);
          }
        return true;
      } catch {
        looks = looks.filter((l) => l !== mine);
        const avatar = looks.at(-1)?.look ?? DEFAULT_LOOK;
        set({ profile: before && { ...(state.profile ?? before), avatar } });
        return false;
      }
    },
    dismissLevelUp() {
      set({ levelUp: null });
    },
    dismissGoal() {
      set({ goalReached: null });
    },
    /**
     * Shows the purse the database returned after paying or spending elsewhere: a Fellowship
     * quest collected, a gift given (task 3.5). Call `purse()` before the request, so a slow
     * answer doesn't overwrite a newer purse.
     */
    purse: takePurse,
  };
}

export type Player = ReturnType<typeof createPlayer>;

export function usePlayer(player: Player): PlayerState {
  return useSyncExternalStore(player.subscribe, player.getSnapshot);
}
