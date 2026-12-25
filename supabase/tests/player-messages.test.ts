import type { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { preparedDatabase } from './database.ts';

// Messages from players to the keeper (#1514).

const KEEPER = '00000000-0000-0000-0000-0000000000a1';
const PLAYER = '00000000-0000-0000-0000-0000000000b2';
const OTHER = '00000000-0000-0000-0000-0000000000b3';
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const WORDS = 'the letterbox is stuck';
let db: PGlite;

async function as(uid: string | null, aal: string, sql: string, params: unknown[] = []) {
  await db.exec('savepoint stmt');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ aal })]);
  await db.exec(`set role ${uid ? 'authenticated' : 'anon'}`);
  try {
    const r = await db.query(sql, params);
    await db.exec('release savepoint stmt');
    return r.rows as Record<string, unknown>[];
  } catch (e) {
    await db.exec('rollback to savepoint stmt');
    throw e;
  } finally {
    await db.exec('reset role');
  }
}
const SEND = 'select send_message($1, $2, $3, $4, $5, $6, $7) as said';
const send = async (uid: string | null, n: number, body = WORDS, kind = 'bug') =>
  (await as(uid, 'aal1', SEND, [id(n), kind, body, 'square', '2.2.0', 'UA', '320x640']))[0]?.said;
const mine = (uid: string | null) => as(uid, 'aal1', 'select * from my_messages()');
const theirs = (uid: string | null = KEEPER, aal = 'aal2') =>
  as(uid, aal, 'select * from admin_messages()');
const close = (n: number, answer: string | null, uid: string | null = KEEPER, aal = 'aal2') =>
  as(uid, aal, 'select admin_close_message($1, $2)', [id(n), answer]);
const remove = (n: number, uid: string | null = KEEPER, aal = 'aal2') =>
  as(uid, aal, 'select admin_delete_message($1)', [id(n)]);
const stored = async () =>
  (await db.query<Record<string, unknown>>('select * from player_messages order by id')).rows;
const actions = async () =>
  (await db.query('select action, target_id, note from admin_actions order by id')).rows;

beforeAll(async () => {
  db = await preparedDatabase();
});
beforeEach(async () => {
  await db.exec('begin');
  for (const [uid, name] of [
    [KEEPER, 'Keeper'],
    [PLAYER, 'Basma'],
    [OTHER, 'Chen'],
  ]) {
    await db.query('insert into auth.users (id, email) values ($1, $2)', [uid, `${name}@x.com`]);
    await db.query('update profiles set display_name = $2 where id = $1', [uid, name]);
  }
  await db.query('insert into admins (user_id) values ($1)', [KEEPER]);
});
afterEach(() => db.exec('rollback'));

describe('who can reach a message', () => {
  it('only its sender and a keeper past the second step', async () => {
    await send(PLAYER, 1);
    const before = await stored();
    expect(await mine(OTHER)).toEqual([]);
    await expect(mine(null)).rejects.toThrow(/permission denied/);
    await expect(send(null, 2)).rejects.toThrow(/permission denied/);
    for (const uid of [PLAYER, OTHER, null]) {
      for (const sql of [
        'select * from player_messages',
        `update player_messages set body = 'x'`,
        'delete from player_messages',
      ])
        await expect(as(uid, 'aal2', sql), sql).rejects.toThrow(/permission denied/);
    }
    for (const [uid, aal] of [
      [PLAYER, 'aal2'],
      [OTHER, 'aal2'],
      [KEEPER, 'aal1'],
    ] as const) {
      await expect(theirs(uid, aal)).rejects.toThrow(/admins only/);
      await expect(close(1, 'x', uid, aal)).rejects.toThrow(/admins only/);
      await expect(remove(1, uid, aal)).rejects.toThrow(/admins only/);
    }
    await expect(theirs(null)).rejects.toThrow(/permission denied/);
    await expect(close(1, 'x', null)).rejects.toThrow(/permission denied/);
    await expect(remove(1, null)).rejects.toThrow(/permission denied/);
    expect(await stored()).toEqual(before);
    expect(await actions()).toEqual([]);
  });
});

