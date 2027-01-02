// How a number is said (#1964, #1962). Core knows no subject, so each subject hands over its own
// numbers (`SubjectInfo.numbers`), loaded when a screen first needs them.
import { createContext, type ReactNode } from 'react';

/** One number, as a subject writes and says it. */
export interface NumberCard {
  n: number;
  /** In writing, exactly what is heard. A drawing (Morse’s dots and dashes) has its `name` too. */
  written: ReactNode;
  lang: string;
  dir: 'ltr' | 'rtl';
  /** What a screen reader gets where `written` is a drawing. */
  name?: string;
  /** How it is said, in Latin letters, where the subject has that. */
  latin?: string;
  /**
   * Says it. Resolves once it has been said or `stop` aborts; rejects when it can’t play.
   * `started` is called as the sound begins.
   */
  play(stop: AbortSignal, started?: () => void): Promise<void>;
}

/** What a subject says when too few of its numbers are met: what to learn first, and where. */
export interface NumberLack {
  /** E.g. “In Arabic, 5 numbers.” */
  need: string;
  have: string;
  /** The way there, and its words. */
  href: string;
  go: string;
  /** The player has begun this subject. */
  started: boolean;
}

export interface SubjectNumbers {
  /** Asked when fewer than `count` numbers are met. */
  lacks?(count: number): Promise<NumberLack>;
  /** The numbers the player has met, ascending. */
  met(): Promise<readonly number[]>;
  /** The cards for these numbers, in this order, met or not. Rejects when one can’t be had. */
  cards(ns: readonly number[]): Promise<readonly NumberCard[]>;
  /** Call from a tap before a `play` that comes later: some browsers sound only after one. */
  wake?(): void;
  /** Frees what playing made. */
  close?(): void;
}

/** A subject that says numbers, as a screen is handed it. */
export interface NumberTeller {
  /** The subject’s id. */
  id: string;
  /** Its language, in a word (`SubjectInfo.teaches`). */
  name: string;
  load(): Promise<SubjectNumbers>;
}

export const NumberTellers = createContext<readonly NumberTeller[]>([]);
