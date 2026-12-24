import type { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  FURNITURE_PIECES,
  ROOF,
  ROOF_PRICE,
  ROOF_STARTER,
  ROOM,
  STARTER,
  STARTER_PIECES,
  type PieceDef,
} from '../../src/core/home/layout.ts';
import { heldOf, withHeld } from '../../src/core/home/cozy.ts';
import { BAD, EXTRA, GOOD, ROOF_BAD, ROOF_GOOD } from '../../src/core/home/layouts.fixture.ts';
import { preparedDatabase } from './database.ts';

// Homes in the database (task 7.3, #438; docs/game/the-home.md R7 and R9, ADR 0055). save_home
// must accept and refuse exactly what the browser's checkLayout does, on the same cases.

const A = '00000000-0000-0000-0000-0000000000a1';
const B = '00000000-0000-0000-0000-0000000000b2';
const C = '00000000-0000-0000-0000-0000000000c3';

let db: PGlite;

async function run(sql: string, params: unknown[] = []) {
  await db.exec('savepoint stmt');
  try {
    const result = await db.query(sql, params);
    await db.exec('release savepoint stmt');
    return result;
  } catch (e) {
    await db.exec('rollback to savepoint stmt');
    throw e;
  }
}

/** Runs one statement as a signed-in player and returns its single value. */
async function as(userId: string, sql: string, params: unknown[] = []): Promise<unknown> {
  await db.exec('set role authenticated');
  await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
  try {
    const r = (await run(sql, params)).rows[0] as Record<string, unknown> | undefined;
    return r ? Object.values(r)[0] : undefined;
  } finally {
    await db.exec('reset role');
  }
}

const save = (who: string, layout: unknown, room = 'home') =>
  as(who, 'select save_home($1::jsonb, $2)', [JSON.stringify(layout), room]);

/** Why save_home refused, as layout.ts's Refusal. */
async function refusal(who: string, layout: unknown, room = 'home'): Promise<unknown> {
  try {
    await save(who, layout, room);
  } catch (e) {
    const err = e as { message: string; detail?: string };
    expect(err.message).toBe('home refused');
    return JSON.parse(err.detail ?? 'null');
  }
  throw new Error('saved');
}

beforeAll(async () => {
  db = await preparedDatabase();
  for (const id of [A, B, C]) {
    await db.query('insert into auth.users (id, email) values ($1, $2)', [id, `${id}@x.com`]);
  }
  // A owns the fixture's extra furniture; B and C own none of it.
  for (const p of EXTRA) {
    await db.query(`insert into owned_items (user_id, item_id, source) values ($1, $2, 'market')`, [
      A,
      p.id,
    ]);
  }
  await db.query(
    `insert into friendships (low, high, asked_by, accepted_at) values ($1, $2, $1, now())`,
    [A, B],
  );
});

beforeEach(() => db.exec('begin'));
afterEach(() => db.exec('rollback'));

describe('the room in the database', () => {
  it('is the room and the starter layout in content/core/home.json', async () => {
    const one = async (sql: string) => Object.values((await db.query(sql)).rows[0] as object)[0];
    // ROOM is read from the same item as the starter layout, which home_room() leaves out.
    const room = Object.fromEntries(Object.entries(ROOM).filter(([k]) => k !== 'starter'));
    expect(await one('select home_room()')).toEqual(room);
    expect(await one('select home_starter()')).toEqual(STARTER);
    const pieces = (
      await db.query<{
        id: string;
        place: string;
        w: number;
        d: number;
        does: string;
        starter: boolean;
      }>(`select id, place, w, d, does, starter from home_pieces order by id`)
    ).rows;
    const row = (p: PieceDef, starter: boolean) => ({
      id: p.id,
      place: p.place,
      w: p.size[0],
      d: p.size[1],
      does: p.does,
      starter,
    });
    expect(pieces).toEqual(
      [
        ...STARTER_PIECES.map((p) => row(p, true)),
        ...FURNITURE_PIECES.map((p) => row(p, false)),
      ].sort((a, b) => a.id.localeCompare(b.id)),
    );
    // Every piece of furniture is an item to buy or find (§7).
    const items = (
      await db.query<{ id: string }>(`select id from items where kind = 'furniture' order by id`)
    ).rows.map((r) => r.id);
    expect(items).toEqual(FURNITURE_PIECES.map((p) => p.id).sort());
  });
});

