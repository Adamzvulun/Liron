// Reports a round at the echo well (#193) in one save (ADR 0031): the state (pairs heard and the
// streak), a listen rating per answer on its pair (`pair:hah-heh`), XP, practice time and the
// events for contracts and achievements (#197); and a shadowing round (#194).
import { comboBonus } from '../../../core/progress/combo.ts';
import type { SubjectApi } from '../../../core/subject.ts';
import type { ArabicProgress } from '../progress.ts';
import { XP_PER_RIGHT, type PairQuestion, type SoundPair } from './pairs.ts';
import { enoughAnswered } from '../progress.ts';
import { gradeHear, hearEvents, hearScore, type HearSentence } from './hear.ts';
import { GRADE, XP_PER_SENTENCE, type Judgement, type ShadowLine } from './shadow.ts';

export interface PairAnswer {
  question: PairQuestion;
  right: boolean;
}

export const xpOfRound = (answers: readonly PairAnswer[]) =>
  answers.filter((a) => a.right).length * XP_PER_RIGHT + comboBonus(answers.map((a) => a.right));

/** A sentence is right for a combo when both its parts are. */
export const heardWhole = (a: { meaning: boolean; order: boolean }) => a.meaning && a.order;
export const xpOfHear = (answers: readonly { meaning: boolean; order: boolean }[]) =>
  answers.length * XP_PER_SENTENCE + comboBonus(answers.map(heardWhole));

export async function reportRound(
  api: SubjectApi,
  next: ArabicProgress,
  answers: readonly PairAnswer[],
  heard: SoundPair | null,
  seconds: number,
  at = new Date(),
  /** False when too many were skipped: no daily contract counts the round. */
  counts = true,
): Promise<void> {
  await api.saveSession({
    state: next,
    results: answers.map((a) => ({
      skill: 'listen',
      itemId: a.question.pair.itemId,
      score: a.right ? 1 : 0,
    })),
    xp: xpOfRound(answers),
    minutes: seconds / 60,
    // A pair heard is earned by right answers, however many were skipped.
    events: [
      ...(counts ? [{ kind: 'pairs-round' }] : []),
      ...(heard ? [{ kind: `heard-${heard.id}` }] : []),
    ],
    at,
  });
}

/**
 * A shadowing round (#194), in one save: the count of sentences shadowed, a review per sentence
 * graded by your own judgement, 3 XP a sentence and practice time. Recordings are never sent.
 */
export async function reportShadow(
  api: SubjectApi,
  next: ArabicProgress,
  judged: readonly { line: ShadowLine; judgement: Judgement }[],
  seconds: number,
  at = new Date(),
): Promise<void> {
  await api.saveSession({
    state: next,
    reviews: judged.map((j) => ({ itemId: j.line.itemId, grade: GRADE[j.judgement] })),
    xp: judged.length * XP_PER_SENTENCE,
    minutes: seconds / 60,
    events: judged.length ? [{ kind: 'shadow-sentence', count: judged.length }] : [],
    at,
  });
}

/**
 * A Hear it round (#503), in one save: a review per sentence (both parts right is Good, one is
 * Hard, neither Again) and a `listen` result per part, on the sentence's item, 3 XP a sentence
 * plus combos, and the events `hear-round` and `hear-90`. Only sentences answered are sent; skipped ones aren't
 * graded.
 */
export async function reportHear(
  api: SubjectApi,
  answers: readonly { sentence: HearSentence; meaning: boolean; order: boolean }[],
  seconds: number,
  at = new Date(),
  /** Sentences in the round: the events need enough of them answered. */
  asked = answers.length,
): Promise<void> {
  await api.saveSession({
    reviews: answers.map((a) => ({
      itemId: a.sentence.itemId,
      grade: gradeHear(a.meaning, a.order),
    })),
    results: answers.flatMap((a) =>
      [a.meaning, a.order].map((right) => ({
        skill: 'listen',
        itemId: a.sentence.itemId,
        score: right ? 1 : 0,
      })),
    ),
    xp: xpOfHear(answers),
    minutes: seconds / 60,
    events: enoughAnswered(answers.length, asked) ? hearEvents(hearScore(answers)) : [],
    at,
  });
}
