// The telegraph table (#1959): a friend’s name as taps and lamp blinks, and who is tapped when.
import type { Chirp } from '../sound/citySound.ts';

/** One dot, in ms. A blink takes two at least, so the lamp blinks at most 2.5 times a second. */
export const UNIT_MS = 200;
/** Only this many letters of a name are tapped (about half a minute at the very most). */
export const MAX_LETTERS = 10;
/** As useNews.ts: a friend gone for less than this hasn’t gone. */
export const GONE_MS = 8_000;
/** Between one name and the next. */
export const BETWEEN_MS = 1_500;

export interface Caller {
  id: string;
  name: string;
}

/** The lamp lit (and the key down) from `at` for `ms`. */
export interface Blink {
  at: number;
  ms: number;
}

export interface Taps {
  blinks: Blink[];
  ms: number;
  /** False when no letter of the name has a code: two short taps stand for it. */
  named: boolean;
}

export function taps(name: string, codeFor: (char: string) => string | undefined): Taps {
  const blinks: Blink[] = [];
  let at = 0;
  let letters = 0;
  for (const word of name.trim().split(/\s+/)) {
    const codes = [...word].flatMap((c) => codeFor(c) ?? []).slice(0, MAX_LETTERS - letters);
    if (!codes.length) continue;
    letters += codes.length;
    // A word gap is 7 units: 4 more than the gap already left after a letter.
    if (blinks.length) at += 4 * UNIT_MS;
    for (const code of codes) {
      for (const mark of code) {
        const ms = (mark === '-' ? 3 : 1) * UNIT_MS;
        blinks.push({ at, ms });
        at += ms + UNIT_MS;
      }
      at += 2 * UNIT_MS;
    }
  }
  const named = blinks.length > 0;
  if (!named) blinks.push({ at: 0, ms: UNIT_MS }, { at: 3 * UNIT_MS, ms: UNIT_MS });
  const last = blinks.at(-1) as Blink;
  return { blinks, ms: last.at + last.ms, named };
}

export const toneList = (blinks: readonly Blink[]): Chirp[] =>
  blinks.map((b) => ({ at: b.at / 1000, dur: b.ms / 1000, hz: 600, gain: 0.25 }));

// The marks around a name keep one written right to left from reordering the sentence.
const alone = (name: string) => `\u2068${name}\u2069`;
export const words = (name: string, named: boolean) =>
  named
    ? `The telegraph taps ${alone(name)}’s name.`
    : `The telegraph taps twice: ${alone(name)} is here.`;
export const NOBODY = 'Nobody is visiting.';

export interface Telling {
  /** The Morse table; asked for as a name is first tapped. */
  code: () => Promise<(char: string) => string | undefined>;
  /** Starts the taps’ sound and returns what stops it. */
  sound: (list: Chirp[]) => () => void;
  /** Asked as each name starts: a lesson or a song sounds, so tap without sound. */
  quiet: () => boolean;
  moving: () => boolean;
  lamp: (lit: boolean) => void;
  /** The words to write and say. */
  say: (text: string) => void;
}

/** Taps one name; `done` once it is through. Returns what cuts it off, lamp out. */
export function tap(name: string, to: Telling, done: () => void): () => void {
  let over = false;
  let silence: (() => void) | undefined;
  const timers: ReturnType<typeof setTimeout>[] = [];
  const cut = () => {
    if (over) return;
    over = true;
    timers.forEach(clearTimeout);
    silence?.();
    to.lamp(false);
  };
  const perform = (codeFor: (char: string) => string | undefined) => {
    if (over) return;
    const { blinks, ms, named } = taps(name, codeFor);
    to.say(words(name, named));
    if (!to.quiet()) silence = to.sound(toneList(blinks));
    // Where nothing moves the lamp is simply lit while it taps.
    for (const b of to.moving() ? blinks : [{ at: 0, ms }]) {
      timers.push(setTimeout(() => to.lamp(true), b.at));
      timers.push(setTimeout(() => to.lamp(false), b.at + b.ms));
    }
    timers.push(
      setTimeout(() => {
        cut();
        done();
      }, ms),
    );
  };
  to.code().then(perform, (e: unknown) => {
    // The words and two taps still say that somebody came.
    console.warn('Couldn’t load the Morse table', e);
    perform(() => undefined);
  });
  return cut;
}

/**
 * Who is tapped and when: each friend once a visit, in the order they came, one at a time. One
 * gone for `GONE_MS` has left, and coming back is a new visit; one who leaves before their turn is
 * passed over.
 */
export function telegraphQueue(
  perform: (name: string, done: () => void) => () => void,
  nobody: () => void,
) {
  let here: readonly Caller[] = [];
  /** Every friend of a visit going on: tapped or waiting. */
  const known = new Map<string, ReturnType<typeof setTimeout> | undefined>();
  let waiting: string[] = [];
  let cut: (() => void) | undefined;
  let pause: ReturnType<typeof setTimeout> | undefined;
  let held = false;

  const next = () => {
    if (held || cut || pause) return;
    while (waiting.length) {
      const id = waiting.shift() as string;
      const friend = here.find((f) => f.id === id);
      if (!friend) {
        clearTimeout(known.get(id));
        known.delete(id);
        continue;
      }
      cut = perform(friend.name, () => {
        cut = undefined;
        if (!waiting.length) return;
        pause = setTimeout(() => {
          pause = undefined;
          next();
        }, BETWEEN_MS);
      });
      return;
    }
  };
  const quit = () => {
    cut?.();
    cut = undefined;
    clearTimeout(pause);
    pause = undefined;
  };

  return {
    /** The friends in the house now. */
    visitors(now: readonly Caller[]) {
      here = now;
      for (const { id } of now) {
        clearTimeout(known.get(id));
        if (!known.has(id)) waiting.push(id);
        known.set(id, undefined);
      }
      for (const [id, going] of known) {
        if (going || now.some((f) => f.id === id)) continue;
        known.set(
          id,
          setTimeout(() => {
            known.delete(id);
            waiting = waiting.filter((w) => w !== id);
          }, GONE_MS),
        );
      }
      next();
    },
    /** A press on the table: whoever is in now, or that nobody is. */
    use() {
      if (held || cut || pause) return;
      if (!here.length) return nobody();
      waiting = here.map((f) => f.id);
      next();
    },
    /** While held (hidden tab, roof, Decorate) nothing taps; a name cut short isn’t redone. */
    hold(on: boolean) {
      held = on;
      if (on) quit();
      else next();
    },
    /** Cuts the taps off and drops who was waiting. */
    stop() {
      quit();
      waiting = [];
    },
    /** As the house is left. */
    end() {
      this.stop();
      known.forEach(clearTimeout);
      known.clear();
    },
  };
}
