// Abu Sami’s call (#1964): the two numbers, by whichever subject can.
import type { NumberCard, NumberTeller, SubjectNumbers } from '../numbers.ts';
import { lessonTimeout } from '../pause.ts';

/** A number with no end after this long counts as one that couldn’t play. */
export const STALL_MS = 10_000;
/** Between the two numbers, so that they aren’t heard as one. */
export const GAP_MS = 600;

/** Each subject’s numbers, made once; a failed load is asked again next time. */
export function createTellers(tellers: readonly NumberTeller[]) {
  const made = new Map<string, Promise<SubjectNumbers>>();
  return {
    load(id: string): Promise<SubjectNumbers> {
      let one = made.get(id);
      if (!one) {
        const teller = tellers.find((t) => t.id === id);
        one = teller ? teller.load() : Promise.reject(new Error(`No numbers in ${id}`));
        one.catch(() => made.delete(id));
        made.set(id, one);
      }
      return one;
    },
    close() {
      for (const one of made.values())
        void one.then(
          (n) => n.close?.(),
          () => undefined,
        );
    },
  };
}

const within = (play: Promise<void>, stop: AbortController) =>
  new Promise<void>((done, failed) => {
    const cancel = lessonTimeout(() => {
      failed(new Error('The call stalled'));
      stop.abort();
    }, STALL_MS);
    play.then(done, failed).finally(cancel);
  });

/**
 * Says the dice in the first of `order` that has them: `cards` is told as soon as there is
 * something to write. Resolves false when it couldn’t be heard.
 */
export async function callDice(
  tellers: ReturnType<typeof createTellers>,
  order: readonly string[],
  dice: readonly number[],
  stop: AbortController,
  cards: (id: string, cards: readonly NumberCard[]) => void,
): Promise<boolean> {
  for (const id of order) {
    let said: readonly NumberCard[];
    try {
      said = await (await tellers.load(id)).cards(dice);
    } catch (e) {
      console.warn(`dice: no numbers from ${id}`, e);
      continue;
    }
    if (stop.signal.aborted) return true;
    cards(id, said);
    try {
      for (const [i, card] of said.entries()) {
        if (i) await new Promise((next) => setTimeout(next, GAP_MS));
        if (stop.signal.aborted) return true;
        // Each has its own stop, so a stall ends only its own sound.
        const one = new AbortController();
        const pass = () => one.abort();
        stop.signal.addEventListener('abort', pass, { once: true });
        await within(card.play(one.signal), one);
        stop.signal.removeEventListener('abort', pass);
      }
      return true;
    } catch (e) {
      console.warn('dice: the call couldn’t play', e);
      return stop.signal.aborted;
    }
  }
  return false;
}
