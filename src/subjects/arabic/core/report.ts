// Reports a finished word session (#160) in one save (ADR 0031): state, a spaced-repetition
// review for each word, the listen and read ratings, XP, practice time, and the events daily
// contracts count (`word-session`, and `word-90` for 90% or better).
import type { SubjectApi } from '../../../core/subject.ts';
import { PASS_SCORE, type ArabicProgress } from '../progress.ts';
import { sendRest, trialEvents } from '../trialEvents.ts';
import { gradeOf, skillOf, wordXp, type WordQuestion } from './coreWords.ts';

export interface WordAnswer {
  question: WordQuestion;
  right: boolean;
}

export const scoreOfWords = (answers: readonly WordAnswer[]) =>
  answers.length ? answers.filter((a) => a.right).length / answers.length : 0;

export async function reportWords(
  api: SubjectApi,
  next: ArabicProgress,
  answers: readonly WordAnswer[],
  passed: boolean,
  seconds: number,
  at = new Date(),
  /** False when more than half was skipped: no daily contract counts it. */
  counts = true,
): Promise<void> {
  const trials = counts ? trialEvents(next, []) : { now: [], after: [] };
  await api.saveSession({
    state: next,
    reviews: answers.map((a) => ({ itemId: a.question.word.itemId, grade: gradeOf(a.right) })),
    results: answers.map((a) => ({
      skill: skillOf(a.question.kind),
      itemId: a.question.word.itemId,
      score: a.right ? 1 : 0,
    })),
    xp: wordXp(answers, passed),
    minutes: seconds / 60,
    events: counts
      ? [
          { kind: 'word-session' },
          ...(scoreOfWords(answers) >= PASS_SCORE ? [{ kind: 'word-90' }] : []),
          ...trials.now.map((kind) => ({ kind })),
        ]
      : [],
    at,
  });
  await sendRest(api, trials.after);
}

/**
 * A regular's trial (#161), in one save: the words' reviews and ratings like a session, 2 XP a
 * right answer plus the trial's XP when it's passed, and `trial-<road chapter>` for its chest.
 */
export async function reportWordTrial(
  api: SubjectApi,
  next: ArabicProgress,
  answers: readonly WordAnswer[],
  trial: { road: number; xp: number; passed: boolean },
  seconds: number,
  met: ReadonlySet<string> = new Set(answers.map((a) => a.question.word.deck)),
  at = new Date(),
): Promise<void> {
  const passed = trial.passed ? trial.road : undefined;
  const trials = trialEvents(next, trial.passed ? [trial.road] : [], passed);
  await api.saveSession({
    state: next,
    // Only words you've met get a review card: a card for one the path hasn't taught yet would
    // stay due and crowd out the real reviews (review, 2026-11-15).
    reviews: answers
      .filter((a) => met.has(a.question.word.deck))
      .map((a) => ({ itemId: a.question.word.itemId, grade: gradeOf(a.right) })),
    results: answers.map((a) => ({
      skill: skillOf(a.question.kind),
      itemId: a.question.word.itemId,
      score: a.right ? 1 : 0,
    })),
    xp: wordXp(answers, false) + (trial.passed ? trial.xp : 0),
    minutes: seconds / 60,
    events: [
      { kind: 'word-session' },
      ...(scoreOfWords(answers) >= PASS_SCORE ? [{ kind: 'word-90' }] : []),
      ...trials.now.map((kind) => ({ kind })),
    ],
    at,
  });
  await sendRest(api, trials.after);
}
