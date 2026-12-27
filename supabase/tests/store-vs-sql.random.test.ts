import fc from 'fast-check';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { memoryStore, type Award, type ProgressStore } from '../../src/core/progress/store.ts';
import { supabaseStore } from '../../src/core/progress/supabaseStore.ts';
import { scheduleReview, type ReviewGrade } from '../../src/core/srs/scheduler.ts';
import { check, caseTimeout, replaying } from '../../tests/random.ts';
import {
  amounts,
  HOUR,
  hours,
  migratedDatabase,
  passTime,
  startTime,
  tally,
} from './randomPlayers.ts';
import { standInClient } from './standInClient.ts';

// The same random days for the browser's store and the real SQL: after every step both show the
// same, and both accept or both refuse (#1090).
const SUBJECTS = ['morse', 'arabic'];
const ITEMS = ['char:E', 'char:T', 'char:A'];

let database: Awaited<ReturnType<typeof migratedDatabase>>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  database = await migratedDatabase();
});

const subject = fc.constantFrom(...SUBJECTS);
const review = fc.record({
  item: fc.constantFrom(...ITEMS),
  grade: fc.constantFrom<ReviewGrade>('again', 'hard', 'good', 'easy'),
  // When it was answered, by the device's clock: days ago, or a clock running ahead.
  offset: fc.integer({ min: -3 * 24 * HOUR, max: 2 * 24 * HOUR }),
});
const session = fc.record({
  subject,
  amounts,
  reviews: fc.array(review, { maxLength: 3 }),
  state: fc.option(fc.dictionary(fc.constantFrom('a', 'b'), fc.nat(), { maxKeys: 2 })),
  // Built on the state stored now, or on one that another save has since replaced.
  current: fc.boolean(),
});
const action = fc.oneof(
  { weight: 3, arbitrary: fc.record({ do: fc.constant('record' as const), subject, amounts }) },
  { weight: 4, arbitrary: fc.record({ do: fc.constant('save' as const), session }) },
  // An earlier session id again, with the same or other contents.
  {
    weight: 2,
    arbitrary: fc.record({
      do: fc.constant('resend' as const),
      which: fc.nat(),
      session: fc.option(session),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      do: fc.constant('goal' as const),
      minutes: fc.oneof(fc.integer({ min: 5, max: 60 }), fc.integer({ min: -5, max: 300 })),
    }),
  },
  { weight: 3, arbitrary: fc.record({ do: fc.constant('pass' as const), hours }) },
  // A run of days with practice on each, so long streaks happen.
  {
    weight: 1,
    arbitrary: fc.record({
      do: fc.constant('habit' as const),
      days: fc.integer({ min: 2, max: 10 }),
      minutes: fc.integer({ min: 5, max: 60 }),
    }),
  },
);

type Session = typeof session extends fc.Arbitrary<infer T> ? T : never;

/** What a call did: its answer, or that it was refused. */
const outcome = <T>(call: Promise<T>) =>
  call.then(
    (value) => ({ refused: false as const, value }),
    () => ({ refused: true as const, value: null }),
  );

const dayEnd = () => new Date(new Date().setUTCHours(23, 59, 59, 999));

async function shows(store: ProgressStore) {
  const due = async (s: string) => {
    const found = await store.dueCards(s, new Date(), 100, dayEnd());
    const times = found.map((d) => d.due.getTime());
    expect(times).toEqual([...times].sort((a, b) => a - b));
    return found.map((d) => `${d.due.toISOString()} ${d.itemId}`).sort();
  };
  return {
    wallet: await store.wallet(),
    today: await store.today(),
    subjects: await Promise.all(
      SUBJECTS.map(async (s) => ({
        summary: await store.summary(s),
        state: await store.loadState(s),
        cards: Object.fromEntries(await store.reviewCards(s, ITEMS)),
        due: await due(s),
      })),
    ),
  };
}

