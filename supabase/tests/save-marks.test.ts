// A saved state is written only if it was built on the one the database holds (#1698):
// save_session_on and save_state_on, and the mark subject_progress.save_id.
import { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { preparedDatabase } from './database.ts';

let db: PGlite;
beforeAll(async () => {
  db = await preparedDatabase();
});

async function rows<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
  return (await db.query(sql, params)).rows as T[];
}
async function as<T>(uid: string | null, fn: () => Promise<T>) {
  await db.exec(uid ? 'set role authenticated' : 'set role anon');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
  }
}
async function player() {
  const id = randomUUID();
  await rows(`insert into auth.users (id, email) values ($1, $2)`, [id, `${id}@x.com`]);
  return id;
}

type Answer = {
  state_kept: boolean | null;
  save_id: string | null;
  duplicate?: boolean;
  award?: { xp_earned: number } | null;
};
type Round = {
  on?: (string | null)[] | null;
  id?: string;
  state?: object | null;
  reviews?: object[];
  results?: object[];
  xp?: number;
};
const json = (v: unknown) => (v == null ? null : JSON.stringify(v));

async function round(uid: string | null, r: Round = {}) {
  const [row] = await as(uid, () =>
    rows<{ a: Answer }>(`select save_session_on($1, 'morse', $2, $3, $4, $5, $6, 0) as a`, [
      r.on === undefined ? [] : r.on,
      r.id ?? randomUUID(),
      json(r.state),
      json(r.reviews ?? []),
      json(r.results ?? []),
      r.xp ?? 0,
    ]),
  );
  return (row as { a: Answer }).a;
}
async function setting(
  uid: string | null,
  on: (string | null)[] | null,
  state: object,
  id: string = randomUUID(),
) {
  const [row] = await as(uid, () =>
    rows<{ a: Answer }>(`select save_state_on($1, 'morse', $2, $3) as a`, [on, id, json(state)]),
  );
  return (row as { a: Answer }).a;
}
/** As a page of the live version saves. */
const oldSave = (uid: string, state: object) =>
  as(uid, () =>
    rows(`select save_session('morse', gen_random_uuid(), $1, '[]', '[]', 0, 1)`, [json(state)]),
  );
const progress = async (uid: string) =>
  (
    await rows<{ state: object; save_id: string | null; xp: number }>(
      `select state, save_id, xp::int as xp from subject_progress
       where user_id = $1 and subject_id = 'morse'`,
      [uid],
    )
  )[0];
/** A player whose state was saved before the column: no mark. */
async function fromBefore(state: object) {
  const uid = await player();
  await rows(`insert into subject_progress (user_id, subject_id, state) values ($1, 'morse', $2)`, [
    uid,
    json(state),
  ]);
  await db.exec('alter table subject_progress disable trigger subject_progress_mark');
  await rows(`update subject_progress set save_id = null where user_id = $1`, [uid]);
  await db.exec('alter table subject_progress enable trigger subject_progress_mark');
  return uid;
}

const day = (d: number) => `2026-11-0${d}T10:00:00.000Z`;
const review = (item: string, at: number) => ({
  item,
  rating: 3,
  reviewed_at: day(at),
  due: day(at),
  state: 1,
  card: { at },
  log: {},
});
const rated = (rating: number) => ({ rating, rd: 100, volatility: 0.06, games: 1 });
const result = (item: string, at: number, learner: number, skill = 'receive') => ({
  skill,
  item,
  score: 1,
  rated_at: day(at),
  learner: rated(learner),
  item_rating: rated(learner + 1),
});

