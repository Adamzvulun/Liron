import { ACHIEVEMENTS } from '../achievements/achievements.ts';
import { NAMES } from './players.ts';

/** admin_player_history(). */
export type PlayerHistory = {
  days: { day: string; minutes: number; xp: number }[];
  streak: number;
  days_played: number;
  minutes: number;
  achievements: number;
  goal_days: number;
  events: HistoryEvent[];
  more: boolean;
};
export type HistoryEvent = {
  day: string;
  kind: 'chest' | 'achievement' | 'keeper';
  what: string;
  key: string | null;
};

/** What the keeper did; an action not listed shows its own name. */
const DID: Partial<Record<string, string>> = {
  ban: 'You switched their access off',
  unban: 'You switched their access on',
  accept: 'You accepted their request',
  close_message: 'You closed a message from them',
  delete_message: 'You deleted a message from them',
};

function chestText(source: string, key: string): string {
  if (source === 'trial') {
    const [story = '', chapter = ''] = key.split(':');
    return `${NAMES[story] ?? story}: chapter ${chapter} trial passed`;
  }
  if (source === 'contracts') return 'Finished a day’s three contracts';
  // The key is the day it was reached, then the days.
  if (source === 'streak') return `Reached a ${key.split(':')[1] ?? ''}-day streak`;
  if (source === 'milestone') return 'First milestone check';
  return source;
}

export function eventText({ kind, what, key }: HistoryEvent): string {
  if (kind === 'chest') return chestText(what, key ?? '');
  if (kind === 'achievement') return ACHIEVEMENTS.find((a) => a.id === what)?.name ?? what;
  if (what === 'gift') return `You gave ${(key ?? 'a gift').replace(/\b1 gems\b/, '1 gem')}`;
  if (what === 'reset_progress') {
    const story = NAMES[key ?? '']?.replace(/ road$/, '') ?? key;
    return story ? `You reset their ${story} progress` : 'You reset their progress';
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
