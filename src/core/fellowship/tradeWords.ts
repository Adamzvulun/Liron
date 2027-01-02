// What trading says (#1948), and one press at a time with a late answer still counted.
import { isFurniture, wareName } from '../player/market.ts';
import { isNamed, TradeError, type Offer, type Whose } from './trades.ts';

export const UNREACHED = 'Couldn’t reach Waymark just now. Try again in a moment.';
export const NO_MORE_TODAY = 'That’s three offers today. Try again tomorrow.';

/** Why a trade can't be, by the database's hint and whose thing it is about. */
export function tradeWords(hint: string, whose: Whose, name: string): string {
  const yours = whose === 'yours';
  switch (hint) {
    case 'gone':
      return `${yours ? 'You don’t' : `${name} doesn’t`} have that any more.`;
    case 'worn':
      return yours ? 'You’re wearing it.' : `${name} is wearing it.`;
    case 'placed':
      return `It’s in ${yours ? 'your' : `${name}’s`} house.`;
    case 'owned':
      return 'One of you already has that.';
    case 'earned':
      return 'That one was earned, so it can’t be traded.';
    case 'shield':
      return 'A streak shield can’t be traded.';
    case 'not-friends':
      return `${name} isn’t in your Fellowship any more.`;
    case 'daily-limit':
      return NO_MORE_TODAY;
    case 'closed':
      return 'That offer is closed.';
    default:
      return UNREACHED;
  }
}

export const tradeProblem = (e: unknown, name: string) =>
  e instanceof TradeError ? tradeWords(e.hint, e.whose, name) : UNREACHED;

export const UNSEEN = 'Something new';
export const RELOAD = 'Reload Waymark to see this trade.';
export const thingWords = (id: string) => (isNamed(id) ? wareName({ id }) : UNSEEN);

export const gotWords = (id: string) =>
  isNamed(id) ? `You got the ${wareName({ id })}.` : 'You got something new.';

/** After your yes: what came, and where to find it. */
export const yesWords = (o: Offer) =>
  `${gotWords(o.give)} ${isFurniture(o.give) ? 'At your house, press Decorate.' : 'It’s in your wardrobe.'}`;

/** An offer of yours that the friend answered. */
export const answeredWords = (o: Offer) =>
  o.state === 'yes' ? `${o.name} said yes. ${gotWords(o.want)}` : `${o.name} said no.`;

export const untilWords = (until: string) =>
  `Open until ${new Date(until).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}`;

/**
 * One press at a time. After `wait` with no answer the buttons work again; a late answer still
 * counts, and a late failure says nothing once a newer press was made or the thing has landed.
 */
export function onePress(wait: number, busy: (what: string | null) => void) {
  let running: { what: string; mine: number } | null = null;
  let tries = 0;
  const landed = new Set<string>();
  const free = (is: (r: { what: string; mine: number }) => boolean) => {
    if (!running || !is(running)) return;
    running = null;
    busy(null);
  };
  return <T>(
    what: string,
    call: () => Promise<T>,
    on: { late: () => void; done: (value: T) => void; failed: (error: unknown) => void },
  ) => {
    if (running) return false;
    const mine = ++tries;
    running = { what, mine };
    landed.delete(what);
    busy(what);
    const late = setTimeout(() => {
      free((r) => r.mine === mine);
      on.late();
    }, wait);
    call().then(
      (value) => {
        clearTimeout(late);
        landed.add(what);
        free((r) => r.what === what);
        on.done(value);
      },
      (error: unknown) => {
        clearTimeout(late);
        free((r) => r.mine === mine);
        console.warn('trade: refused or not answered', error);
        if (mine === tries && !landed.has(what)) on.failed(error);
      },
    );
    return true;
  };
}
