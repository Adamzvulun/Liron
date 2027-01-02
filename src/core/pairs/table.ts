// The state around the rules of Pairs (#1913): one sound at a time, the moment before two cards
// turn back, and the gold for a finished game. It saves nothing else.
import { lessonTimeout } from '../pause.ts';
import { ANSWER_WAIT_MS } from '../player/player.ts';
import { deal, finished, turn, turnBack, type Card, type Game, type Pair } from './rules.ts';

/** How long two cards that don’t belong stay up once no sound plays. */
export const TURN_BACK_MS = 900;
/** A sound that hasn’t ended by now isn’t going to: its card shows the writing. */
export const STALL_MS = 10_000;

export interface Gold {
  /** What the game paid, 10 or 0; null while that isn’t known. */
  paid: number | null;
  /** An ask went unanswered: the screen offers to ask again. */
  lost: boolean;
  asking: boolean;
}

export interface TableState {
  game: Game;
  /** The place of the card sounding now. */
  playing: number | null;
  /** Pairs whose sound couldn’t play. */
  mute: ReadonlySet<string>;
  /** Null until the game is finished. */
  gold: Gold | null;
}

export function createTable(
  pick: () => readonly Pair[],
  finish: (key: string) => Promise<{ paid: number }>,
  random: () => number = Math.random,
) {
  const fresh = (): TableState => ({
    game: deal(pick(), random),
    playing: null,
    mute: new Set(),
    gold: null,
  });
  let state = fresh();
  const listeners = new Set<() => void>();
  const set = (patch: Partial<TableState>) => {
    state = { ...state, ...patch };
    listeners.forEach((told) => told());
  };

  /** This game’s key, made when it ends. An answer for any other key is dropped. */
  let key: string | null = null;
  let sound: { control: AbortController; stall: () => void } | null = null;
  let stopTurnBack = () => {};
  let late: ReturnType<typeof setTimeout> | undefined;

  /** (Re)starts the moment before two cards turn back; it runs only while nothing sounds. */
  const settle = () => {
    stopTurnBack();
    if (state.game.open.length === 2 && state.playing === null)
      stopTurnBack = lessonTimeout(() => set({ game: turnBack(state.game) }), TURN_BACK_MS);
  };

  const hush = () => {
    sound?.stall();
    sound?.control.abort();
    sound = null;
  };

  const play = (i: number) => {
    hush();
    const { pair } = state.game.cards[i] as Card;
    const control = new AbortController();
    const mine = { control, stall: () => {} };
    sound = mine;
    const ended = (failure?: unknown) => {
      if (sound !== mine) return;
      mine.stall();
      sound = null;
      if (failure !== undefined) {
        console.warn('pairs: a sound couldn’t play', failure);
        control.abort();
        set({ playing: null, mute: new Set([...state.mute, pair.id]) });
      } else set({ playing: null });
      settle();
    };
    mine.stall = lessonTimeout(() => ended(new Error('it never ended')), STALL_MS);
    const mute = new Set(state.mute);
    mute.delete(pair.id);
    set({ playing: i, mute });
    settle();
    // Called at once, inside the press: a browser may allow sound only there.
    new Promise<void>((resolve) => resolve(pair.play(control.signal))).then(
      () => ended(),
      (e: unknown) => ended(e ?? new Error('no reason given')),
    );
  };

  const ask = () => {
    const mine = key;
    if (!mine || state.gold?.asking || typeof state.gold?.paid === 'number') return;
    set({ gold: { paid: null, lost: state.gold?.lost ?? false, asking: true } });
    const unanswered = () => {
      if (key === mine && state.gold?.paid === null)
        set({ gold: { paid: null, lost: true, asking: false } });
    };
    // A late answer still counts.
    late = setTimeout(unanswered, ANSWER_WAIT_MS);
    finish(mine).then(
      ({ paid }) => {
        if (key !== mine) return;
        clearTimeout(late);
        set({ gold: { paid, lost: false, asking: false } });
      },
      (e: unknown) => {
        console.warn('pairs: no answer about the gold', e);
        if (key !== mine) return;
        clearTimeout(late);
        unanswered();
      },
    );
  };

  return {
    get: () => state,
    subscribe(told: () => void) {
      listeners.add(told);
      return () => void listeners.delete(told);
    },
    /** A card is pressed. */
    press(i: number) {
      const { game } = state;
      const next = turn(game, i);
      if (next === game) {
        // An open sound card plays again; any other such press does nothing.
        if (game.open.includes(i) && game.cards[i]?.sound) play(i);
        return;
      }
      set({ game: next });
      if (next.cards[i]?.sound) play(i);
      else settle();
      if (finished(next)) {
        key = crypto.randomUUID();
        ask();
      }
    },
    askAgain: ask,
    /** Play again, once this game is finished. */
    again() {
      if (!finished(state.game)) return;
      this.leave();
      key = null;
      set(fresh());
    },
    /** Stops the sound and every timer. */
    leave() {
      hush();
      stopTurnBack();
      clearTimeout(late);
      if (state.playing !== null) set({ playing: null });
    },
  };
}
