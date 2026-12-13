import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// admin_listed (#841): true for a listed account at any level, so the page can offer two-factor.
const root = join(import.meta.dirname, '..');
const shim = readFileSync(join(import.meta.dirname, 'supabase-shim.sql'), 'utf8');
const migrations = readdirSync(join(root, 'migrations'))
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => readFileSync(join(root, 'migrations', f), 'utf8'));

const ADMIN = '00000000-0000-0000-0000-0000000000a1';
const P1 = '00000000-0000-0000-0000-0000000000b1';
let db: PGlite;

async function as(uid: string | null, aal: string, role = 'authenticated') {
  await db.exec('savepoint stmt');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ aal })]);
  await db.exec(`set role ${role}`);
  try {
    const r = await db.query<{ v: boolean }>('select admin_listed() as v');
    await db.exec('release savepoint stmt');
    return r.rows[0]?.v;
  } catch (e) {
    await db.exec('rollback to savepoint stmt');
    throw e;
  } finally {
    await db.exec('reset role');
  }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(shim);
  for (const m of migrations) await db.exec(m);
});
beforeEach(async () => {
  await db.exec('begin');
  await db.exec(
    `insert into auth.users (id, email) values ('${ADMIN}', 'a@x.com'), ('${P1}', 'p1@x.com')`,
  );
  await db.exec(`insert into admins (user_id) values ('${ADMIN}')`);
});
afterEach(() => db.exec('rollback'));

describe('admin_listed', () => {
  it('is true for a listed admin even at aal1', async () => {
    expect(await as(ADMIN, 'aal1')).toBe(true);
  });
  it('is false for a player who is not listed', async () => {
    expect(await as(P1, 'aal2')).toBe(false);
  });
  it('is refused to anon', async () => {
    await expect(as(null, 'aal1', 'anon')).rejects.toThrow(/permission denied/);
  });
});
