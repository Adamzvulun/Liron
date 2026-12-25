import { describe, expect, it } from 'vitest';
import { differs, isRead, judge, sentTwice, shape } from './judge.ts';

const press = { node: 'a', name: 'Next', what: 'BUTTON ', url: '/x' };

describe('the rough hands’ judge (#1449)', () => {
  it('lets a button pressed twice be, also when drawn again', () => {
    expect(judge(press, press)).toBe('same');
    expect(judge(press, { ...press, node: 'b' })).toBe('same');
  });
  it('alarms when the second press lands on another button', () => {
    expect(judge(press, { ...press, node: 'b', name: 'Answer' })).toBe('other');
    // A way back on one screen and on the one behind it: one name, two presses.
    expect(judge(press, { ...press, node: 'b', url: '/' })).toBe('other');
    // Or a button and the link that takes its place under the same words (#1429).
    expect(judge(press, { ...press, node: 'b', what: 'A /' })).toBe('other');
    expect(judge(press, { ...press, name: 'Send', url: '/' })).toBe('other');
  });
  it('does not judge a button that only changed its name', () => {
    expect(judge(press, { ...press, name: 'Resume' })).toBe('unsure');
  });
  it('counts a request sent twice, not one a plain press also repeats', () => {
    const save = shape('POST', '/rpc/buy', '{"id":"00000000-0000-0000-0000-000000000001"}');
    const retry = shape('POST', '/rpc/buy', '{"id":"11111111-0000-0000-0000-000000000001"}');
    expect(sentTwice([save, retry], [save])).toEqual([save]);
    expect(sentTwice([save], [])).toEqual([]);
    expect(sentTwice([save, save], [save, save])).toEqual([]);
  });
  it('says how the end differs from one plain press, and nothing when it doesn’t', () => {
    const end = { url: '/x', shows: ['Remove', 'Back'], sent: ['POST /a '] };
    expect(differs(end, { ...end, shows: ['Back', 'Remove'] })).toBe('');
    expect(differs(end, { ...end, url: '/' })).toBe('at /, not /x');
    expect(differs(end, { ...end, sent: ['POST /a ', 'POST /a '] })).toBe('having sent POST /a ');
    expect(differs(end, { ...end, shows: ['Back'] })).toBe('without “Remove”');
  });
  it('lets only a named function pass as a read, never one that writes or a new one', () => {
    expect(isRead('/rest/v1/rpc/my_home')).toBe(true);
    for (const write of ['new_friend_code', 'make_invite', 'delete_my_account', 'added_later'])
      expect(isRead(`/rest/v1/rpc/${write}`)).toBe(false);
    expect(isRead('/api/my_home')).toBe(false);
  });

  it('says nothing of a listed call asked twice, and still reports a write or a new one', () => {
    const twice = (fn: string) => {
      const path = `/rest/v1/rpc/${fn}`;
      const sent = isRead(path) ? [] : [shape('POST', path, '{}')];
      return sentTwice([...sent, ...sent], sent);
    };
    for (const fn of ['set_time_zone', 'todays_contracts', 'today_status', 'fellowship'])
      expect(twice(fn), fn).toEqual([]);
    for (const fn of ['make_invite', 'collect_league_reward', 'added_later'])
      expect(twice(fn), fn).toHaveLength(1);
  });
});
