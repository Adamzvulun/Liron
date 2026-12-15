import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ErrorList, type ErrorGroup } from './Errors.tsx';

const client = { rpc: async () => ({ data: null, error: null }) } as never;
const g = (over: Partial<ErrorGroup>): ErrorGroup => ({
  message: 'boom',
  version: '1.2',
  n: 3,
  players: 2,
  last_seen: '2027-03-05T10:00:00Z',
  route: '/play',
  example_id: 9,
  ...over,
});
const draw = (state: Parameters<typeof ErrorList>[0]['state']) =>
  renderToStaticMarkup(<ErrorList state={state} client={client} />);

describe('the error list', () => {
  it('shows each group in the order given, with its counts, route and a closed stack button', () => {
    const html = draw([g({}), g({ message: 'second', n: 1, players: 1 })]);
    expect(html.indexOf('boom')).toBeLessThan(html.indexOf('second'));
    expect(html).toContain('3 times');
    expect(html).toContain('2 players');
    expect(html).toContain('1 time ·');
    expect(html).toContain('1 player<');
    expect(html).toContain('/play');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('<pre');
    expect(html).toContain('class="admin__errors" aria-label="Error groups"');
  });
  it('says so when loading, empty or failed', () => {
    expect(draw('loading')).toContain('Loading errors');
    expect(draw([])).toContain('No errors');
    expect(draw('error')).toContain('Couldn’t load the errors');
  });
});
