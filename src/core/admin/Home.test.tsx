import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { HomeView, type Overview } from './Home.tsx';
import { change, needs } from './home-needs.ts';
import type { ErrorGroup } from './Errors.tsx';
import type { Usage } from './usage-rows.ts';

const NOW = Date.parse('2027-03-20T12:00:00Z');
const group = (n: number, last_seen: string): ErrorGroup => ({
  message: 'x',
  version: '1',
  n,
  players: 1,
  last_seen,
  route: '/',
  example_id: n,
});
const calm: Usage = {
  songs_spent_micro: 0,
  groq_used: 0,
  groq_cap: 1500,
  speech_at_cap: 0,
  speech_cap: 100,
  song_at_cap: 0,
  song_cap: 30,
  testing_requests: 0,
  testing_cap: 50,
  db_bytes: 0,
  db_cap_bytes: 500 * 1024 * 1024,
};

describe('needs', () => {
  it('is empty when nothing waits', () => {
    expect(needs(0, [], calm, NOW)).toEqual([]);
    expect(needs(0, null, null, NOW)).toEqual([]);
  });
  it('lists requests, errors and a cap over 80%, each linking to its tab', () => {
    const list = needs(
      2,
      [group(2, '2027-03-20T11:20:00Z'), group(1, '2027-03-20T08:00:00Z')],
      { ...calm, groq_used: 1300 },
      NOW,
    );
    expect(list.map((x) => [x.n, x.tab])).toEqual([
      ['2', 'People'],
      ['3', 'Health'],
      ['87%', 'Health'],
    ]);
    expect(list[1]?.sub).toBe('2 kinds · newest 40 minutes ago');
  });
  it('rounds before comparing, so 80.4% is not near a limit', () => {
    expect(needs(0, [], { ...calm, groq_used: 1206 }, NOW)).toEqual([]);
    expect(needs(0, [], { ...calm, groq_used: 1215 }, NOW)).toHaveLength(1);
  });
  it('leaves a cap at exactly 80% out, and one request reads singular', () => {
    expect(needs(0, [], { ...calm, groq_used: 1200 }, NOW)).toEqual([]);
    expect(needs(1, [], calm, NOW)[0]?.title).toBe('Request waiting');
  });
});

describe('change', () => {
  it('says up, down or the same, and nothing without a week before', () => {
    expect(change(48, 43)).toBe('▲ Up 5 (12%)');
    expect(change(5, 8)).toBe('▼ Down 3 (38%)');
    expect(change(5, 5)).toBe('Same as last week');
    expect(change(5, 0)).toBe('▲ Up 5');
    expect(change(5, null)).toBeNull();
  });
});

