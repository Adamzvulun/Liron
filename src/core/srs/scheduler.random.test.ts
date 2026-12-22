import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { check, caseTimeout } from '../../../tests/random.ts';
import { scheduleReview, type ReviewGrade, type StoredCard } from './scheduler.ts';

// Random cases for the scheduler (#1090).
const DAY = 86_400_000;
const grade = fc.constantFrom<ReviewGrade>('again', 'hard', 'good', 'easy');
const when = fc.date({
  min: new Date('2027-01-01'),
  max: new Date('2030-12-31'),
  noInvalidDate: true,
});
const saved = (value: unknown) => JSON.parse(JSON.stringify(value)) as unknown;

describe('reviews, for any grades and times', () => {
  it(
    'are due after the answer, and the saved card reads back and carries on',
    () => {
      // Gaps of seconds or months; a negative one is a device clock set back.
      const gap = fc.oneof(
        fc.integer({ min: 0, max: 3_600_000 }),
        fc.integer({ min: 0, max: 400 * DAY }),
        fc.integer({ min: -30 * DAY, max: 0 }),
      );
      const answers = fc.array(fc.record({ grade, gap }), { minLength: 1, maxLength: 30 });
      return check(
        fc.property(when, answers, (start, run) => {
          let card: StoredCard | null = null;
          let at = start.getTime();
          let reps = 0;
          for (const a of run) {
            at += a.gap;
            const r = scheduleReview(card, a.grade, new Date(at));
            expect(r.due.getTime()).toBeGreaterThan(at);
            expect(saved(r.card)).toEqual(r.card);
            expect(saved(r.log)).toEqual(r.log);
            expect(r.card.due).toBe(r.due.toISOString());
            expect(r.card.reps).toBe(++reps);
            card = r.card;
          }
        }),
        200,
      );
    },
    caseTimeout,
  );

  it(
    'start over from a stored card that can’t be read',
    () => {
      const good = scheduleReview(null, 'good', new Date('2027-01-01')).card;
      // Anything at all, or a real card with some fields replaced.
      const field = fc.oneof(fc.jsonValue(), fc.integer({ min: -5, max: 10 }), fc.double());
      const fields = Object.fromEntries(Object.keys(good).map((k) => [k, field]));
      const stored = fc.oneof(
        fc.dictionary(fc.string(), fc.jsonValue()),
        fc.record(fields, { requiredKeys: [] }).map((broken) => ({ ...good, ...broken })),
      );
      return check(
        fc.property(stored, grade, when, (value, g, now) => {
          const card = saved(value) as StoredCard;
          const r = scheduleReview(card, g, now);
          // What gets saved is a whole card: due later, its two dates and FSRS's numbers.
          expect(r.due.getTime()).toBeGreaterThan(now.getTime());
          expect([typeof r.card.due, typeof r.card.last_review]).toEqual(['string', 'string']);
          const numbers = [
            'stability',
            'difficulty',
            'elapsed_days',
            'scheduled_days',
            'learning_steps',
            'reps',
            'lapses',
            'state',
          ];
          expect(numbers.filter((key) => !Number.isFinite(r.card[key]))).toEqual([]);
          expect([0, 1, 2, 3]).toContain(r.state);
          if (![0, 1, 2, 3].includes(card.state as number))
            expect(r.card).toEqual(scheduleReview(null, g, now).card);
        }),
        500,
      );
    },
    caseTimeout,
  );
});
