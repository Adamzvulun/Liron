// The daily contracts paid by saves since the last result was left, for this result to say
// (#1414, 99). Only a round’s own save tells: one kept and sent later is no result’s.

/** Each one’s gold, undefined if the board wasn’t read. */
let paid: (number | undefined)[] = [];
let left = 0;
let showing = 0;
const listeners = new Set<() => void>();
const set = (next: typeof paid) => {
  paid = next;
  listeners.forEach((l) => l());
};

/** Taken as a save starts: it changes once a result has been left. */
export const resultsLeft = () => left;
export const tellPaid = (gold: typeof paid) => set([...paid, ...gold]);
/** A result was left, or a door opened: what was paid before is no later result’s. */
export function leaveResult() {
  left++;
  if (paid.length) set([]);
}
/** A round is being saved: with no result up, what an earlier save paid was said by none. */
export function forgetUnsaid() {
  if (!showing && paid.length) set([]);
}
/** A result screen is up until the returned function is called. */
export function onResult() {
  showing++;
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

export function paidLine(gold = paid): string {
  if (!gold.length) return '';
  const what = gold.length === 1 ? 'Daily contract' : `${gold.length} daily contracts`;
  const sum = gold.reduce<number>((a, g) => a + (g ?? NaN), 0);
  return Number.isNaN(sum) ? `${what} done, and paid in gold.` : `${what} done: +${sum} gold.`;
}
