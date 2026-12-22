// What the random-case tests of the database share: the real migrations, a new player for each
// case and the days passing. PGlite reads the time from JavaScript's Date, so the SQL lives through
// those days with nothing replaced. now() stands still inside a transaction, so nothing here is
// rolled back: every statement commits, and no two cases share a player.
import { PGlite } from '@electric-sql/pglite';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { vi } from 'vitest';

export async function migratedDatabase() {
  const db = new PGlite();
  const read = (...path: string[]) => readFileSync(join(import.meta.dirname, ...path), 'utf8');
  await db.exec(read('supabase-shim.sql'));
  for (const file of readdirSync(join(import.meta.dirname, '..', 'migrations')).sort())
    if (file.endsWith('.sql')) await db.exec(read('..', 'migrations', file));
  // A chest's id decides what it holds: made from whose it is and what earned it, not random, so
  // the same case holds the same chests.
  await db.exec(`
    create function public.test_chest_id() returns trigger language plpgsql as $$
    begin
      new.id := md5(new.user_id::text || ':' || new.source || ':' || new.source_key)::uuid;
      return new;
    end $$;
    create trigger test_chest_id before insert on public.chests
      for each row execute function public.test_chest_id();`);
  const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
    (await db.query<T>(sql, params)).rows;

  /**
   * A new account, signed in from here on (player_today and every function see it). Its id comes
   * from the case (it decides the contracts and chests), so one case replayed alone does the same.
   */
  async function newPlayer(start: Date, theCase: unknown) {
    vi.setSystemTime(start);
    const id = createHash('md5')
      .update(fc.stringify([start, theCase]))
      .digest('hex')
      .replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
    await db.exec('reset role');
    // The same case can come twice; deleting an account takes all of its rows.
    await db.query('delete from auth.users where id = $1', [id]);
    await db.query('insert into auth.users (id, email) values ($1, $2)', [id, `${id}@x.test`]);
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [id]);
    await db.exec('set role authenticated');
    return id;
  }
  /** Reads past row-level security, as the database's owner. */
  async function owner<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
    await db.exec('reset role');
    try {
      return await rows<T>(sql, params);
    } finally {
      await db.exec('set role authenticated');
    }
  }
  return { rows, owner, newPlayer };
}

export const HOUR = 3_600_000;
export const passTime = (ms: number) => vi.setSystemTime(Date.now() + ms);

export const startTime = fc.date({
  min: new Date('2027-01-01T00:00:00Z'),
  max: new Date('2029-12-31T23:59:59Z'),
  noInvalidDate: true,
});

/** XP and minutes: everyday ones, ones big enough to meet the daily caps, and impossible ones. */
export const amounts = fc.oneof(
  {
    weight: 6,
    arbitrary: fc.record({ xp: fc.integer({ min: 0, max: 600 }), minutes: fc.nat({ max: 60 }) }),
  },
  {
    weight: 3,
    arbitrary: fc.record({
      xp: fc.integer({ min: 1000, max: 10_000 }),
      minutes: fc.integer({ min: 100, max: 240 }),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      xp: fc.oneof(fc.integer({ min: -50, max: 0 }), fc.integer({ min: 10_001, max: 20_000 })),
      minutes: fc.oneof(fc.integer({ min: -50, max: 0 }), fc.integer({ min: 241, max: 2000 })),
    }),
  },
);

/** Time passing: within a day, to the next days, or a gap. */
export const hours = fc.oneof(
  fc.integer({ min: 1, max: 12 }),
  { weight: 2, arbitrary: fc.constant(24) },
  fc.integer({ min: 25, max: 120 }),
);

/** Counts what the random cases reached, so a test can't pass without ever getting there. */
export function tally<K extends string>(...kinds: K[]) {
  const counts = Object.fromEntries(kinds.map((k) => [k, 0])) as Record<K, number>;
  return {
    hit: (kind: K, when = true) => {
      if (when) counts[kind]++;
    },
    missing: () => kinds.filter((k) => counts[k] === 0),
    counts,
  };
}
