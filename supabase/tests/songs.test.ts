import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// The songbook (task 15.3a, #525). Lines here are made up: no real lyrics live in git.
const root = join(import.meta.dirname, '..');
const shim = readFileSync(join(import.meta.dirname, 'supabase-shim.sql'), 'utf8');
const migrations = readdirSync(join(root, 'migrations'))
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => readFileSync(join(root, 'migrations', f), 'utf8'));

const A = '00000000-0000-0000-0000-0000000000a1';
const B = '00000000-0000-0000-0000-0000000000b2';
const V = (n: number) => `video${String(n).padStart(6, '0')}`;
const LINES = [
  { start: 0, end: 2, ar: 'بيت كبير جدا' },
  { start: 2, end: 4, ar: 'قمر وشمس' },
];

let db: PGlite;

async function run(sql: string, params: unknown[] = []) {
  await db.exec('savepoint stmt');
  try {
    const result = await db.query(sql, params);
    await db.exec('release savepoint stmt');
    return result;
  } catch (e) {
    await db.exec('rollback to savepoint stmt');
    throw e;
  }
}

/** Runs one statement as `role` (signed in as `userId`, if given) and returns its first value. */
async function one(role: string, userId: string | null, sql: string, params: unknown[] = []) {
  await db.exec(`set role ${role}`);
  if (userId) await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
  try {
    const r = (await run(sql, params)).rows[0] as Record<string, unknown> | undefined;
    return r ? Object.values(r)[0] : undefined;
  } finally {
    await db.exec('reset role');
  }
}
const as = (who: string, sql: string, params: unknown[] = []) =>
  one('authenticated', who, sql, params);
const server = (sql: string, params: unknown[] = []) => one('service_role', null, sql, params);
const claim = (who: string, n: number, secs = 200) =>
  server('select claim_song($1, $2, $3, $4)', [who, V(n), `Song ${n}`, secs]);
const free = () => db.exec('update songs set lease_until = null');
const lines = async (n = 1) =>
  (await db.query<{ lines: typeof LINES }>('select lines from songs where video_id = $1', [V(n)]))
    .rows[0].lines;
/** A ready song with the made-up lines. */
async function ready(n = 1) {
  await claim(A, n);
  await server('select save_song_lines($1, $2::jsonb, $3)', [
    V(n),
    JSON.stringify(LINES),
    'lrclib',
  ]);
}
const fix = (who: string, word: number, after: string, line = 0, n = 1) =>
  server('select fix_song_word($1, $2, $3, $4, $5)', [who, V(n), line, word, after]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(shim);
  for (const m of migrations) await db.exec(m);
  for (const [id, email] of [
    [A, 'a@x.com'],
    [B, 'b@x.com'],
  ])
    await db.query('insert into auth.users (id, email) values ($1, $2)', [id, email]);
});

beforeEach(() => db.exec('begin'));
afterEach(() => db.exec('rollback'));

