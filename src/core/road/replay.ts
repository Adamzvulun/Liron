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
//
// THE KEEPER'S OPEN (#1554) plays any step the same way on openedApi, which keeps nothing at all.
// A subject's open.tsx says what a step draws. Its ends are a replay's (usePlayingAgain); what
// comes before shows as a first meeting, so a start screen asks useDoneBefore instead.
import { createContext, useContext, type ReactNode } from 'react';
import { NO_ROUNDS } from '../fellowship/challenges.ts';
import { NO_WIRE } from '../fellowship/liveLinks.ts';
import { PartnerError } from '../partner.ts';
import { rateResult, toSkillRating } from '../rating/ratings.ts';
import type { PlaceId } from '../places/pictures.ts';
import type { SubjectApi } from '../subject.ts';

export interface Replay {
  state: object;
  render: (api: SubjectApi) => ReactNode;
  place?: PlaceId;
  /** What a message sent from it names (#1555): the keeper's Open sets it, the journey its own. */
  where?: string;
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
    // A game is no lesson’s progress.
    finishPairs: (key) => api.finishPairs(key),
    saveState: async () => {},
    awardXP: async () => {},
    recordReview: refused,
    recordResult: refused,
    loadState: async () => structuredClone(state) as S,
    peek: async () => structuredClone(state) as S,
    holdRound: () => api.holdRound(),
    holdUnsaved: () => api.holdUnsaved(),
    watchSaves: (tell) => api.watchSaves(tell),
    saveNow: () => api.saveNow(),
    behind: () => api.behind(),
    catchUp: () => api.catchUp(),
    heard: () => api.heard(),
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
    // The player’s own setting, not the lesson’s progress.
    recordingsChoice: () => api.recordingsChoice(),
    setRecordingsChoice: (on) => api.setRecordingsChoice(on),
    partner: silent,
    voice: silent,
    voiceOn: async () => false,
    rounds: NO_ROUNDS,
    wire: NO_WIRE,
  };
}

/**
 * The api of a step the keeper opened (#1554): nothing is saved, minutes included, and what a
 * lesson saves is answered as saved. The partner and voice are the real ones. Every member is
 * written out here too, for the same reason as above.
 */
export function openedApi<S extends object>(api: SubjectApi<S>, state: object): SubjectApi<S> {
  const nothing = async () => {};
  const rated = () => {
    const at = new Date();
    const { learner, item } = rateResult(null, null, 1, at);
    return { learner: toSkillRating(learner, at), item: toSkillRating(item, at) };
  };
  return {
    subjectId: api.subjectId,
    saveSession: nothing,
    recordPractice: nothing,
    finishPairs: async () => ({ paid: 0 }),
    saveState: nothing,
    awardXP: nothing,
    recordReview: async () => ({ due: new Date(), phase: 'learning', reps: 1, lapses: 0 }),
    recordResult: async () => rated(),
    loadState: async () => structuredClone(state) as S,
    peek: async () => structuredClone(state) as S,
    holdRound: () => api.holdRound(),
    // Nothing of it will ever be sent, so there is nothing to warn about on leaving.
    holdUnsaved: () => () => {},
    watchSaves: () => () => {},
    saveNow: nothing,
    behind: () => false,
    catchUp: () => {},
    heard: () => {},
    progressSummary: () => api.progressSummary(),
    dueItems: (options) => api.dueItems(options),
    reviewStatus: (ids) => api.reviewStatus(ids),
    skillRatings: () => api.skillRatings(),
    itemRatings: (skill, ids) => api.itemRatings(skill, ids),
    privateContent: (source) => api.privateContent(source),
    mediaUrl: (path) => api.mediaUrl(path),
    mediaUrls: (paths) => api.mediaUrls(paths),
    transcribe: (audio, use) => api.transcribe(audio, use),
    // The player’s own setting, not the lesson’s progress.
    recordingsChoice: () => api.recordingsChoice(),
    setRecordingsChoice: (on) => api.setRecordingsChoice(on),
    partner: (ask) => api.partner(ask),
    voice: (regular, text) => api.voice(regular, text),
    voiceOn: () => api.voiceOn(),
    rounds: NO_ROUNDS,
    wire: NO_WIRE,
  };
}

export interface PlayingAgain {
  /** The keeper opened it (#1554): not a step done before. */
  opened?: boolean;
  /** Back to the journey, where the step was. */
  back(): void;
  /** The same step from its start. */
  again(): void;
  /** A step never done (#1548): nothing on screen calls it “again”. */
  first?: boolean;
}

export const PlayingAgainContext = createContext<PlayingAgain | null>(null);

/** Not null while a step is played off the road: again, or opened by the keeper. */
export const usePlayingAgain = () => useContext(PlayingAgainContext);

/** A finished step played again: not one the keeper opened, which starts as the first time. */
export function useDoneBefore() {
  const playing = useContext(PlayingAgainContext);
  return playing !== null && !playing.opened;
}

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
