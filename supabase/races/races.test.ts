// Calls that overlap, on a real Postgres with two connections (#1091, ADR 0075): PGlite has one.
// Run with RACES_DATABASE_URL set (docs/process/CI.md). Each run makes its own database and drops it.
// The order is fixed, not left to luck: A calls and holds its transaction, B calls and is seen
// waiting, A goes on, and then we look.
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..');
const server = process.env.RACES_DATABASE_URL;
const database = `races_${process.pid}_${Date.now()}`;
const PAUSE = 4242; // the advisory lock a test holds to stop a call half way

const open: pg.Client[] = [];
async function connect(url: string) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  return client;
}
function url() {
  const u = new URL(server ?? '');
  u.pathname = `/${database}`;
  return u.href;
}
/** A connection as the server's owner, for setting up and looking. */
let db: pg.Client;
/** A connection as a signed-in player (or an admin past the second factor). */
async function as(uid: string) {
  const client = await connect(url());
  open.push(client);
  await client.query(
    `select set_config('request.jwt.claim.sub', $1, false),
            set_config('request.jwt.claims', '{"aal":"aal2"}', false)`,
    [uid],
  );
  await client.query('set role authenticated');
  return client;
}

async function rows<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
  return (await db.query(sql, params)).rows as T[];
}
const one = async (sql: string, params: unknown[] = []) =>
  Object.values((await rows(sql, params))[0] ?? {})[0];

async function player() {
  const id = randomUUID();
  await rows(`insert into auth.users (id, email) values ($1, $2)`, [id, `${id}@x.com`]);
  await rows(`insert into wallets (user_id) values ($1) on conflict do nothing`, [id]);
  return id;
}
/** The player's own date, as the functions read it. */
async function today(uid: string) {
  await rows(`select set_config('request.jwt.claim.sub', $1, false)`, [uid]);
  return one(`select public.player_today()::text`);
}

/** Starts a call and returns once it waits for a lock, or has already finished. */
async function start(client: pg.Client, sql: string, params: unknown[] = []) {
  const { processID } = client as unknown as { processID: number };
  let done = false;
  const result = client
    .query(sql, params)
    .then(
      () => 'ok',
      (e: Error) => e.message,
    )
    .finally(() => (done = true));
  const until = Date.now() + 10_000;
  while (!done) {
    const waiting = await one(
      `select count(*)::int from pg_stat_activity where pid = $1 and wait_event_type = 'Lock'`,
      [processID],
    );
    if (waiting) return { waited: true, result };
    if (Date.now() > until) throw new Error(`neither waiting nor done: ${sql}`);
  }
  return { waited: false, result };
}

/** A calls inside an open transaction, B calls, A commits. What B's call answered. */
async function overlap(
  a: pg.Client,
  first: [string, unknown[]?],
  b: pg.Client,
  second: [string, unknown[]?] = first,
  between: () => Promise<unknown> = async () => {},
) {
  await a.query('begin');
  await a.query(...first);
  await between();
  const call = await start(b, ...second);
  await a.query('commit');
  return { waited: call.waited, answer: await call.result };
}

/** A is stopped by a trigger just after its write to `table`, B calls, then both go on. */
async function paused(
  table: string,
  when: string,
  a: pg.Client,
  first: [string, unknown[]?],
  b: pg.Client,
  second: [string, unknown[]?],
  timing = 'after',
) {
  await rows(`create or replace function public.races_pause() returns trigger language plpgsql
    as $$ begin perform pg_advisory_xact_lock(${PAUSE}); return new; end $$`);
  await rows(`create trigger races_pause ${timing} ${when} execute function public.races_pause()`);
  try {
    await rows(`select pg_advisory_lock(${PAUSE})`);
    const one = await start(a, ...first);
    const two = await start(b, ...second);
    await rows(`select pg_advisory_unlock(${PAUSE})`);
    return { waited: one.waited && two.waited, answers: [await one.result, await two.result] };
  } finally {
    await rows(`select pg_advisory_unlock_all()`);
    await rows(`drop trigger races_pause on ${table}`);
  }
}

beforeAll(async () => {
  // A missing server fails the run; it is never skipped.
  if (!server) throw new Error('RACES_DATABASE_URL is not set: these tests need a real Postgres');
  const owner = await connect(server);
  await owner.query(`create database ${database}`);
  await owner.end();
  db = await connect(url());
  // Roles belong to the whole server, so they may be there from an earlier run.
  const shim = readFileSync(join(root, 'tests', 'supabase-shim.sql'), 'utf8').replace(
    /^create role (\w+) nologin;$/gm,
    'do $$$$ begin create role $1 nologin; exception when duplicate_object then null; end $$$$;',
  );
  await db.query(shim);
  const dir = join(root, 'migrations');
  for (const f of readdirSync(dir).sort())
    if (f.endsWith('.sql')) await db.query(readFileSync(join(dir, f), 'utf8'));
});
afterEach(async () => {
  await Promise.all(open.splice(0).map((c) => c.end()));
});
afterAll(async () => {
  if (!db) return;
  await db.end();
  const owner = await connect(server ?? '');
  await owner.query(`drop database ${database} with (force)`);
  await owner.end();
});

