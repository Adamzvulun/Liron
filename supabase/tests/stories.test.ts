import type { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { preparedDatabase } from './database.ts';

// Switching a story off and on again, and what it does to today's contracts (#1486).
const A = '00000000-0000-0000-0000-0000000000a1';
const B = '00000000-0000-0000-0000-0000000000b2';

let db: PGlite;

const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
  (await db.query(sql, params)).rows as T[];

/** Runs one statement as a signed-in player and returns its single value. */
async function as(userId: string, sql: string, params: unknown[] = []): Promise<unknown> {
  await db.exec('savepoint stmt');
  await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
  await db.exec('set local role authenticated');
  try {
    const r = (await rows(sql, params))[0];
    await db.exec('reset role; release savepoint stmt');
    return r ? Object.values(r)[0] : undefined;
  } catch (e) {
    await db.exec('rollback to savepoint stmt');
    throw e;
  }
}

const set = (subject: string, on: boolean, who = A) =>
  as(who, 'select set_subject($1, $2)', [subject, on]);
const off = async (who = A) =>
  (
    await rows<{ subjects_off: string[] }>('select subjects_off from profiles where id = $1', [who])
  ).at(0)?.subjects_off;
const openBoard = () => as(A, 'select todays_contracts()');
/** Today's board as it is saved, without picking or paying anything. */
const board = async () =>
  rows<{ id: string; subject: string | null; paid: boolean; slot: number }>(
    `select c.template_id as id, t.subject_id as subject, c.paid_gold is not null as paid, c.slot
     from daily_contracts c join contract_templates t on t.id = c.template_id
     where c.user_id = $1 order by c.slot`,
    [A],
  );
const subjects = async () => (await board()).map((c) => c.subject).sort();
const start = (...ids: string[]) =>
  Promise.all(
    ids.map((id) =>
      rows('insert into subject_progress (user_id, subject_id, xp) values ($1, $2, 5)', [A, id]),
    ),
  );
const pay = (where: string) =>
  rows(
    `update daily_contracts c set paid_gold = 10, paid_at = now() from contract_templates t
     where t.id = c.template_id and c.user_id = '${A}' and ${where}`,
  );
const today = async () => (await as(A, 'select player_today()::text')) as string;
const gold = async () =>
  (await rows<{ gold: number }>('select gold from wallets where user_id = $1', [A]))[0]?.gold;

async function thirdStory() {
  await rows(`insert into subjects (id) values ('greek')`);
  await rows(
    `insert into contract_templates (id, subject_id, metric, kind, target, gold, text)
     values ('greek-a', 'greek', 'event', 'a', 1, 10, 'a'), ('greek-b', 'greek', 'event', 'b', 1, 10, 'b')`,
  );
}

beforeAll(async () => {
  db = await preparedDatabase();
  for (const id of [A, B])
    await db.query('insert into auth.users (id, email) values ($1, $2)', [id, `${id}@x.com`]);
});
beforeEach(() => db.exec('begin'));
afterEach(() => db.exec('rollback'));

describe('set_subject', () => {
  it('keeps what is off on the account, and the same call twice does what one does', async () => {
    expect(await off()).toEqual([]);
    expect(await set('morse', false)).toEqual(['morse']);
    expect(await set('morse', false)).toEqual(['morse']);
    expect(await off()).toEqual(['morse']);
    expect(await set('morse', true)).toEqual([]);
    expect(await set('morse', true)).toEqual([]);
    expect(await off()).toEqual([]);
  });

  it('refuses a subject that is no story, and no answer to on or off', async () => {
    for (const id of ['example', 'latin', null])
      await expect(as(A, 'select set_subject($1, false)', [id])).rejects.toMatchObject({
        code: '22023',
        message: expect.stringMatching(/^unknown subject/),
      });
    await expect(as(A, `select set_subject('morse', null)`)).rejects.toMatchObject({
      code: '22023',
      message: 'on or off is required',
    });
    expect(await off()).toEqual([]);
  });

  it('refuses to switch off the last story that is on; the unshipped example is none', async () => {
    await set('morse', false);
    await expect(set('arabic', false)).rejects.toMatchObject({
      code: 'P0001',
      hint: 'last-story',
      message: 'at least one story stays on',
    });
    expect(await off()).toEqual(['morse']);
  });

  it('changes only the caller’s own row, which nobody writes or reads for them', async () => {
    await set('morse', false, B);
    expect(await off(A)).toEqual([]);
    expect(await as(A, `select subjects_off from profiles where id = '${B}'`)).toBeUndefined();
    expect(await as(B, `select subjects_off from profiles where id = '${B}'`)).toEqual(['morse']);
    await expect(
      as(A, `update profiles set subjects_off = '{arabic}' where id = '${A}'`),
    ).rejects.toThrow(/permission denied/);
    await db.exec('set local role anon');
    await expect(db.query(`select set_subject('morse', false)`)).rejects.toThrow(
      /permission denied/,
    );
  });

  it('works without a wallet row, and says so without a profile row', async () => {
    await rows('delete from wallets where user_id = $1', [A]);
    expect(await set('morse', false)).toEqual(['morse']);
    await rows('delete from profiles where id = $1', [A]);
    await expect(set('morse', true)).rejects.toMatchObject({ hint: 'no-profile' });
  });
});

describe('today’s contracts when a story is switched', () => {
  it('two stories on, one off: three contracts, none of the off story, at once', async () => {
    await start('morse', 'arabic');
    await openBoard();
    await set('morse', false);
    expect(await subjects()).toEqual(['arabic', 'arabic', null]);
    expect((await board()).map((c) => c.slot)).toEqual([1, 2, 3]);
    expect((await board()).map((c) => c.id)).not.toContain('habit-subjects');
  });

  it('no board yet: none is made by the switch, and the first one leaves the story out', async () => {
    await start('morse', 'arabic');
    await set('morse', false);
    expect(await board()).toEqual([]);
    await openBoard();
    expect(await subjects()).toEqual(['arabic', 'arabic', null]);
  });

  it.each([
    ['the off story’s', `t.subject_id = 'morse'`],
    ['the other story’s', `t.subject_id = 'arabic'`],
    ['two', `t.subject_id is not null`],
    ['all three', `true`],
  ])('keeps a paid contract as it is, %s paid', async (_, where) => {
    await start('morse', 'arabic');
    await openBoard();
    await pay(where);
    const paid = (await board()).filter((c) => c.paid);
    const money = await gold();
    await set('morse', false);
    const after = await board();
    expect(after).toHaveLength(3);
    expect(after.filter((c) => c.paid)).toEqual(paid);
    expect(after.filter((c) => !c.paid && c.subject === 'morse')).toEqual([]);
    expect(await gold()).toBe(money);
  });

  it('“practice two subjects” goes when fewer than two started stories are left on', async () => {
    await start('morse', 'arabic');
    await rows(
      `insert into daily_contracts (user_id, day, template_id, slot) values
       ($1, $2, 'habit-subjects', 1), ($1, $2, 'morse-runs', 2), ($1, $2, 'arabic-slate', 3)`,
      [A, await today()],
    );
    await set('morse', false);
    const ids = (await board()).map((c) => c.id);
    expect(ids).toHaveLength(3);
    expect(ids).not.toContain('habit-subjects');
    expect(ids).toContain('arabic-slate');
  });

  it('a board that holds a habit contract never gets a second one', async () => {
    await rows(
      `insert into daily_contracts (user_id, day, template_id, slot)
       values ($1, $2, 'habit-subjects', 1)`,
      [A, await today()],
    );
    await start('morse');
    await openBoard();
    expect(await subjects()).toEqual(['morse', 'morse', null]);
  });

  it('“practice two subjects” stays while two started stories are left on', async () => {
    await thirdStory();
    await start('morse', 'arabic', 'greek');
    await rows(
      `insert into daily_contracts (user_id, day, template_id, slot) values
       ($1, $2, 'habit-subjects', 1), ($1, $2, 'morse-runs', 2), ($1, $2, 'arabic-slate', 3)`,
      [A, await today()],
    );
    // The same row, not just the same id: a deleted one can be picked straight back.
    const row = () =>
      rows(`select ctid::text from daily_contracts where template_id = 'habit-subjects'`);
    const before = await row();
    await set('morse', false);
    expect(await row()).toEqual(before);
  });

  it('the only started story off leaves the habit; starting the other fills the board', async () => {
    await start('morse');
    await openBoard();
    await set('morse', false);
    expect(await subjects()).toEqual([null]);
    await openBoard();
    expect(await subjects()).toEqual([null]);
    await start('arabic');
    await openBoard();
    expect(await subjects()).toEqual(['arabic', 'arabic', null]);
  });

  it('switching on changes a full board nothing, and fills one that isn’t full', async () => {
    await start('morse', 'arabic');
    await set('morse', false);
    await openBoard();
    const full = await board();
    await set('morse', true);
    await openBoard();
    expect(await board()).toEqual(full);
  });

  it('off and on again many times: no fourth contract and no second payment', async () => {
    await start('morse', 'arabic');
    await rows(`insert into daily_activity (user_id, day, minutes) values ($1, $2, 300)`, [
      A,
      await today(),
    ]);
    await rows(
      `insert into subject_events (user_id, day, subject_id, kind, count)
       select $1, $2, subject_id, kind, 100 from subject_event_kinds where kind !~ '^trial-'
       on conflict (user_id, day, subject_id, kind) do update set count = 100`,
      [A, await today()],
    );
    await rows(
      `insert into subject_events (user_id, day, subject_id, kind, count)
       values ($1, $2, 'morse', 'session', 3), ($1, $2, 'arabic', 'session', 3)
       on conflict (user_id, day, subject_id, kind) do nothing`,
      [A, await today()],
    );
    await openBoard();
    const paid = await board();
    expect(paid.map((c) => c.paid)).toEqual([true, true, true]);
    const money = await gold();
    for (const story of ['morse', 'arabic', 'morse', 'arabic']) {
      await set(story, false);
      await openBoard();
      await set(story, true);
      await openBoard();
    }
    expect(await board()).toEqual(paid);
    expect(await gold()).toBe(money);
  });

  it('a third story fills the place of the one switched off, and gets its own switch', async () => {
    await thirdStory();
    await start('morse', 'arabic', 'greek');
    await openBoard();
    for (const story of ['morse', 'arabic']) {
      await set(story, false);
      expect(await board()).toHaveLength(3);
      expect(await subjects()).not.toContain(story);
    }
    expect(await subjects()).toEqual(['greek', 'greek', null]);
    await expect(set('greek', false)).rejects.toMatchObject({ hint: 'last-story' });
  });

  it('an event’s contract goes with its story, and never comes while that story is off', async () => {
    await rows(
      `update world_events set starts = '01-01', ends = '12-31' where id = 'arabic-language-day'`,
    );
    await start('morse', 'arabic');
    await openBoard();
    expect((await board()).map((c) => c.id)).toContain('event-arabic-language-day');
    await set('arabic', false);
    expect(await subjects()).toEqual(['morse', 'morse', null]);
    await rows('delete from daily_contracts');
    await openBoard();
    expect(await subjects()).toEqual(['morse', 'morse', null]);
  });

  it('the event’s contract takes the one free place on a board being filled', async () => {
    await rows(
      `update world_events set starts = '01-01', ends = '12-31' where id = 'arabic-language-day'`,
    );
    await start('morse', 'arabic');
    await rows(
      `insert into daily_contracts (user_id, day, template_id, slot, paid_gold) values
       ($1, $2, 'habit-minutes', 1, null), ($1, $2, 'morse-runs', 2, 15)`,
      [A, await today()],
    );
    await set('morse', false);
    expect((await board()).map((c) => c.id)).toEqual([
      'habit-minutes',
      'morse-runs',
      'event-arabic-language-day',
    ]);
  });

  it('a session in an off story still saves and pays, and progress is as it was', async () => {
    await start('morse', 'arabic');
    const progress = () =>
      rows('select * from subject_progress where user_id = $1 order by subject_id', [A]);
    const before = await progress();
    await set('morse', false);
    await set('morse', true);
    await set('morse', false);
    expect(await progress()).toEqual(before);
    const saved = (await as(
      A,
      `select save_session('morse', gen_random_uuid(), '{}', '[]', '[]', 10, 1)`,
    )) as { duplicate: boolean; award: { xp_earned: number } };
    expect(saved).toMatchObject({ duplicate: false, award: { xp_earned: 10 } });
    expect(await subjects()).toEqual(['arabic', 'arabic', null]);
  });
});
