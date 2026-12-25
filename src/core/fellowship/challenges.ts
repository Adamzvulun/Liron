// Challenges between friends (task 3.4, #329; docs/game/challenges.md). A score is never sent
// as a number: a round's score is recorded against the session that saved it, and a challenge
// names that session. The database checks both (migration 20270101000000_challenges.sql).

import type { Db } from '../auth/db.ts';
import { pageOwner } from '../auth/pageAccount.ts';

/** The rounds friends can challenge each other on. */
export type RoundKind = 'rush' | 'words';

export const ROUND_NAMES: Record<RoundKind, string> = {
  rush: 'a callsign rush',
  words: 'a Codebook round',
};

/** Where to play each round (the Signal Tower's drills). */
export const ROUND_PATHS: Record<RoundKind, string> = {
  rush: '/signal-tower?open=rush',
  words: '/signal-tower?open=words',
};

export interface ChallengeSide {
  id: string;
  name: string;
  score: number | null;
  best: number | null;
}

export interface Challenge {
  id: string;
  kind: RoundKind;
  /** You sent it. */
  mine: boolean;
  from: ChallengeSide;
  to: ChallengeSide;
  state: 'open' | 'answered' | 'declined' | 'expired';
  /** The day it was sent. */
  sent: string;
}

export type ChallengeProblem = 'not-friends' | 'open' | 'daily-limit' | 'sample' | 'failed';

export class ChallengeError extends Error {
  constructor(readonly problem: ChallengeProblem) {
    super(`Challenge: ${problem}`);
    this.name = 'ChallengeError';
  }
}

/** What recording a round did: and if it answered a challenge taken on in the Arena, whose. */
export interface Recorded {
  answered: { name: string; theirs: number } | null;
  /** This round was for a challenge and its answer isn't through (#1377). */
  unsent?: {
    name: string;
    /** 'old': the database takes a round's score for 15 minutes only. */
    why: 'missed' | 'closed' | 'old';
    /** Sends the same round and score again; of use only while 'missed'. */
    again(): Promise<Recorded>;
  };
  /** False while the score isn't known to be stored, so it can't go to a friend yet. */
  scored?: false;
}

/** A round that was saved and scored, as the subject hands it to the offer. */
export interface ScoredRound {
  sessionId: string;
  kind: RoundKind;
  score: number;
  recorded: Recorded;
}

/** What a subject's drills use: record a round, then offer it to a friend. */
export interface RoundsApi {
  /**
   * Records a finished round's score against its saved session, and answers the challenge the
   * player took on in the Arena if it's the same kind. Never rejects; resolves null if it
   * couldn't record a round that was for no challenge.
   */
  record(sessionId: string, kind: RoundKind, score: number): Promise<Recorded | null>;
  /** Friends who could be challenged (none for a player alone). */
  friends(): Promise<{ id: string; name: string }[]>;
  send(friendId: string, sessionId: string): Promise<void>;
}

/** A challenge the player chose to take on; the next round of its kind answers it. */
export interface TakenOn {
  id: string;
  kind: RoundKind;
  name: string;
  theirs: number;
}

const TAKEN_ON = 'waymark:taken-on';
/** How long after its save the database takes a round's score (record_round_score). */
const SCORE_WINDOW_MS = 15 * 60_000;

/**
 * Remembers the challenge taken on, for this tab only (it survives the walk to the tower) and for
 * this account only: the tab outlives a sign-out.
 */
export function takeOn(c: TakenOn | null): void {
  try {
    if (c) sessionStorage.setItem(TAKEN_ON, JSON.stringify({ ...c, account: pageOwner() }));
    else sessionStorage.removeItem(TAKEN_ON);
  } catch {
    // Without storage the answer is simply not sent; the challenge stays open.
  }
}

export function takenOn(): TakenOn | null {
  try {
    const raw: unknown = JSON.parse(sessionStorage.getItem(TAKEN_ON) ?? 'null');
    if (!raw || typeof raw !== 'object') return null;
    const r = raw as Record<string, unknown>;
    if (r.account !== pageOwner()) return null;
    const kind = KINDS.find((k) => k === r.kind);
    if (typeof r.id !== 'string' || !kind || typeof r.name !== 'string') return null;
    return { id: r.id, kind, name: r.name, theirs: num(r.theirs) ?? 0 };
  } catch {
    return null;
  }
}

export interface ChallengeSource extends RoundsApi {
  list(): Promise<Challenge[]>;
  decline(challengeId: string): Promise<void>;
}

const KINDS: readonly RoundKind[] = ['rush', 'words'];
const STATES: readonly Challenge['state'][] = ['open', 'answered', 'declined', 'expired'];
const UUID = /^[0-9a-f-]{36}$/i;
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);

