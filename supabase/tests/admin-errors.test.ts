import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// The admin Errors tab's two reads (#849): grouped counts and one stack, for aal2 admins only.
const root = join(import.meta.dirname, '..');
const shim = readFileSync(join(import.meta.dirname, 'supabase-shim.sql'), 'utf8');
const migrations = readdirSync(join(root, 'migrations'))
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => readFileSync(join(root, 'migrations', f), 'utf8'));

const ADMIN = '00000000-0000-0000-0000-0000000000a1';
const P1 = '00000000-0000-0000-0000-0000000000b1';
const P2 = '00000000-0000-0000-0000-0000000000b2';
let db: PGlite;

async function as<T = Record<string, unknown>>(
  uid: string | null,
  aal: string,
  sql: string,
  role = 'authenticated',
) {
  await db.exec('savepoint stmt');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ aal })]);
  await db.exec(`set role ${role}`);
  try {
    const r = await db.query<T>(sql);
    await db.exec('release savepoint stmt');
    return r.rows;
  } catch (e) {
    await db.exec('rollback to savepoint stmt');
    throw e;
  } finally {
    await db.exec('reset role');
  }
}
const errors = (days = '', uid = ADMIN, aal = 'aal2') =>
  as<{
    message: string;
    version: string;
    n: number;
    players: number;
    last_seen: string;
    route: string;
    example_id: number;
  }>(
    uid,
    aal,
    `select message, version, n::int, players::int, last_seen, route, example_id::int from admin_errors(${days})`,
  );

const row = (p: string, msg: string, v: string, route: string, ago: string, stack = 's') =>
  db.exec(
    `insert into error_log (player_id, message, stack, route, version, user_agent, day, at)
     values ('${p}', '${msg}', '${stack}', '${route}', '${v}', 'ua', (now() at time zone 'utc')::date - ${ago}, now() - interval '${ago} days')`,
  );

beforeAll(async () => {
  db = new PGlite();
  await db.exec(shim);
  for (const m of migrations) await db.exec(m);
});
beforeEach(async () => {
  await db.exec('begin');
  await db.exec(
    `insert into auth.users (id, email) values ('${ADMIN}', 'a@x.com'), ('${P1}', 'p1@x.com'), ('${P2}', 'p2@x.com')`,
  );
  await db.exec(`insert into admins (user_id) values ('${ADMIN}')`);
});
afterEach(() => db.exec('rollback'));

describe('admin_errors', () => {
  it('gives 14 UTC days of counts, oldest first with zeros, whatever the window', async () => {
    await row(P1, 'boom', '1.0', '/', '0');
    await row(P2, 'boom', '1.0', '/', '0');
    await row(P1, 'boom', '1.0', '/', '13');
    await row(P1, 'boom', '1.0', '/', '14'); // past the line
    await row(P1, 'boom', '2.0', '/', '1'); // other version: its own group
    for (const days of ['1', '30']) {
      const r = await as<{ version: string; per_day: number[] }>(
        ADMIN,
        'aal2',
        `select version, per_day from admin_errors(${days}) where message = 'boom' order by version`,
      );
      const v1 = r[0]?.per_day ?? [];
      expect(v1).toHaveLength(14);
      expect([v1[0], v1[1], v1[12], v1[13]]).toEqual([1, 0, 0, 2]);
      if (days === '30') expect(r[1]?.per_day.slice(-2)).toEqual([1, 0]);
    }
  });
  it('groups by message and version with counts, distinct players and the newest route first', async () => {
    await row(P1, 'boom', '1.0', '/old', '3');
    await row(P2, 'boom', '1.0', '/new', '1');
    await row(P1, 'boom', '1.0', '/older', '2'); // same player, other day: counts twice, one player
    await row(P1, 'boom', '2.0', '/v2', '5');
    await row(P1, 'quiet', '1.0', '/q', '0');
    const r = await errors();
    expect(r.map((x) => [x.message, x.version, x.n, x.players])).toEqual([
      ['quiet', '1.0', 1, 1],
      ['boom', '1.0', 3, 2],
      ['boom', '2.0', 1, 1],
    ]);
    expect(r[1]?.route).toBe('/new');
    const stackOf = await as<{ stack: string }>(
      ADMIN,
      'aal2',
      `select admin_error_stack(${r[1]?.example_id}) as stack`,
    );
    expect(stackOf[0]?.stack).toBe('s');
  });
  it('leaves out rows older than the window and returns no player id', async () => {
    await row(P1, 'old', '1.0', '/', '8');
    await row(P1, 'fresh', '1.0', '/', '6');
    expect((await errors()).map((x) => x.message)).toEqual(['fresh']);
    expect((await errors('30')).map((x) => x.message).sort()).toEqual(['fresh', 'old']);
    const [all] = await as<Record<string, unknown>>(ADMIN, 'aal2', 'select * from admin_errors()');
    expect(Object.keys(all ?? {}).sort()).toEqual([
      'example_id',
      'last_seen',
      'message',
      'n',
      'per_day',
      'players',
      'route',
      'version',
    ]);
  });
  it('is empty with no rows, and refuses days outside 1 to 90', async () => {
    expect(await errors()).toEqual([]);
    for (const d of ['0', '91', '-1', 'null']) await expect(errors(d), d).rejects.toThrow(/days/);
    await errors('1');
    await errors('90');
  });
  it('refuses a non-admin, an aal1 admin and a visitor', async () => {
    await expect(errors('', P1)).rejects.toThrow(/admins only/);
    await expect(errors('', ADMIN, 'aal1')).rejects.toThrow(/admins only/);
    await expect(as(null, 'aal2', 'select * from admin_errors()', 'anon')).rejects.toThrow(
      /permission denied/,
    );
  });
});

