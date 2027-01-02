// Random cases (ADR 0074): any order of trades and room saves among three friends. Nothing is
// made or lost, no thing makes two houses cozier, and a milestone thing never moves.
import fc from 'fast-check';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { caseTimeout, check, replaying } from '../../tests/random.ts';
import { STARTER } from '../../src/core/home/layout.ts';
import { HOUR, migratedDatabase, passTime, startTime, tally } from './randomPlayers.ts';

// Each has its own things to begin with: gear, a pet, furniture and a style, and one earned.
const AT_START = [
  ['tarboosh', 'home-kilim', 'cloak'],
  ['sunhat', 'home-chair', 'boots'],
  ['sand-cat', 'wallpaper-zellige', 'ear-cups'],
];
const EARNED = ['cloak', 'boots', 'ear-cups'];
const THINGS = AT_START.flat();

const who = fc.nat({ max: 2 });
const thing = fc.nat({ max: THINGS.length - 1 });
const command = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({ do: fc.constant('offer'), who, other: who, thing, want: thing }),
  },
  { weight: 4, arbitrary: fc.record({ do: fc.constant('yes'), n: fc.nat({ max: 5 }) }) },
  fc.record({ do: fc.constant('no'), n: fc.nat({ max: 5 }) }),
  fc.record({ do: fc.constant('back'), n: fc.nat({ max: 5 }) }),
  { weight: 2, arbitrary: fc.record({ do: fc.constant('place'), who, thing }) },
  fc.record({ do: fc.constant('wear'), who, thing: fc.option(thing, { nil: null }) }),
  fc.record({ do: fc.constant('wait'), hours: fc.integer({ min: 1, max: 200 }) }),
);

let game: Awaited<ReturnType<typeof migratedDatabase>>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  game = await migratedDatabase();
});
afterAll(() => {
  vi.useRealTimers();
});

