import type { PGlite } from '@electric-sql/pglite';
import fc from 'fast-check';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { caseTimeout, check } from '../../tests/random.ts';
import { preparedDatabase } from './database.ts';

// Speech checks by priority (ADR 0078, #1778). Times are made: take_speech_check takes one, so
// nothing here waits.

const id = (n: number) => `00000000-0000-0000-0000-0000000000${n.toString(16).padStart(2, '0')}`;
const PLAYERS = [1, 2, 3, 4, 5, 6, 7, 8].map(id);
const [A, B, C] = PLAYERS as [string, string, string];
/** Later than the row the migration made: time never goes back. */
const BASE = Date.parse('2100-01-01T00:00:00Z');
const at = (seconds: number) => new Date(BASE + seconds * 1000).toISOString();
const MINUTE = 60;
let db: PGlite;

/** One statement's first value, or the database's error as text, for the expectation to show. */
async function value(sql: string, params: unknown[] = []): Promise<unknown> {
  await db.exec('savepoint stmt');
  try {
    const r = await db.query<Record<string, unknown>>(sql, params);
    await db.exec('release savepoint stmt');
    return Object.values(r.rows[0] ?? {})[0];
  } catch (e) {
    await db.exec('rollback to savepoint stmt');
    return (e as Error).message;
  }
}
const ask = (uid: string, seconds: number) =>
  value('select take_speech_check($1, $2)', [uid, at(seconds)]) as Promise<number>;
const pool = (checks: number, seconds = 0) =>
  value('update speech_pool set checks = $1, given_at = $2', [checks, at(seconds)]);
/** `n` asks a second apart from `from`; the last answer. */
async function asks(uid: string, n: number, from: number) {
  let last = NaN;
  for (let i = 0; i < n; i++) last = await ask(uid, from + i);
  return last;
}
/** A claim as a signed-in player, as api/understood.ts makes it. */
async function claim(uid: string, fn: 'claim_speech_check' | 'claim_song_check') {
  await value(`select set_config('request.jwt.claim.sub', $1, false)`, [uid]);
  await db.exec('set role authenticated');
  try {
    return (await value(`select ${fn}()`)) as number;
  } finally {
    await db.exec('reset role');
  }
}

beforeAll(async () => {
  db = await preparedDatabase();
  for (const uid of PLAYERS)
    await db.query('insert into auth.users (id, email) values ($1, $2)', [uid, `${uid}@x.com`]);
});
beforeEach(() => db.exec('begin'));
afterEach(() => db.exec('rollback'));

describe('checks come back as Groq gives them', () => {
  it.each([
    [0, 863, 0],
    [0, 864, 1],
    [0, 1727, 1],
    [0, 1728, 2],
    [89, 86_400, 90],
    [0, 10_000_000, 90],
    [5, -100, 5],
  ])('%i left, %i seconds on: %i', async (stored, seconds, left) => {
    expect(await value('select speech_left($1, $2, $3)', [stored, at(0), at(seconds)])).toBe(left);
  });

  it('does not start the wait again for an ask it refuses', async () => {
    await pool(0);
    expect(await ask(A, 800)).toBe(-2);
    expect(await ask(A, 864)).toBe(0);
  });

  it('starts the wait again with each check given', async () => {
    await pool(3);
    expect(await ask(A, 800)).toBe(2);
    expect(await ask(A, 1600)).toBe(1);
  });

  it('never goes back in time', async () => {
    await pool(3, 5000);
    expect(await ask(A, 0)).toBe(2);
    expect(await value('select given_at >= $1 from speech_pool', [at(5000)])).toBe(true);
  });
});

