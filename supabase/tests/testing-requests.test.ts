import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// The private-testing sign-ups (Phase 16.7, ADR 0060): no player touches the table; only the
// server's key calls request_testing(), which holds the duplicate check and the 50-a-day cap.
const root = join(import.meta.dirname, '..');
const shim = readFileSync(join(import.meta.dirname, 'supabase-shim.sql'), 'utf8');
const migrations = readdirSync(join(root, 'migrations'))
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => readFileSync(join(root, 'migrations', f), 'utf8'));

let db: PGlite;

/** Runs one statement as `role`, then goes back to the owner. */
async function as(role: string, sql: string, params: unknown[] = []) {
  await db.exec('savepoint stmt');
  await db.exec(`set role ${role}`);
  try {
    const r = await db.query(sql, params);
    await db.exec('release savepoint stmt');
    return Object.values((r.rows[0] ?? {}) as Record<string, unknown>)[0];
  } catch (e) {
    await db.exec('rollback to savepoint stmt');
    throw e;
  } finally {
    await db.exec('reset role');
  }
}
const ask = (email: string, name = 'Sam', learn: string | null = null) =>
  as('service_role', 'select request_testing($1, $2, $3)', [name, email, learn]);
const total = () => db.query<{ n: number }>('select count(*)::int n from testing_requests');

beforeAll(async () => {
  db = new PGlite();
  await db.exec(shim);
  for (const m of migrations) await db.exec(m);
});
beforeEach(() => db.exec('begin'));
afterEach(() => db.exec('rollback'));

describe('testing_requests', () => {
  it('no visitor or player can read or write the table, or call the function', async () => {
    for (const role of ['anon', 'authenticated'])
      for (const sql of [
        'select * from testing_requests',
        `insert into testing_requests (name, email, consented_at) values ('a', 'a@x.com', now())`,
        `select request_testing('a', 'a@x.com', null)`,
      ])
        await expect(as(role, sql), `${role}: ${sql}`).rejects.toThrow(/permission denied/);
  });

  it('stores a request trimmed and lowercased, and says "duplicate" the second time', async () => {
    expect(await ask(' Sam@X.com ', ' Sam ', ' Arabic ')).toBe('ok');
    expect(await ask('sam@x.com', 'Other')).toBe('duplicate');
    const { rows } = await db.query('select name, email, learn from testing_requests');
    expect(rows).toEqual([{ name: 'Sam', email: 'sam@x.com', learn: 'Arabic' }]);
  });

  it('keeps no empty "learn" and rejects bad values', async () => {
    await ask('a@x.com', 'A', '  ');
    expect((await db.query('select learn from testing_requests')).rows).toEqual([{ learn: null }]);
    await expect(ask('b@x.com', '   ')).rejects.toThrow();
    await expect(ask('c@x.com', 'x'.repeat(81))).rejects.toThrow();
    await expect(ask('d@x.com', 'D', 'x'.repeat(301))).rejects.toThrow();
  });

  // shortcut: PGlite has one connection, so the advisory lock against two racing requests isn't tested here.
  it('takes 50 new requests in 24 hours, then says "full" to everyone', async () => {
    for (let i = 0; i < 50; i++) expect(await ask(`p${i}@x.com`)).toBe('ok');
    expect(await ask('late@x.com')).toBe('full');
    expect(await ask('p3@x.com')).toBe('full');
    expect((await total()).rows[0]?.n).toBe(50);
    // A day later the room opens again.
    await db.exec(`update testing_requests set created_at = now() - interval '25 hours'`);
    expect(await ask('late@x.com')).toBe('ok');
  });
});
