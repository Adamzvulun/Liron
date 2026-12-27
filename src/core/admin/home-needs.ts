import type { ErrorGroup } from './Errors.tsx';
import type { Overview } from './Home.tsx';
import type { TABS } from './gate.ts';
import { rows, type Usage } from './usage-rows.ts';

type Tab = (typeof TABS)[number];

/** "Up 5 (12%)", "Down 3 (10%)" or "Same as last week"; null when there is no week before. */
export function change(now: number, before: number | null): string | null {
  if (before === null) return null;
  const by = now - before;
  if (by === 0) return 'Same as last week';
  const pct = before > 0 ? ` (${Math.round((Math.abs(by) / before) * 100)}%)` : '';
  return `${by > 0 ? '▲ Up' : '▼ Down'} ${Math.abs(by).toLocaleString('en-US')}${pct}`;
}

const ago = (iso: string, now: number) => {
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} ${m === 1 ? 'minute' : 'minutes'} ago`;
  const h = Math.round(m / 60);
  return `${h} ${h === 1 ? 'hour' : 'hours'} ago`;
};

export type Need = {
  key: string;
  n: string;
  title: string;
  sub: string;
  tab: Tab;
  tone: 'gold' | 'ember';
  /** Which limit, so Health can bring it into sight. */
  limit?: string;
};

/** What waits for the keeper: requests, open messages, errors in the last day, and any limit past 80%. */
export function needs(
  waiting: number,
  errors: ErrorGroup[] | null,
  usage: Usage | null,
  now = Date.now(),
  messages = 0,
): Need[] {
  const out: Need[] = [];
  if (waiting > 0)
    out.push({
      key: 'requests',
      n: String(waiting),
      title: waiting === 1 ? 'Request waiting' : 'Requests waiting',
      sub: waiting === 1 ? 'Someone wants to join' : 'People want to join',
      tab: 'People',
      tone: 'gold',
    });
  if (messages > 0)
    out.push({
      key: 'messages',
      n: String(messages),
      title: messages === 1 ? 'Message waiting' : 'Messages waiting',
      sub: messages === 1 ? 'A player wrote to you' : 'Players wrote to you',
      tab: 'People',
      tone: 'gold',
    });
  const total = (errors ?? []).reduce((t, g) => t + g.n, 0);
  if (errors && total > 0) {
    const newest = errors.reduce((a, g) => (g.last_seen > a ? g.last_seen : a), '');
    out.push({
      key: 'errors',
      n: String(total),
      title: total === 1 ? 'Error in the last day' : 'Errors in the last day',
      sub: `${errors.length} ${errors.length === 1 ? 'kind' : 'kinds'} · newest ${ago(newest, now)}`,
      tab: 'Health',
      tone: 'ember',
    });
  }
  for (const r of usage ? rows(usage) : [])
    if (r.cap > 0 && Math.round((r.value / r.cap) * 100) > 80)
      out.push({
        key: r.label,
        n: `${Math.round((r.value / r.cap) * 100)}%`,
        title: 'Near a limit',
        sub: r.label,
        limit: r.label,
        tab: 'Health',
        tone: 'ember',
      });
  return out;
}

/** The last 7 real days and the 7 before them; null with fewer than 14 days. admin_overview ends at
 *  tomorrow's UTC date (a player ahead of UTC may already be on it), so an empty slot after today is left off. */
export function weeks(days: Overview['days'], now: number) {
  const last = days.at(-1);
  const empty =
    last &&
    last.day > new Date(now).toISOString().slice(0, 10) &&
    !last.active &&
    !last.minutes &&
    !last.joined;
  const real = empty ? days.slice(0, -1) : days;
  return real.length < 14 ? null : { now: real.slice(-7), before: real.slice(-14, -7) };
}
