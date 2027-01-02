// Haggle at the Market (#1962), apart from its screen: the merchant says prices, the player types
// them, and the database records the day's one haggle (#1961). Nothing is saved before the end.
import type { NumberCard, NumberLack, NumberTeller, SubjectNumbers } from '../numbers.ts';
import { inTime } from '../player/player.ts';
import {
  Unreachable,
  WARE_GONE,
  type Haggle,
  type Haggled,
  type MarketStall,
  type Ware,
} from '../progress/store.ts';
import { reportError } from '../errorReport.ts';

/** What the Market does for a haggle (`player.haggle`). */
export interface HaggleCounter {
  /** Reads the stall afresh; null if it couldn't. */
  stall(): Promise<MarketStall | null>;
  finish(key: string, item: string, caught: number): Promise<Haggled>;
}

export const UNREAD = 'The stall couldn’t be read. Check your connection.';
export const HAGGLED = 'You already haggled today, on another tab or device.';
export const NOT_OPEN = 'Haggling isn’t open right now.';
export const OWNED = 'You already have this.';
export const UNSAID = 'The merchant’s prices couldn’t be read. Check your connection.';
export const UNANSWERED =
  'No answer came, so the price isn’t settled yet. Check your connection and ask again. This haggle still counts only once.';
export const SIGNED_OUT = 'You’re signed out. Sign in, then haggle again.';
export const UNDONE = 'The Market couldn’t do that. Try again in a moment.';

export type Pressed =
  { kind: 'open'; ware: Ware; rules: Haggle } | { kind: 'refused'; text: string };

/** As Haggle is pressed: the stall afresh, and whether this ware can still be haggled over. */
export async function pressHaggle(counter: HaggleCounter, item: string): Promise<Pressed> {
  const stall = await inTime(counter.stall());
  if (!stall || stall === 'late') return { kind: 'refused', text: UNREAD };
  const why = refusal(stall, item);
  if (why) return { kind: 'refused', text: why };
  const ware = stall.wares.find((w) => w.id === item) as Ware;
  return { kind: 'open', ware, rules: stall.haggle as Haggle };
}

/** Why this ware can't be haggled over, by the stall as it is now; null if it can. */
export function refusal(stall: MarketStall, item: string): string | null {
  if (!stall.haggle) return NOT_OPEN;
  if (stall.haggle.done) return HAGGLED;
  const ware = stall.wares.find((w) => w.id === item);
  if (!ware) return WARE_GONE;
  return ware.owned && ware.kind !== 'functional' ? OWNED : null;
}

/** `count` different numbers of those met, in the order to say them; null if there aren't enough. */
export function pickPrices(
  met: readonly number[],
  count: number,
  random: () => number = Math.random,
): number[] | null {
  const left = [...new Set(met)];
  if (left.length < count) return null;
  return Array.from(
    { length: count },
    () => left.splice(Math.floor(random() * left.length), 1)[0] as number,
  );
}

/** A language he can say these prices in. */
export interface Speaker {
  teller: NumberTeller;
  numbers: SubjectNumbers;
  met: readonly number[];
}

/** The field takes three figures. */
const MOST = 999;

export type Speakers =
  /** `able` has at least one. */
  | { kind: 'ready'; able: Speaker[] }
  /** Too few numbers met in any: what each subject says to learn. */
  | { kind: 'short'; learn: NumberLack[] }
  | { kind: 'failed' };

/** Who can say `count` different prices. */
export async function findSpeakers(
  tellers: readonly NumberTeller[],
  count: number,
): Promise<Speakers> {
  let failed = false;
  const loaded = await Promise.all(
    tellers.map(async (teller) => {
      try {
        const got = await inTime(
          teller.load().then(async (numbers) => {
            const met = (await numbers.met()).filter((n) => n <= MOST);
            const lack = met.length < count ? await numbers.lacks?.(count) : undefined;
            return { teller, numbers, met, lack };
          }),
        );
        if (got !== 'late') return got;
        console.warn('haggle: numbers took too long', teller.id);
      } catch (e) {
        console.warn('haggle: numbers not read', teller.id, e);
      }
      failed = true;
      return null;
    }),
  );
  const able = loaded.flatMap((s) => (s && s.met.length >= count ? [s] : []));
  if (able.length) return { kind: 'ready', able };
  // A language that couldn't be read may be the one that has enough.
  if (failed) return { kind: 'failed' };
  const lacks = loaded.flatMap((s) => s?.lack ?? []);
  // Only what the player learns, if they have begun any.
  const begun = lacks.filter((l) => l.started);
  return { kind: 'short', learn: begun.length ? begun : lacks };
}

export interface Round {
  item: string;
  /** Made once: every ask to record this haggle sends it. */
  key: string;
  /** The ware's full price. */
  full: number;
  need: number;
  prices: readonly NumberCard[];
  /** The price being asked; `prices.length` when all are answered. */
  at: number;
  /** Whether the price at `at` was caught; null until it is answered. */
  right: boolean | null;
  caught: number;
}

