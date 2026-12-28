import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PlayerList, PlayerPage } from './Players.tsx';
import { dayText, initials, type Player } from './players.ts';

const P: Player = {
  id: '1',
  name: 'Dana',
  email: 'dana@x.com',
  created_at: '2027-03-01T10:00:00Z',
  last_day: '2027-03-04',
  level: 4,
  gold: 7,
  gems: 2,
  banned: false,
};
const list = (state: Parameters<typeof PlayerList>[0]['state'], query = '') =>
  renderToStaticMarkup(
    <PlayerList state={state} query={query} onQuery={() => {}} onOpen={() => {}} />,
  );

describe('the players list', () => {
  it('shows loading, error, empty and no-match states', () => {
    expect(list(null)).toContain('Loading players');
    expect(list('error')).toContain('role="alert"');
    expect(list([])).toContain('No players yet.');
    expect(list([P], 'zzz')).toContain('No player matches that.');
  });
  it('filters by the query and shows level and last day', () => {
    const html = list(
      [P, { ...P, id: '2', name: 'Noa', email: 'noa@x.com', last_day: null }],
      'noa',
    );
    expect(html).not.toContain('Dana');
    expect(html).toContain('never');
    expect(list([{ ...P, banned: true }])).toContain('Access off');
    expect(html).toContain('1 player<');
  });
});

describe('the players’ cards', () => {
  it('open a player, with a labeled search, badge and facts', () => {
    const html = list([P]);
    expect(html).toContain('admin-players__cards');
    expect(html).toContain('Level 4 · Access on · Mar 4, 2027');
    expect(html).toContain('>DA<');
    expect(html).toContain('Search by name or email</span>');
  });
  it('initials: two words, one word, none', () => {
    expect(initials('dana lee ben')).toBe('DB');
    expect(initials('Dana')).toBe('DA');
    expect(initials('  ')).toBe('?');
  });
});

describe('dayText', () => {
  it('reads a day or a timestamp in UTC, and a late-evening UTC stamp stays on its day', () => {
    expect(dayText('2027-03-01')).toBe('Mar 1, 2027');
    expect(dayText('2027-03-01T23:59:59Z')).toBe('Mar 1, 2027');
  });
});

describe('a player’s page', () => {
  const page = (roads: Parameters<typeof PlayerPage>[0]['roads']) =>
    renderToStaticMarkup(<PlayerPage player={P} roads={roads} onBack={() => {}} />);
  it('shows the facts and each road, loading and error included', () => {
    const html = page([{ subject: 'morse', step: null, done: 0, total: 0 }]);
    expect(
      renderToStaticMarkup(
        <PlayerPage player={{ ...P, gold: 1240 }} roads={[]} onBack={() => {}} />,
      ),
    ).toContain('1,240 gold');
    expect(html).toContain('Level 4 · 7 gold · Gems: 2');
    expect(html).toContain('joined Mar 1, 2027');
    expect(html).toContain('last active Mar 4, 2027');
    expect(html).toContain('Not started');
    expect(html).not.toContain('Access off');
    expect(
      renderToStaticMarkup(
        <PlayerPage player={{ ...P, banned: true }} roads={[]} onBack={() => {}} />,
      ),
    ).toContain('Access off');
    expect(page('loading')).toContain('Loading the roads');
    expect(page('error')).toContain('role="alert"');
  });
});

it('says on the row what a call with no answer left unknown (#1415)', () => {
  for (const [what, words] of [
    ['access', 'Access unknown'],
    ['delete', 'May be deleted'],
  ] as const) {
    const html = renderToStaticMarkup(
      <PlayerList
        state={[P]}
        unknown={{ [P.id]: what }}
        query=""
        onQuery={() => {}}
        onOpen={() => {}}
      />,
    );
    // The card and the table row.
    expect(html.split(words)).toHaveLength(3);
    expect(html).not.toContain('Access on');
  }
});
