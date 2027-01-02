import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { byDay, eventText, giftAmounts, type HistoryEvent, type PlayerHistory } from './history.ts';
import { HistoryView, Where } from './PlayerHistory.tsx';

const ev = (kind: HistoryEvent['kind'], what: string, key: string | null = null, day = 'd') => ({
  day,
  kind,
  what,
  key,
});

describe('eventText', () => {
  it('says each thing in plain words, and names what it doesn’t know', () => {
    const said = [
      ev('chest', 'trial', 'arabic:3'),
      ev('chest', 'contracts', '2027-03-04'),
      ev('chest', 'streak', '2027-03-04:7'),
      ev('chest', 'milestone', 'first'),
      ev('chest', 'market', 'a-key'),
      ev('pairs', 'pairs'),
      ev('bet', 'placed', '50'),
      ev('bet', 'paid', '75'),
      ev('achievement', 'first-light'),
      ev('achievement', 'gone'),
      ev('keeper', 'gift', '50 gold, 1 gems: Well done'),
      ev('keeper', 'gift', '0 gold, 11 gems: x'),
      ev('keeper', 'gift', '1000 gold, 0 gems: for 1 gems: 0 gold, lost'),
      ev('keeper', 'accept'),
      ev('keeper', 'delete_message'),
      ev('keeper', 'reset_progress', 'arabic'),
      ev('keeper', 'ban'),
      ev('keeper', 'unban'),
      ev('keeper', 'close_message'),
      ev('keeper', 'something_new'),
    ].map(eventText);
    expect(said).toEqual([
      'Arabic road: chapter 3 trial passed',
      'Finished a day’s three contracts',
      'Reached a 7-day streak',
      'First milestone check',
      'Bought a chest at the Market',
      'Finished Pairs, +10 gold',
      'Bet 50 gold on their daily goal, seven days running',
      'Won their bet: 75 gold back',
      'Earned the achievement “First Light”',
      'Earned the achievement “gone”',
      'You gave 50 gold, 1 gem: Well done',
      'You gave 11 gems: x',
      'You gave 1,000 gold: for 1 gems: 0 gold, lost',
      'You accepted their sign-up',
      'You deleted a message from them',
      'You reset their Arabic progress',
      'You switched their access off',
      'You switched their access on',
      'You closed a message from them',
      'something_new',
    ]);
  });
});

describe('giftAmounts', () => {
  it('counts one gem, leaves out nothing given, and puts commas in', () => {
    expect(giftAmounts(0, 1)).toEqual(['1 gem']);
    expect(giftAmounts(50, 2)).toEqual(['50 gold', '2 gems']);
    expect(giftAmounts(1000, 0)).toEqual(['1,000 gold']);
  });
});

describe('byDay', () => {
  it('cuts at each change of day, and a row keeps its key when newer or older ones join', () => {
    const a = ev('keeper', 'ban', null, '2027-03-02');
    const old = ev('keeper', 'unban', null, '2027-03-01');
    const ids = (list: HistoryEvent[]) => byDay(list).flatMap((g) => g.rows.map((r) => r.id));
    expect(byDay([a, a, old]).map((g) => [g.day, g.rows.length])).toEqual([
      ['2027-03-02', 2],
      ['2027-03-01', 1],
    ]);
    const before = ids([a]);
    const after = ids([a, a, old]);
    expect(new Set(after).size).toBe(3);
    expect(after).toContain(before[0]);
  });
});

const days = Array.from({ length: 30 }, (_, i) => ({
  day: `2027-03-${String(i + 1).padStart(2, '0')}`,
  minutes: 0,
  xp: 0,
}));
const none: PlayerHistory = {
  days,
  streak: 0,
  days_played: 0,
  minutes: 0,
  achievements: 0,
  goal_days: 0,
  played: {},
  events: [],
  more: false,
};
const view = (history: PlayerHistory | null, failed = false) =>
  renderToStaticMarkup(
    <HistoryView history={history} failed={failed} busy={false} onMore={() => {}} />,
  );

describe('the history on a player’s page', () => {
  it('says loading, or failed, and never both', () => {
    expect(view(null)).toContain('Loading their history…');
    const failed = view(null, true);
    expect(failed).toContain('role="alert"');
    expect(failed).not.toContain('Loading');
  });
  it('shows plain words, not an empty chart, for one who never played or is away', () => {
    const never = view(none);
    expect(never).toContain('Hasn’t played yet.');
    expect(never).toContain('Nothing reached yet.');
    expect(never).not.toContain('<svg');
    expect(never).not.toContain('Show more');
    const away = view({ ...none, days_played: 4 });
    expect(away).toContain('Nothing in the last 30 days.');
    expect(away).not.toContain('<svg');
  });
  it('draws the player’s own days, the numbers and the list, and keeps them after a failure', () => {
    const full: PlayerHistory = {
      ...none,
      days: days.map((d, i) => (i === 29 ? { ...d, minutes: 1, xp: 90 } : d)),
      streak: 1,
      days_played: 41,
      minutes: 1612,
      achievements: 5,
      goal_days: 9,
      events: [ev('keeper', 'ban', null, '2027-03-04')],
      more: true,
    };
    const html = view(full, true);
    expect(html).toContain('Minutes, last 30 days: most 1 minute, latest 1 minute.');
    expect(html).toContain('XP, last 30 days: most 90 XP');
    expect(html).not.toContain('UTC');
    for (const said of [
      '>1 day<',
      '>41<',
      '>1,612<',
      '5 of ',
      '9 of the last 30 days',
      'Mar 4, 2027',
      'You switched their access off',
      'Show more',
      'role="alert"',
    ])
      expect(html).toContain(said);
  });
});

describe('where they are', () => {
  const roads = [
    { subject: 'morse', step: 'Letters', done: 1, total: 9 },
    { subject: 'arabic', step: null, done: 0, total: 0 },
  ];
  const where = (r: Parameters<typeof Where>[0]['roads'], played?: PlayerHistory['played']) =>
    renderToStaticMarkup(<Where roads={r} played={played} />);
  it('names each story’s step and the player’s own last day, or not started', () => {
    const html = where(roads, { morse: '2027-03-04', arabic: '2027-03-05' });
    expect(html).toContain('Letters · last played Mar 4, 2027');
    expect(html).toContain('Not started</p>');
    expect(html).not.toContain('Mar 5');
  });
  it('shows the step with no day until the history is in', () => {
    expect(where(roads)).toContain('Letters</p>');
  });
  it('says loading or failed, never not started, and raises no second alert', () => {
    expect(where('loading')).toContain('Finding where they are…');
    expect(where('error')).toContain('Couldn’t load where they are.');
    for (const html of [where('loading'), where('error')]) {
      expect(html).not.toContain('Not started');
      expect(html).not.toContain('role=');
    }
  });
});