describe('songs: who may read and write', () => {
  it('a signed-in player reads songs and fixes, and writes neither', async () => {
    await ready();
    const id = await fix(A, 0, 'دار');
    expect(await as(B, 'select count(*)::int from songs')).toBe(1);
    expect(await as(B, 'select count(*)::int from song_fixes where id = $1', [id])).toBe(1);
    for (const sql of [
      `insert into songs (video_id, title) values ('${V(9)}', 'x')`,
      `update songs set title = 'y'`,
      `delete from songs`,
      `insert into song_fixes (video_id, line, word, before, after) values ('${V(1)}', 0, 0, 'a', 'b')`,
      `update song_fixes set after = 'b'`,
    ])
      await expect(as(B, sql), sql).rejects.toThrow(/permission denied/);
  });

  it('hides who started a song and who fixed a word', async () => {
    await ready();
    await fix(A, 0, 'دار');
    for (const sql of [
      'select created_by from songs',
      'select lease_until from songs',
      'select * from songs',
      'select user_id from song_fixes',
      'select undone_by from song_fixes',
      'select * from song_fixes',
    ])
      await expect(as(B, sql), sql).rejects.toThrow(/permission denied/);
    expect(await as(B, 'select title from songs')).toBe('Song 1');
  });

  it('my_song_fixes holds the caller’s own fixes only', async () => {
    await ready();
    await fix(A, 0, 'دار');
    await fix(B, 1, 'صغير');
    const mine = (await as(A, 'select my_song_fixes()')) as { after: string }[];
    expect(mine.map((f) => f.after)).toEqual(['دار']);
    expect(Object.keys(mine[0])).not.toContain('user_id');
    expect(await as(B, 'select jsonb_array_length(my_song_fixes())')).toBe(1);
  });

  it('every function of the migration is the server’s alone', async () => {
    const fns = (
      await db.query<{ f: string }>(
        `select p.oid::regprocedure::text as f from pg_proc p
         where p.pronamespace = 'public'::regnamespace
           and p.proname in ('song_day', 'claim_song', 'save_song_lines', 'release_song', 'fail_song',
             'save_song_explained', 'fix_song_word', 'undo_song_fix', 'add_song_spend',
             'add_listen_try', 'begin_settle', 'record_song_paste', 'release_settle',
             'add_tarab_download', 'reserve_song_spend', 'settle_song_spend')`,
      )
    ).rows.map((r) => r.f);
    expect(new Set(fns).size).toBe(16);
    for (const f of new Set(fns))
      for (const [role, ok] of [
        ['anon', false],
        ['authenticated', false],
        ['service_role', true],
      ] as const)
        expect(
          (
            await db.query<{ ok: boolean }>(
              `select has_function_privilege($1, $2, 'execute') as ok`,
              [role, f],
            )
          ).rows[0].ok,
          `${role} ${f}`,
        ).toBe(ok);
  });

  it('a player can’t run the server’s functions, and the counters are closed', async () => {
    await expect(as(A, `select claim_song($1, '${V(1)}', 'x', 100)`, [A])).rejects.toThrow(
      /permission denied/,
    );
    await expect(as(A, 'select add_song_spend(1)')).rejects.toThrow(/permission denied/);
    for (const t of ['song_claims', 'song_site_days', 'songs_budget', 'songs_tarab_downloads'])
      await expect(as(A, `select 1 from ${t}`), t).rejects.toThrow(/permission denied/);
  });

  it('a songbook shows its own player’s rows only', async () => {
    await claim(A, 1);
    await claim(B, 2);
    expect(await as(A, 'select count(*)::int from songbook')).toBe(1);
    expect(await as(A, 'select video_id from songbook')).toBe(V(1));
    await expect(
      as(A, `insert into songbook (user_id, video_id) values ($1, '${V(1)}')`, [A]),
    ).rejects.toThrow(/permission denied/);
  });
});

describe('claim_song', () => {
  it('lets a new song go, takes the lease and opens the songbook', async () => {
    expect(await claim(A, 1)).toBe('go');
    expect(await db.query('select 1 from songs where lease_until > now()')).toMatchObject({
      rows: [{}],
    });
    expect(await db.query('select 1 from songbook where user_id = $1', [A])).toMatchObject({
      rows: [{}],
    });
  });

  it('costs a ready song nothing, and answers a failed one', async () => {
    await ready();
    expect(await claim(B, 1)).toBe('ready');
    expect(await db.query('select 1 from song_claims where user_id = $1', [B])).toMatchObject({
      rows: [],
    });
    await claim(A, 2);
    await server('select fail_song($1, $2)', [V(2), 'no-singing']);
    expect(await claim(B, 2)).toBe('failed');
  });

  it('is busy while any song holds the lease, until it is released or runs out', async () => {
    expect(await claim(A, 1)).toBe('go');
    expect(await claim(B, 2)).toBe('busy');
    expect(await claim(B, 1)).toBe('busy');
    await server('select release_song($1)', [V(1)]);
    expect(await claim(B, 2)).toBe('go');
    await db.exec(`update songs set lease_until = now() - interval '1 second'`);
    expect(await claim(A, 2)).toBe('go');
  });

  it('charges a retry nothing more', async () => {
    await claim(A, 1);
    await free();
    expect(await claim(B, 1)).toBe('go');
    expect(await claim(A, 1)).toBe('busy');
    expect(await db.query('select count(*)::int as n from song_claims')).toMatchObject({
      rows: [{ n: 1 }],
    });
    expect(await db.query('select video_seconds from song_site_days')).toMatchObject({
      rows: [{ video_seconds: 200 }],
    });
  });

  it('stops a player’s 6th new song in a day', async () => {
    for (let n = 1; n <= 5; n++) {
      expect(await claim(A, n)).toBe('go');
      await free();
    }
    expect(await claim(A, 6)).toBe('daily-limit');
    expect(await db.query('select 1 from songbook where video_id = $1', [V(6)])).toMatchObject({
      rows: [],
    });
    expect(await claim(B, 6)).toBe('go');
  });

  it('stops new songs past 7 hours of video a day, counting 10 minutes at most each', async () => {
    await db.query(
      `insert into song_site_days (day, video_seconds) values ((now() at time zone 'utc')::date, 24700)`,
    );
    expect(await claim(A, 1, 36000)).toBe('site-limit');
    expect(await db.query('select 1 from songs')).toMatchObject({ rows: [] });
    expect(await db.query('select 1 from songbook')).toMatchObject({ rows: [] });
    expect(await claim(A, 2, 500)).toBe('go');
  });
});

