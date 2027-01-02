import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { LogList, type LogEntry } from './Log.tsx';
import { groupByDay } from './logDays.ts';

const e = (over: Partial<LogEntry>): LogEntry => ({
  at: '2027-03-05T10:00:00Z',
  action: 'decline_request',
  note: 'domain example.com',
  target_name: 'Dana',
  ...over,
});
const draw = (state: Parameters<typeof LogList>[0]['state']) =>
  renderToStaticMarkup(<LogList state={state} />);

describe('the log list', () => {
  it('shows each entry in the order given, with time, action, name and note', () => {
    const html = draw([e({}), e({ action: 'second', target_name: null, note: null })]);
    expect(html.indexOf('decline_request')).toBeLessThan(html.indexOf('second'));
    expect(html).toContain('<time dateTime="2027-03-05T10:00:00Z"');
    expect(html).not.toContain('2027-03-05T10:00:00Z</time>');
    expect(html).toContain('Player: Dana');
    expect(html).toContain('domain example.com');
    expect(html.match(/Player:/g)).toHaveLength(1);
  });
  it('says a switch’s flip in plain words', () => {
    const html = draw([
      e({ action: 'service_rest', note: 'Say it', target_name: null }),
      e({ action: 'service_wake', note: 'Songs', target_name: null }),
    ]);
    expect(html).toContain('Switched off');
    expect(html).toContain('Switched on');
    expect(html).not.toContain('service_');
  });
  it('says in plain words what was done to a message', () => {
    const html = draw([e({ action: 'close_message' }), e({ action: 'delete_message' })]);
    expect(html).toContain('Closed a message');
    expect(html).toContain('Deleted a message');
    expect(html).not.toContain('_message');
  });
  it('says so when loading, empty or failed', () => {
    expect(draw('loading')).toContain('Loading the log');
    expect(draw([])).toContain('Nothing has been logged');
    expect(draw('error')).toContain('Couldn’t load the log');
  });
  it('puts a heading over each day and the entries of that day under it, in order', () => {
    const html = draw([
      e({ at: '2027-03-06T12:30:00Z', action: 'late' }),
      e({ at: '2027-03-06T12:00:00Z', action: 'noon' }),
      e({ at: '2027-03-05T12:00:00Z', action: 'before' }),
    ]);
    expect(html.match(/<h3/g)).toHaveLength(2);
    expect(html.match(/<section/g)).toHaveLength(2);
    expect(html.indexOf('late')).toBeLessThan(html.indexOf('noon'));
    expect(html.indexOf('noon')).toBeLessThan(html.indexOf('<h3', html.indexOf('noon')));
  });
  it('groups only neighbors of one day, and keeps a single entry whole', () => {
    expect(groupByDay([])).toEqual([]);
    const a = e({ at: '2027-03-05T12:00:00Z' });
    const b = e({ at: '2027-03-06T12:00:00Z' });
    expect(groupByDay([a, b, a]).map((g) => g.entries.length)).toEqual([1, 1, 1]);
    expect(groupByDay([a, a]).map((g) => g.entries.length)).toEqual([2]);
  });
});

describe('the log’s words (#1415)', () => {
  it('says every action the room logs in plain words, the road by its name', () => {
    const actions = [
      'accept',
      'decline',
      'ban',
      'unban',
      'delete',
      'gift',
      'error_fixed',
      'error_unfixed',
      'announcement_post',
      'announcement_clear',
    ];
    const html = draw(actions.map((action) => e({ action, note: null })));
    for (const action of actions) expect(html).not.toContain(`>${action}<`);
    expect(html).toContain('Declined a request');
    const reset = draw([e({ action: 'reset_progress', note: 'morse' })]);
    expect(reset).toContain('Reset a road');
    expect(reset).toContain('Morse road');
  });
  it('never shows an action’s own name alone: “Something else”, the name beside it', () => {
    const text = draw([e({ action: 'brand_new_thing', note: null })]).replace(/<[^>]*>/g, ' ');
    expect(text).toMatch(/Something else\W+brand_new_thing/);
    expect(draw([e({ action: 'accept' })])).not.toContain('Something else');
  });
  it('writes the day the American way', () => {
    const day = vi.spyOn(Date.prototype, 'toLocaleDateString');
    // No Z: noon where the reader is, so it is March 5 in every time zone.
    expect(draw([e({ at: '2027-03-05T12:00:00' })])).toContain('Mar 5, 2027');
    expect(day).toHaveBeenCalledWith('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    day.mockRestore();
  });
});

describe('the log’s times', () => {
  it('are in the room’s one style, whatever the browser’s language is (#1415)', () => {
    const time = vi.spyOn(Date.prototype, 'toLocaleTimeString');
    draw([e({})]);
    expect(time).toHaveBeenCalledWith('en-US', { hour: 'numeric', minute: '2-digit' });
    time.mockRestore();
  });
});