/** A new round with this speaker's prices. Rejects when one can't be had. */
export async function dealRound(
  { numbers, met }: Speaker,
  ware: Ware,
  rules: { prices: number; need: number },
): Promise<Round> {
  const picked = pickPrices(met, rules.prices);
  if (!picked) throw new Error(`Only ${met.length} numbers met`);
  const prices = await inTime(numbers.cards(picked));
  if (prices === 'late') throw new Error('The prices took too long');
  const { id: item, price: full } = ware;
  return {
    item,
    key: crypto.randomUUID(),
    full,
    need: rules.need,
    prices,
    at: 0,
    right: null,
    caught: 0,
  };
}

/** One typed answer to the price asked. Anything but digits, or a second press, changes nothing. */
export function answer(round: Round, typed: string): Round {
  const price = round.prices[round.at];
  const digits = typed.trim();
  if (!price || round.right !== null || !/^\d+$/.test(digits)) return round;
  const right = Number(digits) === price.n;
  return { ...round, right, caught: round.caught + (right ? 1 : 0) };
}

/** On to the next price, once this one is answered. */
export const nextPrice = (round: Round): Round =>
  round.right === null ? round : { ...round, at: round.at + 1, right: null };

export const isOver = (round: Round) => round.at >= round.prices.length;

/** Whether leaving now loses answers, so the screen asks first (`useRound`). */
export const underWay = (round: Round) => !isOver(round) && (round.at > 0 || round.right !== null);

export type Ending =
  /** `now` is the stall's lower price; null if lost, used, or the stall couldn't be read. */
  | { kind: 'done'; won: boolean; now: number | null }
  /** No answer: `finishRound` again with the same round asks it again. */
  | { kind: 'again'; text: string }
  /** Nothing recorded; the stall has been read again. */
  | { kind: 'refused'; text: string };

const REFUSED: [RegExp, string][] = [
  [/haggled today/, HAGGLED],
  [/not for sale today/, WARE_GONE],
  [/already owned/, OWNED],
  [/not signed in/, SIGNED_OUT],
];

/** Records the finished round. The new price is the stall's alone: a key asked again may answer
 *  with a price already used. */
export async function finishRound(counter: HaggleCounter, round: Round): Promise<Ending> {
  let won: boolean;
  try {
    const got = await inTime(counter.finish(round.key, round.item, round.caught));
    if (got === 'late') return { kind: 'again', text: UNANSWERED };
    won = got.won;
  } catch (e) {
    console.warn('haggle: not recorded', e);
    if (e instanceof Unreachable) return { kind: 'again', text: UNANSWERED };
    const why = REFUSED.find(([is]) => is.test((e as Error).message))?.[1];
    if (!why) {
      reportError(e);
      return { kind: 'again', text: UNDONE };
    }
    await inTime(counter.stall());
    return { kind: 'refused', text: why };
  }
  const stall = await inTime(counter.stall());
  const ware = stall && stall !== 'late' ? stall.wares.find((w) => w.id === round.item) : undefined;
  return { kind: 'done', won, now: ware?.now ?? null };
}

/** One sound at a time. `stop` on leaving, and before anything else is heard. */
export function createVoice() {
  let playing: AbortController | undefined;
  const stop = () => playing?.abort();
  return {
    stop,
    /**
     * Says a price, telling `heard` as it begins and ends; false when it couldn't be played, so
     * the screen writes it instead.
     */
    async say(price: NumberCard, heard?: (on: 'sounds' | 'over') => void): Promise<boolean> {
      stop();
      const mine = (playing = new AbortController());
      const tell = (on: 'sounds' | 'over') => {
        if (!mine.signal.aborted) heard?.(on);
      };
      try {
        await price.play(mine.signal, () => tell('sounds'));
      } catch (e) {
        if (mine.signal.aborted) return true;
        console.warn('haggle: a price couldn’t be played', e);
        tell('over');
        // A browser that wants a tap first: “Hear again” is one. Writing it would give it away.
        return (e as Error).name === 'NotAllowedError';
      }
      tell('over');
      return true;
    },
  };
}

const KEPT = 'waymark.haggle';

/** “Show it in writing”, and which language he speaks when both can. */
export interface Choices {
  writing: boolean;
  teller: string | null;
}

export function readChoices(): Choices {
  try {
    const raw = JSON.parse(localStorage.getItem(KEPT) ?? 'null') as Partial<Choices> | null;
    return {
      writing: raw?.writing === true,
      teller: typeof raw?.teller === 'string' ? raw.teller : null,
    };
  } catch (e) {
    console.warn('haggle: choices not read', e);
    return { writing: false, teller: null };
  }
}

export function keepChoices(change: Partial<Choices>): void {
  try {
    localStorage.setItem(KEPT, JSON.stringify({ ...readChoices(), ...change }));
  } catch (e) {
    console.warn('haggle: choices not kept', e);
  }
}

/** The one remembered, if it can speak today; else the first that can. */
export const chosen = (able: readonly Speaker[]): Speaker | undefined =>
  able.find((s) => s.teller.id === readChoices().teller) ?? able[0];