describe('save_home refuses what checkLayout refuses (layouts.fixture.ts)', () => {
  for (const { name, layout } of GOOD)
    it(`saves ${name}`, async () => {
      await save(A, layout);
      expect(await as(A, 'select my_home()')).toEqual(layout);
    });

  // The database's floor is already 18 × 13 (#1294) and today's view keeps 12 × 5 until #1029:
  // these two are refused by the browser only until then.
  const wider = ['off the edge of the floor', 'a chair that walls in the door'];
  for (const { name, layout } of BAD.filter((b) => wider.includes(b.name)))
    it(`saves ${name}, in the bigger house`, async () => {
      await save(A, layout);
      expect(await as(A, 'select my_home()')).toEqual(layout);
    });

  for (const { name, layout, refusal: why } of BAD.filter((b) => !wider.includes(b.name)))
    it(`refuses ${name}, and saves nothing`, async () => {
      expect(await refusal(A, layout)).toEqual(why);
      expect(await as(A, 'select my_home()')).toEqual(STARTER);
    });

  it('refuses furniture the player does not own', async () => {
    const chair = GOOD.find((g) => g.name === 'a chair on the rug');
    expect(await refusal(B, chair?.layout)).toEqual({ why: 'unknown', id: 'home-chair' });
  });

  it('refuses a layout of the wrong shape', async () => {
    for (const bad of [
      null,
      {},
      { ...STARTER, v: 2 },
      { ...STARTER, extra: 1 },
      { ...STARTER, pieces: [{ id: 'home:bed', at: [-1, 0], facing: 'left' }] },
      { ...STARTER, pieces: [{ id: 'home:bed', at: [0, 0], facing: 'up' }] },
      { ...STARTER, pieces: [{ id: 'home:picture', slot: 1, at: [0, 0] }] },
      { ...STARTER, pieces: [{ id: 'Home Bed', slot: 1 }] },
    ])
      await expect(save(A, bad)).rejects.toThrow(/bad layout/);
  });

  it('needs a signed-in player', async () => {
    await expect(
      db.query(`select save_home($1::jsonb)`, [JSON.stringify(STARTER)]),
    ).rejects.toThrow(/not signed in/);
  });
});

describe('the larger house and roof (#1016, #1294, ADR 0069)', () => {
  const pieceAt = (id: string, at: [number, number]) => ({
    ...STARTER,
    pieces: [...STARTER.pieces, { id, at, facing: 'left' }],
  });
  const onRoof = (id: string, at: [number, number]) => ({
    ...ROOF_STARTER,
    pieces: [{ id, at, facing: 'left' }],
  });
  const openRoof = async () => {
    await db.query('update wallets set gems = $2 where user_id = $1', [A, ROOF_PRICE]);
    await as(A, 'select open_roof()');
  };
  const PLACES = [
    ['home', pieceAt, STARTER, 'select my_home()'],
    ['roof', onRoof, ROOF_STARTER, "select my_home('roof')"],
  ] as const;

  // The two pieces more than a square big that the edges need, past what the fixture owns.
  beforeEach(() =>
    db.query(
      `insert into owned_items (user_id, item_id, source)
       values ($1, 'home-bench', 'market'), ($1, 'home-table', 'market')
       on conflict do nothing`,
      [A],
    ),
  );

  for (const [room, furnish, empty, read] of PLACES) {
    it(`saves a piece in the far square of the ${room}, and one two squares big`, async () => {
      if (room === 'roof') await openRoof();
      // A bench is 3 × 1 and a table 2 × 2: each ends on the last square of an edge.
      for (const layout of [
        furnish('home-chair', [17, 12]),
        furnish('home-bench', [15, 12]),
        furnish('home-table', [16, 11]),
      ]) {
        await expect(save(A, layout, room).then(() => 'saved')).resolves.toBe('saved');
        expect(await as(A, read)).toEqual(layout);
      }
    });

    it(`refuses a piece past either edge of the ${room}, and saves nothing`, async () => {
      if (room === 'roof') await openRoof();
      for (const [id, at] of [
        ['home-chair', [18, 0]],
        ['home-chair', [0, 13]],
        ['home-bench', [16, 12]],
        ['home-table', [17, 11]],
        ['home-table', [16, 12]],
      ] as [string, [number, number]][])
        expect(await refusal(A, furnish(id, at), room)).toEqual({ why: 'off-floor', id });
      expect(await as(A, read)).toEqual(empty);
    });
  }

  it('still refuses a way that is cut off, with the new floor walled off too', async () => {
    // The chest below the door and a chair beside it leave the door nowhere to go.
    const layout = {
      ...STARTER,
      pieces: [
        ...STARTER.pieces.map((p) => (p.id === 'home:chest' ? { ...p, at: [0, 5] } : p)),
        { id: 'home-chair', at: [1, 4], facing: 'left' },
      ],
    };
    expect(await refusal(A, layout)).toEqual({ why: 'cut-off', id: 'home:desk' });
    expect(await as(A, 'select my_home()')).toEqual(STARTER);
  });
});