describe('fixing a word', () => {
  it('changes one word, and undo puts it back', async () => {
    await ready();
    const id = await fix(A, 1, 'صغير');
    expect((await lines())[0].ar).toBe('بيت صغير جدا');
    await server('select undo_song_fix($1, $2)', [B, id]);
    expect(await lines()).toEqual(LINES);
    await expect(server('select undo_song_fix($1, $2)', [B, id])).rejects.toThrow(/already undone/);
  });

  it('won’t undo a word that has changed since', async () => {
    await ready();
    const id = await fix(A, 1, 'صغير');
    await fix(B, 1, 'طويل');
    await expect(server('select undo_song_fix($1, $2)', [A, id])).rejects.toThrow(/changed/);
  });

  it('refuses the 21st fix in a day', async () => {
    await ready();
    for (let i = 0; i < 20; i++) await fix(A, 0, i % 2 ? 'بيت' : 'دار');
    await expect(fix(A, 0, 'قلب')).rejects.toThrow(/too many fixes/);
    await expect(fix(B, 0, 'قلب')).resolves.toBeTruthy();
  });

  it('refuses the 4th paste in 2 days, per player, and the table is the server’s alone', async () => {
    await ready();
    const paste = (who: string) => server('select record_song_paste($1, $2)', [who, V(1)]);
    for (let i = 0; i < 3; i++) await paste(A);
    await expect(paste(A)).rejects.toThrow(/too many pastes/);
    await paste(B);
    await db.exec(`update song_pastes set at = now() - interval '3 days' where user_id = '${A}'`);
    await paste(A);
    await expect(as(A, 'select count(*) from song_pastes')).rejects.toThrow(/permission denied/);
  });

  it('a pasted song keeps its source', async () => {
    await ready();
    await server('select save_song_lines($1, $2::jsonb, $3)', [
      V(1),
      JSON.stringify(LINES),
      'pasted',
    ]);
    expect(await as(A, 'select source from songs where video_id = $1', [V(1)])).toBe('pasted');
  });

  it('refuses a word that isn’t one Arabic word, or isn’t there', async () => {
    await ready();
    for (const bad of ['house', 'دار house', 'دار دار', '', 'ب'.repeat(31), '123', '١٢٣', '،', 'ـ'])
      await expect(fix(A, 0, bad), bad).rejects.toThrow(/Arabic/);
    await expect(fix(A, 9, 'دار')).rejects.toThrow(/no such word/);
    await expect(fix(A, 0, 'دار', 5)).rejects.toThrow(/no such word/);
    await claim(A, 2);
    await expect(fix(A, 0, 'دار', 0, 2)).rejects.toThrow(/no such word/);
    expect(await lines()).toEqual(LINES);
  });
});

