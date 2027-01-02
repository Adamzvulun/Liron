// The daily contracts paid by saves since the last result was left, for this result to say
// (#1414, 99). Only a round’s own save tells: one kept and sent later is no result’s.

/** Each one’s gold, undefined if the board wasn’t read. */
let paid: (number | undefined)[] = [];
/** Gold a won bet paid (#1912), said on the same line; kept until a result has shown it. */
let bet = 0;
let betShown = false;
let left = 0;
let showing = 0;
const listeners = new Set<() => void>();
const set = (next: typeof paid, won = bet) => {
  paid = next;
  bet = won;
  listeners.forEach((l) => l());
};

/** Taken as a save starts: it changes once a result has been left. */
export const resultsLeft = () => left;
export const tellPaid = (gold: typeof paid) => set([...paid, ...gold]);
export const tellBet = (gold: number) => {
  betShown = showing > 0;
  set(paid, gold);
};
const forget = () => {
  if (paid.length || (bet && betShown)) set([], betShown ? 0 : bet);
};
/** A result was left, or a door opened: what was paid before is no later result’s. */
export function leaveResult() {
  left++;
  forget();
}
/** A round is being saved: with no result up, what an earlier save paid was said by none. */
export function forgetUnsaid() {
  if (!showing) forget();
}
/** A result screen is up until the returned function is called. */
export function onResult() {
  showing++;
  if (bet) betShown = true;
  return () => {
    showing--;
    // Later, so a mount again at once (StrictMode, another stage of one result) forgets nothing.
    queueMicrotask(() => {
      if (!showing) leaveResult();
    });
  };
}
export const watchPaid = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function paidLine(gold = paid, won = bet): string {
  return [contractLine(gold), won ? `You won your bet: +${won} gold.` : '']
    .filter(Boolean)
    .join(' ');
}

function contractLine(gold: typeof paid): string {
  if (!gold.length) return '';
  const what = gold.length === 1 ? 'Daily contract' : `${gold.length} daily contracts`;
  const sum = gold.reduce<number>((a, g) => a + (g ?? NaN), 0);
  return Number.isNaN(sum) ? `${what} done, and paid in gold.` : `${what} done: +${sum} gold.`;
}
