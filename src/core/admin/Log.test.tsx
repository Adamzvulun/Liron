import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LogList, type LogEntry } from './Log.tsx';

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
    expect(html).toContain('Player: Dana');
    expect(html).toContain('domain example.com');
    expect(html.match(/Player:/g)).toHaveLength(1);
  });
  it('says so when loading, empty or failed', () => {
    expect(draw('loading')).toContain('Loading the log');
    expect(draw([])).toContain('Nothing has been logged');
    expect(draw('error')).toContain('Couldn’t load the log');
  });
});