describe('admin_mark_error_fixed', () => {
  const mark = (m = 'boom', v = '1.0', uid = ADMIN, aal = 'aal2', role = 'authenticated') =>
    as(uid, aal, `select admin_mark_error_fixed('${m}', '${v}')`, role);
  it('hides the group until it is seen again after the mark, and only that version', async () => {
    await row(P1, 'boom', '1.0', '/', '2');
    await row(P1, 'boom', '2.0', '/', '3');
    await mark();
    expect((await errors()).map((x) => [x.message, x.version])).toEqual([['boom', '2.0']]);
    await db.exec(`update error_fixed set fixed_at = now() - interval '1 hour'`); // now() is fixed in a transaction
    await row(P2, 'boom', '1.0', '/', '0'); // `at` is now, after the mark; P1's day row already exists
    expect((await errors()).map((x) => x.version).sort()).toEqual(['1.0', '2.0']);
    await mark(); // marked again: hidden again
    expect((await errors()).map((x) => x.version)).toEqual(['2.0']);
  });
  it('is logged, and refuses an unknown group, a non-admin, an aal1 admin and a visitor', async () => {
    await row(P1, 'boom', '1.0', '/', '0');
    await mark();
    const log = await db.query<{ action: string; note: string }>(
      'select action, note from admin_actions',
    );
    expect(log.rows).toEqual([{ action: 'error_fixed', note: '1.0: boom' }]);
    await expect(mark('nope')).rejects.toThrow(/no such error group/);
    await expect(mark('boom', '1.0', P1)).rejects.toThrow(/admins only/);
    await expect(mark('boom', '1.0', ADMIN, 'aal1')).rejects.toThrow(/admins only/);
    await expect(mark('boom', '1.0', '', 'aal2', 'anon')).rejects.toThrow(/permission denied/);
    await expect(as(ADMIN, 'aal2', 'select * from error_fixed')).rejects.toThrow(
      /permission denied/,
    );
  });
});

describe('admin_error_stack', () => {
  it('returns the stack, null for an unknown id, and refuses non-admins', async () => {
    await row(P1, 'boom', '1.0', '/', '0', 'at a\\nat b');
    const id = (await db.query<{ id: number }>('select id::int from error_log')).rows[0]?.id;
    const q = `select admin_error_stack(${id}) as s`;
    expect((await as<{ s: string }>(ADMIN, 'aal2', q))[0]?.s).toBe('at a\\nat b');
    expect(
      (await as<{ s: string | null }>(ADMIN, 'aal2', 'select admin_error_stack(-1) as s'))[0]?.s,
    ).toBeNull();
    await expect(as(P1, 'aal2', q)).rejects.toThrow(/admins only/);
    await expect(as(ADMIN, 'aal1', q)).rejects.toThrow(/admins only/);
    await expect(as(null, 'aal2', q, 'anon')).rejects.toThrow(/permission denied/);
  });
});
