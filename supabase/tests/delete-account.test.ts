import type { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { preparedDatabase } from './database.ts';

// Take your data and leave (task 10.2, #500): deleting an account removes every row of theirs,
// and what their friends see keeps working.

const A = '00000000-0000-0000-0000-0000000000a1';
const B = '00000000-0000-0000-0000-0000000000b2';
const C = '00000000-0000-0000-0000-0000000000c3';

let db: PGlite;

async function as<T = unknown>(userId: string | null, sql: string, params: unknown[] = []) {
  await db.exec('savepoint stmt');
  await db.exec('set role authenticated');
  await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId ?? '']);
  try {
    const r = await db.query(sql, params);
    await db.exec('release savepoint stmt');
    return (Object.values((r.rows[0] ?? {}) as object)[0] ?? null) as T;
  } catch (e) {
    await db.exec('rollback to savepoint stmt');
    throw e;
  } finally {
    await db.exec('reset role');
  }
}
const count = async (sql: string, params: unknown[] = []) =>
  (await db.query(sql, params)).rows.length;

beforeAll(async () => {
  db = await preparedDatabase();
  // A is the project's first account (an inviter); B and C come after.
  for (const [id, name] of [
    [A, 'Adam'],
    [B, 'Basma'],
    [C, 'Chen'],
  ]) {
    await db.query('insert into auth.users (id, email) values ($1, $2)', [id, `${name}@x.com`]);
    await db.query('update profiles set display_name = $2 where id = $1', [id, name]);
  }
});

beforeEach(async () => {
  await db.exec('begin');
  // A is friends with B and with C; B has left each of the things a friend sees.
  await db.query(
    `insert into friendships (low, high, asked_by, accepted_at)
     values ($1, $2, $1, now()), ($1, $3, $1, now())`,
    [A, B, C],
  );
  await db.query(`insert into fellowship_feed (user_id, kind, detail) values ($1, 'streak', '7')`, [
    B,
  ]);
  await db.query(`insert into fellowship_feed (user_id, kind, detail) values ($1, 'streak', '9')`, [
    C,
  ]);
  await db.query(`insert into home_notes (visitor_id, host_id, note) values ($1, $2, 'tea')`, [
    B,
    A,
  ]);
  await db.query(
    `insert into challenges (kind, from_id, to_id, from_score)
     values ((select kind from round_kinds limit 1), $1, $2, 100)`,
    [B, A],
  );
  await db.query(
    `insert into gifts (from_id, to_id, item_id, price) values ($1, $2, 'cloak', 180)`,
    [B, A],
  );
  await db.query(
    `insert into trades (from_id, to_id, key, give, want)
     values ($1, $2, gen_random_uuid(), 'tarboosh', 'sunhat'),
            ($2, $1, gen_random_uuid(), 'vest', 'robe')`,
    [B, A],
  );
  await db.query(
    `insert into homes (user_id, layout) select id, home_starter() from auth.users where id in ($1, $2)`,
    [B, C],
  );
});
afterEach(() => db.exec('rollback'));

