// The spaced-repetition scheduler (issue #21, ADR 0022): FSRS, through ts-fsrs.
// Only this file imports ts-fsrs. Subjects grade answers; the platform decides when they return.
import { createEmptyCard, fsrs, generatorParameters, Rating, type Card, type Grade } from 'ts-fsrs';
import { PHASES, type ReviewGrade, type ReviewPhase, type StoredCard } from './grades.ts';

export {
  gradeFrom,
  phaseOf,
  type ReviewGrade,
  type ReviewPhase,
  type StoredCard,
} from './grades.ts';

const GRADES: Record<ReviewGrade, Grade> = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
};

/**
 * FSRS settings. 90% retention is FSRS's default and the usual target. Fuzz spreads items
 * introduced together over nearby days, so they don't all come back at once; it is seeded
 * from the card, so the same review always gives the same result.
 */
export const SCHEDULER_SETTINGS = { request_retention: 0.9, enable_fuzz: true } as const;
const scheduler = fsrs(generatorParameters(SCHEDULER_SETTINGS));

/** One scheduled review, ready to save. */
export interface ScheduledReview {
  due: Date;
  phase: ReviewPhase;
  /** FSRS's state number (0-3), stored next to the card for queries. */
  state: number;
  rating: number;
  card: StoredCard;
  log: StoredCard;
}

const toJson = (value: object): StoredCard => JSON.parse(JSON.stringify(value)) as StoredCard;

/** FSRS's own number fields of a card. Anything else a stored card holds is left alone. */
const NUMBERS = [
  'stability',
  'difficulty',
  'elapsed_days',
  'scheduled_days',
  'learning_steps',
  'reps',
  'lapses',
  'state',
] as const;

/** A scheduled card is whole when its numbers are numbers and it has a due date. */
function isWhole(card: Card): boolean {
  return !Number.isNaN(card.due.getTime()) && NUMBERS.every((key) => Number.isFinite(card[key]));
}

/**
 * The next review of a stored card, or null when it can't be read: it then starts over as new,
 * rather than failing every later save of its item (review, 2026-11-15).
 */
function reschedule(card: Card, now: Date, rating: Grade) {
  // FSRS's four states; it has no error of its own for any other.
  if (![0, 1, 2, 3].includes(card.state)) return null;
  // A clock set back can date an answer before the card's last review. It counts as given at that
  // review, so the card keeps its history.
  const last = new Date(card.last_review ?? now);
  try {
    const result = scheduler.next(card, last > now ? last : now, rating);
    return isWhole(result.card) ? result : null;
  } catch {
    return null;
  }
}

/** Schedules the next review of an item, from its stored card (or null if it's new). */
export function scheduleReview(
  stored: StoredCard | null,
  grade: ReviewGrade,
  now: Date,
): ScheduledReview {
  const rating = GRADES[grade];
  if (rating === undefined) throw new RangeError(`Unknown grade: ${String(grade)}`);
  const fresh = () => scheduler.next(createEmptyCard(now), now, rating);
  const result = (stored && reschedule(stored as unknown as Card, now, rating)) || fresh();
  return {
    due: result.card.due,
    phase: PHASES[result.card.state] ?? 'review',
    state: result.card.state,
    rating,
    card: toJson(result.card),
    log: toJson(result.log),
  };
}
