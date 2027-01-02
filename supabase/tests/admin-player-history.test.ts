import type { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PlayerHistory } from '../../src/core/admin/history.ts';
import { preparedDatabase } from './database.ts';

// admin_player_history() (#1552): one player's days, totals and dated list, admins on aal2 only.

const id = (n: number) => `00000000-0000-0000-0000-0000000000${n.toString(16).padStart(2, '0')}`;
const ADMIN = id(0xa1);
const P = id(1);
/** Nine hours ahead of UTC all year, so 20:00 UTC is the next day there. */
const ZONE = 'Asia/Tokyo';
let db: PGlite;

async function history(
  of: string,
  uid: string | null = ADMIN,
  aal = 'aal2',
  role = 'authenticated',
  limit?: number | null,
) {
  await db.exec('savepoint stmt');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ aal })]);
  await db.exec(`set role ${role}`);
  try {
    const args = limit === undefined ? [of] : [of, limit];
    const r = await db.query<{ h: PlayerHistory }>(
      `select admin_player_history($1${limit === undefined ? '' : ', $2'}) as h`,
      args,
    );
    await db.exec('release savepoint stmt');
    return (r.rows[0] as { h: PlayerHistory }).h;
  } catch (e) {
    await db.exec('rollback to savepoint stmt');
    throw e;
  } finally {
    await db.exec('reset role');
  }
}
const asked = (limit?: number | null, of = P) => history(of, ADMIN, 'aal2', 'authenticated', limit);

/** The player's own date, `back` days ago. */
async function ago(back: number, zone = ZONE) {
  const r = await db.query<{ d: string }>(
    `select ((now() at time zone $1)::date - $2::int)::text as d`,
    [zone, back],
  );
  return (r.rows[0] as { d: string }).d;
}
const ledger = (back: number, minutes: number, xp: number, goal = false) =>
  db.query(
    `insert into daily_activity (user_id, day, minutes, xp, goal_reached)
     values ($1, (now() at time zone $2)::date - $3::int, $4, $5, $6)`,
    [P, ZONE, back, minutes, xp, goal],
  );
const chest = (source: string, key: string, at: string, of = P) =>
  db.query(
    `insert into chests (user_id, kind, source, source_key, granted_at) values ($1, 'wooden', $2, $3, $4)`,
    [of, source, key, at],
  );
const logged = (action: string, note: string | null, at: string, target = P) =>
  db.query(
    `insert into admin_actions (admin_id, action, target_id, note, at) values ($1, $2, $3, $4, $5)`,
    [ADMIN, action, target, note, at],
  );
const earned = (achievement: string, at: string) =>
  db.query(
    `insert into player_achievements (user_id, achievement_id, earned_at) values ($1, $2, $3)`,
    [P, achievement, at],
  );

beforeAll(async () => {
  db = await preparedDatabase();
});
beforeEach(async () => {
  await db.exec('begin');
  for (const n of [1, 2, 0xa1]) {
    await db.exec(`insert into auth.users (id, email) values ('${id(n)}', 'u${n}@x.com')`);
  }
  await db.exec(`insert into admins (user_id) values ('${ADMIN}')`);
  await db.exec(`update profiles set time_zone = '${ZONE}' where id = '${P}'`);
});
afterEach(() => db.exec('rollback'));

