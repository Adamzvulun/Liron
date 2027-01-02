import { beforeAll, describe, expect, it } from 'vitest';
import { caseTimeout } from '../../tests/random.ts';
import { preparedDatabase } from './database.ts';

// What a bought chest gives back (#1897, ADR 0079), to a player who owns everything and holds 2
// shields: the most a chest can ever pay them in gold. An exact sum from the tables, and many
// openings through the real function against it.
const { env } = (globalThis as unknown as { process: { env: Record<string, string | undefined> } })
  .process;
/** Openings of each kind: 5,000 on a pull request, 100,000 in the weekly run (RANDOM_RUNS=20). */
const OPENINGS = Math.min(100_000, 5_000 * Number(env.RANDOM_RUNS || 1));
const PER_PLAYER = 250;

let db: Awaited<ReturnType<typeof preparedDatabase>>;
const rows = async <T>(sql: string, params: unknown[] = []) =>
  (await db.query<T>(sql, params)).rows;
beforeAll(async () => {
  db = await preparedDatabase();
});

interface Sum {
  kind: string;
  priceGold: number | null;
  priceGems: number | null;
  gold: number;
  gems: number;
}

/** What each chest for sale pays on average: gold (with the gear and shield as gold) and gems. */
const sums = () =>
  rows<Sum>(`
    select d.kind, d.price_gold as "priceGold", d.price_gems as "priceGems",
      ((d.gold_min + d.gold_max) / 2.0
        + d.gear_chance::numeric * (select avg(i.price) from public.items i
                                    where public.chest_item(i.milestone, i.kind))
        + d.shield_chance::numeric * (select price from public.items where id = 'streak-shield')
      )::float8 as gold,
      (d.gem_chance::numeric * (d.gems_min + d.gems_max) / 2.0)::float8 as gems
    from public.chest_drops d where coalesce(d.price_gold, d.price_gems) is not null
    order by d.kind`);

describe('a bought chest gives back less than it costs (#1897)', () => {
  it('by the exact sum, also by way of gems into jeweled chests', async () => {
    // What the sum is about, read so that a table without prices answers too.
    expect(
      await rows(`
        select kind, (p->>'price_gold')::int as gold, (p->>'price_gems')::int as gems
        from (select kind, to_jsonb(d) as p from chest_drops d) x
        where coalesce(p->>'price_gold', p->>'price_gems') is not null order by kind`),
    ).toEqual([
      { kind: 'brass', gold: 180, gems: null },
      { kind: 'jeweled', gold: null, gems: 5 },
      { kind: 'wooden', gold: 60, gems: null },
    ]);
    const all = await sums();
    expect(all.map((s) => s.kind)).toEqual(['brass', 'jeweled', 'wooden']);
    const forGold = all.filter((s) => s.priceGems === null);
    const forGems = all.filter((s) => s.priceGems !== null);
    // A gem’s worth in gold, put into the best chest for gems over and over.
    let gemWorth = 0;
    for (const s of forGems) {
      expect(s.priceGold, `${s.kind}: one purse`).toBeNull();
      expect(s.gems, `${s.kind} mints gems`).toBeLessThan(s.priceGems as number);
      gemWorth = Math.max(gemWorth, s.gold / ((s.priceGems as number) - s.gems));
    }
    for (const s of forGold) {
      expect(s.gold, s.kind).toBeLessThan(s.priceGold as number);
      expect(s.gold + s.gems * gemWorth, `${s.kind} round the gems`).toBeLessThan(
        s.priceGold as number,
      );
    }
  });

  it(
    `${OPENINGS.toLocaleString('en-US')} openings of each kind agree with the sum`,
    async () => {
      const all = await sums();
      for (const { kind } of all)
        for (let p = 0; p * PER_PLAYER < OPENINGS; p++) {
          // A player of its own per statement: one wallet row updated forever gets slow.
          const id = (await rows<{ id: string }>(`select md5($1)::uuid as id`, [`${kind}:${p}`]))[0]
            ?.id as string;
          await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, `${id}@x`]);
          await db.query(
            `insert into wallets (user_id, streak_shields) values ($1, 2)
             on conflict (user_id) do update set streak_shields = 2`,
            [id],
          );
          await db.query(
            `insert into owned_items (user_id, item_id, source)
             select $1, i.id, 'chest' from items i where chest_item(i.milestone, i.kind)`,
            [id],
          );
          // Fixed ids, so the same chests every run: the test can’t fail by chance.
          await db.query(
            `insert into chests (id, user_id, kind, source, source_key)
             select md5($2 || ':' || $3::int || ':' || n)::uuid, $1, $2, 'trial', n::text
             from generate_series(1, $4::int) n`,
            [id, kind, p, PER_PLAYER],
          );
          await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [id]);
          await db.query(`select count(open_chest(id)) from chests where user_id = $1`, [id]);
        }
      const got = await rows<{
        kind: string;
        n: number;
        gold: number;
        goldSd: number;
        gems: number;
        gemsSd: number;
      }>(`
        select kind, count(*)::int as n, avg(g)::float8 as gold, stddev(g)::float8 as "goldSd",
          avg(m)::float8 as gems, stddev(m)::float8 as "gemsSd"
        from (select kind, (contents->>'gold')::int + (contents->>'item_gold')::int
                + (contents->>'shield_gold')::int as g, (contents->>'gems')::int as m
              from chests) x
        group by kind order by kind`);
      for (const [i, sum] of all.entries()) {
        const seen = got[i] as (typeof got)[number];
        expect([seen.kind, seen.n]).toEqual([sum.kind, OPENINGS]);
        // Four standard errors.
        const near = (sd: number) => (4 * sd) / Math.sqrt(seen.n) + 1e-9;
        expect(Math.abs(seen.gold - sum.gold), `${sum.kind} gold`).toBeLessThan(near(seen.goldSd));
        expect(Math.abs(seen.gems - sum.gems), `${sum.kind} gems`).toBeLessThan(near(seen.gemsSd));
        if (sum.priceGold) expect(seen.gold).toBeLessThan(sum.priceGold);
      }
    },
    caseTimeout,
  );
});