describe('send_message', () => {
  const age = (n: number, hours: number) =>
    db.query(
      `update player_messages set created_at = now() - make_interval(hours => $2) where id = $1`,
      [id(n), hours],
    );

  it('takes 5 from a player in a rolling 24 hours; a repeat is still ok at the limit', async () => {
    for (let n = 1; n <= 5; n++) expect(await send(PLAYER, n)).toBe('ok');
    expect(await send(PLAYER, 6)).toBe('limit');
    expect(await send(PLAYER, 3)).toBe('ok');
    expect(await stored()).toHaveLength(5);
    expect(await send(OTHER, 6)).toBe('ok');
    await age(1, 25);
    expect(await send(PLAYER, 7)).toBe('ok');
  });

  it('takes 100 for the site in a rolling 24 hours; a deleted one frees its place', async () => {
    await db.query(
      `insert into player_messages (id, player_id, kind, body, place, version, user_agent, screen)
       select ('00000000-0000-0000-0001-' || lpad(n::text, 12, '0'))::uuid, $1, 'bug', 'x', '', '',
              '', '' from generate_series(1, 99) n`,
      [OTHER],
    );
    expect(await send(PLAYER, 1)).toBe('ok');
    expect(await send(PLAYER, 2)).toBe('full');
    expect(await send(PLAYER, 1)).toBe('ok');
    await remove(1);
    expect(await send(PLAYER, 2)).toBe('ok');
    await age(2, 25);
    expect(await send(PLAYER, 3)).toBe('ok');
  });

  it('keeps one row for one id, and refuses another player’s without naming them', async () => {
    expect(await send(PLAYER, 1)).toBe('ok');
    expect(await send(PLAYER, 1, 'changed')).toBe('ok');
    await expect(send(OTHER, 1)).rejects.toThrow(/^id already used$/);
    expect((await stored()).map((m) => [m.player_id, m.body])).toEqual([[PLAYER, WORDS]]);
  });

  it('refuses empty, blank, too long and unknown kinds, also written straight to the table', async () => {
    const direct = (body: string, kind = 'bug', answer: string | null = null) =>
      db.query(
        `insert into player_messages
           (id, player_id, kind, body, place, version, user_agent, screen, answer)
         values ($1, $2, $3, $4, '', '', '', '', $5)`,
        [id(9), PLAYER, kind, body, answer],
      );
    const bad = ['', '  \n\t\r\n ', 'x'.repeat(1001)];
    for (const body of bad) {
      await expect(send(PLAYER, 1, body)).rejects.toThrow(/player_messages_body_check/);
      await db.exec('savepoint d');
      await expect(direct(body)).rejects.toThrow(/player_messages_body_check/);
      await db.exec('rollback to savepoint d');
    }
    await expect(send(PLAYER, 1, WORDS, 'praise')).rejects.toThrow(/player_messages_kind_check/);
    await db.exec('savepoint d');
    await expect(direct(WORDS, 'bug', 'a'.repeat(501))).rejects.toThrow(/answer_check/);
    await db.exec('rollback to savepoint d');
    expect(await stored()).toEqual([]);
    expect(await send(PLAYER, 1, ` \n${'x'.repeat(1000)}\n `)).toBe('ok');
    expect((await stored())[0]?.body).toBe('x'.repeat(1000));
  });

  it('cuts what comes along by itself', async () => {
    const long = 'z'.repeat(500);
    await as(PLAYER, 'aal1', SEND, [id(1), 'idea', WORDS, long, long, long, long]);
    await as(PLAYER, 'aal1', SEND, [id(2), 'other', WORDS, null, null, null, null]);
    const [cut, none] = await stored();
    expect(
      [cut?.place, cut?.version, cut?.user_agent, cut?.screen].map((s) => String(s).length),
    ).toEqual([60, 32, 300, 20]);
    expect([none?.place, none?.version, none?.user_agent, none?.screen]).toEqual(['', '', '', '']);
  });
});

describe('reading, closing and deleting', () => {
  const COLUMNS = [
    'answer',
    'body',
    'closed_at',
    'created_at',
    'id',
    'kind',
    'place',
    'screen',
    'user_agent',
    'version',
  ];
  beforeEach(async () => {
    await send(PLAYER, 1);
    await send(OTHER, 2);
    await send(PLAYER, 3);
    await db.query(
      `update player_messages set created_at = now() - make_interval(hours => 4 - right(id::text, 1)::int)`,
    );
  });

  it('a player gets their own, newest first; the keeper all, open first, with names', async () => {
    const own = await mine(PLAYER);
    expect(own.map((m) => m.id)).toEqual([id(3), id(1)]);
    expect(Object.keys(own[0] ?? {}).sort()).toEqual(COLUMNS);
    await close(3, ' Fixed. ');
    const all = await theirs();
    expect(all.map((m) => [m.id, m.name])).toEqual([
      [id(2), 'Chen'],
      [id(1), 'Basma'],
      [id(3), 'Basma'],
    ]);
    expect(Object.keys(all[0] ?? {}).sort()).toEqual([...COLUMNS, 'name'].sort());
    expect((await mine(PLAYER))[0]?.answer).toBe('Fixed.');
  });

  it('closing again corrects the answer and keeps the date; a blank one is none', async () => {
    await close(1, 'first');
    await db.query(`update player_messages set closed_at = '2026-01-02T00:00:00Z' where id = $1`, [
      id(1),
    ]);
    for (const [given, kept] of [
      ['second', 'second'],
      ['  \n', null],
      [null, null],
    ] as const) {
      await close(1, given);
      const m = (await stored())[0];
      expect(m?.answer).toBe(kept);
      expect(m?.closed_at).toEqual(new Date('2026-01-02T00:00:00Z'));
    }
    await expect(close(1, 'a'.repeat(501))).rejects.toThrow(/answer_check/);
  });

  it('logs the act and the sender, never the words; a gone message says so', async () => {
    await close(1, 'a private answer');
    await remove(1);
    expect(await actions()).toEqual([
      { action: 'close_message', target_id: PLAYER, note: null },
      { action: 'delete_message', target_id: PLAYER, note: null },
    ]);
    for (const gone of [() => close(1, 'x'), () => remove(1)])
      await expect(gone()).rejects.toMatchObject({ code: 'P0002', message: 'no such message' });
    expect(await actions()).toHaveLength(2);
    expect((await stored()).map((m) => m.id)).toEqual([id(2), id(3)]);
  });
});
