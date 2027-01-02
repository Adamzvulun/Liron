// The state around the rules of Pairs (#1913): one sound at a time, the moment before two cards
// turn back, and the gold for a finished game. It saves nothing else.
import { lessonNow, lessonTimeout } from '../pause.ts';
import { ANSWER_WAIT_MS } from '../player/player.ts';
import {
  cardState,
  deal,
  finished,
  turn,
  turnBack,
  type Card,
  type Game,
  type Pair,
} from './rules.ts';

/** Two cards that don’t belong turn back at the later of these: since the second one opened… */
export const TURN_BACK_MS = 1200;
/** …and since the last sound ended. */
export const AFTER_SOUND_MS = 800;
/** Both, when one of them couldn’t play and so shows writing to be read. */
export const READ_MS = 3000;
/** The result comes at the later of these: since the last pair, and since its sound ended. */
export const DONE_MS = 900;
export const DONE_AFTER_SOUND_MS = 400;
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
  /** How the last turn came out, as the screen reader is told it; empty once the next begins. */
  said: string;
  /** Null until the game is finished. */
  gold: Gold | null;
  /** The result is due: all found, and a moment more to see and hear the last pair. */
  done: boolean;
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
    said: '',
    gold: null,
    done: false,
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
  let stopWait = () => {};
  let late: ReturnType<typeof setTimeout> | undefined;

  /** When the second card opened and when a sound last ended, on the lesson clock. */
  let opened = 0;
  let ended = -Infinity;

  /** (Re)starts the wait before two cards turn back, or before the result. None while sounding. */
  const settle = () => {
    stopWait();
    const { game, playing, mute, done } = state;
    const over = finished(game);
    if (playing !== null || (over ? done : game.open.length !== 2)) return;
    const unheard = game.open.some((i) => {
      const card = game.cards[i] as Card;
      return card.sound && mute.has(card.pair.id);
    });
    const [sinceOpened, sinceSound] = over
      ? [DONE_MS, DONE_AFTER_SOUND_MS]
      : unheard
        ? [READ_MS, READ_MS]
        : [TURN_BACK_MS, AFTER_SOUND_MS];
    const left = Math.max(opened + sinceOpened, ended + sinceSound) - lessonNow();
    stopWait = lessonTimeout(
      () => set(over ? { done: true } : { game: turnBack(state.game) }),
      Math.max(0, left),
    );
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
    const over = (failure?: unknown) => {
      if (sound !== mine) return;
      mine.stall();
      sound = null;
      ended = lessonNow();
      if (failure !== undefined) {
        console.warn('pairs: a sound couldn’t play', failure);
        control.abort();
        set({ playing: null, mute: new Set([...state.mute, pair.id]) });
      } else set({ playing: null });
      settle();
    };
    mine.stall = lessonTimeout(() => over(new Error('it never ended')), STALL_MS);
    const mute = new Set(state.mute);
    mute.delete(pair.id);
    set({ playing: i, mute });
    settle();
    // Called at once, inside the press: a browser may allow sound only there.
    new Promise<void>((resolve) => resolve(pair.play(control.signal))).then(
      () => over(),
      (e: unknown) => over(e ?? new Error('no reason given')),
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
        // A sound card that is up plays again, found or not, and it is no turn.
        if (cardState(game, i) !== 'closed' && game.cards[i]?.sound) play(i);
        return;
      }
      let said = '';
      if (next.turns > game.turns) {
        opened = lessonNow();
        said = next.open.length ? 'Not a pair.' : `Found ${next.cards[i]?.pair.signName}.`;
      }
      set({ game: next, said });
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
      ended = -Infinity;
      set(fresh());
    },
    /** Stops the sound and every timer. */
    leave() {
      hush();
      stopWait();
      clearTimeout(late);
      if (state.playing !== null) set({ playing: null });
    },
  };
}