describe('delete_my_account (#500)', () => {
  it('removes the caller’s login and every row of theirs, and no one else’s', async () => {
    await as(B, 'select delete_my_account()');
    expect(await count('select 1 from auth.users where id = $1', [B])).toBe(0);
    expect(await count('select 1 from auth.users where id in ($1, $2)', [A, C])).toBe(2);
    expect(await count('select 1 from profiles where id = $1', [B])).toBe(0);
    for (const t of ['wallets', 'homes', 'fellowship_feed', 'friend_codes']) {
      expect(await count(`select 1 from ${t} where user_id = $1`, [B]), t).toBe(0);
    }
    expect(await count('select 1 from home_notes where visitor_id = $1', [B])).toBe(0);
    expect(await count('select 1 from friendships where $1 in (low, high)', [B])).toBe(0);
    expect(await count('select 1 from friendships where $1 in (low, high)', [A])).toBe(1);
  });

  it('removes a player’s bets, and no one else’s (#1911)', async () => {
    await expect(
      db.query(
        `insert into bets (user_id, key, goal_minutes, first_day)
         select id, gen_random_uuid(), 15, current_date from auth.users where id in ($1, $2)`,
        [B, C],
      ),
    ).resolves.toMatchObject({ affectedRows: 2 });
    await as(B, 'select delete_my_account()');
    expect(await count('select 1 from bets where user_id = $1', [B])).toBe(0);
    expect(await count('select 1 from bets where user_id = $1', [C])).toBe(1);
  });

  it('removes a player’s swaps with the merchant, and no one else’s (#1949)', async () => {
    await expect(
      db.query(
        `insert into merchant_swaps (user_id, day, gave, got, fee)
         select id, current_date, 'tarboosh', 'sunhat', 10 from auth.users where id in ($1, $2)`,
        [B, C],
      ),
    ).resolves.toMatchObject({ affectedRows: 2 });
    await as(B, 'select delete_my_account()');
    expect(await count('select 1 from merchant_swaps where user_id = $1', [B])).toBe(0);
    expect(await count('select 1 from merchant_swaps where user_id = $1', [C])).toBe(1);
  });

  it('removes a player’s songbook and claims; their fixes and songs stay, anonymized', async () => {
    const v = 'AAAAAAAAAAA';
    await db.query(`insert into songs (video_id, title, created_by) values ($1, 'x', $2)`, [v, B]);
    await db.query(`insert into songbook (user_id, video_id) values ($1, $2)`, [B, v]);
    await db.query(`insert into songbook_lines (user_id, video_id, line) values ($1, $2, 0)`, [
      B,
      v,
    ]);
    await db.query(`insert into song_claims (user_id, day, video_id) values ($1, now(), $2)`, [
      B,
      v,
    ]);
    await db.query(
      `insert into song_fixes (video_id, line, word, before, after, user_id, undone_at, undone_by)
       values ($1, 0, 0, 'a', 'b', $2, now(), $2)`,
      [v, B],
    );
    await db.query(`insert into song_pastes (video_id, user_id) values ($1, $2)`, [v, B]);
    await as(B, 'select delete_my_account()');
    for (const t of ['songbook', 'songbook_lines', 'song_claims', 'song_pastes'])
      expect(await count(`select 1 from ${t}`), t).toBe(0);
    expect(await count('select 1 from songs where created_by is null')).toBe(1);
    expect(
      await count('select 1 from song_fixes where user_id is null and undone_by is null'),
    ).toBe(1);
  });

  it('takes the player’s messages with it; another’s stay (#1514)', async () => {
    await expect(
      db.query(
        `insert into player_messages (id, player_id, kind, body, place, version, user_agent, screen)
         select gen_random_uuid(), id, 'bug', 'x', '', '', '', '' from auth.users where id in ($1, $2)`,
        [B, C],
      ),
    ).resolves.toMatchObject({ affectedRows: 2 });
    await as(B, 'select delete_my_account()');
    expect((await db.query('select player_id from player_messages')).rows).toEqual([
      { player_id: C },
    ]);
  });

  it('is only for a signed-in player: no one else’s account, no anonymous call', async () => {
    await expect(as(null, 'select delete_my_account()')).rejects.toThrow(/not signed in/);
    await db.exec('savepoint anon');
    await db.exec('set role anon');
    await expect(db.query('select delete_my_account()')).rejects.toThrow(/permission denied/);
    await db.exec('rollback to savepoint anon');
    await db.exec('reset role');
    expect(await count('select 1 from auth.users')).toBe(3);
  });

  it('every column naming a login deletes with it (the invite’s “used by” is set null)', async () => {
    const refs = (await db.query(
      `select conrelid::regclass::text as t, a.attname as col, confdeltype as how
       from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
       where confrelid = 'auth.users'::regclass and contype = 'f' order by 1, 2`,
    )) as { rows: { t: string; col: string; how: string }[] };
    expect(refs.rows.length).toBeGreaterThan(20);
    const notCascading = refs.rows
      .filter((r) => r.how !== 'c')
      .map((r) => `${r.t}.${r.col}:${r.how}`);
    // A player's fixes and the songs they started stay, anonymized.
    expect(notCascading).toEqual([
      'invites.used_by:n',
      'song_fixes.undone_by:n',
      'song_fixes.user_id:n',
      'songs.created_by:n',
    ]);
  });

  it('a friend’s shelf, feed, visits, challenges, notes and gifts still work', async () => {
    await as(B, 'select delete_my_account()');
    const cards = await as<{ id: string }[]>(A, 'select fellowship()');
    expect(cards.map((c) => c.id).sort()).toEqual([A, C]);
    const feed = await as<{ user_id?: string; id?: string }[]>(A, 'select fellowship_feed()');
    expect(feed.length).toBeGreaterThan(0);
    expect(JSON.stringify(feed)).not.toContain(B);
    expect(await as(A, 'select my_notes()')).toEqual([]);
    expect(await as(A, 'select my_challenges()')).toEqual([]);
    expect(await as(A, 'select my_gifts()')).toEqual([]);
    expect(await as(A, 'select my_trades()')).toEqual([]);
    expect(await count('select 1 from trades')).toBe(0);
    expect(await as(A, 'select home_of($1)', [B])).toBeNull();
    // C is still a friend, and their room still opens.
    expect(await as(A, 'select home_of($1)', [C])).not.toBeNull();
  });

  it('an invite link the player made stops working; one they used keeps its row', async () => {
    const code = await as<string>(A, 'select make_invite()');
    const used = await as<string>(A, 'select make_invite()');
    await db.query('select claim_invite($1)', [used]);
    await db.query('select finish_invite($1, $2)', [used, B]);
    expect((await db.query('select invite_open($1) as o', [code])).rows).toEqual([{ o: true }]);
    await as(A, 'select delete_my_account()');
    expect((await db.query('select invite_open($1) as o', [code])).rows).toEqual([{ o: false }]);
    expect(await count('select 1 from invites')).toBe(0);
    // B's friend, A, is gone; B's own "used" link is A's, so it went with A.
    await as(B, 'select delete_my_account()');
  });
});

