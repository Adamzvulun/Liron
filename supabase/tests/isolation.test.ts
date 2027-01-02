import type { PGlite } from '@electric-sql/pglite';
import { MY_TABLES, NOT_INCLUDED } from '../../src/core/account/account.ts';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { preparedDatabase } from './database.ts';

// Two players, one database (task 2.4, #325; fellowship-build.md §6, tests 1 and 2). Every list
// below is read from the database itself, so a new table or function can't slip past: it fails
// here until someone looks at it and adds it on purpose.

const A = '00000000-0000-0000-0000-0000000000a1';
const B = '00000000-0000-0000-0000-0000000000b2';
/** A third player, after both in id order, so each of A and B has a pair row with them. */
const T = '00000000-0000-0000-0000-0000000000f3';

/**
 * Every table holding a player's own rows, and the column naming the player. A new one fails
 * "every player table is checked" until it is added here, with a row for each player below.
 */
const PLAYER_TABLES: Record<string, string> = {
  profiles: 'id',
  wallets: 'user_id',
  daily_activity: 'user_id',
  subject_progress: 'user_id',
  review_cards: 'user_id',
  review_log: 'user_id',
  skill_ratings: 'user_id',
  item_ratings: 'user_id',
  rating_log: 'user_id',
  saved_sessions: 'user_id',
  subject_events: 'user_id',
  daily_chests: 'user_id',
  daily_contracts: 'user_id',
  chests: 'user_id',
  milestone_checks: 'user_id',
  bets: 'user_id',
  owned_items: 'user_id',
  player_achievements: 'user_id',
  speech_checks: 'user_id',
  song_checks: 'user_id',
  speech_asks: 'user_id',
  partner_replies: 'user_id',
  chat_lines: 'user_id',
  voice_lines: 'user_id',
  content_licensees: 'user_id',
  friend_codes: 'user_id',
  fellowship_limits: 'user_id',
  // A pair is one row (low < high); each player reads the rows they're in, nothing else.
  friendships: 'low',
  fellowship_feed: 'user_id',
  round_scores: 'user_id',
  // A challenge has two players; each reads theirs through my_challenges() only.
  challenges: 'from_id',
  fellowship_quest_rewards: 'user_id',
  league_rewards: 'user_id',
  // A gift has two players; the receiver reads theirs through my_gifts() only.
  gifts: 'from_id',
  // A trade offer has two players (#1947); each reads the rows they're in, nothing else.
  trades: 'from_id',
  // One swap a day with the merchant (#1949).
  merchant_swaps: 'user_id',
  // One room per player (task 7.3); a friend reads it through home_of() only.
  homes: 'user_id',
  // A note has two players (task 8.1); the host reads theirs through my_notes() only.
  home_notes: 'visitor_id',
  // The error log (task 10.1): written through report_error() only, read by nobody here.
  error_log: 'player_id',
  // Messages to the keeper (#1514): sent and read through functions only.
  player_messages: 'player_id',
  // The songbook (task 15.3a): a player’s own rows; the songs themselves are shared below.
  songbook: 'user_id',
  songbook_lines: 'user_id',
  song_claims: 'user_id',
  song_pastes: 'user_id',
  // A fix is read by its maker through my_song_fixes() only (the user columns are hidden).
  song_fixes: 'user_id',
};

/**
 * Tables with no player in them: game data and counters, read only by the functions or by
 * licensees. Also the invite links and who may make them (ADR 0052): nobody but the functions
 * reads them, and the server alone uses a link.
 */
const SHARED_TABLES = [
  'achievements',
  'admin_actions',
  'admins',
  'announcements',
  'chest_drops',
  'chest_sources',
  'content_items',
  'content_lessons',
  'error_fixed',
  'contract_templates',
  'fellowship_quests',
  'home_pieces',
  'starter_names',
  'invites',
  'inviters',
  'items',
  'round_kinds',
  'service_switches',
  'site_usage',
  'speech_pool',
  'subject_event_kinds',
  'subjects',
  'testing_requests',
  'song_site_days',
  'songs',
  'songs_budget',
  'songs_tarab_downloads',
  'world_events',
];

/**
 * The functions a signed-in player may call, each reviewed for acting only on the caller
 * (auth.uid()) and for a per-player limit where it spends something shared. A new function
 * fails "only reviewed functions are callable" until it is added here.
 */
