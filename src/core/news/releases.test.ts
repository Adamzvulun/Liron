import { describe, expect, it } from 'vitest';
import { lastHad, News, since, type Release } from './releases.ts';

const release = (version: string): Release => ({
  version,
  groups: [{ title: 'Fixes', lines: [`Line of ${version}`] }],
});
const releases = ['2.3.1', '2.3.0', '2.2.0', '2.1.1', '2.1.0', '2.0.0'].map(release);
/** What shows, as “X.Y: versions”. */
const shown = (had?: string, of = releases) =>
  since(of, had).map((g) => `${g.minor}: ${g.releases.map((r) => r.version).join(' ')}`);
const newestOnly = ['2.3: 2.3.1 2.3.0'];

describe('the releases What’s new shows', () => {
  it('is the newest X.Y with its fixes for a new player, and for one who missed nothing', () => {
    expect(shown()).toEqual(newestOnly);
    expect(shown('2.3.1')).toEqual(newestOnly);
    // Had one fix short: the X.Y is whole all the same.
    expect(shown('2.3.0')).toEqual(newestOnly);
  });

  it('adds every older release newer than the last one had, per X.Y, newest first', () => {
    expect(shown('2.0.0')).toEqual([...newestOnly, '2.2: 2.2.0', '2.1: 2.1.1 2.1.0']);
    // An older X.Y shows only what wasn’t had.
    expect(shown('2.1.0')).toEqual([...newestOnly, '2.2: 2.2.0', '2.1: 2.1.1']);
  });

  it('compares numbers, not letters: 2.10 is after 2.9', () => {
    const of = ['2.11.0', '2.10.0', '2.9.0'].map(release);
    expect(shown('2.9.0', of)).toEqual(['2.11: 2.11.0', '2.10: 2.10.0']);
  });
});

describe('the last release a player had, by the saved marks', () => {
  it('is none for a new player, and 2.0.0 for one welcomed before marks began', () => {
    expect(lastHad([])).toBeUndefined();
    expect(lastHad(['card:market'])).toBeUndefined();
    expect(lastHad(['welcome', 'card:market'])).toBe('2.0.0');
  });

  it('is the highest of several marks, by number', () => {
    expect(lastHad(['news:2-9-0', 'welcome', 'news:2-10-0', 'news:2-1-0'])).toBe('2.10.0');
  });

  it.each([
    ['older than every release here', 'news:1-9-0', [...newestOnly, '2.2: 2.2.0', '2.0: 2.0.0']],
    ['in between two', 'news:2-1-5', [...newestOnly, '2.2: 2.2.0']],
    ['newer than any: another device’s', 'news:9-0-0', newestOnly],
  ])('reads a mark of a release not in the app, %s', (_, mark, expected) => {
    const of = ['2.3.1', '2.3.0', '2.2.0', '2.0.0'].map(release);
    expect(shown(lastHad([mark]), of)).toEqual(expected);
  });

  it.each(['news:', 'news:x', 'news:2-3', 'news:2-3-0-1', 'news:2-3-0x', 'news:-1-0'])(
    'ignores %s',
    (bad) => {
      expect(lastHad([bad])).toBeUndefined();
      expect(lastHad(['welcome', bad])).toBe('2.0.0');
      expect(lastHad([bad, 'news:2-1-0'])).toBe('2.1.0');
    },
  );
});

describe('news.json’s shape', () => {
  const good = { releases: [release('2.0.0')], planned: ['More words.'] };

  it('takes good content', () => {
    expect(News.safeParse(good).success).toBe(true);
  });

  it.each([
    ['no release', { ...good, releases: [] }],
    ['a version that isn’t X.Y.Z', { ...good, releases: [release('2.0')] }],
    ['a release with no group', { ...good, releases: [{ version: '2.0.0', groups: [] }] }],
    [
      'a group with no line',
      { ...good, releases: [{ version: '2.0.0', groups: [{ title: 'City', lines: [] }] }] },
    ],
    ['an empty line', { ...good, planned: [''] }],
    ['nothing planned', { ...good, planned: [] }],
  ])('refuses %s', (_, bad) => {
    expect(News.safeParse(bad).success).toBe(false);
  });
});
