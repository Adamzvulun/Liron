import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// The admin Requests tab (#842): read the sign-ups, decline one, log only the email's domain.
const root = join(import.meta.dirname, '..');
const shim = readFileSync(join(import.meta.dirname, 'supabase-shim.sql'), 'utf8');
const migrations = readdirSync(join(root, 'migrations'))
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => readFileSync(join(root, 'migrations', f), 'utf8'));

const ADMIN = '00000000-0000-0000-0000-0000000000a1';
const PLAYER = '00000000-0000-0000-0000-0000000000b2';
const R1 = '00000000-0000-0000-0000-0000000000c1';
const R2 = '00000000-0000-0000-0000-0000000000c2';
let db: PGlite;

async function as(role: string, uid: string | null, aal: string, sql: string) {
  await db.exec('savepoint stmt');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ aal })]);
  await db.exec(`set role ${role}`);
  try {
    const r = await db.query(sql);
    await db.exec('release savepoint stmt');
    return r.rows as Record<string, unknown>[];
  } catch (e) {
    await db.exec('rollback to savepoint stmt');
    throw e;
  } finally {
    await db.exec('reset role');
  }
}
const list = (uid: string, aal: string) =>
  as('authenticated', uid, aal, 'select * from admin_requests()');
const decline = (uid: string, aal: string, id: string) =>
  as('authenticated', uid, aal, `select admin_decline_request('${id}')`);
const ids = async () =>
  (await db.query<{ id: string }>('select id from testing_requests order by id')).rows.map(
    (r) => r.id,
  );
const actions = async () =>
  (await db.query('select action, target_id, note from admin_actions')).rows;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(shim);
  for (const m of migrations) await db.exec(m);
});
beforeEach(async () => {
  await db.exec('begin');
  await db.exec(
    `insert into auth.users (id, email) values ('${ADMIN}', 'a@x.com'), ('${PLAYER}', 'p@x.com')`,
  );
  await db.exec(`insert into admins (user_id) values ('${ADMIN}')`);
  await db.exec(`insert into testing_requests (id, name, email, learn, consented_at, created_at) values
    ('${R1}', 'Old', 'old@first.example', 'Arabic', now(), now() - interval '2 days'),
    ('${R2}', 'New', 'new@second.example', null, now(), now())`);
});
afterEach(() => db.exec('rollback'));

describe('admin_requests', () => {
  it('gives an admin the rows, newest first, with the five columns', async () => {
    const rows = await list(ADMIN, 'aal2');
    expect(rows.map((r) => r.id)).toEqual([R2, R1]);
    expect(Object.keys(rows[0] ?? {}).sort()).toEqual([
      'created_at',
      'email',
      'id',
      'learn',
      'name',
    ]);
  });
  it('refuses a player, an aal1 admin and a visitor', async () => {
    await expect(list(PLAYER, 'aal2')).rejects.toThrow(/admins only/);
    await expect(list(ADMIN, 'aal1')).rejects.toThrow(/admins only/);
    await expect(as('anon', null, 'aal2', 'select * from admin_requests()')).rejects.toThrow(
      /permission denied/,
    );
  });
});

describe('admin_decline_request', () => {
  it('deletes exactly that row and logs one action with the domain only', async () => {
    await decline(ADMIN, 'aal2', R1);
    expect(await ids()).toEqual([R2]);
    expect(await actions()).toEqual([
      { action: 'decline', target_id: null, note: 'first.example' },
    ]);
  });
  it('logs an empty domain, not the address, for an email with no @', async () => {
    await db.exec(`insert into testing_requests (id, name, email, consented_at)
      values ('00000000-0000-0000-0000-0000000000c3', 'Odd', 'nodomain', now())`);
    await decline(ADMIN, 'aal2', '00000000-0000-0000-0000-0000000000c3');
    expect(await actions()).toEqual([{ action: 'decline', target_id: null, note: '' }]);
  });
  it('refuses a player and an aal1 admin, and changes nothing', async () => {
    await expect(decline(PLAYER, 'aal2', R1)).rejects.toThrow(/admins only/);
    await expect(decline(ADMIN, 'aal1', R1)).rejects.toThrow(/admins only/);
    expect(await ids()).toEqual([R1, R2]);
    expect(await actions()).toEqual([]);
  });
  it('refuses a non-admin before it looks at the id', async () => {
    // Without its own check, a player would learn whether an id exists.
    const gone = '00000000-0000-0000-0000-0000000000ff';
    await expect(decline(PLAYER, 'aal2', gone)).rejects.toThrow(/admins only/);
  });
  it('raises for a missing id (and for a repeat) and logs nothing more', async () => {
    const gone = '00000000-0000-0000-0000-0000000000ff';
    await expect(decline(ADMIN, 'aal2', gone)).rejects.toThrow(/no such request/);
    expect(await actions()).toEqual([]);
    await decline(ADMIN, 'aal2', R1);
    await expect(decline(ADMIN, 'aal2', R1)).rejects.toThrow(/no such request/);
    expect(await actions()).toHaveLength(1);
  });
});