describe('admin_player_history', () => {
  it('gives 30 days ending on the player’s today, with the ledger’s minutes and XP', async () => {
    await ledger(0, 12, 90, true);
    await ledger(1, 5, 0, true);
    await ledger(29, 3, 10);
    await ledger(30, 100, 500, true); // older than the chart: in the totals only
    await ledger(2, 0, 0); // opened the app, played nothing
    const h = await asked();
    expect(h.days).toHaveLength(30);
    expect(h.days[0]).toEqual({ day: await ago(29), minutes: 3, xp: 10 });
    expect(h.days[28]).toEqual({ day: await ago(1), minutes: 5, xp: 0 });
    expect(h.days[29]).toEqual({ day: await ago(0), minutes: 12, xp: 90 });
    expect(h.days.slice(1, 28).every((d) => d.minutes === 0 && d.xp === 0)).toBe(true);
    expect(h).toMatchObject({ days_played: 4, minutes: 120, goal_days: 2, streak: 2 });
  });

  it('lists the days Pairs paid, on the player’s days, theirs only (#1913)', async () => {
    const paid = (of: string, at: string) =>
      db.query(
        `insert into pairs_days (user_id, day, key, paid_at)
         values ($1, $2::timestamptz::date, gen_random_uuid(), $2)`,
        [of, at],
      );
    await expect(paid(P, '2027-03-02T20:00:00Z')).resolves.toMatchObject({ affectedRows: 1 });
    await paid(id(2), '2027-03-01T10:00:00Z');
    expect((await asked()).events).toEqual([
      { day: '2027-03-03', kind: 'pairs', what: 'pairs', key: null },
    ]);
  });

  it('shows a bet and a game of Pairs of one player together (#1911, #1913)', async () => {
    await db.query(
      `insert into bets (user_id, key, goal_minutes, first_day, placed_at)
       values ($1, gen_random_uuid(), 15, '2027-03-01', '2027-03-01T10:00:00Z')`,
      [P],
    );
    await expect(
      db.query(
        `insert into pairs_days (user_id, day, key, paid_at)
         values ($1, '2027-03-02', gen_random_uuid(), '2027-03-02T10:00:00Z')`,
        [P],
      ),
    ).resolves.toMatchObject({ affectedRows: 1 });
    expect((await asked()).events.map((e) => [e.kind, e.what])).toEqual([
      ['pairs', 'pairs'],
      ['bet', 'placed'],
    ]);
  });

  it('counts this player’s days and achievements only', async () => {
    await ledger(1, 4, 20);
    await earned('first-light', '2027-03-02T10:00:00Z');
    // Another player, on a day this one has nothing, with an achievement this one lacks.
    await db.query(
      `insert into daily_activity (user_id, day, minutes, xp, goal_reached)
       values ($1, (now() at time zone $2)::date - 3, 60, 700, true)`,
      [id(2), ZONE],
    );
    await db.query(
      `insert into player_achievements (user_id, achievement_id, earned_at)
       values ($1, 'week-of-embers', '2027-03-02T11:00:00Z')`,
      [id(2)],
    );
    const h = await asked();
    expect(h.days[26]).toEqual({ day: await ago(3), minutes: 0, xp: 0 });
    expect(h.days.map((d) => d.minutes).reduce((a, b) => a + b)).toBe(4);
    expect(h).toMatchObject({ days_played: 1, minutes: 4, goal_days: 0, achievements: 1 });
    expect(h.events).toEqual([
      { day: '2027-03-02', kind: 'achievement', what: 'first-light', key: null },
    ]);
  });

  it('puts a trial, an achievement, a gift and a reset on the player’s days, newest first', async () => {
    // 20:00 UTC on the 2nd is already the 3rd in Tokyo; 14:59 UTC is still the 2nd.
    await chest('trial', 'arabic:3', '2027-03-02T20:00:00Z');
    await earned('first-light', '2027-03-02T14:59:00Z');
    await logged('gift', '50 gold, 1 gems: Well done', '2027-03-01T16:00:00Z');
    await logged('reset_progress', 'arabic', '2027-02-28T10:00:00Z');
    await logged('ban', 'SECRET-ban', '2027-02-27T10:00:00Z');
    await chest('contracts', '2027-03-02', '2027-02-26T10:00:00Z', id(2)); // someone else's
    await logged('gift', '1 gold, 0 gems: theirs', '2027-02-26T10:00:00Z', id(2));
    expect((await asked()).events).toEqual([
      { day: '2027-03-03', kind: 'chest', what: 'trial', key: 'arabic:3' },
      { day: '2027-03-02', kind: 'achievement', what: 'first-light', key: null },
      { day: '2027-03-02', kind: 'keeper', what: 'gift', key: '50 gold, 1 gems: Well done' },
      { day: '2027-02-28', kind: 'keeper', what: 'reset_progress', key: 'arabic' },
      { day: '2027-02-27', kind: 'keeper', what: 'ban', key: null },
    ]);
  });

  it('counts in UTC for a player whose saved time zone is not one', async () => {
    await chest('milestone', 'first', '2027-03-02T20:00:00Z');
    await db.exec(`update profiles set time_zone = 'Nowhere/Else' where id = '${P}'`);
    const h = await asked();
    expect(h.events[0]?.day).toBe('2027-03-02');
    expect(h.days[29]?.day).toBe(await ago(0, 'UTC'));
  });

  it('dates each road’s last save on the player’s own day, west of UTC, and never its state', async () => {
    await db.exec(`update profiles set time_zone = 'America/Los_Angeles' where id = '${P}'`);
    await db.exec(`insert into subject_progress (user_id, subject_id, state, updated_at) values
      ('${P}', 'arabic', '{"lesson":3}', '2027-03-05T03:00:00Z'),
      ('${P}', 'morse', '{"unlocked":5}', '2027-03-05T12:00:00Z'),
      ('${id(2)}', 'chess', '{}', '2027-03-05T12:00:00Z')`);
    expect((await asked()).played).toEqual({ arabic: '2027-03-04', morse: '2027-03-05' });
  });

  it('gives a road the keeper reset no day until the player saves it again; a gift changes none', async () => {
    await db.exec(`insert into subject_progress (user_id, subject_id, state, updated_at) values
      ('${P}', 'arabic', '{"lesson":3}', '2027-03-01T12:00:00Z'),
      ('${P}', 'morse', '{"unlocked":5}', '2027-03-02T12:00:00Z')`);
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [ADMIN]);
    await db.query(`select set_config('request.jwt.claims', '{"aal":"aal2"}', false)`);
    await db.query(`select admin_gift($1, 1, 0, 'x')`, [P]);
    await db.query(`select admin_reset_progress($1, 'arabic')`, [P]);
    expect((await asked()).played).toEqual({ morse: '2027-03-02' });
    // A later save is a later moment than the reset's log row.
    await db.exec(`update admin_actions set at = at - interval '1 minute'`);
    expect((await asked()).played).toEqual({ arabic: await ago(0), morse: '2027-03-02' });
  });

  it('gives a player who never played thirty zero days and nothing else', async () => {
    const h = await asked();
    expect(h.days).toHaveLength(30);
    expect(h.days.every((d) => d.minutes === 0 && d.xp === 0)).toBe(true);
    expect(h).toEqual({
      days: h.days,
      streak: 0,
      days_played: 0,
      minutes: 0,
      achievements: 0,
      goal_days: 0,
      played: {},
      events: [],
      more: false,
    });
  });

  it('pages with `more`, in the same order each time, and clamps a silly limit', async () => {
    for (let i = 0; i < 21; i++) {
      await chest('contracts', `k${String(i).padStart(2, '0')}`, '2027-03-01T10:00:00Z');
    }
    await logged('ban', null, '2027-01-01T10:00:00Z');
    const first = await asked();
    expect([first.events.length, first.more]).toEqual([20, true]);
    expect(first.events.map((e) => e.key)).toEqual(
      Array.from({ length: 20 }, (_, i) => `k${String(i).padStart(2, '0')}`),
    );
    const all = await asked(40);
    expect([all.events.length, all.more]).toEqual([22, false]);
    expect(all.events.slice(0, 20)).toEqual(first.events);
    expect((await asked(22)).more).toBe(false);
    expect((await asked(null)).events).toHaveLength(20);
    for (const silly of [0, -5]) expect((await asked(silly)).events).toHaveLength(1);
    expect((await asked(2147483647)).events).toHaveLength(22);
  });

  it('sends the agreed keys and nothing a player typed, nor the time zone', async () => {
    await db.exec(`update profiles set display_name = 'SECRET-name' where id = '${P}'`);
    await db.exec(`insert into chat_lines (user_id, day, lines) values ('${P}', '2027-03-01', 7)`);
    await db.exec(`insert into songs (video_id, title, lines, explained, created_by) values
      ('aaaaaaaaaaa', 'SECRET-title', '[{"ar":"SECRET-lyric"}]', '[{"note":"SECRET-pasted"}]', '${P}')`);
    await db.exec(`insert into song_pastes (video_id, user_id) values ('aaaaaaaaaaa', '${P}')`);
    await db.exec(`insert into player_messages
      (id, player_id, kind, body, place, version, user_agent, screen, answer) values
      ('${id(9)}', '${P}', 'bug', 'SECRET-message', 'city', '1', 'ua', '1x1', null)`);
    await db.exec(`insert into subject_progress (user_id, subject_id, state) values
      ('${P}', 'arabic', '{"chat":{"told":{"2":["SECRET-told"]}}}')`);
    await logged('close_message', 'SECRET-close', '2027-03-01T10:00:00Z');
    await logged('ban', 'SECRET-ban', '2027-03-01T11:00:00Z');
    await ledger(0, 1, 1);
    await earned('first-light', '2027-03-01T09:00:00Z');
    const h = await asked();
    const text = JSON.stringify(h);
    expect(text).toContain('close_message'); // the row is there, without its note
    expect(text).not.toContain('SECRET');
    expect(text).not.toContain('Tokyo');
    expect(text).not.toContain('@x.com');
    expect(Object.keys(h).sort()).toEqual(
      [
        'achievements',
        'days',
        'days_played',
        'events',
        'goal_days',
        'minutes',
        'more',
        'played',
        'streak',
      ].sort(),
    );
    for (const d of h.days) expect(Object.keys(d).sort()).toEqual(['day', 'minutes', 'xp']);
    for (const e of h.events) {
      expect(Object.keys(e).sort()).toEqual(['day', 'key', 'kind', 'what']);
    }
  });

  it('gives a player, a keeper without the second step and anon nothing', async () => {
    const no = { code: '42501' };
    await expect(history(P, P, 'aal2')).rejects.toMatchObject(no); // their own
    await expect(history(P, id(2), 'aal2')).rejects.toMatchObject(no);
    await expect(history(P, ADMIN, 'aal1')).rejects.toMatchObject(no);
    await expect(history(P, null, 'aal2', 'anon')).rejects.toMatchObject(no);
  });
});