describe('saving lines and spend', () => {
  it('keeps at most 400 lines, as an array', async () => {
    await claim(A, 1);
    const save = (j: unknown) =>
      server('select save_song_lines($1, $2::jsonb, $3)', [V(1), JSON.stringify(j), 'heard']);
    await expect(save({ a: 1 })).rejects.toThrow(/array/);
    await expect(save(Array(401).fill(LINES[0]))).rejects.toThrow(/400/);
    await save(Array(400).fill(LINES[0]));
    expect(await db.query('select state, lease_until from songs')).toMatchObject({
      rows: [{ state: 'ready', lease_until: null }],
    });
  });

  it('counts paid listens and settles a heard song once only', async () => {
    await claim(A, 30);
    expect(await server('select add_listen_try($1)', [V(30)])).toBe(1);
    expect(await server('select add_listen_try($1)', [V(30)])).toBe(2);
    expect(await server('select begin_settle($1)', [V(30)])).toBe(false); // still listening
    await server('select save_song_lines($1, $2::jsonb, $3)', [
      V(30),
      JSON.stringify(LINES),
      'heard',
    ]);
    expect(await server('select begin_settle($1)', [V(30)])).toBe(true);
    expect(await server('select begin_settle($1)', [V(30)])).toBe(false);
    // #668: a busy second listen gives the chance back, once.
    await server('select release_settle($1)', [V(30)]);
    expect(await server('select begin_settle($1)', [V(30)])).toBe(true);
    await ready(31); // LRCLIB's words: nothing to settle
    expect(await server('select begin_settle($1)', [V(31)])).toBe(false);
  });

  it('saves a tarab song, which the settle leaves alone, and still takes a paste', async () => {
    await claim(A, 32);
    await server('select save_song_lines($1, $2::jsonb, $3)', [
      V(32),
      JSON.stringify(LINES),
      'tarab',
    ]);
    expect(await server('select begin_settle($1)', [V(32)])).toBe(false);
    await server('select record_song_paste($1, $2)', [A, V(32)]);
    await server('select save_song_lines($1, $2::jsonb, $3)', [
      V(32),
      JSON.stringify(LINES),
      'pasted',
    ]);
    await expect(
      server('select save_song_lines($1, $2::jsonb, $3)', [V(32), JSON.stringify(LINES), 'other']),
    ).rejects.toThrow(/songs_source_check/);
  });

  it('counts Tarab downloads within the month, for the server only', async () => {
    expect(await server('select add_tarab_download()')).toBe(1);
    expect(await server('select add_tarab_download()')).toBe(2);
    await expect(as(A, 'select add_tarab_download()')).rejects.toThrow(/permission denied/);
    await expect(one('anon', null, 'select add_tarab_download()')).rejects.toThrow(
      /permission denied/,
    );
    await expect(as(A, 'select n from songs_tarab_downloads')).rejects.toThrow(/permission denied/);
  });

  it('adds up spend within the month', async () => {
    expect(await server('select add_song_spend(1500000)')).toBe(1500000);
    expect(await server('select add_song_spend(250000)')).toBe(1750000);
    await expect(server('select add_song_spend(-1)')).rejects.toThrow(/negative/);
  });

  it('reserves only under the line and within the budget, and settles in the reserved month', async () => {
    const reserve = (micro: number) =>
      server('select reserve_song_spend($1, 800, 1000)::text', [micro]);
    await expect(reserve(1001)).resolves.toBeNull(); // past the budget
    const month = await reserve(900);
    expect(month).toMatch(/^\d{4}-\d\d-01$/);
    await expect(reserve(1)).resolves.toBeNull(); // over the line
    await expect(server('select settle_song_spend($1, 900, 40)', [month])).resolves.not.toThrow();
    expect(await server('select add_song_spend(0)')).toBe(40);
    // The month turned over meanwhile: the old month is settled, the new one untouched.
    await db.exec(`update songs_budget set month = '2026-01-01'`);
    await server(`select settle_song_spend('2026-01-01', 40, 10)`);
    expect(await server('select add_song_spend(0)')).toBe(0);
    expect((await db.query('select sum(spent_micro)::int as n from songs_budget')).rows).toEqual([
      { n: 10 },
    ]);
    await expect(server('select settle_song_spend(now()::date, 0, -1)')).rejects.toThrow(
      /negative/,
    );
  });
});

describe('the nudge', () => {
  const nudgeOf = async (who: string) =>
    (await db.query<{ nudge: string }>('select nudge from songbook where user_id = $1', [who]))
      .rows[0]?.nudge;

  it('is set by the player on their own row only, in half-second steps from -5 to 5', async () => {
    await claim(A, 40);
    await claim(B, 40);
    await as(A, 'select set_song_nudge($1, -1.5)', [V(40)]);
    expect(await nudgeOf(A)).toBe('-1.5');
    expect(await nudgeOf(B)).toBe('0.0'); // someone else's row is untouched
    for (const bad of [5.5, -5.5, 0.3])
      await expect(as(A, 'select set_song_nudge($1, $2)', [V(40), bad])).rejects.toThrow(/-5 to 5/);
    expect(await nudgeOf(A)).toBe('-1.5');
  });

  it('is closed to visitors', async () => {
    await expect(one('anon', null, 'select set_song_nudge($1, 1)', [V(40)])).rejects.toThrow(
      /permission denied/,
    );
  });
});