describe('two calls at once', () => {
  it('one missed day takes one shield, not two', async () => {
    const uid = await player();
    await rows(`update wallets set streak_shields = 2 where user_id = $1`, [uid]);
    await rows(
      `insert into daily_activity (user_id, day, minutes, goal_reached)
       values ($1, $2::date - 2, 30, true)`,
      [uid, await today(uid)],
    );
    const b = await overlap(await as(uid), ['select today_status()'], await as(uid));
    expect(b.answer).toBe('ok');
    expect(await one(`select streak_shields from wallets where user_id = $1`, [uid])).toBe(1);
    expect(b.waited).toBe(true);
  });

  it('a story switched off beside a payment keeps the paid contract', async () => {
    const uid = await player();
    await rows(`insert into subject_progress (user_id, subject_id, xp) values ($1, 'morse', 10)`, [
      uid,
    ]);
    const b = await as(uid);
    await b.query('select todays_contracts()');
    // A plain payment, with no wallet lock: only the delete’s own guard protects the row.
    const a = await connect(url());
    open.push(a);
    const call = await overlap(
      a,
      [
        `update daily_contracts set paid_gold = 10, paid_at = now() where user_id = $1 and slot = 2`,
        [uid],
      ],
      b,
      [`select set_subject('morse', false)`],
    );
    expect(call.answer).toBe('ok');
    expect(
      await one(
        `select count(*)::int from daily_contracts where user_id = $1 and paid_gold is not null`,
        [uid],
      ),
    ).toBe(1);
    expect(call.waited).toBe(true);
  });

  it('a new player’s board beside their first save keeps all 3 contracts', async () => {
    const uid = await player();
    const b = await overlap(
      await as(uid),
      [`select save_session('morse', gen_random_uuid(), null, '[]', '[]', 10, 1)`],
      await as(uid),
      ['select todays_contracts()'],
    );
    expect(b.answer).toBe('ok');
    expect(await one(`select count(*)::int from daily_contracts where user_id = $1`, [uid])).toBe(
      3,
    );
    expect(b.waited).toBe(true);
  });

  /** Friends of `uid`, and a scored round for each of them and for `uid`. */
  async function friends(uid: string, count: number) {
    const all = [uid];
    for (let i = 0; i < count; i++) {
      const other = await player();
      await rows(
        `insert into friendships (low, high, asked_by, accepted_at)
         values (least($1::uuid, $2), greatest($1::uuid, $2), $1, now())`,
        [uid, other],
      );
      all.push(other);
    }
    const kind = await one(`select kind from round_kinds order by kind limit 1`);
    const round = new Map<string, string>();
    for (const id of all) {
      const session = randomUUID();
      await rows(
        `insert into saved_sessions (user_id, session_id, subject_id) values ($1, $2, 'morse')`,
        [id, session],
      );
      await rows(
        `insert into round_scores (user_id, session_id, kind, score) values ($1, $2, $3, 1)`,
        [id, session, kind],
      );
      round.set(id, session);
    }
    return { others: all.slice(1), round, kind };
  }
  const challenged = (
    from: string,
    to: string,
    round: Map<string, string>,
  ): [string, unknown[]] => ['select send_challenge($1, $2)', [to, round.get(from)]];
  const sent = (from: string, to: string, kind: unknown, n: number) =>
    rows(
      `insert into challenges (kind, from_id, to_id, from_score)
       select $1, $2, $3, 1 from generate_series(1, $4)`,
      [kind, from, to, n],
    );

  it('two friends challenging each other at once can’t pass the 3 open a pair', async () => {
    const me = await player();
    const { others, round, kind } = await friends(me, 1);
    const you = others[0] as string;
    await sent(me, you, kind, 2);
    const b = await overlap(
      await as(me),
      challenged(me, you, round),
      await as(you),
      challenged(you, me, round),
    );
    expect(b.answer).toBe('too many open challenges');
    expect(
      await one(`select count(*)::int from challenges where from_id in ($1, $2)`, [me, you]),
    ).toBe(3);
    expect(b.waited).toBe(true);
  });

  it('challenges to two friends at once can’t pass the 10 a day', async () => {
    const me = await player();
    const { others, round, kind } = await friends(me, 3);
    const [x, y, z] = others as [string, string, string];
    await sent(me, x, kind, 9);
    const b = await overlap(
      await as(me),
      challenged(me, y, round),
      await as(me),
      challenged(me, z, round),
    );
    expect(b.answer).toBe("that's enough for today");
    expect(await one(`select count(*)::int from challenges where from_id = $1`, [me])).toBe(10);
    expect(b.waited).toBe(true);
  });

  it('two friends who queue behind one lock don’t deadlock each other', async () => {
    const me = await player();
    const { others, round } = await friends(me, 1);
    const [low, high] = [me, others[0] as string].sort() as [string, string];
    const key = `hashtextextended('challenge:' || $1::text, 0)`;
    await rows(`select pg_advisory_lock(${key})`, [low]);
    const first = await start(await as(low), ...challenged(low, high, round));
    const second = await start(await as(high), ...challenged(high, low, round));
    await rows(`select pg_advisory_unlock(${key})`, [low]);
    expect([await first.result, await second.result]).toEqual(['ok', 'ok']);
    expect(first.waited && second.waited).toBe(true);
  });

  it('two asks for the last speech check: one gets it (ADR 0078)', async () => {
    const [first, second] = [await player(), await player()];
    // Failures here are left to the expectations below, on a database from before 0078 too.
    await rows(`update speech_pool set checks = 1, given_at = now()`).catch(() => {});
    const call: [string] = ['select claim_speech_check()'];
    const b = await overlap(await as(first), call, await as(second));
    expect(b.waited).toBe(true);
    const asks = await rows(
      `select user_id, given from speech_asks where user_id in ($1, $2) order by given desc`,
      [first, second],
    ).catch((e: Error) => e.message);
    expect(asks).toEqual([
      { user_id: first, given: true },
      { user_id: second, given: false },
    ]);
  });

  it.each([
    ['two tabs finishing Pairs at once pay once', false, [10, 0]],
    ['one game of Pairs sent twice at once answers 10 both times and pays once', true, [10, 10]],
  ])('%s (#1913)', async (_, sameKey, paid) => {
    const uid = await player();
    await rows(`create table if not exists pairs_answers (n serial, who uuid, a jsonb);
      grant all on pairs_answers, pairs_answers_n_seq to authenticated`);
    const key = randomUUID();
    const finish = (k: string): [string, unknown[]] => [
      `insert into pairs_answers (who, a) values ($2, finish_pairs($1))`,
      [k, uid],
    ];
    const b = await overlap(
      await as(uid),
      finish(key),
      await as(uid),
      finish(sameKey ? key : randomUUID()),
    );
    expect(b.answer).toBe('ok');
    const answers = await rows(
      `select (a->>'paid')::int as paid from pairs_answers where who = $1 order by n`,
      [uid],
    );
    expect(answers.map((r) => r.paid)).toEqual(paid);
    expect(await one(`select gold from wallets where user_id = $1`, [uid])).toBe(10);
    expect(b.waited).toBe(true);
  });

  it('a gift sent twice with one key pays once; another key pays again', async () => {
    const admin = await player();
    const uid = await player();
    await rows(`insert into admins (user_id) values ($1)`, [admin]);
    const gift = (key: string): [string, unknown[]] => [
      `select admin_gift($1, 100, 5, 'bug', $2)`,
      [uid, key],
    ];
    const key = randomUUID();
    const a = await as(admin);
    const b = await overlap(a, gift(key), await as(admin));
    expect(b.answer).toBe('ok');
    expect(await one(`select gold from wallets where user_id = $1`, [uid])).toBe(100);
    expect(b.waited).toBe(true);
    await a.query(...gift(randomUUID()));
    expect(await one(`select gold from wallets where user_id = $1`, [uid])).toBe(200);
    expect(await one(`select count(*)::int from admin_actions where target_id = $1`, [uid])).toBe(
      2,
    );
  });
});

