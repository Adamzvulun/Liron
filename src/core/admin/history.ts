import { ACHIEVEMENTS } from '../achievements/achievements.ts';
import { PAIRS_GOLD } from '../progress/economy.ts';
import { NAMES } from './players.ts';

/** admin_player_history(). */
export type PlayerHistory = {
  days: { day: string; minutes: number; xp: number }[];
  streak: number;
  days_played: number;
  minutes: number;
  achievements: number;
  goal_days: number;
  /** The player's own day each road was last saved; none for one the keeper just reset. */
  played: Partial<Record<string, string>>;
  events: HistoryEvent[];
  more: boolean;
};
export type HistoryEvent = {
  day: string;
  kind: 'chest' | 'pairs' | 'achievement' | 'keeper' | 'bet';
  what: string;
  key: string | null;
};

/** What the keeper did; an action not listed shows its own name. */
const DID: Partial<Record<string, string>> = {
  ban: 'You switched their access off',
  unban: 'You switched their access on',
  accept: 'You accepted their sign-up',
  // Their page is gone with them; listed so everything logged against a player has words.
  delete: 'You deleted their account',
  close_message: 'You closed a message from them',
  delete_message: 'You deleted a message from them',
  set_name: 'You changed their name',
};

/** A story as the keeper reads it. */
export const STORIES: Partial<Record<string, string>> = { morse: 'Morse code', arabic: 'Arabic' };

function chestText(source: string, key: string): string {
  if (source === 'trial') {
    const [story = '', chapter = ''] = key.split(':');
    return `${NAMES[story] ?? story}: chapter ${chapter} trial passed`;
  }
  if (source === 'contracts') return 'Finished a day’s three contracts';
  // The key is the day it was reached, then the days.
  if (source === 'streak') return `Reached a ${key.split(':')[1] ?? ''}-day streak`;
  if (source === 'milestone') return 'First milestone check';
  if (source === 'market') return 'Bought a chest at the Market';
  return source;
}

/** “1,000 gold”, “1 gem”: what a gift held, with nothing said of what it didn't. */
export const giftAmounts = (gold: number, gems: number): string[] =>
  [
    gold && `${gold.toLocaleString('en-US')} gold`,
    gems && `${gems.toLocaleString('en-US')} ${gems === 1 ? 'gem' : 'gems'}`,
  ].filter((part) => !!part) as string[];

/** The log's “50 gold, 1 gems: reason”: only the amounts are reworded, never the keeper's reason. */
function giftText(note: string): string {
  const m = /^(\d+) gold, (\d+) gems: /.exec(note);
  if (!m) return note ? `You gave ${note}` : 'You gave a gift';
  const [all, gold, gems] = m;
  const amounts = giftAmounts(Number(gold), Number(gems));
  return `You gave ${amounts.join(', ')}: ${note.slice(all.length)}`;
}

export function eventText({ kind, what, key }: HistoryEvent): string {
  if (kind === 'chest') return chestText(what, key ?? '');
  if (kind === 'pairs') return `Finished Pairs, +${PAIRS_GOLD} gold`;
  if (kind === 'bet')
    return what === 'paid'
      ? `Won their bet: ${key ?? ''} gold back`
      : `Bet ${key ?? ''} gold on their daily goal, seven days running`;
  if (kind === 'achievement')
    return `Earned the achievement “${ACHIEVEMENTS.find((a) => a.id === what)?.name ?? what}”`;
  if (what === 'gift') return giftText(key ?? '');
  if (what === 'reset_progress') {
    const story = NAMES[key ?? '']?.replace(/ road$/, '') ?? key;
    return story ? `You reset their ${story} progress` : 'You reset their progress';
  }
  if (what === 'set_goal') {
    const [from, to] = (key ?? '').split(' → ');
    return to
      ? `You changed their daily goal from ${from} to ${to} minutes`
      : 'You changed their daily goal';
  }
  if (what === 'set_stories') {
    const [, id = '', to] = /^(\w+): \w+ → (on|off)$/.exec(key ?? '') ?? [];
    return to
      ? `You switched ${to} ${STORIES[id] ?? id} for them`
      : 'You changed the stories they follow';
  }
  return DID[what] ?? what;
}

/** The list cut at each change of day, each event with a key that stays when newer or older ones join. */
export function byDay(events: readonly HistoryEvent[]) {
  const days: { day: string; rows: { id: string; n: number; text: string }[] }[] = [];
  const seen = new Map<string, number>();
  // Counted from the oldest, so a new row on top takes the new number.
  const ids = [...events].reverse().map((e) => {
    const base = `${e.day}|${e.kind}|${e.what}|${e.key ?? ''}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return `${base}|${n}`;
  });
  ids.reverse();
  events.forEach((e, n) => {
    let group = days.at(-1);
    if (group?.day !== e.day) {
      group = { day: e.day, rows: [] };
      days.push(group);
    }
    group.rows.push({ id: ids[n] as string, n, text: eventText(e) });
  });
  return days;
}