const CALLABLE: Record<string, string> = {
  'buy_chest(p_kind text, p_key uuid)':
    'spends the caller’s own gold or gems; one key pays once, 3 a day; answers nothing',
  'bought_chest(p_key uuid)': 'only a chest the caller bought; changes nothing',
  'my_bet()': 'only the caller’s newest bet and goal; changes nothing',
  'place_bet(p_key uuid)': 'the caller’s own purse pays the fixed price for their own bet',
  'buy_item(p_item text)': 'spends the caller’s own gold; one of each item',
  'can_invite()': 'whether the caller may make invite links (ADR 0052)',
  'chat_lines_per_day()': 'a constant',
  'check_daily_goal()': 'the caller’s own day',
  'claim_chat_line()': 'the caller’s allowance (60 a day) and the site’s ceiling (ADR 0041)',
  'claim_partner_reply()': 'the caller’s allowance (40 a day) and the site’s ceiling',
  'claim_speech_check()': 'the licensee only; the site’s count, shared by priority (ADR 0078)',
  'claim_song_check()':
    'no anonymous session; the site’s count, shared by priority (#785, ADR 0078)',
  'claim_voice_line()': 'the caller’s allowance (10 a day) and the site’s ceiling (ADR 0064)',
  'admin_errors(p_days integer)': 'admins only (aal2); error counts by message, no player ids',
  'admin_mark_error_fixed(p_message text, p_version text)':
    'admins only (aal2); marks one error group fixed, it must exist in error_log, logged (#937)',
  'admin_unmark_error_fixed(p_message text, p_version text)':
    'admins only (aal2); takes out one group’s fixed mark, never an error row, logged (#1415)',
  'admin_service_switches()': 'admins only (aal2); which paid services rest, no names (#862)',
  'admin_set_service(p_service text, p_resting boolean)':
    'admins only (aal2); rests or wakes one service, a real change logged (#862)',
  'admin_error_stack(p_id bigint)': 'admins only (aal2); one error row’s stack',
  'admin_actions_list(p_limit integer)':
    'admins only (aal2); the action log with the target’s name, no ids',
  'admin_listed()': 'whether the caller is on the admin list; about themself only (#841)',
  'admin_post_announcement(p_text text, p_days integer)':
    'admins only (aal2); posts the message to all, plain text, logged',
  'admin_clear_announcement()': 'admins only (aal2); ends the current messages, logged',
  'admin_reset_progress(p_player uuid, p_subject text)':
    'admins only (aal2); clears one road’s state for a player who isn’t an admin, keeps XP, logged (#852)',
  'admin_gift(p_player uuid, p_gold integer, p_gems integer, p_note text, p_key uuid)':
    'admins only (aal2); up to 1,000 gold and 50 gems a call, note required, logged, once a key (#852, #1091)',
  'admin_overview()': 'admins only (aal2); counts, no names',
  'admin_players()': 'admins only (aal2); the player list, no typed text (#850)',
  'admin_player_settings(p_id uuid)':
    'admins only (aal2); one player’s name, daily goal and stories off (#1553)',
  'admin_set_player(p_player uuid, p_setting text, p_value text)':
    'admins only (aal2); one setting of a player who isn’t an admin, the player’s own limits, logged (#1553)',
  'admin_player_progress(p_id uuid)':
    'admins only (aal2); one player’s road states, same whitelist (#850)',
  'admin_player_history(p_id uuid, p_limit integer)':
    'admins only (aal2); one player’s days, totals and dated list, nothing they typed (#1552)',
  'admin_progress()': 'admins only (aal2); each road’s state without typed text, no ids (#847)',
  'admin_usage()': 'admins only (aal2); money and limits, no names',
  'admin_log(p_action text, p_target uuid, p_note text)': 'admins only (aal2); appends one log row',
  'admin_requests()': 'admins only (aal2); the testing sign-ups, newest first (#842)',
  'admin_decline_request(p_id uuid)':
    'admins only (aal2); deletes one sign-up, logs its email’s domain (#842)',
  'current_streak()': 'the caller’s own streak',
  'is_admin()': 'whether the caller is an admin on a second-factor session',
  'is_content_licensee()': 'whether the caller is a licensee',
  'level_for_xp(p_xp bigint)': 'pure arithmetic',
  'make_invite()': 'only an inviter; 20 open links at most (ADR 0052)',
  'market_today()': 'the day’s wares and the caller’s purchases',
  'my_achievements()': 'the caller’s own achievements',
  'save_milestone_check(p_subject text, p_answers integer[], p_probe integer)':
    'the caller’s own check, one row a subject a day; one small chest, once (#517)',
  'open_chest(p_chest uuid)': 'only a chest the caller owns',
  'partner_replies_per_day()': 'a constant',
  'player_today()': 'the caller’s own day',
  'record_progress(p_subject text, p_xp integer, p_minutes integer)':
    'the caller’s own progress, capped per call and at 3,000 XP and 300 minutes a day',
  'save_session(p_subject text, p_session uuid, p_state jsonb, p_reviews jsonb, p_results jsonb, p_xp integer, p_minutes integer, p_events jsonb)':
    'the caller’s own rows, once per session id',
  'save_session_on(p_on uuid[], p_subject text, p_session uuid, p_state jsonb, p_reviews jsonb, p_results jsonb, p_xp integer, p_minutes integer, p_events jsonb)':
    'save_session, its state only if built on the stored one (#1698)',
  'save_state_on(p_on uuid[], p_subject text, p_save uuid, p_state jsonb)':
    'the caller’s own state, only if built on the stored one (#1698)',
  'save_subject_state(p_subject text, p_state jsonb)': 'the caller’s own state',
  'set_daily_goal(p_minutes integer)': 'the caller’s own goal, from a fixed list',
  'set_time_zone(p_zone text)': 'the caller’s own profile',
  'set_subject(p_subject text, p_on boolean)':
    'the caller’s own stories and unpaid contracts; never the last story off (#1486)',
  'set_title(p_title text)': 'the caller’s own title, from what they earned',
  'guide_mark(p_ids text[])': 'appends ids to the caller’s own guide_seen (#407)',
  // The home (task 7.3, homes.test.ts).
  'my_home(p_room text)':
    'the caller’s own room (or the starter room), or their roof once open (task 8.4)',
  'save_home(p_layout jsonb, p_room text)':
    'the caller’s own room or open roof, whole, only if every rule holds',
  'home_of(p_friend uuid, p_room text)':
    'an accepted friend’s placed pieces, room or roof; null for anyone else',
  'my_home_held()': 'what the caller’s own rooms have ever held (task 8.2)',
  'open_roof()': 'takes the roof’s price from the caller’s own gems, once (task 8.4)',
  // Notes at the letterbox (task 8.1, notes.test.ts).
  'leave_note(p_friend uuid, p_note text)': 'a note from the set, to an accepted friend only',
  'my_notes()': 'notes to the caller from current friends: who, which note, the day',
  'my_note_for(p_friend uuid)': 'the note the caller left that friend today',
  'speech_checks_per_day()': 'a constant',
  'song_checks_per_day()': 'a constant',
  'today_status()': 'the caller’s own day',
  'todays_contracts()': 'the caller’s own contracts',
  'touch_updated_at()': 'a trigger function; calling it directly does nothing',
  'voice_lines_per_day()': 'a constant',
  'xp_for_level(p_level integer)': 'pure arithmetic',
  // The Fellowship (task 3.1, fellowship-build.md §3).
  'my_friend_code()': 'the caller’s own code',
  'new_friend_code()': 'the caller’s own code; 3 a day',
  'ask_friend(p_code text)':
    'answers nothing about the code; 10 a day, 5 waiting, 20 friends (fellowship.test.ts)',
  'answer_friend(p_other uuid, p_accept boolean)': 'only a request sent to the caller',
  'remove_friend(p_other uuid)': 'only a pair the caller is in',
  'report_error(p_message text, p_stack text, p_route text, p_version text, p_user_agent text)':
    'writes one capped row under the caller’s own id',
  'send_message(p_id uuid, p_kind text, p_body text, p_place text, p_version text, p_user_agent text, p_screen text)':
    'the caller’s own message, once an id; 5 a player and 100 for the site a day (#1514)',
  'my_messages()': 'the caller’s own messages and the answers to them',
  'admin_messages()': 'admins only (aal2); every message with its sender’s name, no ids of players',
  'admin_close_message(p_id uuid, p_answer text)':
    'admins only (aal2); closes and answers one message, logged without the words',
  'admin_delete_message(p_id uuid)':
    'admins only (aal2); deletes one message, logged without the words',
  'delete_my_account()': 'deletes the caller’s own login, and with it every row of theirs (#500)',
  'fellowship()': 'the caller’s card and accepted friends’ cards, with §3’s fields only',
  'fellowship_requests()': 'requests to the caller: name and look only',
  'fellowship_feed(p_before timestamp with time zone)':
    'the caller’s and accepted friends’ milestones: codes and a day, 50 at a time',
  'friends_max()': 'a constant',
  // Challenges (task 3.4, docs/game/challenges.md).
  'record_round_score(p_session uuid, p_kind text, p_score integer)':
    'the caller’s own fresh saved session, once, in range',
  'send_challenge(p_friend uuid, p_session uuid)':
    'a friend only, from the caller’s scored round; 3 open a pair, 10 a day',
  'answer_challenge(p_challenge uuid, p_session uuid)': 'only a challenge sent to the caller',
  'decline_challenge(p_challenge uuid)': 'only a challenge sent to the caller',
  'my_challenges()': 'the caller’s challenges with current friends: names, scores, bests',
  'challenges_per_day()': 'a constant',
  'open_challenges_max()': 'a constant',
  // Fellowship quests and gifts (task 3.5, ADR 0045).
  'fellowship_league()': 'this week’s XP for the caller and accepted friends only',
  'fellowship_quest()': 'this week’s quest: the caller’s part and their Fellowship’s total',
  'collect_fellowship_quest()': 'pays the caller once a week, if reached and they helped',
  'collect_league_reward()': 'pays the caller once a week, by their own place among friends',
  'give_item(p_friend uuid, p_item text)':
    'a friend only, one of today’s gear or colors, in the giver’s gold; 3 a day',
  'my_gifts()': 'gifts to the caller from current friends: who, what, the day',
  'gifts_per_day()': 'a constant',
  // Trades (#1947).
  'trade_things(p_friend uuid)':
    'a friend only: what the caller could offer, and what the friend could let go now',
  'offer_trade(p_friend uuid, p_give text, p_want text, p_key uuid)':
    'a friend only, the caller’s thing for theirs; one key offers once, 3 a day',
  'my_trades()': 'offers the caller made or got, with current friends',
  'answer_trade(p_id uuid, p_yes boolean)': 'only an offer made to the caller; checked again',
  'withdraw_trade(p_id uuid)': 'only the caller’s own offer',
  // The merchant (#1949).
  'merchant_today()': 'the day’s three things, and the caller’s own things and swap',
  'swap_item(p_give text, p_get text)': 'the caller’s own thing for one of the day’s; one a day',
  'my_records()': 'the caller’s own rows of five closed tables, and their own feed lines (#738)',
  'my_song_fixes()': 'the caller’s own song fixes (task 15.3a)',
  'set_song_nudge(p_video text, p_nudge numeric)':
    'the caller’s own timing nudge for a song (task 15.4)',
  'keep_song_line(p_video text, p_line integer)':
    'adds to the caller’s own songbook: an opened, ready song, at most 10 lines (task 15.5)',
  'unkeep_song_line(p_video text, p_line integer)':
    'removes from the caller’s own songbook only; no event, gold or review is given back (#562)',
  // The wire (task 3.6, ADR 0046): Realtime's policies call it as the player.
  'may_use_wire(p_topic text)': 'true only for one of the two friends a wire: topic names',
  'friend_asks_per_day()': 'a constant',
  'waiting_asks_max()': 'a constant',
  'new_codes_per_day()': 'a constant',
};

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