describe('calls that lock the same rows don’t deadlock', () => {
  it('opening a chest beside buying the item inside it', async () => {
    const uid = await player();
    await rows(`update wallets set gold = 100000 where user_id = $1`, [uid]);
    const item = await one(
      `select id from items where chest_item(milestone, kind) and kind <> 'functional' order by id limit 1`,
    );
    // Today's wares and the chest's draw are fixed: only this item is left to own.
    await rows(`create or replace function public.market_stock(p_day date) returns text[]
      language sql stable set search_path = '' as $$ select array['${String(item)}'] $$`);
    await rows(
      `insert into owned_items (user_id, item_id, source)
       select $1, id, 'chest' from items where chest_item(milestone, kind) and id <> $2`,
      [uid, item],
    );
    await rows(`update chest_drops set gear_chance = 1, shield_chance = 0`);
    const chest = await one(
      `insert into chests (user_id, kind, source, source_key)
       select $1, kind, 'trial', 'races' from chest_drops order by kind limit 1 returning id`,
      [uid],
    );
    const { waited, answers } = await paused(
      'owned_items',
      `insert on owned_items for each row when (new.source = 'chest')`,
      await as(uid),
      ['select open_chest($1)', [chest]],
      await as(uid),
      ['select buy_item($1)', [item]],
    );
    expect(answers).toEqual(['ok', 'already owned']);
    expect(waited).toBe(true);
  });

  const save: [string, unknown[]] = [
    `select save_session('morse', gen_random_uuid(), null, '[]', '[]', 0, 1)`,
    [],
  ];

  it('the contract board beside a save that pays the same contract', async () => {
    const uid = await player();
    await rows(`insert into subject_progress (user_id, subject_id, xp) values ($1, 'morse', 10)`, [
      uid,
    ]);
    const a = await as(uid);
    await a.query('select todays_contracts()');
    await rows(`insert into daily_activity (user_id, day, minutes) values ($1, $2, 300)`, [
      uid,
      await today(uid),
    ]);
    await rows(
      `insert into subject_events (user_id, day, subject_id, kind, count)
       values ($1, $2, 'morse', 'session', 100)`,
      [uid, await today(uid)],
    );
    const { waited, answers } = await paused(
      'daily_contracts',
      'update on daily_contracts for each row',
      a,
      ['select todays_contracts()'],
      await as(uid),
      save,
    );
    expect(answers).toEqual(['ok', 'ok']);
    expect(waited).toBe(true);
  });

  it('two saves of one subject, one with its state and one without', async () => {
    const uid = await player();
    const { waited, answers } = await paused(
      'subject_progress',
      'insert or update on subject_progress for each row',
      await as(uid),
      [`select save_session('morse', gen_random_uuid(), '{}', '[]', '[]', 10, 1)`],
      await as(uid),
      save,
    );
    expect(answers).toEqual(['ok', 'ok']);
    expect(waited).toBe(true);
  });

  it('the achievements screen beside a save that earns the same one', async () => {
    const uid = await player();
    await rows(
      `insert into daily_activity (user_id, day, minutes) values ($1, $2::date - 10, 1000)`,
      [uid, await today(uid)],
    );
    const { waited, answers } = await paused(
      'player_achievements',
      'insert on player_achievements for each row',
      await as(uid),
      ['select my_achievements()'],
      await as(uid),
      save,
    );
    expect(answers).toEqual(['ok', 'ok']);
    expect(waited).toBe(true);
  });

  it('two stories switched off at once: one is refused, so one stays on', async () => {
    const uid = await player();
    const b = await overlap(await as(uid), [`select set_subject('morse', false)`], await as(uid), [
      `select set_subject('arabic', false)`,
    ]);
    expect(b.answer).toBe('at least one story stays on');
    expect(await one(`select subjects_off from profiles where id = $1`, [uid])).toEqual(['morse']);
    expect(b.waited).toBe(true);
  });

  it('a story switched off beside a save that pays one of its contracts', async () => {
    const uid = await player();
    await rows(`insert into subject_progress (user_id, subject_id, xp) values ($1, 'morse', 10)`, [
      uid,
    ]);
    const b = await as(uid);
    await b.query('select todays_contracts()');
    await rows(
      `insert into subject_events (user_id, day, subject_id, kind, count)
       select $1, $2, 'morse', t.kind, 100 from contract_templates t
       where t.subject_id = 'morse' group by t.kind`,
      [uid, await today(uid)],
    );
    const { waited, answers } = await paused(
      'daily_contracts',
      'update on daily_contracts for each row',
      await as(uid),
      save,
      b,
      [`select set_subject('morse', false)`],
    );
    expect(answers).toEqual(['ok', 'ok']);
    expect(
      await one(
        `select count(*)::int from daily_contracts where user_id = $1 and paid_gold is not null`,
        [uid],
      ),
    ).toBe(2);
    expect(waited).toBe(true);
  });

  it('a new goal that pays the daily chest beside a story switched off', async () => {
    const uid = await player();
    await rows(`insert into daily_activity (user_id, day, minutes) values ($1, $2, 30)`, [
      uid,
      await today(uid),
    ]);
    const { waited, answers } = await paused(
      'profiles',
      'update of daily_goal_minutes on profiles for each row',
      await as(uid),
      ['select set_daily_goal(5)'],
      await as(uid),
      [`select set_subject('morse', false)`],
    );
    expect(answers).toEqual(['ok', 'ok']);
    expect(waited).toBe(true);
  });

  it.each([
    ['a player’s 6th message', 4, 0],
    ['the site’s 101st message', 0, 99],
  ])('%s, beside the one before it, is not written', async (_, own, others) => {
    await rows(`delete from player_messages`);
    const uid = await player();
    const other = await player();
    const fill = (who: string, n: number) =>
      rows(
        `insert into player_messages (id, player_id, kind, body, place, version, user_agent, screen)
         select gen_random_uuid(), $1, 'bug', 'x', '', '', '', '' from generate_series(1, $2::int)`,
        [who, n],
      );
    await fill(uid, own);
    await fill(other, others);
    const send = `select send_message($1, 'bug', 'x', '', '', '', '')`;
    const a = await as(uid);
    // The player's cap takes the same player twice; the site's, one with room of their own.
    const b = await as(own ? uid : await player());
    await a.query('begin');
    await a.query(send, [randomUUID()]);
    const call = await start(b, send, [randomUUID()]);
    await a.query('commit');
    expect(call.waited).toBe(true);
    expect(await call.result).toBe('ok');
    expect(await one(`select count(*)::int from player_messages`)).toBe(own + others + 1);
  });
});

