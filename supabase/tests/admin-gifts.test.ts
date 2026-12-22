import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// admin_reset_progress() and admin_gift() (#852): admins on aal2 only, never on an admin, always logged.
const root = join(import.meta.dirname, '..');
const shim = readFileSync(join(import.meta.dirname, 'supabase-shim.sql'), 'utf8');
const migrations = readdirSync(join(root, 'migrations'))
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => readFileSync(join(root, 'migrations', f), 'utf8'));

const ADMIN = '00000000-0000-0000-0000-0000000000a1';
const OTHER_ADMIN = '00000000-0000-0000-0000-0000000000a2';
const P1 = '00000000-0000-0000-0000-0000000000b1';
const P2 = '00000000-0000-0000-0000-0000000000b2';
const GONE = '00000000-0000-0000-0000-0000000000ff';
let db: PGlite;

async function call(
  sql: string,
  args: unknown[],
  uid: string | null,
  aal: string,
  role = 'authenticated',
) {
  await db.exec('savepoint stmt');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ aal })]);
  await db.exec(`set role ${role}`);
  try {
    await db.query(sql, args);
    await db.exec('release savepoint stmt');
  } catch (e) {
    await db.exec('rollback to savepoint stmt');
    throw e;
  } finally {
    await db.exec('reset role');
  }
}
const gift = (
  to: string,
  gold: number | null,
  gems: number | null,
  note = 'bug',
  uid: string | null = ADMIN,
  aal = 'aal2',
  role?: string,
) => call('select admin_gift($1, $2, $3, $4)', [to, gold, gems, note], uid, aal, role);
const reset = (
  to: string,
  subject: string | null,
  uid: string | null = ADMIN,
  aal = 'aal2',
  role?: string,
) => call('select admin_reset_progress($1, $2)', [to, subject], uid, aal, role);
const wallet = async (u: string) =>
  (
    await db.query<{ gold: number; gems: number; xp: number }>(
      'select gold, gems, xp from wallets where user_id = $1',
      [u],
    )
  ).rows[0];
const log = async () =>
  (
    await db.query<{ action: string; target_id: string; note: string }>(
      'select action, target_id, note from admin_actions order by id',
    )
  ).rows;
const states = async () =>
  (
    await db.query<{ user_id: string; subject_id: string; xp: number; state: unknown }>(
      'select user_id, subject_id, xp, state from subject_progress order by 1, 2',
    )
  ).rows;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(shim);
  for (const m of migrations) await db.exec(m);
});
beforeEach(async () => {
  await db.exec('begin');
  await db.exec(
    `insert into auth.users (id, email) values ('${ADMIN}', 'a@x.com'), ('${OTHER_ADMIN}', 'a2@x.com'), ('${P1}', 'p1@x.com'), ('${P2}', 'p2@x.com')`,
  );
  await db.exec(`insert into admins (user_id) values ('${ADMIN}'), ('${OTHER_ADMIN}')`);
  await db.exec(
    `insert into wallets (user_id, xp, gold, gems) values ('${P1}', 500, 10, 1), ('${P2}', 7, 0, 0), ('${OTHER_ADMIN}', 0, 0, 0)
     on conflict (user_id) do update set xp = excluded.xp, gold = excluded.gold, gems = excluded.gems`,
  );
  await db.exec(
    `insert into subject_progress (user_id, subject_id, xp, state) values
     ('${P1}', 'morse', 40, '{"unlocked": 5}'), ('${P1}', 'arabic', 9, '{"lesson": 2}'), ('${P2}', 'morse', 3, '{"unlocked": 1}'),
     ('${OTHER_ADMIN}', 'morse', 1, '{"unlocked": 1}')`,
  );
});
afterEach(() => db.exec('rollback'));

