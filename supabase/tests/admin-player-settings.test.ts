import type { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { preparedDatabase } from './database.ts';

// The keeper changes a player's shown name, daily goal and stories (#1553).

const id = (n: number) => `00000000-0000-0000-0000-0000000000${n.toString(16).padStart(2, '0')}`;
const ADMIN = id(0xa1);
const ADMIN2 = id(0xa2);
const P = id(1);
const OTHER = id(2);
let db: PGlite;

async function as<T = unknown>(
  uid: string | null,
  sql: string,
  params: unknown[] = [],
  aal = 'aal2',
  role = 'authenticated',
) {
  await db.exec('savepoint stmt');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ aal })]);
  await db.exec(`set role ${role}`);
  try {
    const r = await db.query(sql, params);
    await db.exec('release savepoint stmt');
    return Object.values((r.rows[0] ?? {}) as object)[0] as T;
  } catch (e) {
    await db.exec('rollback to savepoint stmt');
    throw e;
  } finally {
    await db.exec('reset role');
  }
}
const set = (setting: string | null, value: string | null, player: string | null = P) =>
  as(ADMIN, 'select admin_set_player($1, $2, $3)', [player, setting, value]);
const read = (player = P) =>
  as<{ name: string; goal: number; off: string[] }>(ADMIN, 'select admin_player_settings($1)', [
    player,
  ]);
const log = async () =>
  (
    await db.query<{ action: string; note: string | null }>(
      'select action, note from admin_actions order by id',
    )
  ).rows;
const board = async (of: string) =>
  (
    await db.query(
      'select day::text, slot, template_id, paid_gold from daily_contracts where user_id = $1 order by slot',
      [of],
    )
  ).rows;

beforeAll(async () => {
  db = await preparedDatabase();
});
beforeEach(async () => {
  await db.exec('begin');
  for (const n of [1, 2, 0xa1, 0xa2])
    await db.exec(`insert into auth.users (id, email) values ('${id(n)}', 'u${n}@x.com')`);
  await db.exec(`insert into admins (user_id) values ('${ADMIN}'), ('${ADMIN2}')`);
  await db.query(`update profiles set display_name = 'Noa' where id = $1`, [P]);
});
afterEach(() => db.exec('rollback'));

describe('nobody but the keeper (#1553)', () => {
  const calls: [string, unknown[]][] = [
    ['select admin_player_settings($1)', [P]],
    ['select admin_set_player($1, $2, $3)', [P, 'name', 'Mine']],
    // Nothing to log, so only its own guard refuses it.
    ['select admin_set_player($1, $2, $3)', [P, 'name', 'Noa']],
  ];
  it.each(calls)('refuses %s from anyone else', async (sql, params) => {
    for (const [uid, aal, role] of [
      [P, 'aal2', 'authenticated'],
      [OTHER, 'aal2', 'authenticated'],
      [ADMIN, 'aal1', 'authenticated'],
      [null, 'aal2', 'anon'],
    ] as const)
      await expect(as(uid, sql, params, aal, role)).rejects.toThrow(/admins only|denied/);
    expect((await read()).name).toBe('Noa');
    expect(await log()).toEqual([]);
  });

  it('lets no one call the shared inner function or the name-forgetting one', async () => {
    for (const role of ['anon', 'authenticated', 'service_role'])
      await expect(
        as(ADMIN, `select switch_subject($1, 'morse', false)`, [P], 'aal2', role),
      ).rejects.toThrow(/permission denied/);
    await expect(as(ADMIN, 'select forget_logged_names()')).rejects.toThrow(/denied|trigger/);
  });

  it.each([ADMIN, ADMIN2])('refuses an admin as the target (%s)', async (target) => {
    await expect(set('name', 'x', target)).rejects.toThrow(/target an admin/);
  });
});