describe('who gets a check', () => {
  it('gives one player all 90, phrases, spoken lines and song lines alike', async () => {
    const got: number[] = [];
    for (let i = 0; i < 91; i++)
      got.push(await claim(A, i % 3 === 0 ? 'claim_song_check' : 'claim_speech_check'));
    expect(got).toEqual([...Array.from({ length: 90 }, (_, i) => 89 - i), -2]);
  });

  it('gives whoever asks one while more than 30 are left', async () => {
    await ask(B, 0);
    expect(await asks(A, 59, 1)).toBe(30);
  });

  it('keeps the last 30 from a player over an even share while another is there', async () => {
    await ask(B, 0);
    await asks(A, 59, 1);
    expect(await ask(A, 100)).toBe(-4);
    expect(await ask(B, 101)).toBe(29);
    // Even now, A waits until what they used is under 90 between the two.
    expect(await ask(A, 102)).toBe(-4);
    expect(await ask(B, 103)).toBe(28);
  });

  it('gives the one who waited the rest, 30 minutes after the other last asked', async () => {
    await ask(B, 0);
    await asks(A, 59, 1);
    // B never asks again; by now more would have come back, so set what is left.
    await pool(10, 30 * MINUTE - 2);
    expect(await ask(A, 30 * MINUTE - 1)).toBe(-4);
    expect(await ask(A, 30 * MINUTE)).toBeGreaterThanOrEqual(0);
  });

  it('lets each of two use half of 90, counted over 24 hours', async () => {
    for (let i = 0; i < 44; i++) await ask(A, 0);
    const later = 86_400 - 100;
    await pool(30, later);
    expect(await ask(B, later)).toBe(29);
    expect(await ask(A, later + 1)).toBe(28); // 44 x 2 < 90
    expect(await ask(A, later + 2)).toBe(-4); // 45 x 2 = 90
  });

  it('counts only the checks of those who are there', async () => {
    await asks(A, 60, 0);
    // Over 30 minutes on, A is gone. B uses 45 while there is plenty, C one.
    await pool(90, 2000);
    await asks(B, 45, 2000);
    await ask(C, 2045);
    await pool(30, 2046);
    expect(await ask(B, 2047)).toBe(-4); // 45 x 2 = 90, and A's 60 don't raise it
  });

  it('counts a refused ask as being there, and keeps one such row a player', async () => {
    await asks(A, 90, 0);
    expect([await ask(B, 100), await ask(B, 101), await ask(B, 102)]).toEqual([-2, -2, -2]);
    expect(await value('select count(*)::int from speech_asks where not given')).toBe(1);
    // One has come back (864 s after the 90th): B used none, so B gets it, not A.
    expect(await ask(A, 1000)).toBe(-4);
    expect(await ask(B, 1001)).toBe(0);
  });

  it('counts a song line toward a share like a phrase', async () => {
    await value('update speech_pool set checks = 90, given_at = now()');
    await claim(B, 'claim_speech_check');
    for (let i = 0; i < 59; i++) await claim(A, 'claim_song_check');
    expect(await claim(A, 'claim_speech_check')).toBe(-4);
    expect(await claim(B, 'claim_song_check')).toBe(29);
  });

  it('forgets asks after 24 hours', async () => {
    await asks(A, 3, 0);
    await ask(B, 86_402 + 1);
    expect(await value('select count(*)::int from speech_asks')).toBe(1);
  });

  it(
    'on random days: never more than came back, and someone there can get one while any is left',
    async () => {
      const step = fc.record({
        who: fc.nat(7),
        after: fc.oneof(fc.nat(60), fc.integer({ min: 0, max: 4000 })),
        times: fc.integer({ min: 1, max: 30 }),
      });
      await check(
        fc.asyncProperty(
          fc.integer({ min: 1, max: 8 }),
          fc.array(step, { minLength: 1, maxLength: 25 }),
          async (players, steps) => {
            await db.exec('savepoint run');
            await pool(90);
            const seen = new Map<string, number>();
            let now = 0;
            let left = 90;
            let givenAt = 0;
            for (const s of steps) {
              const uid = PLAYERS[s.who % players] as string;
              now += s.after;
              for (let i = 0; i < s.times; i++) {
                const have = Math.min(90, left + Math.floor((now - givenAt) / 864));
                const got = await ask(uid, now);
                seen.set(uid, now);
                const there = [...seen].filter(([, t]) => t > now - 30 * MINUTE).map(([u]) => u);
                if (got >= 0) {
                  expect(got).toBe(have - 1);
                  [left, givenAt] = [got, now];
                } else if (have === 0) expect(got).toBe(-2);
                else {
                  expect(got).toBe(-4);
                  expect(have).toBeLessThanOrEqual(30);
                  expect(there.length).toBeGreaterThan(1);
                  let someone = false;
                  for (const other of there) {
                    await db.exec('savepoint probe');
                    someone ||= (await ask(other, now)) >= 0;
                    await db.exec('rollback to savepoint probe');
                  }
                  expect(someone).toBe(true);
                }
              }
            }
            await db.exec('rollback to savepoint run');
          },
        ),
        40,
      );
    },
    caseTimeout,
  );
});

describe('what players may touch', () => {
  it('lets no player call the rule or pick the time', async () => {
    expect(
      await value(
        `select has_function_privilege('authenticated', 'take_speech_check(uuid, timestamptz)', 'execute')`,
      ),
    ).toBe(false);
  });
});
