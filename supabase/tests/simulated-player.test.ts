import { createHash } from 'node:crypto';
import { beforeAll, describe, it, vi } from 'vitest';
import { HOUR, migratedDatabase, passTime } from './randomPlayers.ts';

// A player’s 180 days through the real functions, to read what the economy does (#1897;
// docs/game/economy.md). It prints and asserts nothing, so it runs only when asked:
//   SIM=1 npx vitest run supabase/tests/simulated-player
// Wares, chests, prices and what there is to own come from the database’s tables.
// shortcut: it buys only what market_today() offers; a new way to buy needs its line in shop().
const { env, stdout } = (
  globalThis as unknown as {
    process: {
      env: Record<string, string | undefined>;
      stdout: { write: (text: string) => void };
    };
  }
).process;
const PLAYERS = 5;
const MONTHS = 6;

describe.skipIf(!env.SIM)('a simulated player', () => {
  let database: Awaited<ReturnType<typeof migratedDatabase>>;
  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    database = await migratedDatabase();
  });

  interface Month {
    gold: number;
    gems: number;
    spent: number;
    unowned: number;
    cost: number;
    /** Gold the dice table took, less what it paid, in a day. */
    dice: number;
  }
  interface Run {
    months: Month[];
    everything: number;
    left: number;
  }

  async function play(n: number, chests: boolean): Promise<Run> {
    const user = await database.newPlayer(new Date('2027-01-01T12:00:00Z'), `sim-${n}`);
    const one = async <T>(sql: string, params: unknown[] = []) =>
      ((await database.rows<{ r: T }>(`select ${sql} as r`, params))[0] as { r: T }).r;
    const wallet = async () =>
      (
        await database.owner<{ gold: number; gems: number }>(
          `select gold, gems from wallets where user_id = $1`,
          [user],
        )
      )[0] ?? { gold: 0, gems: 0 };
    let sessions = 0;
    let keys = 0;
    let gold = 0;
    let gems = 0;

    /** 15 minutes and 150 XP in three sessions, with the events the board’s contracts count, and one game of Pairs. */
    async function practice() {
      await one('finish_pairs(gen_random_uuid())');
      await one('todays_contracts()');
      const board = await database.owner<{
        subject_id: string;
        kind: string;
        target: number;
      }>(
        `select t.subject_id, t.kind, t.target from daily_contracts c
         join contract_templates t on t.id = c.template_id
         where c.user_id = $1 and c.day = player_today() and t.kind is not null`,
        [user],
      );
      for (const [i, subject] of ['morse', 'arabic', 'morse'].entries()) {
        const events = board
          .filter((b) => i < 2 && b.subject_id === subject)
          .map((b) => ({ kind: b.kind, count: b.target }));
        await one(`save_session($1, $2, null, '[]', '[]', 50, 5, $3::jsonb)`, [
          subject,
          `5e550000-0000-4000-8000-${String(sessions++).padStart(12, '0')}`,
          JSON.stringify(events),
        ]);
      }
      await one('todays_contracts()');
    }

    /** A bet on the goal whenever none is on and it can pay the 50. */
    async function bet() {
      const mine = await one<{ bet: { state: string } | null }>('my_bet()');
      if (mine.bet?.state === 'on' || (await wallet()).gold < 50) return;
      await one('place_bet(gen_random_uuid())');
      gold += 50;
    }

    /** Every ware it can afford; then, if it buys them, chests with what is left. */
    async function shop() {
      type Stall = {
        wares: { id: string; price: number; owned: boolean; affordable: boolean }[];
        chests: { left: number; kinds: { kind: string; gold: number; gems: number }[] };
      };
      const stall = () => one<Stall>('market_today()');
      for (const { id } of (await stall()).wares) {
        const ware = (await stall()).wares.find((w) => w.id === id);
        if (!ware || ware.owned || !ware.affordable) continue;
        await one('buy_item($1)', [id]);
        gold += ware.price;
      }
      while (chests) {
        const { left, kinds } = (await stall()).chests;
        const had = await wallet();
        // The dearest first: they are listed cheapest first.
        const chest = kinds.reverse().find((k) => had.gold >= k.gold && had.gems >= k.gems);
        if (!left || !chest) break;
        // Runs repeat only because the test trigger makes the chest’s id from the key; really it’s random.
        const key = createHash('md5').update(`${user}:${keys++}`).digest('hex');
        await one('buy_chest($1, $2)', [chest.kind, key]);
        gold += chest.gold;
        gems += chest.gems;
      }
    }

    // The dice table (#1963), once the day’s goal is reached: 10 gold on “under seven”, round
    // after round, until the rounds, the 60 gold or the purse say stop. Returns what it cost.
    async function dice() {
      type Table = { closed: string | null; down: number };
      let t = await one<Table>('my_dice()');
      while (!t.closed && t.down + 10 <= 60 && (await wallet()).gold >= 10) {
        await one(`throw_dice(gen_random_uuid(), 'under', 10)`);
        t = await one<Table>('my_dice()');
      }
      return t.down;
    }

    /** What is still to be had: everything but the shield and what only a rank or finale gives. */
    const unowned = async () =>
      (
        await database.owner<{ n: number; cost: number }>(
          `select count(*)::int as n, coalesce(sum(price), 0)::int as cost from items i
           where i.kind <> 'functional' and not is_rank_gear(i.milestone)
             and not exists (select 1 from owned_items o
                             where o.user_id = $1 and o.item_id = i.id)`,
          [user],
        )
      )[0] as { n: number; cost: number };

    const months: Month[] = [];
    let everything = 0;
    for (let day = 1; day <= MONTHS * 30; day++) {
      const had = await wallet();
      gold = 0;
      gems = 0;
      await bet();
      await practice();
      for (const { id } of await database.owner<{ id: string }>(
        `select id from chests where user_id = $1 and opened_at is null
         order by source, source_key`,
        [user],
      ))
        await one('open_chest($1)', [id]);
      await one('my_achievements()');
      const diced = await dice();
      await shop();
      const now = await wallet();
      const left = await unowned();
      if (!everything && !left.n) everything = day;
      const month = (months[Math.floor((day - 1) / 30)] ??= {
        gold: 0,
        gems: 0,
        spent: 0,
        unowned: 0,
        cost: 0,
        dice: 0,
      });
      month.dice += diced / 30;
      // Received: what the purse gained, and what was spent from it.
      month.gold += (now.gold - had.gold + gold + diced) / 30;
      month.gems += (now.gems - had.gems + gems) / 30;
      month.spent += gold / 30;
      month.unowned = left.n;
      month.cost = left.cost;
      passTime(24 * HOUR);
    }
    return { months, everything, left: (await wallet()).gold };
  }

  it(`${MONTHS * 30} days, ${PLAYERS} players, without and with bought chests`, async () => {
    const runs = { without: [] as Run[], with: [] as Run[] };
    for (let n = 0; n < PLAYERS; n++) {
      runs.without.push(await play(n, false));
      runs.with.push(await play(n, true));
    }
    const mean = (all: Run[], month: number, key: keyof Month) =>
      all.reduce((sum, r) => sum + (r.months[month] as Month)[key], 0) / all.length;
    const lines = [
      '| Month | Without: gold in a day | Gems in a day | With chests: gold in a day | Gems in a day | Gold spent a day | Not yet owned at its end, without / with | Lost at dice a day, without / with |',
      '|---|---|---|---|---|---|---|---|',
      ...Array.from({ length: MONTHS }, (_, m) => {
        const cell = (all: Run[], key: keyof Month, digits = 0) =>
          mean(all, m, key).toFixed(digits);
        const things = (all: Run[]) => `${cell(all, 'unowned')} (${cell(all, 'cost')} gold)`;
        return `| ${m + 1} | ${cell(runs.without, 'gold')} | ${cell(runs.without, 'gems', 2)} | ${cell(runs.with, 'gold')} | ${cell(runs.with, 'gems', 2)} | ${cell(runs.with, 'spent')} | ${things(runs.without)} / ${things(runs.with)} | ${cell(runs.without, 'dice', 1)} / ${cell(runs.with, 'dice', 1)} |`;
      }),
    ];
    for (const [name, all] of Object.entries(runs)) {
      const days = all.map((r) => r.everything || Infinity);
      const left = all.reduce((sum, r) => sum + r.left, 0) / all.length;
      const diced = all.reduce((sum, r) => sum + r.months.reduce((s, m) => s + m.dice * 30, 0), 0);
      lines.push(`${name} bought chests: the dice took ${(diced / all.length).toFixed(0)} gold`);
      lines.push(
        `${name} bought chests: owns everything on day ${Math.min(...days)} to ${Math.max(...days)}; ${left.toFixed(0)} gold left on day ${MONTHS * 30}`,
      );
    }
    stdout.write(`\n${lines.join('\n')}\n`);
  }, 900_000);
});