describe('admin_set_player (#1553)', () => {
  it.each([
    ['name', 'x', id(99), /player not found/],
    ['time_zone', 'UTC', P, /unknown setting/],
    ['goal', 'ten', P, /5 to 240/],
    ['goal', '4', P, /5 to 240/],
    ['goal', '241', P, /5 to 240/],
    ['name', 'a'.repeat(41), P, /40 characters/],
    ['name', 'a\nb', P, /display_name_plain/],
    ['morse', 'maybe', P, /on or off/],
    [null, 'x', P, /required/],
    ['name', null, P, /required/],
    ['name', 'x', null, /required/],
  ])('refuses %s = %s for %s', async (setting, value, player, why) => {
    await expect(set(setting, value, player)).rejects.toThrow(why);
    expect(await read()).toEqual({ name: 'Noa', goal: 15, off: [] });
    expect(await log()).toEqual([]);
  });

  it('takes the limits themselves, and logs from → to', async () => {
    await set('name', 'a'.repeat(40));
    await set('name', '');
    await set('name', 'Mia');
    await set('goal', '5');
    await set('goal', '240');
    expect(await read()).toEqual({ name: 'Mia', goal: 240, off: [] });
    expect((await log()).map((r) => `${r.action} ${r.note}`)).toEqual([
      `set_name Noa → ${'a'.repeat(40)}`,
      `set_name ${'a'.repeat(40)} → (no name)`,
      'set_name (no name) → Mia',
      'set_goal 15 → 5',
      'set_goal 5 → 240',
    ]);
  });

  it('changes and logs nothing for what is already so', async () => {
    await set('name', 'Noa');
    await set('goal', '15');
    await set('morse', 'on');
    expect(await log()).toEqual([]);
  });

  it('pays nothing for a goal already met today', async () => {
    await db.query(
      `insert into daily_activity (user_id, day, minutes, xp) values ($1, (now() at time zone 'UTC')::date, 10, 0)`,
      [P],
    );
    const wallet = async () => (await db.query('select * from wallets order by user_id')).rows;
    await set('goal', '5');
    const after = await wallet();
    expect(after.every((w) => (w as { gold: number }).gold === 0)).toBe(true);
    expect((await db.query('select 1 from daily_activity where goal_reached')).rows).toHaveLength(
      0,
    );
  });

  it('keeps the last story on, and words a switch', async () => {
    await set('morse', 'off');
    await expect(set('arabic', 'off')).rejects.toThrow(/at least one story/);
    await set('morse', 'on');
    expect((await log()).map((r) => r.note)).toEqual(['morse: on → off', 'morse: off → on']);
    expect((await read()).off).toEqual([]);
  });

  // UTC+14 and UTC-11: at any moment one of them is on another day than the keeper's UTC.
  it.each(['Pacific/Kiritimati', 'Pacific/Niue'])(
    'changes today’s board as the player’s own switch does, a paid one untouched (%s)',
    async (zone) => {
      for (const who of [P, OTHER]) {
        await db.query('update profiles set time_zone = $2 where id = $1', [who, zone]);
        for (const s of ['morse', 'arabic'])
          await db.query(
            `insert into subject_progress (user_id, subject_id, state) values ($1, $2, '{}')`,
            [who, s],
          );
        await as(who, 'select todays_contracts()');
        // The same board for both, one Morse contract on it paid.
        await db.query(`delete from daily_contracts where user_id = $1`, [who]);
        await db.query(
          `insert into daily_contracts (user_id, day, slot, template_id, paid_gold)
           select $1, (now() at time zone $2)::date, row_number() over (order by t.id), t.id,
             case when row_number() over (order by t.id) = 1 then 5 end
           from (select id from contract_templates where subject_id = 'morse' and event_id is null
                 order by id limit 2) t`,
          [who, zone],
        );
      }
      await set('morse', 'off', P);
      await as(OTHER, `select set_subject('morse', false)`);
      const mine = await board(P);
      const theirs = await board(OTHER);
      expect(mine.filter((c) => (c as { paid_gold: number | null }).paid_gold === 5)).toHaveLength(
        1,
      );
      expect(mine).toHaveLength(theirs.length);
      // The paid one, then what was picked again: Arabic or habit, never Morse.
      for (const rows of [mine, theirs])
        expect(
          rows.filter(
            (c) =>
              (c as { paid_gold: number | null }).paid_gold === null &&
              (c as { template_id: string }).template_id.startsWith('morse'),
          ),
        ).toEqual([]);
      expect(mine.map((c) => (c as { day: string }).day)).toEqual(
        theirs.map((c) => (c as { day: string }).day),
      );
    },
  );
});

describe('a deleted account leaves no name in the log (#1553)', () => {
  it.each([
    ['the player’s own delete', () => as(P, 'select delete_my_account()')],
    // api/admin.ts and the dashboard delete the login itself.
    ['deleting the login', () => db.query('delete from auth.users where id = $1', [P])],
  ])('%s empties the name notes only; the rows stay', async (_, remove) => {
    await set('name', 'Mia');
    await set('goal', '20');
    await set('name', 'Kept', OTHER);
    await remove();
    expect(await log()).toEqual([
      { action: 'set_name', note: null },
      { action: 'set_goal', note: '15 → 20' },
      { action: 'set_name', note: expect.stringContaining('→ Kept') },
    ]);
  });
});

describe('admin_player_history (#1553)', () => {
  it('gives the goal’s and the story’s notes out, never the names', async () => {
    await set('name', 'Mia');
    await set('goal', '20');
    await set('morse', 'off');
    const h = await as<{ events: { what: string; key: string | null }[] }>(
      ADMIN,
      'select admin_player_history($1)',
      [P],
    );
    expect(Object.fromEntries(h.events.map((e) => [e.what, e.key]))).toEqual({
      set_name: null,
      set_goal: '15 → 20',
      set_stories: 'morse: on → off',
    });
  });
});