describe('buying a chest (#1897)', () => {
  const buy = (key: string): [string, unknown[]] => [`select buy_chest('wooden', $1)`, [key]];
  async function buyer(gold: number) {
    const uid = await player();
    await rows(`update wallets set gold = $2 where user_id = $1`, [uid, gold]);
    return uid;
  }
  const chests = (uid: string) =>
    one(`select count(*)::int from chests where user_id = $1 and source = 'market'`, [uid]);

  it('one key sent twice at once pays once', async () => {
    const uid = await buyer(1000);
    const b = await overlap(await as(uid), buy(randomUUID()), await as(uid));
    expect(b.answer).toBe('ok');
    expect(await chests(uid)).toBe(1);
    expect(
      await one(
        `select (w.gold = 1000 - 60 + (c.contents->>'gold')::int + (c.contents->>'item_gold')::int
                   + (c.contents->>'shield_gold')::int)
         from wallets w join chests c using (user_id) where w.user_id = $1`,
        [uid],
      ),
    ).toBe(true);
    expect(b.waited).toBe(true);
  });

  it('two keys at once with gold for one sell one', async () => {
    const uid = await buyer(60);
    // Nothing in the chest pays enough for another.
    await rows(`update chest_drops set gear_chance = 0, shield_chance = 0`);
    const b = await overlap(await as(uid), buy(randomUUID()), await as(uid), buy(randomUUID()));
    expect(b.answer).toBe('too little gold');
    expect(await chests(uid)).toBe(1);
    expect(b.waited).toBe(true);
  });

  it('two keys at once with one chest left today sell one', async () => {
    const uid = await buyer(1000);
    await rows(
      `insert into chests (user_id, kind, source, source_key, bought_on)
       select $1, 'wooden', 'market', n::text, $2::date from generate_series(1, 2) n`,
      [uid, await today(uid)],
    );
    const b = await overlap(await as(uid), buy(randomUUID()), await as(uid), buy(randomUUID()));
    expect(b.answer).toBe('enough for today');
    expect(await chests(uid)).toBe(3);
    expect(b.waited).toBe(true);
  });

  /** A player with one item left to own, which every wooden chest now holds. */
  async function oneLeft() {
    const uid = await buyer(100_000);
    const item = await one(
      `select id from items where chest_item(milestone, kind) and kind <> 'functional' order by id limit 1`,
    );
    await rows(`create or replace function public.market_stock(p_day date) returns text[]
      language sql stable set search_path = '' as $$ select array['${String(item)}'] $$`);
    await rows(
      `insert into owned_items (user_id, item_id, source)
       select $1, id, 'chest' from items where chest_item(milestone, kind) and id <> $2`,
      [uid, item],
    );
    await rows(`update chest_drops set gear_chance = 1, shield_chance = 0`);
    return { uid, item };
  }
  const inChest = `insert on owned_items for each row when (new.source = 'chest')`;

  it('a buy beside buy_item of the item in the chest doesn’t deadlock', async () => {
    const { uid, item } = await oneLeft();
    const { waited, answers } = await paused(
      'owned_items',
      inChest,
      await as(uid),
      buy(randomUUID()),
      await as(uid),
      ['select buy_item($1)', [item]],
    );
    expect(answers).toEqual(['ok', 'already owned']);
    expect(waited).toBe(true);
  });

  it('a buy beside open_chest doesn’t deadlock', async () => {
    const { uid } = await oneLeft();
    const earned = await one(
      `insert into chests (user_id, kind, source, source_key)
       values ($1, 'wooden', 'trial', 'races') returning id`,
      [uid],
    );
    const { waited, answers } = await paused(
      'owned_items',
      inChest,
      await as(uid),
      ['select open_chest($1)', [earned]],
      await as(uid),
      buy(randomUUID()),
    );
    expect(answers).toEqual(['ok', 'ok']);
    expect(waited).toBe(true);
  });
});

