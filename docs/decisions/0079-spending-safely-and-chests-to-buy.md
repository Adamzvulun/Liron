# 0079: Spending safely, and chests to buy

- **Status:** accepted
- **Date:** 2027-01-02 (the plan and its prices: [#1609](https://github.com/Adamzvulun/Liron/issues/1609), answered by Adam on 2026-12-26)
- **Builds on:** [0029](0029-database-is-the-only-writer-of-rewards.md) (only the database writes rewards), [0033](0033-inventory-chests-and-market.md) (chests and the Market), [0075](0075-race-tests.md) (race tests)

## Context
Gold runs out of uses: by the plan's estimate a daily player owns everything in two to three months. The economy gets chests to buy, and later a bet on yourself, trades, rare things, a dice table, Haggle and Pairs. Each of them takes gold, and some of them roll. They need one set of rules, so that none takes gold twice, pays twice, or can be known before it is paid for.

Today's chests are rolled from the chest's id, which its owner can read before opening. While chests are free that does no harm. A chest that costs gold can't work that way.

## Options
1. **Buy a closed chest, open it later on the Notice Board.** The player could work out what is inside from the id, then buy or not buy other things first to change which item comes out. Two calls, so two answers to lose.
2. **Roll with a seed the player helps to make** (commit and reveal, as some betting sites do). It proves fairness to a stranger. Here the chances are written on the chest, the code is public, and no real money is played for. Too much for what it gives.
3. **Pay, roll and give in one call, from a seed made in that call.** Chosen.

## Decision
**Every new way to spend follows these rules**
1. **One database function does all of it,** in one transaction: it checks, takes the price, and gives. The screen only shows what it is told. A refusal changes nothing.
2. **The player's wallet row is locked first,** before anything is counted or read. That order keeps calls from deadlocking (ADR 0075), and makes a daily limit hold for two tabs at once.
3. **Each try has a key,** a UUID the browser makes at the press and keeps until an answer comes. The same key again gives the same answer and takes nothing, also after midnight.
4. **A roll's seed is made by the database after the price is taken,** with `gen_random_uuid()`, which Postgres draws from its strong random source (never `random()`). It is never sent before the result.
   **The call that rolls answers nothing** (`returns void`); a second call reads the result, once it is saved. Otherwise a script undoes its bad rolls: PostgREST lets the caller filter and cast an answer (`?pgrst_scalar->gold=lt.29&select=pgrst_scalar:pgrst_scalar->>gold::date`), a cast that fails rolls the purchase back, and only the good rolls are paid for. Measured on 2027-01-02 on PostgREST 14.18, the version we run: while `buy_chest` answered with the contents, 37 of 60 tries were undone free of charge; now none. A call that rolls never fails for a reason that depends on the roll. pg_graphql, which can put two calls in one transaction, stays uninstalled (it was on neither project that day).
5. **Prices and chances are data,** the same in `content/` and the database, and a test compares them. What a player is told comes from that data.
6. **A game of chance gives back less than it costs on average,** also for a player who owns everything. An exact sum from the tables proves it, and a simulation of the real function.
7. **Each has a random-case or unit test for its rules and a race test** for two calls at once.

**Chests to buy**
- `chest_drops` gets `price_gold` and `price_gems`: wooden 60 gold, brass 180 gold, jeweled 5 gems. A kind with no price isn't for sale, such as a world event's chest.
- `buy_chest(kind, key)` takes the price, adds a chest with the source `market` and the key as its `source_key`, opens it with `open_chest`, and answers nothing. `bought_chest(key)` then says what was in it, with the wallet and how many are left today. So a bought chest is never closed, and never on the Notice Board's shelf. The id is made in that call, so the roll that exists today is a fair one here.
- **Three a day in all.** `chests.bought_on` holds the player's day of the purchase.
- `market_today()` also says which chests are for sale, for how much, and how many are left today.
- What is inside follows the rules of every chest (ADR 0033), and the chances are the same as for an earned one.
- A bought chest counts for the Chest Hunter achievement ("Open 10 chests"): that is what its words say, and it pays 1 gem, once.

## Consequences
- The price in gold doesn't include gems. Gems come back from chests too, and a jeweled chest turns gems into gold, so the test also follows that circle: gold into chests, their gems into jeweled chests, and back must still lose.
- The items a chest can hold set what it is worth to a player who owns everything. New items change that sum, so the 24 rare things must stay out of chests (`chest_item`). The test of the sum catches it only if they push a chest’s return past its price.
- `buy_item` has no key yet. A piece of gear or a rare thing can't be bought twice (the same call again is refused with `already owned` and takes nothing), and the shield has its own check in the browser ([player.ts](../../src/core/player/player.ts)).
