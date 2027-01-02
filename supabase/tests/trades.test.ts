// Trades between friends (#1947): the rules, who reads what, and coziness.
import type { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { STARTER } from '../../src/core/home/layout.ts';
import { preparedDatabase } from './database.ts';

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const C = '00000000-0000-4000-8000-00000000000c';

let db: PGlite;
const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
  (await db.query<T>(sql, params)).rows;

async function as<T = unknown>(uid: string, sql: string, params: unknown[] = []): Promise<T> {
  await db.exec('savepoint call');
  await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
  await db.exec('set role authenticated');
  try {
    const got = await rows(sql, params);
    await db.exec('reset role');
    await db.exec('release savepoint call');
    return Object.values(got[0] ?? {})[0] as T;
  } catch (e) {
    await db.exec('rollback to savepoint call');
    throw e;
  }
}

interface Offer {
  id: string;
  from: string;
  to: string;
  name: string | null;
  give: string;
  want: string;
  at: string;
  until: string;
  state: string;
  why: string | null;
  whose: string | null;
}

const offer = (who: string, friend: string, give: string, want: string, key = randomUUID()) =>
  as<Offer>(who, 'select offer_trade($1, $2, $3, $4)', [friend, give, want, key]);
const answer = (who: string, id: string, yes = true) =>
  as<Offer>(who, 'select answer_trade($1, $2)', [id, yes]);
const withdraw = (who: string, id: string) => as<Offer>(who, 'select withdraw_trade($1)', [id]);
const list = (who: string) => as<Offer[]>(who, 'select my_trades()');
const things = (who: string, friend: string) =>
  as<{ mine: { id: string; why: string | null }[]; theirs: { id: string }[]; left: number }>(
    who,
    'select trade_things($1)',
    [friend],
  );
const own = (who: string, item: string, source = 'market') =>
  rows('insert into owned_items (user_id, item_id, source) values ($1, $2, $3)', [
    who,
    item,
    source,
  ]);
const ownedBy = async (who: string) =>
  (
    await rows<{ item_id: string; source: string }>(
      'select item_id, source from owned_items where user_id = $1 order by item_id',
      [who],
    )
  ).map((r) => `${r.item_id}:${r.source}`);
const befriend = (x: string, y: string) =>
  rows(
    `insert into friendships (low, high, asked_by, accepted_at)
     values (least($1::uuid, $2), greatest($1::uuid, $2), $1, now())`,
    [x, y],
  );
const wear = (who: string, look: object) =>
  rows('update profiles set avatar = $2 where id = $1', [who, JSON.stringify(look)]);
const roomWith = (pieces: object[], more: object = {}) => ({
  ...STARTER,
  ...more,
  pieces: [...STARTER.pieces, ...pieces],
});
const store = (who: string, layout: object) =>
  rows(
    `insert into homes (user_id, layout) values ($1, $2)
     on conflict (user_id, room) do update set layout = excluded.layout`,
    [who, JSON.stringify(layout)],
  );
/** Every table a trade could touch, to see that a refusal changed nothing. */
const everything = async () =>
  JSON.stringify(
    await Promise.all(
      ['owned_items', 'trades', 'wallets', 'homes', 'profiles', 'gifts'].map((t) =>
        rows(`select * from ${t} x order by x::text`),
      ),
    ),
  );
/** The refusal's hint and detail, and nothing changed. */
async function refused(call: () => Promise<unknown>) {
  const before = await everything();
  const e = (await call().then(
    () => {
      throw new Error('it was not refused');
    },
    (error: unknown) => error,
  )) as { code: string; hint: string; detail?: string };
  expect(await everything()).toBe(before);
  expect(e.code).toBe('P0001');
  return e.detail ? `${e.hint} ${e.detail}` : e.hint;
}

beforeAll(async () => {
  db = await preparedDatabase();
  for (const [id, name] of [
    [A, 'Adam'],
    [B, 'Bo'],
    [C, 'Cy'],
  ]) {
    await rows('insert into auth.users (id, email) values ($1, $2)', [id, `${name}@x.com`]);
    await rows('update profiles set display_name = $2 where id = $1', [id, name]);
  }
});
beforeEach(async () => {
  await db.exec('begin');
  await befriend(A, B);
  await own(A, 'tarboosh');
  await own(B, 'sunhat', 'chest');
});
afterEach(() => db.exec('rollback'));

describe('a trade', () => {
  it('a yes moves both things, each once, with the source trade', async () => {
    const made = offer(A, B, 'tarboosh', 'sunhat');
    await expect(made).resolves.toMatchObject({
      from: A,
      to: B,
      name: 'Bo',
      give: 'tarboosh',
      want: 'sunhat',
    });
    const o = await made;
    expect([o.state, o.why, o.whose]).toEqual(['open', null, null]);
    expect(Date.parse(o.until) - Date.parse(o.at)).toBe(7 * 86_400_000);
    expect(await list(B)).toEqual([{ ...o, name: 'Adam' }]);
    expect(await ownedBy(A)).toEqual(['tarboosh:market']);
    const yes = await answer(B, o.id);
    expect([yes.state, yes.why]).toEqual(['yes', null]);
    expect(await ownedBy(A)).toEqual(['sunhat:trade']);
    expect(await ownedBy(B)).toEqual(['tarboosh:trade']);
    // The same answer again changes nothing and says the same.
    const before = await everything();
    expect(await answer(B, o.id)).toEqual(yes);
    expect(await everything()).toBe(before);
    expect(await refused(() => answer(B, o.id, false))).toBe('closed');
    expect(await refused(() => withdraw(A, o.id))).toBe('closed');
  });

  it('a no closes it and moves nothing; so does taking it back, and neither twice over', async () => {
    const no = await offer(A, B, 'tarboosh', 'sunhat');
    const said = await answer(B, no.id, false);
    expect(said.state).toBe('no');
    expect(await answer(B, no.id, false)).toEqual(said);
    expect(await refused(() => answer(B, no.id))).toBe('closed');
    const back = await offer(A, B, 'tarboosh', 'sunhat');
    const taken = await withdraw(A, back.id);
    expect(taken.state).toBe('back');
    expect(await withdraw(A, back.id)).toEqual(taken);
    expect(await refused(() => answer(B, back.id))).toBe('closed');
    expect(await ownedBy(A)).toEqual(['tarboosh:market']);
  });

  it('only the one asked answers, and only the one who offered takes back', async () => {
    await befriend(A, C);
    const o = await offer(A, B, 'tarboosh', 'sunhat');
    for (const who of [A, C]) expect(await refused(() => answer(who, o.id))).toBe('closed');
    for (const who of [B, C]) expect(await refused(() => withdraw(who, o.id))).toBe('closed');
    expect(await refused(() => answer(B, randomUUID()))).toBe('closed');
  });

  it('the same key answers the same and counts once; three a day, taken back or not', async () => {
    const key = randomUUID();
    const first = await offer(A, B, 'tarboosh', 'sunhat', key);
    expect(await offer(A, B, 'tarboosh', 'sunhat', key)).toEqual(first);
    await withdraw(A, first.id);
    expect((await things(A, B)).left).toBe(2);
    await offer(A, B, 'tarboosh', 'sunhat');
    await offer(A, B, 'tarboosh', 'sunhat');
    expect(await refused(() => offer(A, B, 'tarboosh', 'sunhat'))).toBe('daily-limit');
    expect((await offer(A, B, 'tarboosh', 'sunhat', key)).id).toBe(first.id);
    expect((await things(A, B)).left).toBe(0);
    // The other's tries are their own.
    expect((await things(B, A)).left).toBe(3);
    await rows(`update trades set at = at - interval '25 hours'`);
    expect((await offer(A, B, 'tarboosh', 'sunhat')).state).toBe('open');
    expect((await things(A, B)).left).toBe(2);
  });

  it('runs out after seven days: back, and neither a yes nor a no', async () => {
    const o = await offer(A, B, 'tarboosh', 'sunhat');
    await rows(`update trades set at = at - interval '8 days'`);
    expect((await list(A)).map((t) => [t.state, t.why])).toEqual([['back', null]]);
    for (const yes of [true, false])
      expect(await refused(() => answer(B, o.id, yes))).toBe('closed');
    expect((await withdraw(A, o.id)).state).toBe('back');
    await rows(`update trades set at = at - interval '7 days'`);
    expect(await list(A)).toEqual([]);
  });

  it('a closed one leaves the list after seven days; the row stays, for the download', async () => {
    const o = await offer(A, B, 'tarboosh', 'sunhat');
    await answer(B, o.id, false);
    await rows(`update trades set closed_at = now() - interval '8 days'`);
    expect(await list(A)).toEqual([]);
    expect(await as(A, 'select count(*)::int from trades')).toBe(1);
  });
});

describe('what can’t be traded', () => {
  /** Each case spoils the offer of A's tarboosh for B's sunhat, whoever is spoilt. */
  const cases: [string, string, (who: string, item: string) => Promise<unknown>][] = [
    ['a thing that is worn', 'worn', (who, item) => wear(who, { gear: { head: item } })],
    [
      'a thing its owner no longer has',
      'gone',
      (who, item) =>
        rows('delete from owned_items where user_id = $1 and item_id = $2', [who, item]),
    ],
  ];
  for (const [name, why, spoil] of cases)
    for (const [side, who, item] of [
      ['yours', A, 'tarboosh'],
      ['theirs', B, 'sunhat'],
    ] as const)
      it(`${name}, ${side}: at the offer and again at the yes`, async () => {
        const o = await offer(A, B, 'tarboosh', 'sunhat');
        await spoil(who, item);
        expect(await refused(() => offer(A, B, 'tarboosh', 'sunhat'))).toBe(`${why} ${side}`);
        expect((await list(A))[0]).toMatchObject({ why, whose: side, name: 'Bo' });
        // The other reads the same thing from their side; give and want don’t turn round.
        expect((await list(B))[0]).toMatchObject({
          why,
          whose: side === 'yours' ? 'theirs' : 'yours',
          name: 'Adam',
          give: 'tarboosh',
          want: 'sunhat',
        });
        const fromB = side === 'yours' ? 'theirs' : 'yours';
        expect(await refused(() => answer(B, o.id))).toBe(`${why} ${fromB}`);
        // A no is always taken.
        expect((await answer(B, o.id, false)).state).toBe('no');
      });

  it('a dye or a pet in the look is worn too', async () => {
    await own(A, 'crimson-dye');
    await own(A, 'sand-cat');
    await wear(A, { dye: 'crimson-dye', gear: { pet: 'sand-cat' } });
    for (const item of ['crimson-dye', 'sand-cat'])
      expect(await refused(() => offer(A, B, item, 'sunhat'))).toBe('worn yours');
    // A look the browser wrote badly stops nothing and breaks nothing.
    await wear(A, { gear: 'x' });
    expect((await offer(A, B, 'crimson-dye', 'sunhat')).why).toBeNull();
  });

  it('a thing that stands or hangs in any room, walls and floor too', async () => {
    const placed: [string, object, 'home' | 'roof'][] = [
      ['home-kilim', roomWith([{ id: 'home-kilim', at: [1, 1], facing: 'right' }]), 'home'],
      ['home-chair', roomWith([{ id: 'home-chair', at: [1, 1], facing: 'right' }]), 'roof'],
      ['wallpaper-zellige', roomWith([], { wallpaper: 'zellige' }), 'home'],
      ['floor-flagstone', roomWith([], { floor: 'flagstone' }), 'home'],
    ];
    for (const [item, layout, room] of placed) {
      await own(A, item);
      await rows('delete from trades');
      const o = await offer(A, B, item, 'sunhat');
      await rows(
        `insert into homes (user_id, room, layout) values ($1, $2, $3)
         on conflict (user_id, room) do update set layout = excluded.layout`,
        [A, room, JSON.stringify(layout)],
      );
      expect(await refused(() => answer(B, o.id)), item).toBe('placed theirs');
      expect(await refused(() => offer(A, B, item, 'sunhat')), item).toBe('placed yours');
      await rows('delete from homes');
    }
  });

  it('a milestone thing, however it was come by, and a shield', async () => {
    await own(A, 'cloak', 'market');
    await own(B, 'boots', 'gift');
    await own(A, 'ear-cups', 'milestone');
    for (const give of ['cloak', 'ear-cups'])
      expect(await refused(() => offer(A, B, give, 'sunhat'))).toBe('earned');
    expect(await refused(() => offer(A, B, 'tarboosh', 'boots'))).toBe('earned');
    expect(await refused(() => offer(A, B, 'streak-shield', 'sunhat'))).toBe('shield');
    expect(await refused(() => offer(A, B, 'no-such-thing', 'sunhat'))).toBe('gone yours');
  });

  it('a thing the other already has', async () => {
    const o = await offer(A, B, 'tarboosh', 'sunhat');
    await own(B, 'tarboosh');
    expect(await refused(() => offer(A, B, 'tarboosh', 'sunhat'))).toBe('owned yours');
    expect(await refused(() => answer(B, o.id))).toBe('owned theirs');
    expect((await list(A))[0]).toMatchObject({ why: 'owned', whose: 'yours' });
    expect((await list(B))[0]).toMatchObject({ why: 'owned', whose: 'theirs' });
    await rows(`delete from owned_items where user_id = $1 and item_id = 'tarboosh'`, [B]);
    await own(A, 'sunhat');
    expect(await refused(() => answer(B, o.id))).toBe('owned yours');
    expect(await refused(() => offer(A, B, 'tarboosh', 'tarboosh'))).toBe('gone theirs');
  });

  it('one who is a friend no longer reads no name, however the offer is asked for again', async () => {
    const key = randomUUID();
    const no = await offer(A, B, 'tarboosh', 'sunhat', key);
    await answer(B, no.id, false);
    const back = await offer(A, B, 'tarboosh', 'sunhat');
    await withdraw(A, back.id);
    await as(A, 'select remove_friend($1)', [B]);
    await rows(`update profiles set display_name = 'Renamed' where id in ($1, $2)`, [A, B]);
    expect((await answer(B, no.id, false)).name).toBeNull();
    expect((await withdraw(A, back.id)).name).toBeNull();
    expect((await offer(A, B, 'tarboosh', 'sunhat', key)).name).toBeNull();
  });

  it('no answer to yes or no, and no key: turned away, and the offer stays open', async () => {
    const o = await offer(A, B, 'tarboosh', 'sunhat');
    const before = await everything();
    for (const call of [
      () => as(B, 'select answer_trade($1, $2)', [o.id, null]),
      () => as(A, 'select offer_trade($1, $2, $3, $4)', [B, 'tarboosh', 'sunhat', null]),
    ])
      await expect(call()).rejects.toMatchObject({ code: '22023' });
    expect(await everything()).toBe(before);
    expect((await list(A))[0].state).toBe('open');
  });

  it('a stranger, yourself, and a friend no longer', async () => {
    await own(C, 'vest');
    for (const other of [C, A, randomUUID()]) {
      expect(await refused(() => offer(A, other, 'tarboosh', 'vest'))).toBe('not-friends');
      expect(await refused(() => things(A, other))).toBe('not-friends');
    }
    const o = await offer(A, B, 'tarboosh', 'sunhat');
    await as(A, 'select remove_friend($1)', [B]);
    expect(await refused(() => answer(B, o.id))).toBe('not-friends');
    expect(await list(A)).toEqual([]);
    expect(await list(B)).toEqual([]);
  });
});

describe('what a friend is told', () => {
  it('mine: what they lack, with why not; theirs: only what they could let go and I lack', async () => {
    for (const item of ['sand-cat', 'home-kilim', 'cloak', 'vest']) await own(A, item);
    for (const item of ['turban', 'home-chair', 'boots', 'vest', 'robe']) await own(B, item);
    await wear(A, { gear: { pet: 'sand-cat' } });
    await store(A, roomWith([{ id: 'home-kilim', at: [1, 1], facing: 'right' }]));
    await wear(B, { gear: { head: 'turban' } });
    await store(B, roomWith([{ id: 'home-chair', at: [1, 1], facing: 'right' }]));
    expect(await things(A, B)).toEqual({
      mine: [
        { id: 'home-kilim', why: 'placed' },
        { id: 'sand-cat', why: 'worn' },
        { id: 'tarboosh', why: null },
      ],
      theirs: [{ id: 'robe' }, { id: 'sunhat' }],
      left: 3,
    });
  });

  it('nothing to trade is two empty lists', async () => {
    await rows('delete from owned_items');
    expect(await things(A, B)).toEqual({ mine: [], theirs: [], left: 3 });
  });

  it('nobody reads another pair’s offers, and nobody writes the table', async () => {
    await offer(A, B, 'tarboosh', 'sunhat');
    for (const who of [A, B]) expect(await as(who, 'select count(*)::int from trades')).toBe(1);
    expect(await as(C, 'select count(*)::int from trades')).toBe(0);
    expect(await list(C)).toEqual([]);
    for (const sql of [
      `insert into trades (from_id, to_id, key, give, want)
       values ('${A}', '${B}', gen_random_uuid(), 'tarboosh', 'sunhat')`,
      `update trades set state = 'yes'`,
      'delete from trades',
      `select trade_hold('${B}', 'sunhat')`,
    ])
      await expect(as(A, sql)).rejects.toThrow(/permission denied/);
  });
});

describe('coziness: a thing that came by trade adds nothing', () => {
  const kilim = { id: 'home-kilim', at: [1, 1], facing: 'right' };
  const full = roomWith([kilim], { wallpaper: 'zellige' });
  const held = (who: string) => as<string[]>(who, 'select my_home_held()');
  const cozy = async (who: string, of: string) =>
    (await as<{ id: string; cozy: number }[]>(who, 'select fellowship()')).find((c) => c.id === of)
      ?.cozy;

  it('neither in my list nor on the card; what was held stays; bought again it counts', async () => {
    await own(A, 'home-kilim');
    await own(A, 'wallpaper-zellige');
    await store(A, full);
    await store(A, STARTER);
    const o = await offer(A, B, 'home-kilim', 'sunhat');
    await answer(B, o.id);
    await own(B, 'wallpaper-zellige', 'trade');
    await store(B, full);
    expect(await held(B)).toEqual([]);
    expect(await cozy(A, B)).toBe(0);
    expect(await held(A)).toEqual(['home-kilim', 'wallpaper:zellige']);
    await rows(`update owned_items set source = 'market' where user_id = $1`, [B]);
    await store(B, full);
    expect(await held(B)).toEqual(['home-kilim', 'wallpaper:zellige']);
    expect(await cozy(A, B)).toBe(2);
  });
});
