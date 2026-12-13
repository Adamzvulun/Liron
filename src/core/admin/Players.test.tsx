import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PlayerList, PlayerPage } from './Players.tsx';
import type { Player } from './players.ts';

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

describe('a player’s page', () => {
  const page = (roads: Parameters<typeof PlayerPage>[0]['roads']) =>
    renderToStaticMarkup(<PlayerPage player={P} roads={roads} onBack={() => {}} />);
  it('shows the facts and each road, loading and error included', () => {
    const html = page([{ subject: 'morse', step: null }]);
    expect(html).toContain('Level 4 · 7 gold · Gems: 2');
    expect(html).toContain('joined 2027-03-01');
    expect(html).toContain('Morse road: not started');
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
