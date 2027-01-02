import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { check, caseTimeout, replaying } from '../../tests/random.ts';
import { PAIRS_GOLD } from '../../src/core/progress/economy.ts';
import {
  amounts,
  HOUR,
  hours,
  migratedDatabase,
  passTime,
  startTime,
  tally,
} from './randomPlayers.ts';

// Random days of earning, buying and opening chests in the real SQL (#1090). Prices and drop
// tables come from content/, as docs/game/economy.md gives them.
const content = <T>(file: string) =>
  (
    JSON.parse(
      readFileSync(join(import.meta.dirname, '..', '..', 'content', 'core', file), 'utf8'),
    ) as { items: { id: string; type: string; data: T }[] }
  ).items;
const wares = new Map(
  content<{ price: number; kind: string }>('items.json').map((i) => [i.id, i.data]),
);
const drops = new Map(
  content<{ gold: [number, number]; price?: { gold?: number; gems?: number } }>('chests.json')
    .filter((i) => i.type === 'chest')
    .map((i) => [i.id, i.data]),
);

let database: Awaited<ReturnType<typeof migratedDatabase>>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  database = await migratedDatabase();
});

const save = fc.record({
  do: fc.constant('save' as const),
  subject: fc.constantFrom('morse', 'arabic'),
  amounts,
  // Passing trials earns chests.
  trial: fc.option(fc.integer({ min: 1, max: 4 })),
});
const action = fc.oneof(
  { weight: 4, arbitrary: save },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('resend' as const), which: fc.nat() }) },
  {
    weight: 5,
    arbitrary: fc.record({
      do: fc.constant('buy' as const),
      which: fc.nat(),
      // A double tap.
      twice: fc.boolean(),
      // Now and then something that isn't on today's stall.
      other: fc.option(fc.constantFrom(...wares.keys(), 'no-such-ware'), { freq: 5, nil: null }),
    }),
  },
  {
    weight: 3,
    arbitrary: fc.record({
      do: fc.constant('open' as const),
      which: fc.nat(),
      twice: fc.boolean(),
    }),
  },
  {
    weight: 4,
    arbitrary: fc.record({
      do: fc.constant('chest' as const),
      kind: fc.constantFrom('wooden', 'brass', 'jeweled', 'signal-chest'),
      // Now and then an earlier try sent again.
      again: fc.option(fc.nat(), { freq: 4, nil: null }),
      twice: fc.boolean(),
    }),
  },
  // A gift, then chest after chest: how the day’s third comes to be bought.
  {
    weight: 1,
    arbitrary: fc.record({
      do: fc.constant('spree' as const),
      kinds: fc.array(fc.constantFrom('wooden', 'brass', 'jeweled'), {
        minLength: 4,
        maxLength: 5,
      }),
    }),
  },
  // A finished game of Pairs; now and then an earlier one sent again.
  {
    weight: 3,
    arbitrary: fc.record({
      do: fc.constant('pairs' as const),
      again: fc.option(fc.nat(), { freq: 4, nil: null }),
    }),
  },
  // Opening the square: streak shields are used here.
  { weight: 1, arbitrary: fc.record({ do: fc.constant('look' as const) }) },
  { weight: 3, arbitrary: fc.record({ do: fc.constant('pass' as const), hours }) },
  // A goal day, a shield, a day missed: how a shield comes to be used.
  { weight: 1, arbitrary: fc.record({ do: fc.constant('missed' as const) }) },
  {
    weight: 1,
    arbitrary: fc.record({
      do: fc.constant('habit' as const),
      days: fc.integer({ min: 2, max: 9 }),
    }),
  },
);

interface Wallet {
  gold: number;
  gems: number;
  shields: number;
}
interface Contents {
  kind: string;
  gold: number;
  gems: number;
  item: string | null;
  item_gold: number;
  shield: boolean;
  shield_gold: number;
  already_open: boolean;
  wallet?: unknown;
}

const PLAYER_TABLES = [
  'wallets',
  'daily_activity',
  'daily_chests',
  'daily_contracts',
  'subject_progress',
  'subject_events',
  'review_cards',
  'review_log',
  'saved_sessions',
  'owned_items',
  'chests',
  'player_achievements',
];

