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

// A late answer never replaces a newer one (#1861): the app’s own statements, run on the real table.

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
  }

  /** A device that has seen what is saved now, as the card and Settings have. */
  async function page(next: Parameters<typeof device>[0] = (send) => send()) {
    const it = device(next);
    await it.read();
    return it;
  }
  /** Holds the first write until let through; `writes` counts them. */
  function hanging() {
    const held = { writes: 0, release: () => {} };
    const gate = new Promise<void>((go) => (held.release = go));
    const next: Parameters<typeof device>[0] = async (send) => {
      if (held.writes++ === 0) await gate;
      return send();
    };
    return { held, next };
  }

  it('stays no when another page’s yes is let through after it, and that yes is not saved', async () => {
    const { held, next } = hanging();
    const one = await page(next);
    const two = await page();
    const yes = expect(one.save(true)).rejects.toThrow('Couldn’t save');
    await vi.waitFor(() => expect(held.writes).toBe(1));
    await two.save(false);
    held.release();
    await yes;
    expect(held.writes).toBe(1); // it didn’t go again
    expect(await choiceOf(A)).toBe(false);
    // The next press can save.
    await one.save(true);
    expect(await choiceOf(A)).toBe(true);
  });

  it('stays off when the card’s yes is let through after Settings, on the same page, went on and off', async () => {
    const { held, next } = hanging();
    const one = await page(next);
    const yes = expect(one.save(true)).rejects.toThrow('Couldn’t save');
    await vi.waitFor(() => expect(held.writes).toBe(1));
    await one.read();
    await one.save(true);
    await one.save(false);
    held.release();
    await yes;
    expect(await choiceOf(A)).toBe(false);
  });

  it('stays no when a save’s reads hang while another page says no', async () => {
    let release = () => {};
    const gate = new Promise<void>((go) => (release = go));
    let slow = false;
    const client = new PostgrestClient('http://db.test', {
      fetch: async (url, init) => {
        if (slow && init?.method !== 'PATCH') await gate;
        return run(String(url), init);
      },
    });
    const one = supabaseSendChoice(client as never);
    await one.read();
    const two = await page();
    slow = true;
    const yes = one.save(true).catch(() => {});
    await two.save(false);
    release();
    await yes;
    expect(await choiceOf(A)).toBe(false);
  });

  it('is no after a yes that landed but was given up on', async () => {
    const giveUp = new AbortController();
    let writes = 0;
    let landed = false;
    const one = await page(async (send, signal) => {
      if (writes++) return send();
      // Listening before the write goes, so that giving up is never missed.
      const lost = new Promise<never>((_, reject) =>
        signal?.addEventListener('abort', () => reject(new DOMException('gone', 'AbortError'))),
      );
      await send();
      landed = true;
      return lost;
    });
    const limit = vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(giveUp.signal);
    const yes = expect(one.save(true)).rejects.toThrow('Couldn’t save');
    await vi.waitFor(() => expect(landed).toBe(true));
    expect(await choiceOf(A)).toBe(true);
    giveUp.abort();
    await yes;
    limit.mockRestore();
    await one.save(false);
    expect(await choiceOf(A)).toBe(false);
  });

  it('tries a no again over a newer answer, and it wins', async () => {
    let writes = 0;
    const one = await page((send) => (writes++, send()));
    await (await page()).save(true);
    await one.save(false);
    expect(writes).toBe(2);
    expect(await choiceOf(A)).toBe(false);
  });

  it('saves with one request, over what the page has read', async () => {
    let asked = 0;
    const client = new PostgrestClient('http://db.test', {
      fetch: (url, init) => (asked++, run(String(url), init)),
    });
    const one = supabaseSendChoice(client as never);
    await one.read();
    asked = 0;
    await one.save(true);
    await one.save(false);
    expect(asked).toBe(2);
    expect(await choiceOf(A)).toBe(false);
  });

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