const rows = async (sql: string, params: unknown[] = []) => (await run(sql, params)).rows;

/** Runs `fn` as a signed-in player. */
async function as<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  await db.exec('set role authenticated');
  await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
  }
}

/** One row for `id` in every player table, written as the database's owner. */
async function seed(id: string) {
  const one = (table: string, column: string) =>
    `(select ${column} from public.${table} order by 1 limit 1)`;
  const statements = [
    `insert into daily_activity (user_id, day, minutes) values ($1, '2026-11-02', 5)`,
    `insert into subject_progress (user_id, subject_id) values ($1, 'morse')`,
    `insert into review_cards (user_id, subject_id, item_id, due, state, card)
       values ($1, 'morse', 'char:E', now(), 0, '{}')`,
    `insert into review_log (user_id, subject_id, item_id, rating, reviewed_at, log)
       values ($1, 'morse', 'char:E', 3, now(), '{}')`,
    `insert into skill_ratings (user_id, subject_id, skill, rating, rd, volatility, games, rated_at)
       values ($1, 'morse', 'receive', 1000, 350, 0.06, 0, now())`,
    `insert into item_ratings
       (user_id, subject_id, skill, item_id, rating, rd, volatility, games, rated_at)
       values ($1, 'morse', 'receive', 'char:E', 1000, 350, 0.06, 0, now())`,
    `insert into rating_log
       (user_id, subject_id, skill, item_id, score, rated_at, learner_rating, item_rating)
       values ($1, 'morse', 'receive', 'char:E', 1, now(), 1000, 1000)`,
    `insert into saved_sessions (user_id, session_id, subject_id)
       values ($1, gen_random_uuid(), 'morse')`,
    `insert into subject_events (user_id, day, subject_id, kind, count)
       values ($1, '2026-11-02', 'morse', ${one('subject_event_kinds', 'kind')}, 1)`,
    `insert into daily_chests (user_id, day, gold, gems) values ($1, '2026-11-02', 10, 0)`,
    `insert into daily_contracts (user_id, day, template_id, slot)
       values ($1, '2026-11-02', ${one('contract_templates', 'id')}, 1)`,
    `insert into chests (user_id, kind, source, source_key)
       values ($1, ${one('chest_drops', 'kind')}, 'trial', 'morse:1')`,
    `insert into milestone_checks (user_id, subject_id, day, answers, probe)
       values ($1, 'morse', '2026-11-02', '{2,1,0,2,1,0}', 60)`,
    `insert into bets (user_id, key, goal_minutes, first_day)
       values ($1, gen_random_uuid(), 15, '2026-11-02')`,
    `insert into owned_items (user_id, item_id, source) values ($1, ${one('items', 'id')}, 'market')`,
    `insert into player_achievements (user_id, achievement_id)
       values ($1, ${one('achievements', 'id')})`,
    `insert into speech_checks (user_id, day, checks) values ($1, '2026-11-02', 1)`,
    `insert into song_checks (user_id, day, checks) values ($1, '2026-11-02', 1)`,
    `insert into speech_asks (user_id, asked_at, given) values ($1, now(), false)`,
    `insert into partner_replies (user_id, day, replies) values ($1, '2026-11-02', 1)`,
    `insert into chat_lines (user_id, day, lines) values ($1, '2026-11-02', 1)`,
    `insert into voice_lines (user_id, day, lines) values ($1, '2026-11-02', 1)`,
    `insert into content_licensees (user_id) values ($1) on conflict do nothing`,
    `insert into friend_codes (user_id, code)
       values ($1, 'ABCDEFG' || case when $1::uuid = '${A}' then 'H' else 'J' end)`,
    `insert into fellowship_limits (user_id, day, kind, used) values ($1, '2026-11-02', 'ask', 1)`,
    `insert into friendships (low, high, asked_by) values ($1, '${T}', $1)`,
    `insert into fellowship_feed (user_id, kind, detail) values ($1, 'streak', '7')`,
    `insert into saved_sessions (user_id, session_id, subject_id)
       values ($1, '00000000-0000-0000-0000-00000000c0de', 'morse')`,
    `insert into round_scores (user_id, session_id, kind, score)
       values ($1, '00000000-0000-0000-0000-00000000c0de', 'rush', 100)`,
    `insert into challenges (kind, from_id, to_id, from_score) values ('rush', $1, '${T}', 100)`,
    `insert into fellowship_quest_rewards (user_id, week, quest_id, gold)
       values ($1, '2026-11-02', 'inn-talk', 40)`,
    `insert into league_rewards (user_id, week, place, gold) values ($1, '2026-11-02', 1, 30)`,
    `insert into gifts (from_id, to_id, item_id, price) values ($1, '${T}', 'cloak', 180)`,
    `insert into trades (from_id, to_id, key, give, want)
       values ($1, '${T}', gen_random_uuid(), 'tarboosh', 'sunhat')`,
    `insert into merchant_swaps (user_id, day, gave, got, fee)
       values ($1, '2026-11-02', 'tarboosh', 'sunhat', 10)`,
    `insert into homes (user_id, layout) values ($1, home_starter())`,
    `insert into home_notes (visitor_id, host_id, note) values ($1, '${T}', 'tea')`,
    `insert into songs (video_id, title) select 'AAAAAAAAAAA', 'x' where $1::uuid is not null on conflict do nothing`,
    `insert into song_fixes (video_id, line, word, before, after, user_id)
       values ('AAAAAAAAAAA', 0, 0, 'a', 'b', $1)`,
    `insert into songbook (user_id, video_id) values ($1, 'AAAAAAAAAAA')`,
    `insert into songbook_lines (user_id, video_id, line) values ($1, 'AAAAAAAAAAA', 0)`,
    `insert into song_claims (user_id, day, video_id) values ($1, '2026-11-02', 'AAAAAAAAAAA')`,
    `insert into song_pastes (video_id, user_id) values ('AAAAAAAAAAA', $1)`,
    `insert into error_log (player_id, message, stack, route, version, user_agent)
       values ($1, 'boom', '', '/', '1', '')`,
    `insert into player_messages (id, player_id, kind, body, place, version, user_agent, screen)
       values (gen_random_uuid(), $1, 'bug', 'x', '', '', '', '')`,
  ];
  // A table that isn't there is left to the test that lists the tables, which says so.
  for (const sql of statements)
    await db.query(sql, [id]).catch((e: Error & { code?: string }) => {
      if (e.code !== '42P01') throw e;
    });
}