describe('the browser’s store and the database', () => {
  const reached = tally(
    'goal',
    'streak7',
    'cap',
    'minutesCap',
    'duplicate',
    'refused',
    'contract',
    'achievement',
    'due',
  );

  it(
    'agree after every step of any days',
    async () => {
      await check(
        fc.asyncProperty(
          startTime,
          fc.array(action, { minLength: 1, maxLength: 25 }),
          async (start, actions) => {
            const user = await database.newPlayer(start, actions);
            const sql = supabaseStore(standInClient(database.rows));
            const mem = memoryStore();
            const sent: { id: string; session: Session }[] = [];
            // What the database pays on these paths and the browser's store doesn't, read from
            // the tables that record it: contracts (gold) and achievements (gems).
            const extra = async () =>
              (
                await database.owner<{ gold: number; gems: number }>(
                  `select
                     (select coalesce(sum(paid_gold), 0)::int from public.daily_contracts
                        where user_id = $1) as gold,
                     (select coalesce(sum(a.gems), 0)::int from public.player_achievements p
                        join public.achievements a on a.id = p.achievement_id
                        where p.user_id = $1) as gems`,
                  [user],
                )
              )[0] ?? { gold: 0, gems: 0 };
            let paid = { gold: 0, gems: 0 };

            const same = async () => {
              const now = await extra();
              reached.hit('contract', now.gold > paid.gold);
              reached.hit('achievement', now.gems > paid.gems);
              paid = now;
              const m = await shows(mem);
              m.wallet.gold += paid.gold;
              m.wallet.gems += paid.gems;
              expect(await shows(sql)).toEqual(m);
              reached.hit('streak7', m.today.streak >= 7);
              reached.hit(
                'due',
                m.subjects.some((s) => s.due.length > 0),
              );
            };
            const sameAward = async (s: Award | null, m: Award | null, asked: number) => {
              if (!m || !s) return expect(s).toBe(m);
              // An award counts achievements given by earlier saves, not by this one.
              expect(s).toEqual({
                ...m,
                gold: m.gold + (await extra()).gold,
                gems: m.gems + paid.gems,
              });
              reached.hit('goal', m.today.goalReachedNow);
              reached.hit('cap', m.xpEarned < asked);
            };

            const minutesCapped = async (before: number, asked: number) =>
              reached.hit(
                'minutesCap',
                before + asked > 300 && (await mem.today()).minutes === 300,
              );

            const record = async (s: string, a: { xp: number; minutes: number }) => {
              const before = (await mem.today()).minutes;
              const [d, m] = [
                await outcome(sql.record(s, a.xp, a.minutes)),
                await outcome(mem.record(s, a.xp, a.minutes)),
              ];
              expect(d.refused, 'refused by the database').toBe(m.refused);
              reached.hit('refused', m.refused);
              await sameAward(d.value, m.value, a.xp);
              if (m.value) await minutesCapped(before, a.minutes);
              await same();
            };

            const save = async (id: string, s: Session) => {
              const cards = await sql.reviewCards(s.subject, ITEMS);
              const reviews = s.reviews.map(({ item, grade, offset }) => {
                const reviewedAt = new Date(Date.now() + offset);
                const scheduled = scheduleReview(cards.get(item) ?? null, grade, reviewedAt);
                cards.set(item, scheduled.card);
                return { itemId: item, review: scheduled, reviewedAt };
              });
              const before = (await mem.today()).minutes;
              const write = {
                sessionId: id,
                state: s.state,
                reviews,
                results: [],
                ...s.amounts,
                events: [],
                on: s.current ? [(await mem.loadState(s.subject)).mark] : [],
              };
              const [d, m] = [
                await outcome(sql.saveSession(s.subject, write)),
                await outcome(mem.saveSession(s.subject, write)),
              ];
              expect(d.refused, 'refused by the database').toBe(m.refused);
              reached.hit('refused', m.refused);
              if (d.value && m.value) {
                expect(d.value.duplicate).toBe(m.value.duplicate);
                expect(d.value.stateKept).toBe(m.value.stateKept);
                expect(d.value.saveId).toBe(m.value.saveId);
                reached.hit('duplicate', m.value.duplicate);
                await sameAward(d.value.award, m.value.award, s.amounts.xp);
                if (m.value.award) await minutesCapped(before, s.amounts.minutes);
              }
              await same();
            };

            for (const a of actions) {
              if (a.do === 'record') await record(a.subject, a.amounts);
              else if (a.do === 'save' || (a.do === 'resend' && !sent.length)) {
                const s = a.session;
                if (!s) continue;
                const id = `5e550000-0000-4000-8000-${String(sent.length).padStart(12, '0')}`;
                sent.push({ id, session: s });
                await save(id, s);
              } else if (a.do === 'resend') {
                const old = sent[a.which % sent.length];
                if (old) await save(old.id, a.session ?? old.session);
              } else if (a.do === 'goal') {
                const [d, m] = [
                  await outcome(sql.setDailyGoal(a.minutes)),
                  await outcome(mem.setDailyGoal(a.minutes)),
                ];
                expect(d.refused, 'refused by the database').toBe(m.refused);
                if (d.value && m.value) {
                  expect(d.value.today).toEqual(m.value.today);
                  reached.hit('goal', m.value.today.goalReachedNow);
                }
                await same();
              } else if (a.do === 'pass') {
                passTime(a.hours * HOUR);
                await same();
              } else {
                for (let day = 0; day < a.days; day++) {
                  await record('morse', { xp: 10, minutes: a.minutes });
                  passTime(24 * HOUR);
                }
                await same();
              }
            }
          },
        ),
        20,
      );
      if (!replaying) expect(reached.missing(), JSON.stringify(reached.counts)).toEqual([]);
    },
    caseTimeout,
  );
});
