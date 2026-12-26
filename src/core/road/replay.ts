// Playing a finished step again (#1532, docs/design/journey.md).
//
// HOW A SUBJECT ADDS IT (#1533, #1534), all in its own folder:
// 1. In its journey.tsx, `again(step)` returns a Replay for a finished step instead of null:
//    { state: the progress the step was played with, render: (api) => <TheLesson api={api} />,
//      place: the picture behind it, if not the journey's }. The row then says “Play again”.
// 2. The lesson saves as it always does: `api` here is replayApi's guard, which keeps the minutes
//    and drops the rest, so no lesson needs to know in order to be safe.
// 3. Its end screen does need to: `usePlayingAgain()` is not null. Say nothing passed, opened or
//    earned, no XP, no number still to reach. <NextStep> already draws “Back to your journey” and
//    “Play again” there; an end with no <NextStep> puts <PlayAgainButtons> in its place, and
//    buttons of the lesson's own that go on down the road are left out. A lesson's or trial's
//    end that shows a score is <ReplayEnd>.
// 4. It must not promise that a failed save is kept (“It will be kept with the next one that
//    saves”, the Koch lesson): under the guard nothing is sent later. Say REPLAY_NOT_SAVED.
// Core draws the line over the lesson, the way back, and starts it afresh for “Play again”.
import { createContext, useContext, type ReactNode } from 'react';
import { NO_ROUNDS } from '../fellowship/challenges.ts';
import { NO_WIRE } from '../fellowship/liveLinks.ts';
import { PartnerError } from '../partner.ts';
import type { PlaceId } from '../places/pictures.ts';
import type { SubjectApi } from '../subject.ts';

export interface Replay {
  state: object;
  render: (api: SubjectApi) => ReactNode;
  place?: PlaceId;
}

/** `visit`: its room opens with its own rules. null: no button. */
export type Again = 'visit' | Replay | null;

/**
 * The api of a replay: the lesson loads `state`, reads as usual, and of all it saves only the
 * practice minutes arrive. Every member is written out, with no spread: one added to SubjectApi
 * fails to compile here until someone decides what a replay does with it.
 */
export function replayApi<S extends object>(api: SubjectApi<S>, state: object): SubjectApi<S> {
  const counted = new Map<string, Promise<void>>();
  const refused = () => Promise.reject(new Error('Not while playing again'));
  // It spends the day's replies, and no step played again talks with anyone.
  const silent = () => Promise.reject(new PartnerError('failed'));
  return {
    subjectId: api.subjectId,
    // The minutes alone, never saveSession: that writes a `session` event, which contracts pay.
    // shortcut: a failed minutes save isn't held or sent again, so those minutes are lost unless the
    // lesson itself calls again (the Koch lesson doesn't); hold them if that is ever seen.
    saveSession({ minutes = 0, sessionId }) {
      if (!sessionId) return api.recordPractice(minutes);
      let sent = counted.get(sessionId);
      if (!sent) {
        sent = api.recordPractice(minutes);
        counted.set(sessionId, sent);
        sent.catch(() => counted.delete(sessionId));
      }
      return sent;
    },
    recordPractice: (minutes) => api.recordPractice(minutes),
    saveState: async () => {},
    awardXP: async () => {},
    recordReview: refused,
    recordResult: refused,
    loadState: async () => structuredClone(state) as S,
    holdRound: () => api.holdRound(),
    holdUnsaved: () => api.holdUnsaved(),
    progressSummary: () => api.progressSummary(),
    dueItems: (options) => api.dueItems(options),
    reviewStatus: (ids) => api.reviewStatus(ids),
    skillRatings: () => api.skillRatings(),
    itemRatings: (skill, ids) => api.itemRatings(skill, ids),
    privateContent: (source) => api.privateContent(source),
    mediaUrl: (path) => api.mediaUrl(path),
    mediaUrls: (paths) => api.mediaUrls(paths),
    // Asked for by the player, and it saves nothing: the phrase sets keep their check.
    transcribe: (audio, use) => api.transcribe(audio, use),
    partner: silent,
    voice: silent,
    voiceOn: async () => false,
    rounds: NO_ROUNDS,
    wire: NO_WIRE,
  };
}

export interface PlayingAgain {
  /** Back to the journey, where the step was. */
  back(): void;
  /** The same step from its start. */
  again(): void;
  /** A step never done (#1548): nothing on screen calls it “again”. */
  first?: boolean;
}

export const PlayingAgainContext = createContext<PlayingAgain | null>(null);

/** Not null while a finished step is played again. */
export const usePlayingAgain = () => useContext(PlayingAgainContext);

export const REPLAY_NOT_SAVED = 'Your practice minutes couldn’t be saved.';

const LINES = {
  letters: ['Those letters are settling in', 'The letters you missed are'],
  words: ['Those words are settling in', 'What you missed is'],
  contact: ['That contact went well', 'What you missed is'],
  sounds: ['Those sounds are settling in', 'What you missed is'],
} as const;

/** The one line under a replay's score (0 to 1). */
export function replayLine(kind: keyof typeof LINES, share: number): string {
  const [good, missed] = LINES[kind];
  return share >= 0.9 ? `Sharp. ${good}.` : `Good practice. ${missed} below.`;
}
