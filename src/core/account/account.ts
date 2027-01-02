import { ownSession } from '../auth/pageAccount.ts';
import type { Db } from '../auth/db.ts';
import { asOwner, signOutHere } from '../auth/accounts.ts';
import { forgetPasswordSet, passwordSet } from '../auth/passwordWish.ts';
import { signInRefused } from '../auth/signIn.ts';
import { GOODBYE_KEY } from './goodbye.ts';

// Take your data and leave (task 10.2, #500): the player's own rows, read with their own session
// under row-level security, and deleting the account through the database (docs/process/FRIENDS.md).

/**
 * Every table a player may read their own rows from, with its whole primary key: the rows are
 * paged in that order, so a page never repeats or skips a row that ties on the first column.
 */
export const MY_TABLES: readonly (readonly [table: string, ...order: string[]])[] = [
  ['profiles', 'id'],
  ['wallets', 'user_id'],
  ['daily_activity', 'user_id', 'day'],
  ['subject_progress', 'user_id', 'subject_id'],
  ['review_cards', 'user_id', 'subject_id', 'item_id'],
  ['review_log', 'id'],
  ['skill_ratings', 'user_id', 'subject_id', 'skill'],
  ['item_ratings', 'user_id', 'subject_id', 'skill', 'item_id'],
  ['rating_log', 'id'],
  ['subject_events', 'user_id', 'day', 'subject_id', 'kind'],
  ['daily_chests', 'user_id', 'day'],
  ['pairs_days', 'user_id', 'day'],
  ['daily_contracts', 'user_id', 'day', 'template_id'],
  ['chests', 'id'],
  ['milestone_checks', 'id'],
  ['bets', 'user_id', 'key'],
  ['dice_throws', 'user_id', 'key'],
  ['owned_items', 'user_id', 'item_id'],
  ['player_achievements', 'user_id', 'achievement_id'],
  ['friend_codes', 'user_id'],
  ['homes', 'user_id', 'room'],
  ['songbook', 'user_id', 'video_id'],
  ['songbook_lines', 'user_id', 'video_id', 'line'],
];
/**
 * What friends sent or are, read through the functions that show only the player's own side (the
 * tables behind them can't be read directly).
 */
const MY_CALLS = [
  'my_notes',
  'my_gifts',
  'my_challenges',
  'my_song_fixes',
  'fellowship',
  'my_records',
  'my_messages',
] as const;
/**
 * Player tables left out of the file, and why. supabase/tests/isolation.test.ts checks that every
 * player table is in MY_TABLES or here.
 */
export const NOT_INCLUDED: Record<string, string> = {
  saved_sessions: 'in the file as my_records',
  speech_checks: 'a daily counter',
  song_checks: 'a daily counter',
  speech_asks: 'when you asked for a speech check, cleared at the first ask after a day: a counter',
  partner_replies: 'a daily counter',
  chat_lines: 'a daily counter; whole chats aren’t saved',
  voice_lines: 'a daily counter; the voices aren’t stored',
  content_licensees: 'the licence switch',
  fellowship_limits: 'a daily counter',
  fellowship_feed: 'your own lines are in the file as my_records; friends’ lines are theirs',
  round_scores: 'in the file as my_records',
  challenges: 'in the file as my_challenges',
  fellowship_quest_rewards: 'in the file as my_records',
  league_rewards: 'in the file as my_records',
  gifts: 'in the file as my_gifts',
  song_fixes: 'in the file as my_song_fixes',
  home_notes: 'in the file as my_notes',
  friendships: 'in the file as fellowship',
  song_claims: 'a daily counter',
  song_pastes: 'a counter: no one can read it',
  player_messages: 'in the file as my_messages',
  error_log: 'our own crash log: players can’t read it, the keeper can; it holds nothing you typed',
};
const PAGE = 1000;

/** The player's own rows, by table (and the lists friends wrote to them). Throws if any read fails. */
export async function readMyData(client: Db): Promise<Record<string, unknown>> {
  const data: Record<string, unknown> = {};
  for (const [table, ...order] of MY_TABLES) {
    const rows: unknown[] = [];
    for (let from = 0; ; from += PAGE) {
      let query = client.from(table).select('*');
      for (const column of order) query = query.order(column);
      const { data: page, error } = await query.range(from, from + PAGE - 1);
      if (error) throw error;
      rows.push(...page);
      if (page.length < PAGE) break;
    }
    data[table] = rows;
  }
  for (const call of MY_CALLS) {
    const { data: rows, error } = await client.rpc(call);
    if (error) throw error;
    data[call] = rows ?? [];
  }
  return data;
}

/** Saves `data` as one JSON file through the browser's own download. */
export function saveJson(name: string, data: unknown) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
  );
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  link.click();
  // Not at once: some browsers start the download after the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** What the player must type to confirm the deletion. */
export const DELETE_WORD = 'DELETE';
/** Whether the typed word counts: exactly DELETE, in capitals (spaces around it are forgiven). */
export const deleteWordOk = (typed: string) => typed.trim() === DELETE_WORD;

/**
 * Deletes the signed-in account after asking for the password again; null when it's gone, else
 * what to tell the player. Nothing is deleted unless the password was right. There is no undo.
 */
export async function deleteAccount(client: Db, password: string): Promise<string | null> {
  try {
    // Null on a page another account has taken over: no password goes out for that one (#1146).
    const user = (await ownSession(client))?.user;
    const email = user?.email;
    if (!user || !email) return 'Sign in again first, then try once more.';
    // Answered after a Sign out or a Switch, it rejects: nothing is signed back in or deleted.
    const again = await asOwner(() => client.auth.signInWithPassword({ email, password }));
    if (again.error)
      return again.error.code === 'invalid_credentials' || again.error.status === 400
        ? 'That password isn’t right.'
        : signInRefused(again.error);
    passwordSet(user.id); // it was typed, so there is nothing to ask for
    const { error } = await client.rpc('delete_my_account');
    if (error) return 'Couldn’t delete your account. Nothing was removed. Try again.';
    // The account is gone: whatever fails now must not say otherwise.
    try {
      // Read by the page that follows, which says goodbye. With site data blocked it throws, and
      // signing out must still follow (#1210).
      try {
        globalThis.sessionStorage?.setItem(GOODBYE_KEY, '1');
      } catch (e) {
        console.error('Waymark: keeping the goodbye note failed', e);
      }
      forgetPasswordSet(user.id); // nothing of a deleted account stays behind
      await signOutHere(client, user.id);
    } catch {
      // The login is already deleted; the next page load finds no session.
    }
    return null;
  } catch {
    return 'Couldn’t reach Waymark just now. Nothing was removed. Try again.';
  }
}

/** What Settings' last rows call, bound to the signed-in client. */
export const supabaseAccount = (client: Db) => ({
  download: () =>
    readMyData(client).then(
      (data) => {
        saveJson(`waymark-my-data-${new Date().toISOString().slice(0, 10)}.json`, data);
        return true;
      },
      () => false,
    ),
  remove: (password: string) => deleteAccount(client, password),
});
