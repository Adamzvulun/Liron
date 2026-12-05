# The weekly league (#571)

- **Chapter:** 2.2 in [ADR 0061](../decisions/0061-the-road-past-one-x.md)'s 2.0.0, *The Fellowship opens*. It is built on `dev` ahead of the first friend, and shows only to a player who has one.
- **Research:** [fellowship-2-0-2026-12-05.md](../research/fellowship-2-0-2026-12-05.md) §3.
- **Written:** 2026-12-05, during `/away`. The choices marked *provisional* wait for Adam's word.

## What it is
A board, on the Notice Board next to the Fellowship quest. It shows this week's XP for you and each friend, highest first. Your line also says how you're doing against your own last week. Waymark is for a few friends, so it has no matching, tiers, promotion or demotion. The research found that those exist to make a crowd of strangers feel like a race, and that rank-and-punish boards put off the players who score lowest.

## Rules
- **Who:** you and every accepted friend. A player with no friend sees nothing.
- **Score:** the XP the database already sums each day (`daily_activity.xp`). This XP is already capped and checked by `save_session`, so a replay can't inflate it.
- **Week:** Monday to Sunday, by each player's own day (`player_today()`), the same week the Fellowship quest uses. *Provisional:* the research suggested one fixed time zone. Each player's own day keeps one week for both the quest and the board, and friends who live in the same zone see no difference. A friend whose day is ahead of yours sees that day count toward their next week on your board.
- **Shown, not punished:** no one loses anything for being last. The headline of your line is "you vs your last week". The rank is a plain order.
- **Not built yet:**
  - A winner's title. *Provisional:* left out. The shared quest already pays the whole group, and a prize for first place is the controlling kind of reward the research warns about.
  - An opt-out switch. *Provisional:* left out. XP is already on the list of what friends see ([ADR 0039](../decisions/0039-fellowship-answers.md)). Add one if a friend asks.

## Acceptance criteria (EARS)
1. **When** a signed-in player with at least one accepted friend opens the Notice Board, **the system shall** show the league: one row for the player and one for each accepted friend, each with their name and this week's XP, ordered by XP (highest first), ties by name.
2. **When** a player has no accepted friend, **the system shall** show no league (the RPC answers null; the client asks once, as for the quest).
3. **The system shall** count a player's week as the days from the Monday of their `player_today()` to that day, inclusive, and sum `daily_activity.xp` over those days only.
4. **The system shall** show, on the player's own row, last week's XP and whether this week is ahead of it, level with it, or behind it so far.
5. **The system shall** return only the signed-in player's and their accepted friends' weekly XP. A pending or removed friend, or a stranger, never appears (the RPC checks `auth.uid()` and `friendships.accepted_at`).
6. **If** the league request fails, **the system shall** hide the board and leave the rest of the Notice Board working.
7. **The system shall** meet WCAG 2.2 AA: the board is a list with a heading, the player's own row is marked as theirs in text, not only by color, and the axe check passes.

**Built in:** `supabase/migrations/20270205000000_weekly_league.sql` (`fellowship_league()`), `src/core/fellowship/{together.ts,WeeklyLeague.tsx,together.css}`, mounted in `src/core/App.tsx`; tests in `together.test.ts`, `supabase/tests/fellowship.test.ts`, `tests/e2e/league.spec.ts`. The client can't know it has no friend, so criterion 2 holds as "no board": the RPC answers null for a player alone.
