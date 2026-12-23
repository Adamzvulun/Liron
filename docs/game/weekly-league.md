# The weekly league (#571)

- **Chapter:** 2.2 in [ADR 0061](../decisions/0061-the-road-past-one-x.md)'s 2.0.0, *The Fellowship opens*. Released in v1.16.0 ahead of the first friend; it shows only to a player who has one.
- **Research:** [fellowship-2-0-2026-12-05.md](../research/fellowship-2-0-2026-12-05.md) §3.
- **Written:** 2026-12-05, during `/away`. Adam confirmed its choices the same day ("ok to all") and asked for rewards by placement brackets.

## What it is
A board, on the Notice Board next to the Fellowship quest. It shows this week's XP for you and each friend, highest first. Your line also says how you're doing against your own last week. Last week's place pays gold by bracket. Waymark is for a few friends, so it has no matching, tiers, promotion or demotion. The research found that those exist to make a crowd of strangers feel like a race, and that rank-and-punish boards put off the players who score lowest.

## Rules
- **Who:** you and every accepted friend. A player with no friend sees nothing.
- **Score:** the XP the database already sums each day (`daily_activity.xp`). This XP is already capped and checked by `save_session`, so a replay can't inflate it.
- **Week:** Monday to Sunday, by each player's own day (`player_today()`), the same week the Fellowship quest uses. The research suggested one fixed time zone. Each player's own day keeps one week for both the quest and the board, and friends who live in the same zone see no difference. A friend whose day is ahead of yours sees that day count toward their next week on your board.
- **Shown, not punished:** no one loses anything for being last. The headline of your line is "you vs your last week". The rank is a plain order.
- **Rewards by bracket** (Adam, 2026-12-05: "not based on stand alone placing but like the first 3 then the next five and then the next 5"): last week's places 1–3 get 30 gold, 4–8 get 20, and 9–13 get 10. Brackets, not one prize for first, so a close race pays everyone near the top. The amounts sit under the shared quest's 40–60, which pays the group.
  - Your place is 1 + how many in the league had more XP than you, so ties share the better place. A week with no XP places nowhere.
  - Last week's league is you and the friends you had by that week's end, so a friend made later can't turn a week alone into a prize (review, 2026-12-05).
  - You collect it once, any day of the next week (`collect_league_reward()`); after that week it lapses.
- **Not built:** a winner's title (the brackets are the prize) and an opt-out switch. XP is already on the list of what friends see ([ADR 0039](../decisions/0039-fellowship-answers.md)). Add one if a friend asks.

## Acceptance criteria (EARS)
1. **When** a signed-in player with at least one accepted friend opens the Notice Board, **the system shall** show the league: one row for the player and one for each accepted friend, each with their name and this week's XP, ordered by XP (highest first), ties by name.
2. **When** a player has no accepted friend, **the system shall** show no league (the RPC answers null; the client asks once, as for the quest).
3. **The system shall** count a player's week as the days from the Monday of their `player_today()` to that day, inclusive, and sum `daily_activity.xp` over those days only.
4. **The system shall** show, on the player's own row, last week's XP and whether this week is ahead of it, level with it, or behind it so far.
5. **The system shall** return only the signed-in player's and their accepted friends' weekly XP. A pending or removed friend, or a stranger, never appears (the RPC checks `auth.uid()` and `friendships.accepted_at`).
6. **If** the league request fails, **the system shall** hide the board and leave the rest of the Notice Board working.
7. **The system shall** meet WCAG 2.2 AA: the board is a list with a heading, the player's own row is marked as theirs in text, not only by color, and the axe check passes.
8. **When** a player with an accepted friend had XP last week and placed 13th or better, **the system shall** offer last week's place and its bracket's gold (30 for places 1–3, 20 for 4–8, 10 for 9–13), ties sharing the better place.
9. **When** the player collects it, **the system shall** add the gold to their wallet once for that week, and refuse a second collect, a week with no XP, a place past 13th, and a player with no friend by that week's end.

**Built in:** `supabase/migrations/20270205000000_weekly_league.sql` (`fellowship_league()`), `20270206000000_league_rewards.sql` (brackets, `collect_league_reward()`), `src/core/fellowship/{together.ts,WeeklyLeague.tsx,together.css}`, mounted in `src/core/App.tsx`; tests in `together.test.ts`, `supabase/tests/fellowship.test.ts`, `tests/e2e/league.spec.ts` (a player alone: `tests/e2e/together.spec.ts`). The client can't know it has no friend, so criterion 2 holds as "no board": the RPC answers null for a player alone.