describe('admin_gift', () => {
  it('adds to that wallet only, trims the note, and writes one log row', async () => {
    await gift(P1, 100, 5, '  bug fix  ');
    expect(await wallet(P1)).toMatchObject({ gold: 110, gems: 6, xp: 500 });
    expect(await wallet(P2)).toMatchObject({ gold: 0, gems: 0 });
    expect(await log()).toEqual([
      { action: 'gift', target_id: P1, note: '100 gold, 5 gems: bug fix' },
    ]);
  });
  it('accepts the caps and a gift of only one kind, a repeat adds again and logs again', async () => {
    await gift(P1, 1000, 50);
    await gift(P1, 0, 1);
    await gift(P1, 1, 0);
    expect(await wallet(P1)).toMatchObject({ gold: 1011, gems: 52 });
    expect(await log()).toHaveLength(3);
  });
  it('pays one key once and logs one row; without a key, as the live app sends, twice', async () => {
    const keyed = (key: string | null) =>
      call('select admin_gift($1, 100, 0, $2, $3)', [P1, 'bug', key], ADMIN, 'aal2');
    const key = '00000000-0000-0000-0000-0000000000c1';
    await expect(keyed(key)).resolves.toBeUndefined();
    await expect(keyed(key)).resolves.toBeUndefined();
    expect(await wallet(P1)).toMatchObject({ gold: 110 });
    expect(await log()).toHaveLength(1);
    await keyed(null);
    await keyed(null);
    expect(await wallet(P1)).toMatchObject({ gold: 310 });
    expect(await log()).toHaveLength(3);
  });
  it('refuses over the cap, negatives, both zero, nulls and a bad note, writing nothing', async () => {
    for (const [g, m] of [
      [1001, 0],
      [0, 51],
      [-1, 5],
      [5, -1],
      [0, 0],
      [null, 1],
      [1, null],
    ] as const)
      await expect(gift(P1, g, m), `${g}/${m}`).rejects.toThrow(/gold must be/);
    for (const n of ['', '   ', 'x'.repeat(121)])
      await expect(gift(P1, 1, 0, n)).rejects.toThrow(/note must be/);
    await gift(P1, 1, 0, 'x'.repeat(120));
    expect(await wallet(P1)).toMatchObject({ gold: 11, gems: 1 });
    expect(await log()).toHaveLength(1);
  });
  it('refuses a missing player, the caller and another admin', async () => {
    await expect(gift(GONE, 1, 0)).rejects.toThrow(/player not found/);
    await expect(gift(ADMIN, 1, 0)).rejects.toThrow(/can't target an admin/);
    await expect(gift(OTHER_ADMIN, 1, 0)).rejects.toThrow(/can't target an admin/);
    expect(await wallet(OTHER_ADMIN)).toMatchObject({ gold: 0 });
    expect(await log()).toEqual([]);
  });
  it('refuses a non-admin, an aal1 admin and a visitor', async () => {
    await expect(gift(P2, 1, 0, 'x', P1)).rejects.toThrow(/admins only/);
    await expect(gift(P1, 1, 0, 'x', ADMIN, 'aal1')).rejects.toThrow(/admins only/);
    await expect(gift(P1, 1, 0, 'x', null, 'aal2', 'anon')).rejects.toThrow(/permission denied/);
    expect(await wallet(P1)).toMatchObject({ gold: 10 });
  });
});

describe('admin_reset_progress', () => {
  it('clears that subject’s state for that player, keeps XP and the rest, and logs once', async () => {
    await reset(P1, 'morse');
    const rows = await states();
    expect(rows.find((r) => r.user_id === P1 && r.subject_id === 'morse')).toMatchObject({
      xp: 40,
      state: {},
    });
    expect(rows.find((r) => r.user_id === P1 && r.subject_id === 'arabic')).toMatchObject({
      state: { lesson: 2 },
    });
    expect(rows.find((r) => r.user_id === P2)).toMatchObject({ state: { unlocked: 1 } });
    expect(await wallet(P1)).toMatchObject({ xp: 500 });
    expect(await log()).toEqual([{ action: 'reset_progress', target_id: P1, note: 'morse' }]);
  });
  it('a repeat is harmless but logged again', async () => {
    await reset(P1, 'morse');
    await reset(P1, 'morse');
    expect(await log()).toHaveLength(2);
  });
  it('refuses a missing player, a missing row, nulls, the caller and another admin', async () => {
    await expect(reset(GONE, 'morse')).rejects.toThrow(/no progress/);
    await expect(reset(P2, 'arabic')).rejects.toThrow(/no progress/);
    await expect(reset(P1, null)).rejects.toThrow(/required/);
    await expect(reset(ADMIN, 'morse')).rejects.toThrow(/can't target an admin/);
    await expect(reset(OTHER_ADMIN, 'morse')).rejects.toThrow(/can't target an admin/);
    expect((await states()).find((r) => r.user_id === OTHER_ADMIN)).toMatchObject({
      state: { unlocked: 1 },
    });
    expect(await log()).toEqual([]);
  });
  it('refuses a non-admin, an aal1 admin and a visitor', async () => {
    await expect(reset(P2, 'morse', P1)).rejects.toThrow(/admins only/);
    await expect(reset(P1, 'morse', ADMIN, 'aal1')).rejects.toThrow(/admins only/);
    await expect(reset(P1, 'morse', null, 'aal2', 'anon')).rejects.toThrow(/permission denied/);
    expect(
      (await states()).find((r) => r.user_id === P1 && r.subject_id === 'morse'),
    ).toMatchObject({ state: { unlocked: 5 } });
  });
});