describe('reading homes (R9)', () => {
  const moved = GOOD.find((g) => g.name === 'the chest moved to the middle')?.layout;

  it('gives a player who never decorated the starter room', async () => {
    expect(await as(C, 'select my_home()')).toEqual(STARTER);
  });

  it('shows a friend your room, and a stranger nothing', async () => {
    await save(A, moved);
    expect(await as(B, 'select home_of($1)', [A])).toEqual(moved);
    expect(await as(C, 'select home_of($1)', [A])).toBeNull();
    // A friend who never decorated shows the starter room; nobody at all shows nothing.
    expect(await as(A, 'select home_of($1)', [B])).toEqual(STARTER);
    expect(await as(A, 'select home_of($1)', ['00000000-0000-0000-0000-0000000000ff'])).toBeNull();
  });

  it('keeps the table to its owner, and writes only through save_home', async () => {
    await save(A, moved);
    expect(await as(A, 'select count(*)::int from homes')).toBe(1);
    expect(await as(B, 'select count(*)::int from homes')).toBe(0);
    await expect(
      as(B, `insert into homes (user_id, layout) values ($1, '{}'::jsonb)`, [B]),
    ).rejects.toThrow(/permission denied/);
    await expect(as(A, `update homes set layout = '{}'::jsonb`)).rejects.toThrow(
      /permission denied/,
    );
    await expect(as(A, `select home_refusal($1, $2::jsonb, 'home')`, [A, '{}'])).rejects.toThrow(
      /permission denied/,
    );
  });
});

describe('coziness (task 8.2): what a room has ever held', () => {
  const held = () => as(A, 'select my_home_held()');
  const cozyOf = async (who: string, friend: string) =>
    ((await as(who, 'select fellowship()')) as { id: string; cozy: number }[]).find(
      (c) => c.id === friend,
    )?.cozy;

  it('counts each layout as heldOf does', async () => {
    expect(GOOD.some((g) => heldOf(g.layout).length > 0)).toBe(true);
    for (const { layout } of GOOD) {
      await db.exec('savepoint each');
      await save(A, layout);
      expect(await held()).toEqual(heldOf(layout));
      await db.exec('rollback to savepoint each');
    }
  });

  it('only grows: what was set out stays counted after the room is emptied', async () => {
    expect(await held()).toEqual([]);
    let all: string[] = [];
    for (const { layout } of GOOD) {
      await save(A, layout);
      all = withHeld(all, layout);
    }
    await save(A, STARTER);
    expect(await held()).toEqual(all);
    expect(await cozyOf(B, A)).toBe(all.length);
    expect(await cozyOf(A, A)).toBe(all.length);
    // A friend sees a count, never the list; a player who never decorated has none.
    expect(await cozyOf(A, B)).toBe(0);
    await expect(as(B, `select home_held_of('{}'::jsonb)`)).rejects.toThrow(/permission denied/);
  });
});

