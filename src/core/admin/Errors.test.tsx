import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DoneNote, ErrorList, type ErrorGroup } from './Errors.tsx';
import { isHappening, markFixed } from './errorFixed.ts';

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
const NOW = Date.parse('2027-03-05T12:00:00Z'); // two hours after g()'s last_seen
const draw = (state: Parameters<typeof ErrorList>[0]['state'], more = {}) =>
  renderToStaticMarkup(<ErrorList state={state} client={client} now={NOW} {...more} />);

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
  it('shows today, the 14-day total and a line whose numbers are in its label', () => {
    const per = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 4, 2];
    const html = draw([g({ per_day: per })]);
    expect(html).toContain('<strong>2</strong> today');
    expect(html).toContain('<strong>9</strong> in 14 days');
    expect(html).toContain('Last 14 days, oldest first: 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 4, 2.');
    expect(draw([g({})])).not.toContain('in 14 days'); // an older reply without the field
  });
  it('names who met each one, and says how many more there are (#1415)', () => {
    expect(draw([g({ names: ['Noa', 'Dana'] })])).toContain(
      '<p>Who: <bdi>Noa</bdi>, <bdi>Dana</bdi></p>',
    );
    expect(draw([g({ players: 14, names: ['Noa', 'Dana'] })])).toContain(
      '<bdi>Dana</bdi> and 12 more</p>',
    );
    expect(draw([g({ players: 1, names: [] })])).toContain('<p>Who: a player with no name</p>');
    expect(draw([g({ names: [] })])).toContain('<p>Who: players with no name</p>');
    expect(draw([g({})])).not.toContain('Who:'); // an older database
  });
  it('says so when loading, empty or failed', () => {
    expect(draw('loading')).toContain('Loading errors');
    expect(draw([])).toContain('No errors');
    expect(draw('error')).toContain('Couldn’t load the errors');
  });
  it('badges a group Happening within 24 hours and Quiet after, and offers Mark as fixed', () => {
    const quiet = g({ message: 'old', last_seen: '2027-03-03T10:00:00Z', example_id: 8 });
    const html = draw([g({}), quiet]);
    expect(html).toMatch(/boom<\/strong> <span class="admin__tag">Happening</);
    expect(html).toMatch(/old<\/strong> <span class="admin__tag">Quiet</);
    expect(html.match(/Mark as fixed/g)).toHaveLength(2);
    expect(isHappening(g({ last_seen: '2027-03-04T12:00:01Z' }), NOW)).toBe(true);
    expect(isHappening(g({ last_seen: '2027-03-04T12:00:00Z' }), NOW)).toBe(false);
  });
  it('disables the button while marking and says so when a mark failed', () => {
    const key = 'boom\n1.2';
    expect(draw([g({})], { fixing: key })).toMatch(/aria-disabled="true"[^>]*>Marking…/);
    expect(draw([g({})])).not.toMatch(/disabled[^>]*>Mark as fixed/);
    expect(draw([g({})], { failed: key })).toContain('Couldn’t mark it fixed');
    expect(draw([g({})])).not.toContain('Couldn’t mark it fixed');
  });
});

describe('the done note', () => {
  it('names the fixed group in a focusable status line, and is empty before', () => {
    expect(renderToStaticMarkup(<DoneNote message="boom" />)).toBe(
      '<p role="status" tabindex="-1">Marked “boom” as fixed.</p>',
    );
    expect(renderToStaticMarkup(<DoneNote message={null} />)).toBe(
      '<p role="status" tabindex="-1"></p>',
    );
  });
});

describe('markFixed', () => {
  it('sends the group’s message and version and reports whether it took', async () => {
    const rpc = vi.fn(async () => ({ data: null, error: null }));
    expect(await markFixed({ rpc } as never, g({}))).toBe(true);
    expect(rpc).toHaveBeenCalledWith('admin_mark_error_fixed', {
      p_message: 'boom',
      p_version: '1.2',
    });
    expect(
      await markFixed({ rpc: async () => ({ error: { message: 'x' } }) } as never, g({})),
    ).toBe(false);
    expect(
      await markFixed(
        {
          rpc: async () => {
            throw new Error('net');
          },
        } as never,
        g({}),
      ),
    ).toBe(false);
  });
});
