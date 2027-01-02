// Random cases (ADR 0074), #1949 check 6a: 10,000 days of swaps in any order. The summed price of
// a player's things never changes, gold falls only by the fee, and nothing rare or earned comes
// from the merchant.
import fc from 'fast-check';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { caseTimeout, check, replaying } from '../../tests/random.ts';
import fees from '../../content/core/merchant.json' with { type: 'json' };
import { HOUR, migratedDatabase, passTime, startTime, tally } from './randomPlayers.ts';

const DAYS = 100;
const AT_START = [
  'tarboosh',
  'sunhat',
  'home-chair',
  'home-desert',
  'home-clock',
  'home-bookcase',
  'wallpaper-zellige',
  'floor-terracotta',
  'cloak',
  'streak-shield',
];

const day = fc.record({
  /** What is picked up: mostly one he takes for one he brought. */
  take: fc.nat({ max: 20 }),
  from: fc.nat({ max: 2 }),
  wild: fc.option(fc.tuple(fc.nat({ max: 20 }), fc.nat({ max: 20 })), { nil: null, freq: 5 }),
  again: fc.boolean(),
  wear: fc.boolean(),
  purse: fc.option(fc.nat({ max: 80 }), { nil: null, freq: 8 }),
});

let game: Awaited<ReturnType<typeof migratedDatabase>>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  game = await migratedDatabase();
});
afterAll(() => {
  vi.useRealTimers();
});

describe('the merchant, any days', () => {
  it(
    'never makes anyone richer',
    async () => {
      // Read here: the file must still load where there is no merchant yet.
      const FEES = (fees.items?.[0]?.data.fees ?? {}) as Record<string, number>;
      const seen = tally('swapped', 'refused', 'same', 'second');
      const { rows, owner, newPlayer } = game;
      const items = new Map<string, { price: number; kind: string; earned: boolean }>();
      for (const i of await owner<{ id: string; price: number; kind: string; earned: boolean }>(
        'select id, price, kind, milestone is not null as earned from items',
      ))
        items.set(i.id, i);
      await check(
        fc.asyncProperty(
          startTime,
          fc.array(day, { minLength: DAYS, maxLength: DAYS, size: 'max' }),
          async (start, days) => {
            const id = await newPlayer(start, days);
            await owner(
              `insert into owned_items (user_id, item_id, source)
               select $1, x, 'market' from unnest($2::text[]) x`,
              [id, AT_START],
            );
            await owner(
              `insert into wallets (user_id, gold) values ($1, 100000)
               on conflict (user_id) do update set gold = 100000`,
              [id],
            );
            const state = async () => {
              const [s] = await owner<{ gold: number; owned: string[] }>(
                `select w.gold, array(select item_id from owned_items
                   where user_id = w.user_id order by 1) as owned
                 from wallets w where user_id = $1`,
                [id],
              );
              return s;
            };
            const worth = (owned: string[]) =>
              owned.reduce((sum, i) => sum + (items.get(i)?.price ?? 0), 0);
            const swap = async (give: string, get: string) => {
              try {
                await rows('select swap_item($1, $2)', [give, get]);
                return true;
              } catch (e) {
                if ((e as { code: string }).code !== 'P0001') throw e;
                return false;
              }
            };
            let last = await state();
            const atStart = worth(last.owned);
            for (const d of days) {
              passTime(24 * HOUR);
              if (d.purse !== null)
                await owner('update wallets set gold = $2 where user_id = $1', [id, d.purse]);
              if (d.purse !== null) last = await state();
              await rows('update profiles set avatar = $2 where id = $1', [
                id,
                JSON.stringify(d.wear ? { gear: { head: last.owned[0] } } : {}),
              ]);
              // What he brought, asked as merchant_today() asks it, without its cost per day.
              const asked = owner<{ things: string[] }>(
                'select merchant_stock(player_today()) as things',
              );
              await expect(asked).resolves.toHaveLength(1);
              const [{ things }] = await asked;
              const priced = (i: string) => items.get(i)?.price;
              const get = things[d.from];
              const fits = last.owned.filter(
                (i) => priced(i) === priced(get) && !items.get(i)?.earned && i !== 'streak-shield',
              );
              let give = fits[d.take % (fits.length || 1)] ?? last.owned[0];
              let want = get;
              if (d.wild) {
                give = last.owned[d.wild[0] % last.owned.length];
                want = [...items.keys()][d.wild[1] % items.size];
              }
              const ok = await swap(give, want);
              const now = await state();
              if (ok) {
                seen.hit('swapped');
                const got = items.get(want);
                expect(got?.earned).toBe(false);
                expect(['gear', 'color', 'furniture', 'style']).toContain(got?.kind);
                expect(things).toContain(want);
                expect(now.owned).toEqual([...last.owned.filter((i) => i !== give), want].sort());
                expect(last.gold - now.gold).toBe(FEES[String(got?.price)]);
                if (d.again) {
                  // The same again changes nothing; another is refused.
                  seen.hit('same', await swap(give, want));
                  const other = things[(d.from + 1) % 3];
                  const theirs = now.owned.find((i) => priced(i) === priced(other) && i !== want);
                  if (theirs) {
                    expect(await swap(theirs, other)).toBe(false);
                    seen.hit('second');
                  }
                  expect(await state()).toEqual(now);
                }
              } else {
                seen.hit('refused');
                expect(now).toEqual(last);
              }
              expect(worth(now.owned)).toBe(atStart);
              last = now;
            }
          },
        ),
        100,
      );
      if (!replaying) expect(seen.missing(), JSON.stringify(seen.counts)).toEqual([]);
    },
    // 10,000 days of real SQL: about two minutes.
    3 * caseTimeout,
  );
});