describe('the roof (task 8.4, §16)', () => {
  const saveRoof = (who: string, layout: unknown) =>
    as(who, `select save_home($1::jsonb, 'roof')`, [JSON.stringify(layout)]);
  const roofOf = (who: string) => as(who, `select my_home('roof')`);
  const gems = (who: string) =>
    as(who, 'select gems from wallets where user_id = auth.uid()') as Promise<number>;
  const give = (who: string, n: number) =>
    db.query('update wallets set gems = $2 where user_id = $1', [who, n]);
  /** Why saving the roof was refused, as layout.ts's Refusal. */
  async function roofRefusal(who: string, layout: unknown): Promise<unknown> {
    try {
      await saveRoof(who, layout);
    } catch (e) {
      const err = e as { message: string; detail?: string };
      expect(err.message).toBe('home refused');
      return JSON.parse(err.detail ?? 'null');
    }
    throw new Error('saved');
  }

  it('is the roof and its price in content/core/home.json', async () => {
    const one = async (sql: string) => Object.values((await db.query(sql)).rows[0] as object)[0];
    const room = Object.fromEntries(
      Object.entries(ROOF).filter(([k]) => k !== 'starter' && k !== 'price'),
    );
    expect(await one('select home_roof()')).toEqual(room);
    expect(await one('select home_roof_starter()')).toEqual(ROOF_STARTER);
    expect(await one('select home_roof_price()')).toBe(ROOF_PRICE);
  });

  it('opens once, for its gems, and is closed until then', async () => {
    // First, while nobody is signed in in this transaction.
    await expect(run('select open_roof()')).rejects.toThrow(/not signed in/);
    expect(await roofOf(A)).toBeNull();
    await expect(saveRoof(A, ROOF_STARTER)).rejects.toThrow(/roof closed/);
    await give(A, ROOF_PRICE - 1);
    await expect(as(A, 'select open_roof()')).rejects.toThrow(/too few gems/);
    expect(await roofOf(A)).toBeNull();
    await give(A, ROOF_PRICE + 4);
    expect(await as(A, 'select open_roof()')).toMatchObject({ gems: 4 });
    expect(await gems(A)).toBe(4);
    expect(await roofOf(A)).toEqual(ROOF_STARTER);
    await give(A, 100);
    await expect(as(A, 'select open_roof()')).rejects.toThrow(/already open/);
    expect(await gems(A)).toBe(100);
  });

  describe('once open', () => {
    beforeEach(async () => {
      await give(A, ROOF_PRICE);
      await as(A, 'select open_roof()');
    });

    for (const { name, layout } of ROOF_GOOD)
      it(`saves ${name}`, async () => {
        await saveRoof(A, layout);
        expect(await roofOf(A)).toEqual(layout);
        // The house is untouched.
        expect(await as(A, 'select my_home()')).toEqual(STARTER);
      });

    for (const { name, layout, refusal: why } of ROOF_BAD)
      it(`refuses ${name}, and saves nothing`, async () => {
        expect(await roofRefusal(A, layout)).toEqual(why);
        expect(await roofOf(A)).toEqual(ROOF_STARTER);
      });

    it('refuses a room that isn’t one', async () => {
      await expect(
        as(A, `select save_home($1::jsonb, 'cellar')`, [JSON.stringify(STARTER)]),
      ).rejects.toThrow(/no such room/);
    });

    it('keeps a piece in one room at a time, either way', async () => {
      const chairInHouse = GOOD.find((g) => g.name === 'a chair on the rug')?.layout;
      const chairOnRoof = ROOF_GOOD.find((g) => g.name.startsWith('a chair'))?.layout;
      await save(A, chairInHouse);
      expect(await roofRefusal(A, chairOnRoof)).toEqual({ why: 'elsewhere', id: 'home-chair' });
      await save(A, STARTER);
      await saveRoof(A, chairOnRoof);
      expect(await refusal(A, chairInHouse)).toEqual({ why: 'elsewhere', id: 'home-chair' });
    });

    it('counts both rooms for coziness', async () => {
      const chairOnRoof = ROOF_GOOD.find((g) => g.name.startsWith('a chair'))?.layout;
      await saveRoof(A, chairOnRoof);
      expect(await as(A, 'select my_home_held()')).toEqual(['home-chair', 'home-clock']);
      const card = ((await as(B, 'select fellowship()')) as { id: string; cozy: number }[]).find(
        (c) => c.id === A,
      );
      expect(card?.cozy).toBe(2);
    });

    it('shows a friend your roof, and a stranger nothing', async () => {
      const chairOnRoof = ROOF_GOOD.find((g) => g.name.startsWith('a chair'))?.layout;
      await saveRoof(A, chairOnRoof);
      expect(await as(B, `select home_of($1, 'roof')`, [A])).toEqual(chairOnRoof);
      expect(await as(C, `select home_of($1, 'roof')`, [A])).toBeNull();
      // A friend who never opened theirs has no roof to show.
      expect(await as(A, `select home_of($1, 'roof')`, [B])).toBeNull();
    });
  });
});
