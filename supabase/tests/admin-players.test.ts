import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { levelForXp } from '../../src/core/progress/economy.ts';

// admin_players() and admin_player_progress() (#850): the list and one player's roads, admins on aal2 only.
const root = join(import.meta.dirname, '..');
const shim = readFileSync(join(import.meta.dirname, 'supabase-shim.sql'), 'utf8');
const migrations = readdirSync(join(root, 'migrations'))
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => readFileSync(join(root, 'migrations', f), 'utf8'));

const id = (n: number) => `00000000-0000-0000-0000-0000000000${n.toString(16).padStart(2, '0')}`;
const ADMIN = id(0xa1);
let db: PGlite;

async function call<T>(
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
    const r = await db.query<T>(sql, args);
    await db.exec('release savepoint stmt');
    return r;
  } catch (e) {
    await db.exec('rollback to savepoint stmt');
    throw e;
  } finally {
    await db.exec('reset role');
  }
}
type Player = {
  id: string;
  name: string;
  email: string;
  created_at: Date;
  last_day: Date | null;
  level: number;
  gold: number;
  gems: number;
  banned: boolean;
};
const players = (uid: string | null, aal: string, role?: string) =>
  call<Player>('select * from admin_players()', [], uid, aal, role);
const roads = (uid: string | null, aal: string, of: string, role?: string) =>
  call<{ subject_id: string; state: Record<string, unknown> }>(
    'select * from admin_player_progress($1)',
    [of],
    uid,
    aal,
    role,
  );

const XPS = [0, 19, 20, 139, 140, 2090, 50490];
beforeAll(async () => {
  db = new PGlite();
  await db.exec(shim);
  for (const m of migrations) await db.exec(m);
});
beforeEach(async () => {
  await db.exec('begin');
  for (const n of [1, 2, 3, 0xa1]) {
    await db.exec(`insert into auth.users (id, email) values ('${id(n)}', 'u${n}@x.com')`);
  }
  await db.exec(`insert into admins (user_id) values ('${ADMIN}')`);
  await db.exec(`update profiles set display_name = 'Dana' where id = '${id(1)}'`);
  await db.exec(`update wallets set xp = 140, gold = 7, gems = 2 where user_id = '${id(1)}'`);
  await db.exec(
    `insert into daily_activity (user_id, day, minutes) values ('${id(1)}', '2027-03-01', 5), ('${id(1)}', '2027-03-04', 5)`,
  );
  await db.exec(
    `insert into subject_progress (user_id, subject_id, state) values
     ('${id(1)}', 'morse', '{"unlocked":5,"nick":"x","radio":{"call":"W1AW","name":"DANA","qth":"HAIFA","notes":"secret"}}'),
     ('${id(2)}', 'morse', '{"unlocked":9}')`,
  );
});
afterEach(() => db.exec('rollback'));

describe('admin_players', () => {
  it('returns the list’s columns only, one row per account, with a player who has no wallet', async () => {
    const r = await players(ADMIN, 'aal2');
    expect(r.fields.map((f) => f.name)).toEqual([
      'id',
      'name',
      'email',
      'created_at',
      'last_day',
      'level',
      'gold',
      'gems',
      'banned',
    ]);
    expect(r.rows).toHaveLength(4);
    const dana = r.rows.find((x) => x.id === id(1));
    expect(dana).toMatchObject({
      name: 'Dana',
      email: 'u1@x.com',
      level: levelForXp(140),
      gold: 7,
      gems: 2,
    });
    expect(new Date(dana?.last_day ?? 0).toISOString().slice(0, 10)).toBe('2027-03-04');
    expect(r.rows.find((x) => x.id === id(3))).toMatchObject({
      last_day: null,
      level: 1,
      gold: 0,
      gems: 0,
    });
  });

  it('shows a ban that is in force, not one that has ended or never was', async () => {
    await db.exec(
      `update auth.users set banned_until = now() + interval '1 day' where id = '${id(1)}'`,
    );
    await db.exec(
      `update auth.users set banned_until = now() - interval '1 day' where id = '${id(2)}'`,
    );
    const r = await players(ADMIN, 'aal2');
    const banned = (n: number) => r.rows.find((x) => x.id === id(n))?.banned;
    expect([banned(1), banned(2), banned(3)]).toEqual([true, false, false]);
  });

  it('derives the level from XP as the app does', async () => {
    for (const xp of XPS) {
      await db.exec(`update wallets set xp = ${xp} where user_id = '${id(1)}'`);
      const r = await players(ADMIN, 'aal2');
      expect(r.rows.find((x) => x.id === id(1))?.level, `${xp} xp`).toBe(levelForXp(xp));
    }
  });

  it('refuses a player, a first-factor admin, and anon', async () => {
    await expect(players(id(1), 'aal2')).rejects.toMatchObject({ code: '42501' });
    await expect(players(ADMIN, 'aal1')).rejects.toMatchObject({ code: '42501' });
    await expect(players(null, 'aal2', 'anon')).rejects.toMatchObject({ code: '42501' });
  });
});

describe('admin_player_progress', () => {
  it('gives only that player’s roads, cut by the same whitelist', async () => {
    const r = await roads(ADMIN, 'aal2', id(1));
    expect(r.rows).toHaveLength(1);
    const text = JSON.stringify(r.rows);
    for (const secret of ['W1AW', 'DANA', 'HAIFA', 'secret', 'nick'])
      expect(text).not.toContain(secret);
    expect(r.rows[0]?.state).toMatchObject({ unlocked: 5, radio: { set: true } });
  });

  it('is empty for a player with no roads', async () => {
    expect((await roads(ADMIN, 'aal2', id(3))).rows).toEqual([]);
  });

  it('refuses a player, a first-factor admin, and anon', async () => {
    await expect(roads(id(1), 'aal2', id(1))).rejects.toMatchObject({ code: '42501' });
    await expect(roads(ADMIN, 'aal1', id(1))).rejects.toMatchObject({ code: '42501' });
    await expect(roads(null, 'aal2', id(1), 'anon')).rejects.toMatchObject({ code: '42501' });
  });
});
