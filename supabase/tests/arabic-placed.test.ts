import type { PGlite } from '@electric-sql/pglite';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { subjectApi } from '../../src/core/progress/subjectApi.ts';
import { supabaseStore } from '../../src/core/progress/supabaseStore.ts';
import { reportWords, reportWordTrial } from '../../src/subjects/arabic/core/report.ts';
import { LESSON_COUNT } from '../../src/subjects/arabic/letters.ts';
import { reportSession } from '../../src/subjects/arabic/lesson/report.ts';
import {
  applyTrial,
  applyWordTrial,
  NEW_PROGRESS,
  place,
  skippedTrials,
  startOver,
  type ArabicProgress,
} from '../../src/subjects/arabic/progress.ts';
import { CHAPTER, REGULARS } from '../../src/subjects/arabic/questline.ts';
import { preparedDatabase } from './database.ts';
import { standInClient } from './standInClient.ts';

// A player placed past some of the Caravanserai’s trials (#1550) through the real save_session_on:
// the database counts a trial only after the one before it, and every passed trial must pay, once.

const A = '00000000-0000-0000-0000-0000000000a1';

let db: PGlite;
const rows = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
/** Set to make every save that carries no state fail: the follow-ups that send what’s left. */
let offline = false;
const sizes: number[] = [];
const page = () => {
  const stand = standInClient(rows);
  const client = {
    from: stand.from,
    async rpc(fn: string, args: Record<string, unknown>) {
      if (fn === 'save_session_on') {
        sizes.push((args['p_events'] as unknown[] | null)?.length ?? 0);
        if (offline && args['p_state'] == null) return { error: { message: 'offline' } };
      }
      return stand.rpc(fn, args);
    },
  };
  return subjectApi<ArabicProgress>(
    { id: 'arabic', skills: ['listen', 'read'] },
    supabaseStore(client as unknown as SupabaseClient),
  );
};

const xpOf = (n: number) =>
  n === CHAPTER.number ? CHAPTER.trial.xp : (REGULARS.find((r) => r.number === n)?.trial.xp ?? 0);
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

/** Passes trial `n` as its screen does, and reports it. */
async function pass(api: ReturnType<typeof page>, p: ArabicProgress, n: number) {
  if (n === CHAPTER.number) {
    const { next, passed } = applyTrial(p, 1, CHAPTER.trial.accuracy);
    expect(passed).toBe(true);
    await reportSession(api, next, [], xpOf(n), 60, new Date(), true, n);
    return next;
  }
  const { next, passed } = applyWordTrial(p, n, 1, 0.9);
  expect(passed).toBe(true);
  await reportWordTrial(api, next, [], { road: n, xp: xpOf(n), passed }, 60);
  return next;
}

/** The trials that gave their chest, one row each. */
const chests = async () =>
  (
    (await rows(
      `select substr(source_key, 8)::int as n from chests
       where user_id = $1 and source = 'trial' order by n`,
      [A],
    )) as { n: number }[]
  ).map((r) => r.n);
const xp = async () =>
  ((await rows(`select xp from wallets where user_id = $1`, [A])) as { xp: number }[])[0]?.xp;

beforeAll(async () => {
  db = await preparedDatabase();
  await db.query('insert into auth.users (id, email) values ($1, $2)', [A, 'a@x.com']);
});
beforeEach(async () => {
  offline = false;
  sizes.length = 0;
  await db.exec('begin');
  await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [A]);
});
afterEach(async () => {
  await db.exec('rollback');
  vi.restoreAllMocks();
});

describe('the rewards of a placed player’s trials', () => {
  it('placed far in: own trial first, then the skipped ones one by one, all paid once', async () => {
    const api = page();
    // Sixty word chapters known: the Sign and sixty regulars’ trials are skipped.
    let p = place(NEW_PROGRESS, LESSON_COUNT + 60);
    p = await pass(api, p, 62);
    expect(await chests()).toEqual([]);
    expect(await xp()).toBe(xpOf(62));
    for (const n of skippedTrials(p)) {
      // The database gives 3000 XP a day at most: each of these on a day of its own.
      await rows(`delete from daily_activity where user_id = $1`, [A]);
      p = await pass(api, p, n);
      // Paid as far as the gap is filled, never further.
      expect(await chests()).toEqual(n < 61 ? upTo(n) : upTo(62));
    }
    expect(skippedTrials(p)).toEqual([]);
    expect(await chests()).toEqual(upTo(62));
    // Only the passes brought XP, each once: the wallet holds the sum of them.
    expect(await xp()).toBe(upTo(62).reduce((sum, n) => sum + xpOf(n), 0));
    expect(sizes.length).toBeGreaterThan(0);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(50);

    // Sent again on another day: still one chest each, and no XP.
    const before = await xp();
    await rows(`update subject_events set day = day - 1 where user_id = $1`, [A]);
    await reportWords(api, { ...p, sessions: p.sessions + 1 }, [], false, 60);
    expect(await chests()).toEqual(upTo(62));
    expect(await xp()).toBe(before);
  }, 60_000);

  it('went back to the beginning: a trial the database dropped is still paid', async () => {
    const api = page();
    let p = place(NEW_PROGRESS, LESSON_COUNT + 1);
    p = await pass(api, p, 2);
    expect(await chests()).toEqual([]);
    p = startOver(p);
    p = await pass(api, p, 1);
    await pass(api, p, 3);
    expect(await chests()).toEqual([1, 2, 3]);
    expect(await xp()).toBe(xpOf(1) + xpOf(2) + xpOf(3));
  });

  it('more waiting than one save takes: all paid as the gap is filled', async () => {
    const api = page();
    const p = {
      ...place(NEW_PROGRESS, LESSON_COUNT + 1),
      guest: true,
      words: { ...NEW_PROGRESS.words, chapter: 119, trials: upTo(120).slice(2) },
    };
    await pass(api, p, 2);
    expect(await chests()).toEqual(upTo(120));
    expect(sizes.length).toBeGreaterThan(0);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(50);
    expect(await xp()).toBe(xpOf(2));
  });

  it('the rest not sent and the page closed: the next sessions make it up', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let api = page();
    let p: ArabicProgress = {
      ...place(NEW_PROGRESS, LESSON_COUNT + 1),
      guest: true,
      words: { ...NEW_PROGRESS.words, chapter: 119, trials: upTo(120).slice(2) },
    };
    offline = true;
    p = await pass(api, p, 2);
    expect((await chests()).length).toBeLessThan(120);
    // A new page holds nothing of the old one’s. Word sessions, which count up as they go.
    offline = false;
    api = page();
    for (let i = 0; i < 6; i++) {
      p = { ...p, sessions: p.sessions + 1 };
      await reportWords(api, p, [], false, 60);
    }
    expect(await chests()).toEqual(upTo(120));
    expect(await xp()).toBe(xpOf(2));
  });
});