describe('the state is written only if built on the stored one', () => {
  it('takes the first save of a player with no row, and marks it with the session', async () => {
    const uid = await player();
    const id = randomUUID();
    const a = await round(uid, { id, state: { n: 1 }, xp: 10, on: null });
    expect(a).toMatchObject({ state_kept: true, save_id: id, duplicate: false });
    expect(a.award?.xp_earned).toBe(10);
    expect(await progress(uid)).toEqual({ state: { n: 1 }, save_id: id, xp: 10 });
  });

  it('takes a state over a row that only has XP, whatever p_on says', async () => {
    const uid = await player();
    await round(uid, { xp: 5 });
    expect((await progress(uid))?.save_id).toBeNull();
    expect(await round(uid, { state: { n: 1 }, on: null })).toMatchObject({ state_kept: true });
    const other = await player();
    await round(other, { xp: 5 });
    expect(await setting(other, null, { n: 2 })).toMatchObject({ state_kept: true });
  });

  it('keeps the newer state from a stale page, and still counts the round', async () => {
    const uid = await player();
    const first = (await round(uid, { state: { n: 1 } })).save_id as string;
    const second = (await round(uid, { state: { n: 2 }, on: [first] })).save_id as string;
    for (const on of [[first], [], null, [null], [randomUUID()]]) {
      const a = await round(uid, { on, state: { n: 9 }, xp: 3 });
      expect(a).toMatchObject({ state_kept: false, save_id: second });
      expect(a.award?.xp_earned).toBe(3);
      expect(await setting(uid, on, { n: 9 })).toEqual({ state_kept: false, save_id: second });
    }
    expect(await progress(uid)).toEqual({ state: { n: 2 }, save_id: second, xp: 15 });
    // A null beside the right mark doesn't hide it.
    expect(await round(uid, { on: [null, second], state: { n: 3 } })).toMatchObject({
      state_kept: true,
    });
  });

  it('takes the first new save of a state from before the column, and only the first', async () => {
    const uid = await fromBefore({ n: 1 });
    expect(await setting(uid, [], { n: 9 })).toEqual({ state_kept: false, save_id: null });
    expect(await round(uid, { on: null, state: { n: 9 } })).toMatchObject({
      state_kept: false,
      save_id: null,
    });
    const taken = await round(uid, { on: [null], state: { n: 2 } });
    expect(taken.state_kept).toBe(true);
    expect(await setting(uid, [null], { n: 3 })).toEqual({
      state_kept: false,
      save_id: taken.save_id,
    });
    expect((await progress(uid))?.state).toEqual({ n: 2 });
    const alone = await fromBefore({ n: 1 });
    expect(await setting(alone, [null], { n: 2 })).toMatchObject({ state_kept: true });
  });

  it('drops the one made first when it arrives after the one built on it', async () => {
    const uid = await player();
    const base = (await round(uid, { state: { n: 0 } })).save_id as string;
    const early = randomUUID();
    const late = await setting(uid, [base, early], { n: 2 });
    expect(late.state_kept).toBe(true);
    expect(await setting(uid, [base], { n: 1 }, early)).toEqual({
      state_kept: false,
      save_id: late.save_id,
    });
    expect((await progress(uid))?.state).toEqual({ n: 2 });
  });

  it('marks a state alone with its own id, and answers true to the same id again', async () => {
    const uid = await player();
    const id = randomUUID();
    expect(await setting(uid, [], { n: 1 }, id)).toEqual({ state_kept: true, save_id: id });
    expect(await setting(uid, [], { n: 7 }, id)).toEqual({ state_kept: true, save_id: id });
    expect((await progress(uid))?.state).toEqual({ n: 1 });
  });

  it('notices what a page of the live version wrote, and not XP alone', async () => {
    const uid = await player();
    // The live version's first save already has a mark.
    await oldSave(uid, { n: 0 });
    const first = (await progress(uid))?.save_id as string;
    expect(first).toBeTruthy();
    const mine = (await round(uid, { on: [first], state: { n: 1 } })).save_id as string;
    await round(uid, { xp: 4 });
    await as(uid, () => rows(`select record_progress('morse', 1, 1)`));
    expect((await progress(uid))?.save_id).toBe(mine);
    await oldSave(uid, { n: 2 });
    const theirs = (await progress(uid))?.save_id;
    expect(theirs).not.toBe(mine);
    expect(await round(uid, { on: [mine, null], state: { n: 3 } })).toMatchObject({
      state_kept: false,
      save_id: theirs,
    });
    expect((await progress(uid))?.state).toEqual({ n: 2 });
    await as(uid, () => rows(`select save_subject_state('morse', '{"n": 4}')`));
    expect((await progress(uid))?.save_id).not.toBe(theirs);
  });

  it('marks a state from before the column when the live version changes it', async () => {
    const uid = await fromBefore({ n: 1 });
    await as(uid, () => rows(`select save_subject_state('morse', '{"n": 2}')`));
    expect(await setting(uid, [null], { n: 3 })).toMatchObject({ state_kept: false });
  });

  it('does not let a page opened before a reset undo it', async () => {
    const uid = await player();
    const before = (await round(uid, { state: { n: 5 } })).save_id as string;
    const old = await fromBefore({ n: 5 });
    // What admin_reset_progress writes.
    await rows(`update subject_progress set state = '{}' where user_id in ($1, $2)`, [uid, old]);
    for (const id of [uid, old]) {
      expect(await round(id, { on: [before, null], state: { n: 6 } })).toMatchObject({
        state_kept: false,
      });
      expect(await setting(id, null, { n: 6 })).toMatchObject({ state_kept: false });
      const after = (await progress(id))?.save_id;
      expect(await round(id, { on: [after], state: { n: 1 } })).toMatchObject({
        state_kept: true,
      });
    }
  });

  it('applies a session once, and says whether its state is still the stored one', async () => {
    const uid = await player();
    const id = randomUUID();
    const send = () => round(uid, { id, state: { n: 1 }, xp: 7, reviews: [review('char:K', 1)] });
    await send();
    expect(await send()).toMatchObject({ duplicate: true, state_kept: true, save_id: id });
    await oldSave(uid, { n: 2 });
    const now = (await progress(uid))?.save_id;
    expect(await send()).toMatchObject({ duplicate: true, state_kept: false, save_id: now });
    expect(await progress(uid)).toEqual({ state: { n: 2 }, save_id: now, xp: 7 });
    expect(await rows(`select 1 from review_log where user_id = $1`, [uid])).toHaveLength(1);
  });

  it('leaves the mark alone when a saved session is sent again with the newer one', async () => {
    const uid = await player();
    const [s, t] = [randomUUID(), randomUUID()];
    await round(uid, { id: s, state: { n: 1 } });
    await round(uid, { id: t, on: [s], state: { n: 2 } });
    expect(await round(uid, { id: s, on: [t], state: { n: 1 } })).toMatchObject({
      duplicate: true,
      state_kept: false,
      save_id: t,
    });
    expect(await progress(uid)).toEqual({ state: { n: 2 }, save_id: t, xp: 0 });
  });

  it('answers null for no state, and for no row', async () => {
    const uid = await player();
    expect(await round(uid)).toMatchObject({ state_kept: null, save_id: null });
    expect(await progress(uid)).toBeUndefined();
  });
});