describe('a bet on yourself (#1911)', () => {
  const bet = (key: string): [string, unknown[]] => [`select place_bet($1)`, [key]];
  const round: [string, unknown[]] = [`select record_progress('morse', 0, 15)`, []];
  async function bettor(gold: number) {
    const uid = await player();
    await rows(`update wallets set gold = $2 where user_id = $1`, [uid, gold]);
    return uid;
  }
  const gold = (uid: string) => one(`select gold from wallets where user_id = $1`, [uid]);
  const bets = (uid: string) => one(`select count(*)::int from bets where user_id = $1`, [uid]);

  it('two keys at once place one bet', async () => {
    const uid = await bettor(1000);
    const b = await overlap(await as(uid), bet(randomUUID()), await as(uid), bet(randomUUID()));
    expect(b.answer).toBe('a bet is on');
    expect([await bets(uid), await gold(uid)]).toEqual([1, 950]);
    expect(b.waited).toBe(true);
  });

  it('one key sent twice at once pays once', async () => {
    const uid = await bettor(1000);
    const b = await overlap(await as(uid), bet(randomUUID()), await as(uid));
    expect(b.answer).toBe('ok');
    expect([await bets(uid), await gold(uid)]).toEqual([1, 950]);
    expect(b.waited).toBe(true);
  });

  it('two saves at once pay a won bet once', async () => {
    const uid = await bettor(0);
    const day = await today(uid);
    await rows(
      `insert into bets (user_id, key, goal_minutes, first_day)
       values ($1, gen_random_uuid(), 15, $2::date - 6)`,
      [uid, day],
    );
    await rows(
      `insert into daily_activity (user_id, day, minutes)
       select $1, $2::date - n, 15 from generate_series(1, 6) n`,
      [uid, day],
    );
    const b = await overlap(await as(uid), round, await as(uid));
    expect(b.answer).toBe('ok');
    // The day’s chest and the bet, once each.
    expect(await gold(uid)).toBe(20 + 75);
    expect(b.waited).toBe(true);
  });

  it('a bet beside a save neither deadlocks nor loses gold', async () => {
    for (const [first, second] of [
      [bet(randomUUID()), round],
      [round, bet(randomUUID())],
    ] as const) {
      const uid = await bettor(50);
      const b = await overlap(await as(uid), first, await as(uid), second);
      expect(b.answer).toBe('ok');
      expect([await bets(uid), await gold(uid)]).toEqual([1, 20]);
      expect(b.waited).toBe(true);
    }
  });

  it.each([
    ['buy_item', 'select buy_item($1)'],
    ['buy_chest', `select buy_chest($1, gen_random_uuid())`],
  ])('a bet beside %s with gold for one never takes the purse below 0', async (name, sql) => {
    await rows(`update chest_drops set gear_chance = 0, shield_chance = 0`);
    for (const betFirst of [true, false]) {
      const uid = await bettor(60);
      // A ware that costs the 60, whatever the day’s stall holds.
      const ware = await one(`select (market_stock($1::date))[1]`, [await today(uid)]);
      await rows(`update items set price = 60 where id = $1`, [ware]);
      const calls: [string, unknown[]][] = [
        bet(randomUUID()),
        [sql, [name === 'buy_item' ? ware : 'wooden']],
      ];
      if (!betFirst) calls.reverse();
      const [first, second] = calls as [[string, unknown[]], [string, unknown[]]];
      const b = await overlap(await as(uid), first, await as(uid), second);
      expect(b.answer).toBe('too little gold');
      expect(await gold(uid)).toBeGreaterThanOrEqual(0);
      expect(b.waited).toBe(true);
    }
  });
});

