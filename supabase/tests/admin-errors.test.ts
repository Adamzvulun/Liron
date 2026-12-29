import { readFileSync } from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { preparedDatabase } from './database.ts';

// The admin Errors tab's two reads (#849): grouped counts and one stack, for aal2 admins only.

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
  db = await preparedDatabase();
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
      'names',
      'per_day',
      'players',
      'route',
      'version',
    ]);
  });
  it('names who met each one: newest first, once each, at most five, and none without a name', async () => {
    const who = Array.from({ length: 7 }, (_, i) => `00000000-0000-0000-0000-0000000000c${i}`);
    for (const [i, id] of who.entries()) {
      await db.exec(`insert into auth.users (id, email) values ('${id}', 'c${i}@x.com')`);
      await db.query(`update profiles set display_name = $1 where id = $2`, [`N${i}`, id]);
      await row(id, 'boom', '1.0', '/', String(6 - i));
      await row(id, 'other', '1.0', '/', '0');
    }
    await row(who[0] as string, 'boom', '2.0', '/', '0'); // other version: its own names
    await row(P1, 'quiet', '1.0', '/', '0'); // no name
    await db.query(`update profiles set display_name = '' where id = $1`, [P1]);
    const read = () =>
      as<{ message: string; version: string; players: number; names: string[] }>(
        ADMIN,
        'aal2',
        'select message, version, players::int, names from admin_errors() order by message, version',
      );
    const [first, second, , quiet] = await read();
    expect([first?.players, first?.names]).toEqual([7, ['N6', 'N5', 'N4', 'N3', 'N2']]);
    expect(second?.names).toEqual(['N0']);
    expect([quiet?.players, quiet?.names]).toEqual([1, []]);
    await db.exec(`delete from auth.users where id = '${who[6]}'`); // a deleted player is gone
    const [after] = await read();
    expect([after?.players, after?.names[0]]).toEqual([6, 'N5']);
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

describe('admin_unmark_error_fixed', () => {
  const call = (fn: string, uid = ADMIN, aal = 'aal2', role = 'authenticated') =>
    as(uid, aal, `select ${fn}('boom', '1.0')`, role);
  const all = async (table: string) =>
    (await db.query(`select * from ${table} order by 1, 2`)).rows;
  it('brings the group back, takes out only the mark, and logs it once', async () => {
    await row(P1, 'boom', '1.0', '/', '0');
    await row(P2, 'boom', '2.0', '/', '0');
    await call('admin_mark_error_fixed');
    await as(ADMIN, 'aal2', `select admin_mark_error_fixed('boom', '2.0')`);
    const before = await all('error_log');
    await call('admin_unmark_error_fixed');
    expect((await errors()).map((x) => x.version)).toEqual(['1.0']);
    expect(await all('error_log')).toEqual(before);
    await call('admin_unmark_error_fixed'); // a retry: nothing to take out, nothing logged
    const log = await db.query(`select note from admin_actions where action = 'error_unfixed'`);
    expect(log.rows).toEqual([{ note: '1.0: boom' }]);
  });
  it('refuses a non-admin, an aal1 admin and a visitor', async () => {
    await row(P1, 'boom', '1.0', '/', '0');
    await call('admin_mark_error_fixed');
    const un = 'admin_unmark_error_fixed';
    await expect(call(un, P1)).rejects.toThrow(/admins only/);
    await expect(call(un, ADMIN, 'aal1')).rejects.toThrow(/admins only/);
    await expect(call(un, '', 'aal2', 'anon')).rejects.toThrow(/permission denied/);
    expect(await errors()).toEqual([]);
  });
});

describe('the run contracts’ words (#1416)', () => {
  it('are changed by a migration that leaves a player’s own contracts alone', async () => {
    const before = await preparedDatabase();
    const rows = await before.query<{ id: string; text: string }>(
      `select id, text from contract_templates where id like 'morse-%run%' order by id`,
    );
    expect(rows.rows.map((r) => r.text)).toEqual([
      'Copy 3 runs of letters at 90%',
      'Copy a run of letters at 90%',
      'Finish 3 runs of letters',
    ]);
  });
  it('leave ids, targets, gold and picked contracts as they were', async () => {
    const sql = readFileSync(
      new URL('../migrations/20270404000000_who_undo_and_run_words.sql', import.meta.url),
      'utf8',
    );
    const text = sql.slice(sql.indexOf('update public.contract_templates'));
    await db.exec(
      `insert into daily_contracts (user_id, day, template_id, slot, paid_gold, paid_at)
       values ('${P1}', '2027-03-05', 'morse-runs', 1, 15, now())`,
    );
    const rest = `select id, subject_id, metric, kind, target, gold from contract_templates order by id`;
    const state = async () => [
      (await db.query(rest)).rows,
      (await db.query('select * from daily_contracts')).rows,
    ];
    const before = await state();
    await db.exec(text);
    expect(await state()).toEqual(before);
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