describe('an older answer never moves a newer card or rating', () => {
  const card = async (uid: string, item: string) =>
    (
      await rows<{ at: number }>(
        `select (card->>'at')::int as at from review_cards where user_id = $1 and item_id = $2`,
        [uid, item],
      )
    )[0]?.at;
  const log = async (uid: string, table: 'review_log' | 'rating_log') =>
    (await rows(`select 1 from ${table} where user_id = $1`, [uid])).length;
  const learner = (uid: string) =>
    rows(`select skill, rating, rated_at from skill_ratings where user_id = $1 order by skill`, [
      uid,
    ]);
  const item = async (uid: string, id: string) =>
    (
      await rows(`select rating from item_ratings where user_id = $1 and item_id = $2`, [uid, id])
    )[0];

  it('leaves out an older review and counts the others', async () => {
    const uid = await player();
    await round(uid, { reviews: [review('char:K', 5)] });
    await round(uid, { reviews: [review('char:K', 2), review('char:M', 2)] });
    expect(await card(uid, 'char:K')).toBe(5);
    expect(await card(uid, 'char:M')).toBe(2);
    expect(await log(uid, 'review_log')).toBe(2);
  });

  it('counts every answer to one item within a session', async () => {
    const uid = await player();
    await round(uid, {
      reviews: [review('char:K', 3), review('char:K', 2)],
      results: [result('char:K', 3, 1100), result('char:K', 2, 1200)],
    });
    expect(await log(uid, 'review_log')).toBe(2);
    expect(await log(uid, 'rating_log')).toBe(2);
  });

  it('leaves out an older result for an item rated since', async () => {
    const uid = await player();
    await round(uid, { results: [result('char:K', 5, 1100)] });
    await round(uid, { results: [result('char:K', 2, 900)] });
    expect(await item(uid, 'char:K')).toEqual({ rating: 1101 });
    expect(await learner(uid)).toMatchObject([{ rating: 1100 }]);
    expect(await log(uid, 'rating_log')).toBe(1);
  });

  it('counts a late item while the newer learner rating of its skill stays', async () => {
    const uid = await player();
    await round(uid, { results: [result('char:K', 5, 1100), result('char:K', 1, 700, 'send')] });
    const newer = (await learner(uid))[0];
    await round(uid, { results: [result('char:M', 2, 900), result('char:M', 3, 800, 'send')] });
    expect(await item(uid, 'char:M')).toBeDefined();
    // `receive` was rated later elsewhere and stays; `send` was not, and moves.
    expect(await learner(uid)).toEqual([newer, expect.objectContaining({ rating: 800 })]);
    expect(await log(uid, 'rating_log')).toBe(4);
  });

  // A device up to a day fast (record_review refuses more) must not hold its items until then.
  const ahead = new Date(Date.now() + 23 * 3_600_000).toISOString();

  it('does not count a review dated in the future as later', async () => {
    const uid = await player();
    await round(uid, { reviews: [{ ...review('char:K', 5), reviewed_at: ahead }] });
    await round(uid, { reviews: [review('char:K', 2)] });
    expect(await card(uid, 'char:K')).toBe(2);
    expect(await log(uid, 'review_log')).toBe(2);
  });

  it('does not count a result dated in the future as later', async () => {
    const uid = await player();
    await round(uid, { results: [{ ...result('char:K', 5, 1100), rated_at: ahead }] });
    await round(uid, { results: [result('char:K', 2, 900)] });
    expect(await item(uid, 'char:K')).toEqual({ rating: 901 });
    expect(await log(uid, 'rating_log')).toBe(2);
  });

  it('does not put back a learner rating dated in the future', async () => {
    const uid = await player();
    await round(uid, { results: [{ ...result('char:K', 5, 1100), rated_at: ahead }] });
    // Another item of the skill, so only the learner's comparison is in play.
    await round(uid, { results: [result('char:M', 2, 900)] });
    expect(await learner(uid)).toMatchObject([{ rating: 900 }]);
  });

  it('keeps the caps and the all-or-nothing of save_session', async () => {
    const uid = await player();
    const many = Array.from({ length: 201 }, () => review('char:K', 1));
    await expect(round(uid, { reviews: many })).rejects.toThrow(/at most 200/);
    await expect(round(uid, { state: { n: 1 }, reviews: [{}] })).rejects.toThrow(/null value/);
    expect(await progress(uid)).toBeUndefined();
    await expect(
      as(uid, () => rows(`select save_session_on('{}', 'morse', null, null, '[]', '[]', 0, 0)`)),
    ).rejects.toThrow(/session id/);
  });
});