describe('two saves built on one state (#1698)', () => {
  const round = `save_session_on($1, 'morse', $2, $3, '[]', '[]', 10, 1)`;
  const alone = `save_state_on($1, 'morse', $2, $3)`;

  /** A is stopped after it has decided and before it writes `table`; B saves on the same marks. */
  async function both(call: string, on: string[], uid: string, ids: [string, string]) {
    // A round's first write is its id; a state alone writes the progress row.
    const [table, when] =
      call === round ? ['saved_sessions', 'insert'] : ['subject_progress', 'update'];
    const b = await as(uid);
    const { waited, answers } = await paused(
      table,
      `${when} on ${table} for each row`,
      await as(uid),
      [`select ${call}`, [on, ids[0], '{"n": 1}']],
      b,
      [`create temp table answer as select ${call} as a`, [on, ids[1], '{"n": 2}']],
      'before',
    );
    expect(answers).toEqual(['ok', 'ok']);
    expect(waited).toBe(true);
    return (await b.query('select a from answer')).rows[0].a as Record<string, unknown>;
  }
  const stored = async (uid: string) =>
    (
      await rows(`select state, save_id, xp::int as xp from subject_progress where user_id = $1`, [
        uid,
      ])
    )[0];

  it.each([
    ['two rounds', round, 20],
    ['two states', alone, 0],
  ])('%s: exactly one keeps its state, a round pays both', async (_, call, xp) => {
    // A player with a marked state, and one with no row yet.
    for (const marked of [true, false]) {
      const uid = await player();
      const mark = randomUUID();
      if (marked)
        await rows(
          `insert into subject_progress (user_id, subject_id, state, save_id)
           values ($1, 'morse', '{"n": 0}', $2)`,
          [uid, mark],
        );
      const ids: [string, string] = [randomUUID(), randomUUID()];
      const second = await both(call, marked ? [mark] : [], uid, ids);
      expect(second).toMatchObject({ state_kept: false, save_id: ids[0] });
      expect(await stored(uid)).toEqual({ state: { n: 1 }, save_id: ids[0], xp });
    }
  });

  // No state, so the two share no progress row: only the wallet’s lock holds B back.
  it('leaves out an older answer beside a newer one still being saved', async () => {
    const uid = await player();
    const answered = (day: number) =>
      JSON.stringify([
        {
          item: 'char:K',
          rating: 3,
          reviewed_at: `2026-11-0${day}T10:00:00Z`,
          due: `2026-11-0${day}T10:00:00Z`,
          state: 1,
          card: { day },
          log: {},
        },
      ]);
    const { waited, answer } = await overlap(
      await as(uid),
      [`select save_session('morse', gen_random_uuid(), null, $1, '[]', 0, 0)`, [answered(5)]],
      await as(uid),
      [
        `select save_session_on('{}', 'morse', gen_random_uuid(), null, $1, '[]', 0, 0)`,
        [answered(2)],
      ],
    );
    expect(answer).toBe('ok');
    expect(waited).toBe(true);
    expect(await one(`select card->>'day' from review_cards where user_id = $1`, [uid])).toBe('5');
    expect(await one(`select count(*)::int from review_log where user_id = $1`, [uid])).toBe(1);
  });

  // The old page’s save takes no wallet lock: only the lock on the progress row holds it back.
  it('an old page’s state save waits for a round, and is not written over', async () => {
    const uid = await player();
    const mark = randomUUID();
    await rows(
      `insert into subject_progress (user_id, subject_id, state, save_id)
       values ($1, 'morse', '{"n": 0}', $2)`,
      [uid, mark],
    );
    const { waited, answers } = await paused(
      'saved_sessions',
      'insert on saved_sessions for each row',
      await as(uid),
      [`select ${round}`, [[mark], randomUUID(), '{"n": 1}']],
      await as(uid),
      [`select save_subject_state('morse', '{"n": 2}')`],
      'before',
    );
    expect(answers).toEqual(['ok', 'ok']);
    expect(waited).toBe(true);
    expect((await stored(uid))?.state).toEqual({ n: 2 });
  });

  it('one round sent twice at once counts once', async () => {
    const uid = await player();
    const id = randomUUID();
    const second = await both(round, [], uid, [id, id]);
    expect(second).toMatchObject({ duplicate: true, state_kept: true, save_id: id });
    expect(await stored(uid)).toEqual({ state: { n: 1 }, save_id: id, xp: 10 });
  });
});

