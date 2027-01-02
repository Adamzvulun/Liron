# Economy: XP, levels, gold and gems

The numbers that make progress feel like a game. They're meant to be tuned: change them here, in [`src/core/progress/economy.ts`](../../src/core/progress/economy.ts), and in a new migration (the database applies the same rules; `supabase/tests/schema.test.ts` compares the curve, gold, streak and daily chest with this file, so changing one side alone fails). Decisions: [ADR 0020](../decisions/0020-fast-levels-and-rewards.md) (levels, gold, gems), [ADR 0021](../decisions/0021-streak-and-daily-goal.md) (daily goal, streak).

**Pace (Adam, 2026-11-02: "faster"):** level 2 in the first couple of minutes, level 5 on day one, level 10 by day four. Then each level gets a little longer, but never a grind.

## XP
- Subjects award it (ADR 0019). **Guideline: about 10 XP per minute of real learning.** New material and hard reviews earn more; replaying something easy earns little (game-layer notes, [03](../discovery/03-game-layer-and-partners.md)).
- A 15-minute day (the default daily goal) is about **150 XP**.
- At most 10,000 XP per award, 240 minutes per practice report (sanity limits).
- **Combo (#787):** 5 right answers in a row in an activity that marks each answer at once show a quiet "Combo ×N" and add 2 XP. A run of 10 is two combos, and a miss starts the run over. At most 3 combos (6 XP) a session, and the mark shows only for a combo that pays. The trials (the Painted Sign, the regulars') pay it too, on top of their fixed rewards; it never changes a pass. These numbers are provisional. **Who has it:** letters and word sessions (#787), Instant Recognition (#822), and (#570) the Echo Well’s sound pairs, Hear it (a sentence with both parts right), the coffee corner’s understanding part, Spell it (either try), the slate (each shape), Sing it back (each card), the Codebook’s word rounds and the callsign rush (a combo completed by the last call shows only in the result’s XP). A skipped question neither counts nor breaks a run. **Who hasn’t:** Koch runs, sending drills, the Night Watch, the Lamp Signal and the finales (marked at the end), long copy (one line a round), Shadowing and saying a phrase (you judge yourself), the inn’s talk and the radio room (conversations).

## Levels
Going from level *n* to *n*+1 costs **10n + 10 XP**: 20, 30, 40, … So reaching level *L* takes 5(*L*−1)(*L*+2) XP in total.

| Level | Total XP | At ~150 XP a day |
|---|---|---|
| 2 | 20 | first 2 minutes |
| 3 | 50 | first 5 minutes |
| 5 | 140 | day 1 |
| 10 | 540 | day 4 |
| 20 | 2,090 | 2 weeks |
| 30 | 4,640 | 1 month |
| 50 | 12,740 | 3 months |
| 100 | 50,490 | about 11 months |

The level is computed from XP, never stored (ADR 0017), so retuning the curve moves everyone's level at once.

**Titles** by level, from the [world lore](../discovery/04-world-and-lore.md): Wanderer (1), Adventurer (5), Pathfinder (10), Veteran (20), Champion (35), Legend (50).

## Gold
- **1 gold per 5 XP**, counted on your XP total so nothing is lost to rounding. About 30 gold on a 15-minute day.
- **Reaching level *L* pays 5 × *L* gold.** For example, level 5 pays 25 gold.
- **Daily chest:** 20 gold (below).
- **Daily contracts:** 10 to 20 gold each, about 45 a day for all 3 (below). After a road's finale its master contracts pay 30 to 40, about 80 a day.
- **Pairs:** 10 gold for the first finished game of the day (below).
- Spent in the Market (#49, see below), or put on [a bet on yourself](#a-bet-on-yourself).

## Gems (rare)
- **1 gem at every 5th level** (5, 10, 15, …). Early on that's about one a week.
- **1 gem in the daily chest on every 7th streak day.**
- Spent on a jeweled chest at the Market (below).

## Daily goal and streak
- **Daily goal:** 15 minutes by default; you pick 5, 10, 15, 20, 30, 45 or 60 from the goal chip in the HUD (its hourglass fills as you practice). Practice minutes from every subject count.
- **Your day** follows your browser's time zone, saved to your profile when you open Waymark. It can change at most once every 20 hours, so travelling can't make two "todays" in one real day ([ADR 0029](../decisions/0029-database-is-the-only-writer-of-rewards.md)).
- **At most 3,000 XP and 300 minutes a day** across all subjects (#731). XP past the cap is not paid; minutes past it count for nothing, so the minutes contract, the daily goal and the *thousand-minutes* achievement cannot be rushed. A normal day earns far less.
- **Streak:** consecutive days on which you reached the goal. Today counts once you reach it; until then the streak from yesterday stays alive. A missed day resets it to 0, unless a **streak shield** covers it.
- **Streak shields** ([ADR 0034](../decisions/0034-streak-shields.md)): you hold up to 2. Each covers one missed day, used up the next time your streak is read. A covered day keeps the streak alive but doesn't add to it. Shields are used only if you hold enough to cover the whole gap; otherwise the streak breaks and you keep them. The HUD shows how many you hold, and says when one saved your streak. They come from chests (#48) and the Market (#49, 120 gold).
- **Daily chest:** reaching the goal pays **20 gold**, once a day (the database records each chest, so it can't be paid twice). On every **7th day** of a streak (7, 14, 21, …) the chest also holds **1 gem**.
- Changing the goal never rewrites past days. Lowering it below what you've already done today reaches today's goal straight away.

## Daily contracts
Three a day on the Notice Board ([ADR 0032](../decisions/0032-subject-events-and-daily-contracts.md), #46): one habit, then one from each subject you've started (two from it if you've started only one). They're picked by the database once a day and don't change if you start a subject later. A story you switch off (#1486) gives no contracts: its unpaid ones leave today's board at once, and free places are filled from the stories that are on. The switches are in Settings, “Your stories” (#1487); after a switch the board is read again, a paid contract keeps its line, and one already met is paid then. Each pays **gold only**, never XP, once, as soon as it's done. The templates are data in `content/core/contracts.json` and each subject's `contracts.json`. A template can `require` an event you sent on an earlier day, so a drill that opens late (the Codebook, the rush, the innkeeper's table) never gives a contract you can't do yet.

| Contract | Target | Gold |
|---|---|---|
| Practice minutes today | 25 minutes | 10 |
| Finish sessions today | 3 sessions | 10 |
| Practice two subjects today (only once two are started) | 2 subjects | 15 |
| Morse: a Koch run at 90% · 3 Koch runs · 2 recognition rounds · a recognition best · a sending drill at 80% | 1 · 3 · 2 · 1 · 1 | 20 · 15 · 15 · 20 · 15 |
| Morse, once you've played the Codebook on an earlier day: 2 Codebook rounds · a whole round right | 2 · 1 | 15 · 20 |
| Morse, once you've run a callsign rush on an earlier day: a rush · 3 callsigns above your speed | 1 · 3 | 15 · 20 |
| Arabic: a letters session at 90% · 2 letters sessions · a slate page · a coffee corner visit | 1 · 2 · 1 · 1 | 20 · 15 · 15 · 15 |
| Arabic, once you've had a session at the innkeeper's table on an earlier day: 2 word sessions · a word session at 90% | 2 · 1 | 15 · 20 |
| Arabic, once you've finished a Hear it round at the echo well on an earlier day: 2 rounds | 2 | 15 |
| **Master contracts** (task 4.1, [ADR 0048](../decisions/0048-the-long-evenings.md)), from the day after a road's finale; they take that road's place on the board. Morse: 3 Koch runs at 90% · 5 recognition rounds · 2 whole Codebook rounds · a rush best · a clean, fast contact | 3 · 5 · 2 · 1 · 1 | 35 · 30 · 35 · 35 · 40 |
| Master, Arabic: 2 word sessions at 90% · 2 chats at the inn · 10 shadowed sentences · 4 echo well rounds | 2 · 2 · 10 · 4 | 35 · 35 · 30 · 30 |

## Pairs
The first finished game of Pairs on your day pays **10 gold**, one for all subjects together (#1913). It gives no XP, practice minutes or reviews, and you can play on for nothing. 10 gold is a small thank-you, about a third of the gold a 15-minute day's XP pays: enough to notice, too little to make the game a way to earn.

- `finish_pairs` pays it, once per player's day ([ADR 0079](../decisions/0079-spending-safely-and-chests-to-buy.md)). That a game was played is the browser's word, as it is for XP; the most it can give away is 10 gold a day.
- The browser sends a key it made when the game ended. The same key again answers as it did and pays nothing more, also after midnight. One case stays open: a key that was answered 0 isn't kept, so sent again on a later day it is paid as that day's game, still once a day.

## Reward chests
Separate from the daily-goal chest above, which pays at once. Earned chests wait on the Notice Board until you open them ([ADR 0033](../decisions/0033-inventory-chests-and-market.md), #48). Each source gives one chest. What's inside is rolled by the database when you open it, seeded by the chest, so reloading can't change it. The drop tables are data in `content/core/chests.json`.

| Earned by | Chest | Gold | Gem | Gear | Streak shield |
|---|---|---|---|---|---|
| Finishing all 3 of a day's contracts | Wooden | 15–40 | 5%: 1 | 10% | 5% |
| Passing a trial | Brass | 40–80 | 25%: 1 | 40% | 15% |
| Reaching a 7-day streak | Brass | 40–80 | 25%: 1 | 40% | 15% |
| Reaching a 30- or 100-day streak | Jeweled | 80–150 | always: 1–2 | 60% | 40% |

- **The item** is gear, furniture, a wallpaper or a floor you don't own yet, from every piece the Market sells and the milestone items (#49; six more gear and four companions on 2026-11-11; the 8 pieces of furniture on 2026-11-22 and 4 more the same day, #443). Rank gear, the guild banners and the finales' gear never come from a chest. If you own them all, you get one's price in gold instead.
- **A shield** when you already hold 2 becomes its price, 120 gold.
- A shielded day doesn't count toward a streak chest (ADR 0034).

## Market
The Market building sells 5 wares a day: 2 gear, 1 tunic dye, the streak shield and 1 thing for your room, a piece of furniture, a wallpaper or a floor (#443), the same for everyone on that date ([ADR 0033](../decisions/0033-inventory-chests-and-market.md), #49). Wares cost gold only, never real money.

| Ware | Gold |
|---|---|
| Common gear, dyes, furniture | 60 (about a day of contracts and goals) |
| Rare gear, furniture | 180 |
| Epic gear (the coat, the banner), furniture (the bookcase) | 450 |
| Streak shield | 120 |

- The database checks the stock, the price and what you own, then takes the gold and gives the item in one go.
- You can't buy what you own, or a shield while holding 2. A ware you can't afford yet says how much more gold you need.

## Rare things
The Market also sells the eight grand pieces of furniture (#1908) on their own board, “Rare things”, every day, to everyone, at a fixed price (#1909, #1910). They are never in the day’s wares or a chest, and can’t be given to a friend. Each is owned once, so a second try is refused and takes nothing.

| Rare thing | Gold |
|---|---|
| Fountain | 3,000 |
| Canopy bed | 2,500 |
| Divan | 2,000 |
| Pearl cabinet | 1,800 |
| Lamp tree | 1,500 |
| Screen | 1,200 |
| Lemon tree, loom | 1,000 |

## Chests to buy
The Market also sells chests for gold or gems ([ADR 0079](../decisions/0079-spending-safely-and-chests-to-buy.md), #1897). The database takes the price, rolls and gives in one go, so a bought chest is opened at once and never waits on the Notice Board. The id that seeds its roll is made in that call, after the price is taken.

| Chest | Price | Gold back | Gems back |
|---|---|---|---|
| Wooden | 60 gold | about 51 | 0.05 |
| Brass | 180 gold | about 149 | 0.25 |
| Jeweled | 5 gems | about 270 | 1.5 |

- **Three a day** in all, whatever the kinds. No other chest is for sale.
- What is inside follows the reward chests above, with the same chances. A bought chest counts for “Open 10 chests”.
- Each try has a key. Sending it again takes nothing. The call that buys answers nothing; a second one reads what was in the chest (ADR 0079, rule 4).
- **“Back” is the average for a player who owns everything and holds 2 shields,** the most a chest can pay in gold: gear and shields then turn into their price. A gold chest gives back less than it costs, also when its gems go into jeweled chests and their gold back into chests. A jeweled chest turns gems into gold. A test keeps this true (`supabase/tests/chests.random.test.ts`).

## A bet on yourself
You put down **50 gold** that you'll reach your daily goal **seven days running**. If you do, **75** comes back ([ADR 0079](../decisions/0079-spending-safely-and-chests-to-buy.md), #1911).

- **The days** start today if today's goal isn't reached yet, otherwise tomorrow. A day already done is never one of the seven.
- **A day counts** when its minutes reach the daily goal you had when you placed the bet. Changing your goal afterwards makes it neither easier nor harder. A shield keeps a streak, not a bet: the day needs its minutes.
- **One bet at a time.** The next can be placed when the last is won or lost.
- **Won:** paid once, by the save that completes the seventh day.
- **Lost:** as soon as one of the seven days is over without its minutes. The 50 gold stays spent.
- **Your day** is the one above. A day skipped by a change of time zone is a day missed. A change of time zone never moves your day back.
- A round kept offline and saved on a later day counts for the later day, as it does for the daily goal.

## Haggle
The database’s half is built; the screen that plays it comes with #1962.

Once a day a player haggles with the merchant over one of the day’s five wares that they don’t own ([ADR 0079](../decisions/0079-spending-safely-and-chests-to-buy.md), #1961). Rare things and chests are never haggled over.

- He says **five prices; catching three wins.** That they were caught is the browser’s word, as it is for XP: the most it can give away is 90 gold a day.
- **Won:** that ware costs **20% less** (48, 96, 144 or 360 gold) until your day ends, for one purchase: a second shield costs the full price. A gift stays at the full price.
- **Lost:** the price stays, and that was today’s haggle. Leaving in the middle saves nothing.
- The numbers 5, 3 and 20 are in `content/core/haggle.json`.

## A simulated player, 180 days
*The two measurements below were each made without the other’s changes; both are measured again together when #1961 merges.*

**With the rare things and Haggle, without bets or Pairs.** Measured on 2027-01-02 in the real SQL (5 players, averaged). To run it again, about 2 minutes: `SIM=1 npx vitest run supabase/tests/simulated-player` (never part of `npm test` or the weekly run). Each day: 15 minutes and 150 XP in three sessions across both stories, the board’s contracts (the 25-minute one can’t be met), every earned chest opened, a [haggle](#haggle) over the dearest ware they lack, won on two days in three, every ware they can afford bought, then every rare thing they can, cheapest first. “With chests” also buys up to 3 chests a day with what is left after keeping back the price of the cheapest rare thing not owned yet (a jeweled chest costs no gold, so it isn’t held back): jeweled first, then brass, then wooden. Trials, ranks, finales and world trips aren’t played, so there are no trial chests and no master contracts. “Gold in” is everything received, also what bought chests gave back.

| Month | Without: gold in a day | Gems in a day | With chests: gold in a day | Gems in a day | Gold spent a day | Not yet owned at its end, without / with |
|---|---|---|---|---|---|---|
| 1 | 190 | 0.77 | 222 | 1.10 | 199 | 17 (16026 gold) / 13 (14326 gold) |
| 2 | 191 | 0.40 | 220 | 0.55 | 208 | 5 (9948 gold) / 3 (7500 gold) |
| 3 | 201 | 0.33 | 245 | 0.51 | 237 | 2 (5000 gold) / 0 (1200 gold) |
| 4 | 213 | 0.54 | 683 | 1.76 | 502 | 0 / 0 |
| 5 | 201 | 0.33 | 712 | 1.48 | 487 | 0 / 0 |
| 6 | 203 | 0.19 | 662 | 1.32 | 492 | 0 / 0 |

- **Owns everything** (every item but the shield and what only a rank or a finale gives): day 103 to 107 without bought chests, day 84 to 92 with them. Before the rare things it was day 51 to 72 and 30 to 33. The counts and their gold are averages.
- **Gold left on day 180:** about 15,300 without, 18,600 with. Before the rare things it was 28,600 and 32,000: the eight take 14,000. At this pace bought chests don’t drain gold: three a day take little more than they give back once jeweled chests turn spare gems into gold.

**With bets and Pairs, without the rare things or Haggle.** Measured on 2027-01-02 in the real SQL (5 players, averaged). To run it again, about 2 minutes: `SIM=1 npx vitest run supabase/tests/simulated-player` (never part of `npm test` or the weekly run). Each day: 15 minutes and 150 XP in three sessions across both stories, the board’s contracts (the 25-minute one can’t be met), every earned chest opened, a bet on yourself whenever none is on, one game of Pairs, and every ware they can afford bought. “With chests” also buys up to 3 chests a day with what is left: jeweled first, then brass, then wooden. Trials, ranks, finales and world trips aren’t played, so there are no trial chests and no master contracts. “Gold in” is everything received, also what bought chests gave back.

| Month | Without: gold in a day | Gems in a day | With chests: gold in a day | Gems in a day | Gold spent a day | Not yet owned at its end, without / with |
|---|---|---|---|---|---|---|
| 1 | 211 | 0.77 | 366 | 1.54 | 342 | 9 (2232 gold) / 2 (432 gold) |
| 2 | 211 | 0.40 | 740 | 1.52 | 494 | 0 (48 gold) / 0 |
| 3 | 221 | 0.33 | 677 | 1.39 | 498 | 0 / 0 |
| 4 | 233 | 0.54 | 696 | 1.84 | 481 | 0 / 0 |
| 5 | 223 | 0.33 | 714 | 1.50 | 493 | 0 / 0 |
| 6 | 223 | 0.19 | 727 | 1.28 | 500 | 0 / 0 |

- **Owns everything** (every item but the shield and what only a rank or a finale gives): day 55 to 72 without bought chests, day 29 to 32 with them. The counts and their gold are averages.
- **Gold left on day 180:** about 31,100 without, 33,300 with. At this pace bought chests don’t drain gold: three a day take little more than they give back once jeweled chests turn spare gems into gold.

## Coming later (not dropped)
Achievements pay gems since #177 ([ADR 0035](../decisions/0035-ranks-and-achievements.md)). What's still to come is in [LATER.md](../process/LATER.md).

| Reward | Where |
|---|---|
| Weekly league | M5 (friends) |

## What other apps do (researched 2026-11-02)
- **Duolingo** hides levels; the profile shows total XP. The old level table still exists in the background: level 2 at 60 XP, level 10 at 2,250, level 25 at 30,000. Momentum comes from small rewards instead: 10–20 XP per lesson plus combo bonuses, three daily quests opening chests, finishing all three unlocking a short triple-XP boost, chests holding gems (about 4–15), streaks with freezes, weekly leagues. In Duolingo's A/B tests, the streak wager raised 14-day retention by 5%. These figures come from fan wikis and third-party write-ups ([Splaitor](https://splaitor.com/how-many-levels-are-in-duolingo), [Lingoly](https://lingoly.io/earn-gems-duolingo/), [Econsultancy](https://econsultancy.com/six-a-b-tests-used-by-duolingo-to-tap-into-habit-forming-behaviour/)); Duolingo's own pages refused automated reading.
- **Brilliant:** no levels. Weekly leagues of 30 learners in 10 tiers, reset every Monday; repeating the same lesson on the same day earns no XP ([XP](https://brilliant.org/help/features/what-is-xp), [leagues](https://help.brilliant.org/en/articles/6399120-leagues-faq)).
- **Busuu:** weekly leagues you join after 2 lessons; the top 10 move up, the bottom 5 move down (third-party summary; Busuu's help pages refused automated reading).
- **Habitica** front-loads levels. From its source ([statHelpers.js](https://raw.githubusercontent.com/HabitRPG/habitica/develop/website/common/script/statHelpers.js)), the XP to the next level is 25 × level up to level 4, 150 at level 5, then about level²/4 + 10 × level + 140.
- **Mobile-game onboarding guides** (practitioner blogs, not research): a first win within about 2 minutes; frequent rewards early that space out later; no grinding in the first day ([Keewano](https://keewano.com/blog/first-time-user-experience-ftue-mobile-games/), [Playio](https://blog.playio.co/mobile-game-onboarding-retention)).

Waymark's curve is faster than Habitica's at the start (level 2 at 20 XP) and keeps levels visible, because the city and the character are the point (ADR 0003).