describe('who may read and call', () => {
  it('shows a player their own mark only, and lets them write none', async () => {
    const uid = await player();
    const other = await player();
    const mine = (await round(uid, { state: { n: 1 } })).save_id as string;
    await round(other, { state: { n: 1 } });
    expect(await as(uid, () => rows(`select save_id from subject_progress`))).toEqual([
      { save_id: mine },
    ]);
    await expect(
      as(uid, () => rows(`update subject_progress set save_id = gen_random_uuid()`)),
    ).rejects.toThrow(/permission denied/);
  });

  it('writes only the caller’s own rows, whatever mark is sent', async () => {
    const uid = await player();
    const other = await player();
    const mine = (await round(uid, { state: { n: 1 } })).save_id as string;
    await round(other, { on: [mine], id: mine, state: { n: 2 } });
    await setting(other, [mine], { n: 3 });
    expect(await progress(uid)).toEqual({ state: { n: 1 }, save_id: mine, xp: 0 });
  });

  it('refuses the signed-out, unknown subjects, a long p_on and a missing state or id', async () => {
    const uid = await player();
    await expect(setting(null, [], {})).rejects.toThrow(/permission denied/);
    await expect(round(null)).rejects.toThrow(/permission denied/);
    await expect(
      as(uid, () => rows(`select save_state_on('{}', 'chess', gen_random_uuid(), '{}')`)),
    ).rejects.toThrow(/subject/);
    const long = Array.from({ length: 1001 }, () => randomUUID());
    await expect(setting(uid, long, {})).rejects.toThrow(/at most 1000/);
    await expect(round(uid, { on: long })).rejects.toThrow(/at most 1000/);
    for (const args of [`null, '{}'`, `gen_random_uuid(), null`])
      await expect(
        as(uid, () => rows(`select save_state_on('{}', 'morse', ${args})`)),
      ).rejects.toThrow(/required/);
    for (const call of [`lock_save('{}', 'morse', true)`, `subject_progress_mark()`])
      await expect(as(uid, () => rows(`select ${call}`))).rejects.toThrow(/permission denied/);
    expect(await progress(uid)).toBeUndefined();
  });
});

describe('the migration on a database with players', () => {
  it('changes no state, XP or time of any row', async () => {
    const folder = join(import.meta.dirname, '..', 'migrations');
    const sql = (path: string) => readFileSync(path, 'utf8');
    const old = new PGlite();
    await old.exec(sql(join(import.meta.dirname, 'supabase-shim.sql')));
    const files = readdirSync(folder)
      .filter((f) => f.endsWith('.sql'))
      .sort();
    const mine = files.findIndex((f) => f.endsWith('_save_marks.sql'));
    for (const f of files.slice(0, mine)) await old.exec(sql(join(folder, f)));
    const uid = randomUUID();
    await old.query(`insert into auth.users (id, email) values ($1, 'a@x.com')`, [uid]);
    await old.query(
      `insert into subject_progress (user_id, subject_id, state, xp, updated_at)
       values ($1, 'morse', '{"n": 1}', 40, '2026-11-02'), ($1, 'arabic', '{}', 3, '2026-11-03')`,
      [uid],
    );
    const all = async () =>
      (
        await old.query(
          `select subject_id, state, xp, updated_at, ctid::text as at
           from subject_progress order by 1`,
        )
      ).rows;
    const before = await all();
    for (const f of files.slice(mine)) await old.exec(sql(join(folder, f)));
    // The same place on disk too: no row was rewritten.
    expect(await all()).toEqual(before);
    expect((await old.query(`select save_id from subject_progress`)).rows).toEqual([
      { save_id: null },
      { save_id: null },
    ]);
  });
});