beforeAll(async () => {
  db = await preparedDatabase();
  await db.query('insert into auth.users (id, email) values ($1, $2)', [T, 't@example.com']);
  for (const [id, email] of [
    [A, 'a@example.com'],
    [B, 'b@example.com'],
  ]) {
    await db.query('insert into auth.users (id, email) values ($1, $2)', [id, email]);
    await seed(id);
  }
});

beforeEach(() => db.exec('begin'));
afterEach(() => db.exec('rollback'));

const tables = async () =>
  (
    (await rows(
      `select c.relname as name, c.relrowsecurity as rls from pg_class c
       where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm')
       order by 1`,
    )) as { name: string; rls: boolean }[]
  ).map((t) => t);

describe('two players, one database (task 2.4, #325)', () => {
  it('every table is known: a player’s own, or shared on purpose', async () => {
    const names = (await tables()).map((t) => t.name);
    expect(names.filter((n) => !(n in PLAYER_TABLES) && !SHARED_TABLES.includes(n))).toEqual([]);
    expect(Object.keys(PLAYER_TABLES).filter((n) => !names.includes(n))).toEqual([]);
  });

  it('the data download covers every player table, or says why not (#500)', async () => {
    const asked = [...MY_TABLES.map(([t]) => t), ...Object.keys(NOT_INCLUDED)];
    expect(Object.keys(PLAYER_TABLES).filter((t) => !asked.includes(t))).toEqual([]);
    const readable = (await rows(
      `select relname from pg_class where relnamespace = 'public'::regnamespace
         and has_table_privilege('authenticated', oid, 'select')`,
    )) as { relname: string }[];
    const names = readable.map((r) => r.relname);
    expect(MY_TABLES.map(([t]) => t).filter((t) => !names.includes(t))).toEqual([]);
    expect(Object.keys(NOT_INCLUDED).filter((t) => names.includes(t))).toEqual([]);
  });

  it('every table has row-level security, and logged-out visitors can touch none', async () => {
    expect((await tables()).filter((t) => !t.rls).map((t) => t.name)).toEqual([]);
    const anon = await rows(
      `select c.relname from pg_class c
       where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm')
         and (has_table_privilege('anon', c.oid, 'select, insert, update, delete')
              or has_any_column_privilege('anon', c.oid, 'select, insert, update'))`,
    );
    expect(anon).toEqual([]);
  });

  it('a player writes no table directly except their own profile’s name and look', async () => {
    const writable = await rows(
      `select c.relname as name from pg_class c
       where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
         and (has_table_privilege('authenticated', c.oid, 'insert, delete, truncate')
              or has_any_column_privilege('authenticated', c.oid, 'insert, update'))
       order by 1`,
    );
    expect(writable).toEqual([{ name: 'profiles' }]);
  });

  it('every policy that lets a player in names the player, or the licence', async () => {
    const policies = (await rows(
      `select tablename, policyname, coalesce(qual, '') || ' ' || coalesce(with_check, '') as rule
       from pg_policies where schemaname = 'public'`,
    )) as { tablename: string; policyname: string; rule: string }[];
    expect(policies.length).toBeGreaterThan(0);
    // The admin's message to all (#853) is for every signed-in player, and only while current.
    const loose = policies.filter(
      (p) =>
        !/auth\.uid\(\)/.test(p.rule) &&
        !/is_content_licensee\(\)/.test(p.rule) &&
        p.policyname !== 'announcements_current',
    );
    expect(loose).toEqual([]);
  });

  for (const [table, column] of Object.entries(PLAYER_TABLES)) {
    it(`${table}: neither player can read, change or remove the other’s rows`, async () => {
      for (const [me, them] of [
        [A, B],
        [B, A],
      ]) {
        const theirs = async () =>
          (
            (await rows(`select count(*)::int as n from ${table} where ${column} = $1`, [
              them,
            ])) as {
              n: number;
            }[]
          )[0].n;
        const before = await theirs();
        expect(before, `${table} has a row for each player to protect`).toBeGreaterThan(0);
        const attempts: [string, unknown[]][] = [
          [`select * from ${table} where ${column} = $1`, [them]],
          [`update ${table} set ${column} = ${column} where ${column} = $1 returning 1`, [them]],
          [`delete from ${table} where ${column} = $1 returning 1`, [them]],
          [`update ${table} set ${column} = $1 where ${column} = $2 returning 1`, [them, me]],
        ];
        for (const [sql, params] of attempts) {
          const seen = await as(me, () => rows(sql, params)).catch((e: Error) => {
            expect(e.message).toMatch(/permission denied|violates row-level security/);
            return [];
          });
          expect(seen, sql).toEqual([]);
        }
        // Writing a row in the other player's name.
        await expect(
          as(me, () => rows(`insert into ${table} (${column}) values ($1)`, [them])),
        ).rejects.toThrow(/permission denied|violates row-level security/);
        expect(await theirs()).toBe(before);
      }
    });
  }

  it('only reviewed functions are callable by a player, and none by a logged-out visitor', async () => {
    const callable = (role: string) =>
      rows(
        `select p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as f
         from pg_proc p where p.pronamespace = 'public'::regnamespace
           and has_function_privilege($1, p.oid, 'execute')
         order by 1`,
        [role],
      ).then((r) => (r as { f: string }[]).map((x) => x.f));
    expect(await callable('authenticated')).toEqual(Object.keys(CALLABLE).sort());
    const pure = [
      'chat_lines_per_day()',
      'level_for_xp(p_xp bigint)',
      'partner_replies_per_day()',
      'speech_checks_per_day()',
      'touch_updated_at()',
      'xp_for_level(p_level integer)',
    ];
    expect((await callable('anon')).filter((f) => !pure.includes(f))).toEqual([]);
  });

  it('every function that runs with its owner’s rights fixes its search path', async () => {
    // A security definer function that looked names up through the caller's search_path could be
    // handed a look-alike table or function of the caller's own making.
    const loose = await rows(
      `select p.proname as name from pg_proc p
       where p.pronamespace = 'public'::regnamespace and p.prosecdef
         and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
       order by 1`,
    );
    expect(loose).toEqual([]);
    const [{ n }] = (await rows(
      `select count(*)::int as n from pg_proc
       where pronamespace = 'public'::regnamespace and prosecdef`,
    )) as { n: number }[];
    expect(n, 'there are such functions to check').toBeGreaterThan(20);
  });

  it('a chest of the other player’s can’t be opened', async () => {
    const [{ id }] = (await rows(`select id from chests where user_id = $1`, [A])) as {
      id: string;
    }[];
    await expect(as(B, () => rows(`select open_chest($1)`, [id]))).rejects.toThrow();
    expect(await rows(`select opened_at from chests where id = $1`, [id])).toEqual([
      { opened_at: null },
    ]);
  });
});