describe('HomeView', () => {
  const days = (f: (i: number) => Partial<Overview['days'][number]>) =>
    Array.from({ length: 30 }, (_, i) => ({
      day: `2027-03-${String(i + 1).padStart(2, '0')}`,
      active: 0,
      minutes: 0,
      joined: 0,
      errors: 0,
      ...f(i),
    }));
  const data = (d: Overview['days']): Overview => ({
    players: 48,
    joined_7d: 5,
    active_today: 2,
    active_7d: 21,
    active_30d: 30,
    minutes_7d: d.slice(-7).reduce((t, x) => t + x.minutes, 0),
    days: d,
  });
  // 2027-03-30 is the slot after today, as admin_overview's last day is.
  const TODAY = Date.parse('2027-03-29T12:00:00Z');
  const show = (o: Overview, extra = {}) =>
    renderToStaticMarkup(
      <HomeView
        data={o}
        waiting={0}
        messages={0}
        errors={[]}
        usage={calm}
        go={() => {}}
        now={TODAY}
        {...extra}
      />,
    );

  it('shows the empty strip and the four graphs with their own series', () => {
    const html = show(data(days((i) => ({ active: i, minutes: 2 * i, joined: 3, errors: 1 }))));
    expect(html).toContain('Nothing needs you right now.');
    for (const t of [
      'Active players a day',
      'Minutes played a day',
      'New players a day',
      'Errors a day',
    ])
      expect(html).toContain(t);
    expect(html).toContain('most 29 players'); // active
    expect(html).toContain('most 58 minutes'); // minutes
    expect(html).toContain('most 3 players'); // joined
    expect(html).toContain('most 1 error');
  });
  it('fills the strip', () => {
    const html = show(data(days(() => ({}))), {
      waiting: 2,
      errors: [group(3, '2027-03-20T11:20:00Z')],
    });
    expect(html).toContain('Requests waiting');
    expect(html).toContain('Errors in the last day');
    expect(html).not.toContain('Nothing needs you');
  });
  it('counts messages apart from requests, and says when they couldn’t be checked', () => {
    const o = data(days(() => ({})));
    const one = show(o, { waiting: 2, messages: 1 });
    expect(one).toContain('Requests waiting');
    expect(one).toContain('Message waiting');
    expect(show(o, { messages: 2 })).toContain('Messages waiting');
    expect(show(o, { messages: 'error' })).toContain('Couldn’t check messages.');
    expect(show(o, { messages: null })).toContain('Checking…');
    expect(needs(2, [], calm, TODAY, 2).map((x) => [x.key, x.n, x.tab, x.tone])).toEqual([
      ['requests', '2', 'People', 'gold'],
      ['messages', '2', 'People', 'gold'],
    ]);
  });
  const tile = (html: string, name: string) =>
    html.match(new RegExp(`<dt>${name}</dt><dd>(.*?)</dd>`))?.[1] ?? '';
  it('shows a tile change up, down and none against the 7 days before', () => {
    const up = show(data(days((i) => ({ minutes: i >= 23 ? 10 : 5, joined: i >= 23 ? 2 : 0 }))));
    expect(tile(up, 'Minutes this week')).toContain('▲ Up 35 (100%)'); // 70 vs 35
    expect(tile(up, 'New this week')).toContain('▲ Up 14'); // 14 vs 0
    expect(tile(up, 'New this week')).toMatch(/^14/);
    expect(tile(up, 'Players')).toContain('▲ Up 14 (41%)'); // 48 now, 34 before
    const down = show(data(days((i) => ({ minutes: i >= 23 ? 1 : 5 }))));
    expect(tile(down, 'Minutes this week')).toContain('▼ Down 28 (80%)');
    const none = show(data(days(() => ({ minutes: 4 }))));
    expect(tile(none, 'Minutes this week')).toContain('Same as last week');
  });
  it('leaves an empty slot after today off, so this week has 7 real days', () => {
    const o = data(days((i) => ({ minutes: i < 29 ? 10 : 0 })));
    const html = show(o);
    expect(tile(html, 'Minutes this week')).toMatch(/^70.*Same as last week/);
    // a player ahead of UTC is already on the last slot: it stays
    const busy = show(data(days((i) => ({ minutes: i < 29 ? 10 : 4 }))));
    expect(tile(busy, 'Minutes this week')).toMatch(/^64.*Down 6/);
  });
  it('shows no change with fewer than 14 days, and the loading and error states', () => {
    expect(show(data(days(() => ({})).slice(0, 10)))).not.toContain('last week');
    const bare = { waiting: 0, messages: 0, errors: [], usage: calm, go: () => {} };
    expect(renderToStaticMarkup(<HomeView data={null} {...bare} now={NOW} />)).toContain(
      'Counting',
    );
    expect(renderToStaticMarkup(<HomeView data="error" {...bare} now={NOW} />)).toContain(
      'role="alert"',
    );
  });
  it('says Checking while a source loads, and names what failed, never "Nothing needs you"', () => {
    const d = data(days(() => ({})));
    for (const extra of [{ waiting: null }, { errors: null }, { usage: null }]) {
      const html = show(d, extra);
      expect(html).toContain('Checking…');
      expect(html).not.toContain('Nothing needs you');
    }
    const failed = show(d, { waiting: 'error', errors: 'error', usage: 'error' });
    expect(failed).toContain('Couldn’t check requests.');
    expect(failed).toContain('Couldn’t check errors.');
    expect(failed).toContain('Couldn’t check limits.');
    expect(failed).not.toContain('Nothing needs you');
    expect(failed).not.toContain('Checking');
  });
});