describe('keeping a line', () => {
  const kept = async (who: string, n = 1) =>
    (
      await db.query<{ line: number }>(
        'select line from songbook_lines where user_id = $1 and video_id = $2 order by line',
        [who, V(n)],
      )
    ).rows.map((r) => r.line);

  it('keeps a line of a ready song the player opened, once, and no one else’s', async () => {
    await ready();
    expect(await as(A, 'select keep_song_line($1, 1)', [V(1)])).toBe(true);
    expect(await as(A, 'select keep_song_line($1, 1)', [V(1)])).toBe(false); // a double tap
    expect(await kept(A)).toEqual([1]);
    expect(await kept(B)).toEqual([]);
    await expect(as(B, 'select keep_song_line($1, 0)', [V(1)])).rejects.toThrow(/open the song/);
    await expect(
      as(A, `insert into songbook_lines (user_id, video_id, line) values ($1, '${V(1)}', 0)`, [A]),
    ).rejects.toThrow(/permission denied/);
  });

  it('refuses a line the song doesn’t have, and a song that isn’t ready', async () => {
    await ready();
    for (const bad of [2, -1])
      await expect(as(A, 'select keep_song_line($1, $2)', [V(1), bad])).rejects.toThrow(
        /not in a ready song/,
      );
    await claim(A, 2); // listening
    await expect(as(A, 'select keep_song_line($1, 0)', [V(2)])).rejects.toThrow(/ready song/);
  });

  // shortcut: PGlite has one connection, so two keeps racing at 9 lines can't be run here; the
  // `for update` on the songbook row in keep_song_line makes the second wait and then count 10.
  it('keeps at most 10 lines a song', async () => {
    await claim(A, 3);
    await server('select save_song_lines($1, $2::jsonb, $3)', [
      V(3),
      JSON.stringify(Array.from({ length: 12 }, (_, i) => ({ start: i, end: i + 1, ar: 'بيت' }))),
      'lrclib',
    ]);
    for (let i = 0; i < 10; i++) await as(A, 'select keep_song_line($1, $2)', [V(3), i]);
    await expect(as(A, 'select keep_song_line($1, 10)', [V(3)])).rejects.toThrow(/at most 10/);
    await as(A, 'select keep_song_line($1, 4)', [V(3)]); // already kept: no new row
    expect(await kept(A, 3)).toHaveLength(10);
  });

  it('removes only the caller’s own line, and gives back no event', async () => {
    await ready();
    await claim(B, 1);
    await as(A, 'select keep_song_line($1, 0)', [V(1)]);
    await as(A, 'select keep_song_line($1, 1)', [V(1)]);
    await as(B, 'select keep_song_line($1, 1)', [V(1)]);
    const events = () =>
      db.query('select count(*)::int as n from subject_events').then((r) => r.rows[0]);
    const before = await events();
    expect(await as(B, 'select unkeep_song_line($1, 0)', [V(1)])).toBe(false); // not B's line
    expect(await as(A, 'select unkeep_song_line($1, 1)', [V(1)])).toBe(true);
    expect(await as(A, 'select unkeep_song_line($1, 1)', [V(1)])).toBe(false); // a double tap
    expect(await kept(A)).toEqual([0]);
    expect(await kept(B)).toEqual([1]);
    expect(await events()).toEqual(before);
    // Keeping it again is new again: the daily cap on `song-line-kept` is what limits the credit.
    expect(await as(A, 'select keep_song_line($1, 1)', [V(1)])).toBe(true);
  });

  it('is closed to visitors', async () => {
    await expect(one('anon', null, 'select unkeep_song_line($1, 0)', [V(1)])).rejects.toThrow(
      /permission denied/,
    );
    await expect(one('anon', null, 'select keep_song_line($1, 0)', [V(1)])).rejects.toThrow(
      /permission denied/,
    );
  });
});