describe('trades, any order', () => {
  it('moves both things when two friends agree, which the cases below build on', async () => {
    const { rows, owner, newPlayer } = game;
    await owner('delete from auth.users');
    const start = new Date('2027-01-02T12:00:00Z');
    const a = await newPlayer(start, 'asked');
    const b = await newPlayer(start, 'offers');
    await owner(
      `insert into owned_items (user_id, item_id, source)
       values ($1, 'tarboosh', 'market'), ($2, 'sunhat', 'market')`,
      [a, b],
    );
    await owner(
      `insert into friendships (low, high, asked_by, accepted_at)
       values (least($1::uuid, $2), greatest($1::uuid, $2), $1, now())`,
      [a, b],
    );
    const made = rows<{ o: { id: string } }>('select offer_trade($1, $2, $3, $4) as o', [
      a,
      'sunhat',
      'tarboosh',
      randomUUID(),
    ]);
    await expect(made).resolves.toMatchObject([{ o: { state: 'open' } }]);
    await rows(`select set_config('request.jwt.claim.sub', $1, false)`, [a]);
    await expect(
      rows('select answer_trade($1, true) as o', [(await made)[0].o.id]),
    ).resolves.toMatchObject([{ o: { state: 'yes' } }]);
    await expect(
      owner('select user_id from owned_items where item_id = $1', ['sunhat']),
    ).resolves.toEqual([{ user_id: a }]);
  });

  it(
    'keeps every thing as it was in number, and never doubles a cozy',
    async () => {
      const seen = tally('moved', 'passedOn', 'refused');
      const { rows, owner, newPlayer } = game;
      await check(
        fc.asyncProperty(
          startTime,
          fc.array(command, { minLength: 10, maxLength: 40 }),
          async (start, commands) => {
            await owner('delete from auth.users');
            const ids: string[] = [];
            for (let i = 0; i < 3; i++) ids.push(await newPlayer(start, [commands, i]));
            for (const [i, items] of AT_START.entries())
              for (const item of items)
                await owner(
                  `insert into owned_items (user_id, item_id, source) values ($1, $2, 'market')`,
                  [ids[i], item],
                );
            await owner(
              `insert into friendships (low, high, asked_by, accepted_at)
             select a.id, b.id, a.id, now() from auth.users a join auth.users b on a.id < b.id`,
            );
            const count = () =>
              owner<{ item_id: string; n: number }>(
                'select item_id, count(*)::int as n from owned_items group by 1 order by 1',
              );
            const atStart = await count();
            const holder = async (item: string) =>
              (
                await owner<{ user_id: string }>(
                  'select user_id from owned_items where item_id = $1',
                  [item],
                )
              )[0].user_id;
            const first = new Map(AT_START.flatMap((items, i) => items.map((t) => [t, ids[i]])));
            const offers: { id: string; from: number; to: number }[] = [];
            const signIn = (i: number) =>
              rows(`select set_config('request.jwt.claim.sub', $1, false)`, [ids[i]]);
            /** A refusal is an answer like any other; anything else fails the case. */
            const call = async (sql: string, params: unknown[]) => {
              try {
                return (await rows<{ o: { id: string; state: string } }>(sql, params))[0]?.o;
              } catch (e) {
                const { code } = e as { code: string };
                if (code !== 'P0001' && code !== '22023') throw e;
                seen.hit('refused');
                return null;
              }
            };
            /** Sets a thing out in its holder’s room, and puts it away so it can be traded on. */
            const setOut = async (i: number, item: string) => {
              const piece = item.startsWith('home-')
                ? [{ id: item, at: [1, 7], facing: 'right' }]
                : [];
              const layout = {
                ...STARTER,
                ...(item.startsWith('wallpaper-') && { wallpaper: 'zellige' }),
                pieces: [...STARTER.pieces, ...piece],
              };
              await signIn(i);
              await call('select save_home($1) as o', [JSON.stringify(layout)]);
              await call('select save_home($1) as o', [JSON.stringify(STARTER)]);
            };
            // Each room has held its own things, so a thing set out elsewhere would count twice.
            for (const [i, items] of AT_START.entries())
              for (const item of items)
                if (item.startsWith('home-') || item.startsWith('wallpaper-'))
                  await setOut(i, item);
            for (const c of commands) {
              if (c.do === 'offer') {
                // Mostly what its holder has for what the other has, so trades happen.
                const give = THINGS[c.thing];
                const want = THINGS[c.want];
                const from = ids.indexOf(await holder(give));
                const to = ids.indexOf(await holder(want));
                if (from === to) continue;
                await signIn(from);
                const o = await call('select offer_trade($1, $2, $3, $4) as o', [
                  ids[to],
                  give,
                  want,
                  randomUUID(),
                ]);
                if (o) offers.unshift({ id: o.id, from, to });
              } else if (c.do === 'yes' || c.do === 'no' || c.do === 'back') {
                const o = offers[c.n % (offers.length || 1)];
                if (!o) continue;
                await signIn(c.do === 'back' ? o.from : o.to);
                const got =
                  c.do === 'back'
                    ? await call('select withdraw_trade($1) as o', [o.id])
                    : await call('select answer_trade($1, $2) as o', [o.id, c.do === 'yes']);
                if (got?.state === 'yes') seen.hit('moved');
              } else if (c.do === 'place') {
                const item = THINGS[c.thing];
                const i = ids.indexOf(await holder(item));
                await setOut(i, item);
                seen.hit('passedOn', first.get(item) !== ids[i]);
              } else if (c.do === 'wear') {
                await signIn(c.who);
                const gear = c.thing === null ? {} : { head: THINGS[c.thing] };
                await rows('update profiles set avatar = $2 where id = $1', [
                  ids[c.who],
                  JSON.stringify({ gear }),
                ]);
              } else if (c.do === 'wait') {
                passTime(c.hours * HOUR);
              }
              expect(await count()).toEqual(atStart);
              for (const item of EARNED) expect(await holder(item)).toBe(first.get(item));
            }
            const houses = await owner<{ thing: string; n: number }>(
              `select x as thing, count(distinct user_id)::int as n
             from homes, unnest(held) x group by 1`,
            );
            expect(houses.length).toBe(3);
            for (const h of houses) expect(h.n, h.thing).toBe(1);
          },
        ),
        60,
      );
      if (!replaying) expect(seen.missing(), JSON.stringify(seen.counts)).toEqual([]);
    },
    caseTimeout,
  );
});