describe('the database’s gold, gems and shields', () => {
  const reached = tally(
    'bought',
    'boughtShield',
    'poor',
    'ownedAlready',
    'notInStock',
    'opened',
    'openedAgain',
    'resent',
    'shieldUsed',
    'chestBought',
    'jeweledBought',
    'chestAgain',
    'chestLimit',
    'chestPoor',
    'pairsPaid',
    'pairsAgain',
    'pairsSecond',
  );

  it('pays a game of Pairs in gold (#1913)', async () => {
    await database.newPlayer(new Date('2027-01-01T12:00:00Z'), 'pairs');
    await expect(
      database.rows('select public.finish_pairs(gen_random_uuid()) as r'),
    ).resolves.toMatchObject([{ r: { paid: PAIRS_GOLD } }]);
  });

  it(
    'stay in range, a purchase costs its price, and refusals and repeats change nothing',
    async () => {
      await check(
        fc.asyncProperty(
          startTime,
          fc.array(action, { minLength: 5, maxLength: 40 }),
          async (start, actions) => {
            const user = await database.newPlayer(start, actions);
            const sent: unknown[][] = [];
            /** The chests bought so far: each try's key and what it answered; and how many a day. */
            const bought: { key: string; contents: Contents }[] = [];
            const perDay = new Map<string, number>();
            /** Games of Pairs sent so far, the keys that were paid, and the days they paid. */
            const games: string[] = [];
            const paidKeys = new Set<string>();
            const pairsDays = new Set<string>();
            const one = async <T>(sql: string, params: unknown[] = []) =>
              ((await database.rows<{ r: T }>(`select ${sql} as r`, params))[0] as { r: T }).r;
            /** Everything saved about the player, to see that nothing changed. */
            const everything = () =>
              database.owner(
                PLAYER_TABLES.map(
                  (t) =>
                    `select '${t}' as t, to_jsonb(x)::text as row from public.${t} x where user_id = $1`,
                ).join(' union all ') + ' order by 1, 2',
                [user],
              );
            const wallet = async (): Promise<Wallet> =>
              (
                await database.owner<Wallet>(
                  `select gold, gems, streak_shields as shields from public.wallets
                     where user_id = $1`,
                  [user],
                )
              )[0] ?? { gold: 0, gems: 0, shields: 0 };
            const owned = async () =>
              (
                await database.owner<{ item_id: string }>(
                  'select item_id from public.owned_items where user_id = $1 order by 1',
                  [user],
                )
              ).map((r) => r.item_id);
            const sendSave = (args: unknown[]) =>
              one<{ duplicate: boolean }>(
                'public.save_session($1, $2, null, $3::jsonb, $4::jsonb, $5, $6, $7::jsonb)',
                args,
              );

            const play = async (
              a:
                | Exclude<(typeof actions)[number], { do: 'habit' | 'missed' | 'spree' }>
                | { do: 'gift' },
            ) => {
              if (a.do === 'save') {
                const at = new Date().toISOString();
                const review = { item: 'char:E', rating: 3, reviewed_at: at, due: at, state: 1 };
                const args = [
                  a.subject,
                  `5e550000-0000-4000-8000-${String(sent.length).padStart(12, '0')}`,
                  JSON.stringify([{ ...review, card: {}, log: {} }]),
                  '[]',
                  a.amounts.xp,
                  a.amounts.minutes,
                  JSON.stringify(a.trial ? [{ kind: `trial-${a.trial}`, count: 1 }] : []),
                ];
                const before = await everything();
                try {
                  await sendSave(args);
                  sent.push(args);
                } catch (e) {
                  expect(String(e)).toMatch(/invalid amounts/);
                  expect(await everything()).toEqual(before);
                }
              } else if (a.do === 'resend') {
                const args = sent[a.which % sent.length];
                if (!args) return;
                const before = await everything();
                expect(await sendSave(args)).toMatchObject({ duplicate: true });
                expect(await everything()).toEqual(before);
                reached.hit('resent');
              } else if (a.do === 'buy') {
                const stall = await one<{ wares: { id: string }[] }>('public.market_today()');
                const id = a.other ?? stall.wares[a.which % stall.wares.length]?.id ?? '';
                const ware = wares.get(id);
                const had = await wallet();
                const mine = await owned();
                const before = await everything();
                const shield = ware?.kind === 'functional';
                // A rare thing is there every day (#1909).
                const why = !(ware?.kind === 'treasure' || stall.wares.some((w) => w.id === id))
                  ? 'not for sale today'
                  : (shield ? had.shields >= 2 : mine.includes(id))
                    ? 'already owned'
                    : had.gold < (ware?.price ?? 0)
                      ? 'too little gold'
                      : null;
                const bought = await one('public.buy_item($1)', [id]).then(
                  () => null,
                  (e: Error) => e.message,
                );
                // Refused for its own reason, not because the wallet's check stopped it.
                expect(bought).toBe(why);
                if (why) {
                  expect(await everything()).toEqual(before);
                  reached.hit('poor', why === 'too little gold');
                  reached.hit('ownedAlready', why === 'already owned');
                  reached.hit('notInStock', why === 'not for sale today');
                } else {
                  expect(await wallet()).toEqual({
                    gold: had.gold - (ware?.price ?? 0),
                    gems: had.gems,
                    shields: had.shields + (shield ? 1 : 0),
                  });
                  expect(await owned()).toEqual(shield ? mine : [...mine, id].sort());
                  reached.hit(shield ? 'boughtShield' : 'bought');
                }
              } else if (a.do === 'open') {
                const chests = await database.owner<{ id: string; contents: Contents | null }>(
                  `select id, contents from public.chests where user_id = $1
                     order by source, source_key`,
                  [user],
                );
                const chest = chests[a.which % chests.length];
                if (!chest) return;
                const had = await wallet();
                const mine = await owned();
                const before = await everything();
                const got = await one<Contents>('public.open_chest($1)', [chest.id]);
                if (chest.contents) {
                  expect(got).toEqual({ ...chest.contents, already_open: true });
                  expect(await everything()).toEqual(before);
                  reached.hit('openedAgain');
                  return;
                }
                const [low, high] = drops.get(got.kind)?.gold ?? [0, 0];
                expect(got.gold).toBeGreaterThanOrEqual(low);
                expect(got.gold).toBeLessThanOrEqual(high);
                expect(await wallet()).toEqual({
                  gold: had.gold + got.gold + got.item_gold + got.shield_gold,
                  gems: had.gems + got.gems,
                  shields: had.shields + (got.shield && !got.shield_gold ? 1 : 0),
                });
                const given = got.item && !got.item_gold ? [got.item] : [];
                expect(await owned()).toEqual([...mine, ...given].sort());
                reached.hit('opened');
              } else if (a.do === 'chest') {
                // economy.md: a price, 3 a day in all, and one try (its key) pays once.
                const earlier =
                  a.again === null
                    ? undefined
                    : bought.at(a.again < 0 ? -1 : a.again % bought.length);
                const key =
                  earlier?.key ??
                  `c4e50000-0000-4000-8000-${String(bought.length).padStart(12, '0')}`;
                const price = drops.get(a.kind)?.price;
                const day = await one<string>('public.player_today()::text');
                const had = await wallet();
                const mine = await owned();
                const before = await everything();
                const refused = await one('public.buy_chest($1, $2)', [a.kind, key]).then(
                  () => null,
                  (e: Error) => e.message,
                );
                const read = () =>
                  one<(Contents & { left: number }) | null>('public.bought_chest($1)', [key]);
                const today = perDay.get(day) ?? 0;
                if (earlier) {
                  expect(refused).toBeNull();
                  expect(await read()).toMatchObject({
                    ...earlier.contents,
                    already_open: true,
                    left: 3 - today,
                  });
                  expect(await everything()).toEqual(before);
                  reached.hit('chestAgain');
                  return;
                }
                const why = !price
                  ? ['not for sale']
                  : [
                      today >= 3 && 'enough for today',
                      had.gold < (price.gold ?? 0) && 'too little gold',
                      had.gems < (price.gems ?? 0) && 'too few gems',
                    ].filter((w) => w !== false);
                if (why.length) {
                  expect(why).toContain(refused);
                  expect(await everything()).toEqual(before);
                  expect(await read()).toBeNull();
                  reached.hit('chestLimit', refused === 'enough for today');
                  reached.hit('chestPoor', refused !== 'enough for today');
                  return;
                }
                expect(refused).toBeNull();
                const got = (await read()) as Contents & { left: number };
                const { left, ...contents } = got;
                delete contents.wallet;
                expect(left).toBe(2 - today);
                expect(got.already_open).toBe(true);
                const [low, high] = drops.get(a.kind)?.gold ?? [0, 0];
                expect(got.gold).toBeGreaterThanOrEqual(low);
                expect(got.gold).toBeLessThanOrEqual(high);
                expect(await wallet()).toEqual({
                  gold: had.gold - (price?.gold ?? 0) + got.gold + got.item_gold + got.shield_gold,
                  gems: had.gems - (price?.gems ?? 0) + got.gems,
                  shields: had.shields + (got.shield && !got.shield_gold ? 1 : 0),
                });
                const given = got.item && !got.item_gold ? [got.item] : [];
                expect(await owned()).toEqual([...mine, ...given].sort());
                bought.push({ key, contents });
                perDay.set(day, today + 1);
                reached.hit('chestBought');
                reached.hit('jeweledBought', a.kind === 'jeweled');
              } else if (a.do === 'pairs') {
                // economy.md: 10 gold for the first game of the day, once per day.
                const earlier =
                  a.again === null || !games.length ? undefined : games[a.again % games.length];
                const key =
                  earlier ?? `9a195000-0000-4000-8000-${String(games.length).padStart(12, '0')}`;
                if (!earlier) games.push(key);
                const day = await one<string>('public.player_today()::text');
                const had = await wallet();
                const got = await one<{ paid: number }>('public.finish_pairs($1)', [key]);
                const again = paidKeys.has(key);
                const pays = !again && !pairsDays.has(day);
                expect(got.paid).toBe(again || pays ? PAIRS_GOLD : 0);
                expect(await wallet()).toEqual({
                  ...had,
                  gold: had.gold + (pays ? PAIRS_GOLD : 0),
                });
                if (pays) {
                  paidKeys.add(key);
                  pairsDays.add(day);
                }
                reached.hit('pairsPaid', pays);
                reached.hit('pairsAgain', again);
                reached.hit('pairsSecond', !again && !pays);
              } else if (a.do === 'gift') {
                await database.owner(
                  `insert into public.wallets (user_id, gold, gems) values ($1, 500, 12)
                   on conflict (user_id) do update
                   set gold = public.wallets.gold + 500, gems = public.wallets.gems + 12`,
                  [user],
                );
              } else if (a.do === 'look') {
                const had = await wallet();
                await one('public.today_status()');
                reached.hit('shieldUsed', (await wallet()).shields < had.shields);
              } else if (a.do === 'pass') {
                passTime(a.hours * HOUR);
              }
            };

            const goalDay = {
              do: 'save' as const,
              subject: 'morse' as const,
              amounts: { xp: 600, minutes: 20 },
              trial: null,
            };
            for (const a of actions) {
              const steps =
                a.do === 'habit'
                  ? Array.from({ length: a.days }, () => [
                      goalDay,
                      { do: 'pass' as const, hours: 24 },
                    ]).flat()
                  : a.do === 'missed'
                    ? [
                        goalDay,
                        { do: 'buy' as const, which: 0, twice: false, other: 'streak-shield' },
                        { do: 'pass' as const, hours: 48 },
                        { do: 'look' as const },
                      ]
                    : a.do === 'spree'
                      ? [
                          { do: 'gift' as const },
                          ...a.kinds.map((kind) => ({
                            do: 'chest' as const,
                            kind,
                            again: null,
                            twice: false,
                          })),
                        ]
                      : (a.do === 'buy' || a.do === 'open') && a.twice
                        ? [a, a]
                        : // A double tap on a chest is one try: the second send has its key.
                          a.do === 'chest' && a.twice && a.again === null
                          ? [a, { ...a, again: -1 }]
                          : [a];
              for (const step of steps) {
                await play(step);
                const now = await wallet();
                expect(Math.min(now.gold, now.gems, now.shields)).toBeGreaterThanOrEqual(0);
                expect(now.shields).toBeLessThanOrEqual(2);
              }
            }
          },
        ),
        25,
      );
      if (!replaying) expect(reached.missing(), JSON.stringify(reached.counts)).toEqual([]);
    },
    caseTimeout,
  );
});