describe('the dice table (#1963)', () => {
  const dice = (key: string, stake = 20): [string, unknown[]] => [
    `select throw_dice($1, 'over', $2)`,
    [key, stake],
  ];
  /** A player whose goal is reached today, so the table is open, with `gold`. */
  async function thrower(gold: number) {
    const uid = await player();
    await rows(`update wallets set gold = $2 where user_id = $1`, [uid, gold]);
    await rows(
      `insert into daily_activity (user_id, day, minutes, goal_reached) values ($1, $2, 15, true)`,
      [uid, await today(uid)],
    );
    return uid;
  }
  /** `n` earlier throws of today that lost `stake` each. */
  const lost = async (uid: string, n: number, stake: number) =>
    rows(
      `insert into dice_throws (user_id, key, day, bet, stake, die1, die2, paid)
       select $1, gen_random_uuid(), $2::date, 'under', $3, 6, 6, 0 from generate_series(1, $4)`,
      [uid, await today(uid), stake, n],
    );
  const throws = (uid: string) =>
    one(`select count(*)::int from dice_throws where user_id = $1`, [uid]);
  const gold = (uid: string) => one(`select gold from wallets where user_id = $1`, [uid]);

  it('one key sent twice at once takes one stake and throws once', async () => {
    const uid = await thrower(100);
    const b = await overlap(await as(uid), dice(randomUUID()), await as(uid));
    expect(b.answer).toBe('ok');
    expect(await throws(uid)).toBe(1);
    expect(await gold(uid)).toBe(
      await one(`select 100 - stake + paid from dice_throws where user_id = $1`, [uid]),
    );
    expect(b.waited).toBe(true);
  });

  it('two keys at once at the tenth round throw one', async () => {
    const uid = await thrower(100);
    await lost(uid, 9, 5);
    const b = await overlap(
      await as(uid),
      dice(randomUUID(), 5),
      await as(uid),
      dice(randomUUID(), 5),
    );
    expect(b.answer).toBe('no rounds left');
    expect(await throws(uid)).toBe(10);
    expect(b.waited).toBe(true);
  });

  describe('with every throw losing', () => {
    let rules: string;
    beforeAll(async () => {
      rules = (await one(`select pg_get_functiondef('public.dice_rules'::regproc)`)) as string;
      await rows(`create or replace function public.dice_rules() returns jsonb
        language sql immutable set search_path = '' as $$
        select '{"stakes": [5, 10, 20], "bets": {"under": 0, "seven": 0, "over": 0},
                 "rounds": 10, "down": 60}'::jsonb $$`);
    });
    afterAll(async () => {
      await rows(rules);
    });

    // A bought wooden chest pays gold back at once: here too little for a stake.
    let chest: { gold_min: number; gold_max: number };
    beforeAll(async () => {
      [chest] = (await rows(
        `select gold_min, gold_max from chest_drops where kind = 'wooden'`,
      )) as [typeof chest];
      await rows(`update chest_drops set gold_min = 1, gold_max = 1 where kind = 'wooden'`);
    });
    afterAll(async () => {
      await rows(`update chest_drops set gold_min = $1, gold_max = $2 where kind = 'wooden'`, [
        chest.gold_min,
        chest.gold_max,
      ]);
    });

    it('two stakes at once never pass 60 down', async () => {
      const uid = await thrower(100);
      await lost(uid, 2, 20);
      const b = await overlap(await as(uid), dice(randomUUID()), await as(uid), dice(randomUUID()));
      expect(b.answer).toBe('too much for today');
      expect([await throws(uid), await gold(uid)]).toEqual([3, 80]);
      expect(b.waited).toBe(true);
    });

    it.each([
      ['buy_item', 'select buy_item($1)'],
      ['buy_chest', `select buy_chest($1, gen_random_uuid())`],
      ['place_bet', `select place_bet(gen_random_uuid())`],
    ])('a throw beside %s with gold for one never takes the purse below 0', async (name, sql) => {
      await rows(`update chest_drops set gear_chance = 0, shield_chance = 0`);
      for (const diceFirst of [true, false]) {
        const uid = await thrower(60);
        // A ware that costs that much, whatever the day’s stall holds.
        const ware = await one(`select (market_stock($1::date))[1]`, [await today(uid)]);
        await rows(`update items set price = 60 where id = $1`, [ware]);
        const params = { buy_item: [ware], buy_chest: ['wooden'] }[name] ?? [];
        const calls: [string, unknown[]][] = [dice(randomUUID()), [sql, params]];
        if (!diceFirst) calls.reverse();
        const [first, second] = calls as [[string, unknown[]], [string, unknown[]]];
        const b = await overlap(await as(uid), first, await as(uid), second);
        expect(b.answer).toBe('too little gold');
        expect(await gold(uid)).toBeGreaterThanOrEqual(0);
        expect(b.waited).toBe(true);
      }
    });

    it('a throw beside a save that pays the chest neither deadlocks nor loses gold', async () => {
      const round: [string, unknown[]] = [`select record_progress('morse', 0, 15)`, []];
      for (const [first, second] of [
        [dice(randomUUID()), round],
        [round, dice(randomUUID())],
      ] as const) {
        const uid = await thrower(20);
        const b = await overlap(await as(uid), first, await as(uid), second);
        expect(b.answer).toBe('ok');
        // The stake lost, and the day’s chest.
        expect([await throws(uid), await gold(uid)]).toEqual([1, 20]);
        expect(b.waited).toBe(true);
      }
    });
  });
});