describe('the request to join the testing goes with the account (#1166)', () => {
  const asked = async () =>
    (
      await db.query<{ email: string }>('select email from testing_requests order by email')
    ).rows.map((r) => r.email);
  const ask = (email: string) =>
    db.query('select request_testing($1, $2, null)', ['Someone', email]);

  it('the player’s own delete takes it, whatever the case of the address; others stay', async () => {
    await ask('BASMA@X.COM');
    await ask('other@x.com');
    await as(B, 'select delete_my_account()');
    expect(await asked()).toEqual(['other@x.com']);
  });

  it('a player who never asked, or has no email, deletes as before', async () => {
    await ask('other@x.com');
    await db.query('update auth.users set email = null where id = $1', [C]);
    await as(B, 'select delete_my_account()');
    await as(C, 'select delete_my_account()');
    expect(await count('select 1 from auth.users where id in ($1, $2)', [B, C])).toBe(0);
    expect(await asked()).toEqual(['other@x.com']);
  });

  it('the keeper’s delete takes it too, by a role that can’t touch the requests', async () => {
    await ask('ann@example.com');
    await ask('other@x.com');
    await db.query('update auth.users set email = $2 where id = $1', [B, 'Ann@Example.com']);
    // As Supabase's Auth server deletes (the dashboard, and api/admin.ts through it).
    await db.exec(`create role auth_server nologin;
      grant usage on schema auth to auth_server;
      grant select, delete on auth.users to auth_server;
      set role auth_server`);
    await db.query('delete from auth.users where id = $1', [B]);
    await db.exec('reset role');
    expect(await asked()).toEqual(['other@x.com']);
  });
});
