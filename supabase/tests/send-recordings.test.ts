import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { preparedDatabase } from './database.ts';

// May recordings go to Groq (#1791): a player's own choice, on their profile.
const A = '00000000-0000-0000-0000-0000000000a1';
const B = '00000000-0000-0000-0000-0000000000b2';

let db: PGlite;

/** Runs one statement as a signed-in player. */
async function as(userId: string, sql: string) {
  await db.exec('set role authenticated');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [userId]);
  try {
    return await db.query<Record<string, unknown>>(sql);
  } finally {
    await db.exec('reset role');
  }
}
const choiceOf = async (id: string) =>
  (
    await db.query<{ c: boolean | null }>(
      `select send_recordings c from profiles where id = '${id}'`,
    )
  ).rows[0]?.c;

beforeAll(async () => {
  db = await preparedDatabase();
  for (const id of [A, B]) {
    await db.query('insert into auth.users (id, email) values ($1, $2)', [id, `${id}@x.com`]);
  }
  await db.query(
    `insert into friendships (low, high, asked_by, accepted_at) values ($1, $2, $1, now())`,
    [A, B],
  );
});
afterAll(() => db.close());

describe('profiles.send_recordings', () => {
  it('starts as not asked, and its player sets it either way', async () => {
    expect(await choiceOf(A)).toBeNull();
    for (const on of [false, true]) {
      await as(A, `update profiles set send_recordings = ${on} where id = '${A}'`);
      expect(await choiceOf(A)).toBe(on);
    }
  });

  it('is in the player’s own download, which selects the whole profile', async () => {
    const mine = (await as(A, 'select * from profiles')).rows;
    expect(mine).toHaveLength(1);
    expect(mine[0]).toHaveProperty('send_recordings', true);
  });

  it('is neither read nor written by another player, a friend included', async () => {
    expect((await as(B, `select send_recordings from profiles where id = '${A}'`)).rows).toEqual(
      [],
    );
    await as(B, `update profiles set send_recordings = false where id = '${A}'`);
    expect(await choiceOf(A)).toBe(true);
    for (const view of ['fellowship()', 'fellowship_feed()']) {
      const seen = JSON.stringify((await as(B, `select * from ${view}`)).rows);
      expect(seen).not.toContain('send_recordings');
    }
  });
});