function readSide(raw: unknown): ChallengeSide | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !UUID.test(r.id)) return null;
  const name = typeof r.name === 'string' ? r.name.slice(0, 40).trim() : '';
  return { id: r.id, name: name || 'A traveler', score: num(r.score), best: num(r.best) };
}

export function readChallenge(raw: unknown): Challenge | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const kind = KINDS.find((k) => k === r.kind);
  const state = STATES.find((s) => s === r.state);
  const from = readSide(r.from);
  const to = readSide(r.to);
  if (typeof r.id !== 'string' || !kind || !state || !from || !to) return null;
  const sent = typeof r.sent === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.sent) ? r.sent : '';
  return { id: r.id, kind, mine: r.mine === true, from, to, state, sent };
}

/** What a finished challenge says about the player, kindly: never who lost. */
export function bestLine(c: Challenge): string | null {
  const me = c.mine ? c.from : c.to;
  if (me.score === null || me.best === null) return null;
  return me.score >= me.best ? 'That was your best yet.' : null;
}

export function supabaseChallenges(
  client: Db,
  friends: () => Promise<{ id: string; name: string }[]>,
): ChallengeSource {
  const call = async (fn: string, args?: Record<string, unknown>) => {
    const { data, error } = await client.rpc(fn, args);
    if (error) {
      const hint = (error as { hint?: string }).hint;
      throw new ChallengeError(
        hint === 'not-friends' || hint === 'open' || hint === 'daily-limit' ? hint : 'failed',
      );
    }
    return data as unknown;
  };
  const list = async () => {
    const raw = await call('my_challenges');
    return Array.isArray(raw)
      ? raw.map(readChallenge).filter((c): c is Challenge => c !== null)
      : [];
  };
  return {
    record: async (sessionId, kind, score) => {
      const since = Date.now();
      // 'lost': no answer from the database, which puts a code on everything it refuses.
      const sendScore = async () => {
        try {
          const { error } = await client.rpc('record_round_score', {
            p_session: sessionId,
            p_kind: kind,
            p_score: score,
          });
          if (!error) return 'stored';
          console.warn('challenges: the score wasn’t taken', error);
          // Sent before, and only its reply was lost.
          if (/already has a score/.test(error.message)) return 'stored';
          return error.code ? 'refused' : 'lost';
        } catch (e) {
          console.warn('challenges: the score wasn’t sent', e);
          return 'lost';
        }
      };
      const first = await sendScore();
      const taken = takenOn();
      if (!taken || taken.kind !== kind) return first === 'stored' ? { answered: null } : null;

      let scored = false;
      const sendAnswer = async () => {
        try {
          const { error } = await client.rpc('answer_challenge', {
            p_challenge: taken.id,
            p_session: sessionId,
          });
          if (!error) return 'answered';
          console.warn('challenges: the answer wasn’t taken', error);
          const { hint } = error as { hint?: string };
          return hint === 'closed' || hint === 'no-round' ? hint : 'lost';
        } catch (e) {
          console.warn('challenges: the answer wasn’t sent', e);
          return 'lost';
        }
      };
      /** A closed challenge may be one that this round answered, with the reply lost. */
      const whyClosed = async () => {
        try {
          const c = (await list()).find((x) => x.id === taken.id);
          return c?.state === 'answered' && c.to.score === score ? 'answered' : 'closed';
        } catch (e) {
          console.warn('challenges: the list couldn’t be read', e);
          return 'lost';
        }
      };
      const answer = async (sent: string, retry: boolean): Promise<Recorded> => {
        scored ||= sent === 'stored';
        let reply = 'lost';
        // A second try goes on after a refused score: the answer decides.
        if (sent !== 'lost' && (retry || scored)) {
          reply = await sendAnswer();
          if (reply === 'closed' && retry) reply = await whyClosed();
        }
        // Answered or closed, it's done with; one taken on since then stays.
        if ((reply === 'answered' || reply === 'closed') && takenOn()?.id === taken.id)
          takeOn(null);
        if (reply === 'answered') return { answered: { name: taken.name, theirs: taken.theirs } };
        const old = reply === 'no-round' && Date.now() - since >= SCORE_WINDOW_MS;
        return {
          answered: null,
          unsent: {
            name: taken.name,
            why: reply === 'closed' ? 'closed' : old ? 'old' : 'missed',
            again: async () => answer(await sendScore(), true),
          },
          ...(!scored && { scored: false }),
        };
      };
      return answer(first, false);
    },
    friends,
    send: async (friendId, sessionId) =>
      void (await call('send_challenge', { p_friend: friendId, p_session: sessionId })),
    decline: async (challengeId) =>
      void (await call('decline_challenge', { p_challenge: challengeId })),
    list,
  };
}

/** For a player with no database (tests, a fresh checkout): nothing to record or send. */
export const NO_ROUNDS: RoundsApi = {
  record: async () => null,
  friends: async () => [],
  send: () => Promise.reject(new ChallengeError('failed')),
};
