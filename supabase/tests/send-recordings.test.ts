import type { PGlite } from '@electric-sql/pglite';
import { PostgrestClient } from '@supabase/postgrest-js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { supabaseSendChoice } from '../../src/core/speech.ts';
import { preparedDatabase } from './database.ts';

// May recordings go to Groq (#1791): a player's own choice, on their profile.
const A = '00000000-0000-0000-0000-0000000000a1';
const B = '00000000-0000-0000-0000-0000000000b2';

let db: PGlite;

vi.mock('../../src/core/auth/pageAccount.ts', () => ({
  ownSession: async () => ({ user: { id: '00000000-0000-0000-0000-0000000000a1' } }),
}));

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

// The last answer wins (#1861): the app’s own statements, run on the real table.

/** One request of the app’s as SQL: the filters and columns it really sends. */
async function run(url: string, init?: RequestInit) {
  const query = new URL(url).searchParams;
  const where = [...query]
    .filter(([, v]) => v.startsWith('eq.'))
    .map(([column, v]) => `${column} = '${v.slice(3)}'`)
    .join(' and ');
  if (init?.method === 'PATCH') {
    const set = Object.entries(JSON.parse(init.body as string) as object)
      .map(([column, v]) => `${column} = ${v}`)
      .join(', ');
    const back = query.get('select');
    const done = await as(
      A,
      `update profiles set ${set} where ${where}${back ? ` returning ${back}` : ''}`,
    );
    return back ? Response.json(done.rows) : new Response(null, { status: 204 });
  }
  const { rows } = await as(A, `select ${query.get('select')} from profiles where ${where}`);
  return Response.json(rows[0]);
}

/** A device: `next` decides what happens to each of its writes before the database has it. */
function device(next: (send: () => Promise<Response>, signal?: AbortSignal) => Promise<Response>) {
  const client = new PostgrestClient('http://db.test', {
    fetch: (url, init) =>
      init?.method === 'PATCH'
        ? next(() => run(String(url), init), init.signal ?? undefined)
        : run(String(url), init),
  });
  return supabaseSendChoice(client as never);
}
const straight = () => device((send) => send());

describe('the last answer about recordings', () => {
  for (const [first, last] of [
    [true, false],
    [false, true],
  ]) {
    it(`is ${last}, however late a ${first} given up on lands`, async () => {
      const giveUp = new AbortController();
      const limit = vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(giveUp.signal);
      let land: (() => Promise<Response>) | undefined;
      const slow = device((send, signal) => {
        land = send;
        return new Promise((_, reject) =>
          signal?.addEventListener('abort', () => reject(new DOMException('gone', 'AbortError'))),
        );
      });
      const save = expect(slow.save(first)).rejects.toThrow('Couldn’t save');
      await vi.waitFor(() => expect(land).toBeDefined());
      giveUp.abort();
      await save;
      await straight().save(last);
      await land?.();
      expect(await choiceOf(A)).toBe(last);
      limit.mockRestore();
    });

    it(`is saved as ${last} when a ${first} lands between its read and its write`, async () => {
      let writes = 0;
      await device(async (send) => {
        if (writes++ === 0) await straight().save(first);
        return send();
      }).save(last);
      expect(writes).toBe(2);
      expect(await choiceOf(A)).toBe(last);
    });
  }

  it('rejects, and doesn’t go round again, with no profile', async () => {
    let asked = 0;
    const client = new PostgrestClient('http://db.test', {
      fetch: async () => {
        asked++;
        return Response.json(
          { code: 'PGRST116', message: 'no rows', details: '', hint: '' },
          { status: 406 },
        );
      },
    });
    await expect(supabaseSendChoice(client as never).save(true)).rejects.toThrow('no rows');
    expect(asked).toBe(1);
  });

  it('keeps its count to its own player', async () => {
    const count = `select send_recordings_turn t from profiles where id = '${A}'`;
    const before = (await as(A, count)).rows;
    expect((await as(B, count)).rows).toEqual([]);
    await as(B, `update profiles set send_recordings_turn = 0 where id = '${A}'`);
    expect((await as(A, count)).rows).toEqual(before);
  });
});
