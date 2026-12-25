import { describe, expect, it } from 'vitest';
import { latest, News, type Release } from './releases.ts';

const release = (version: string): Release => ({
  version,
  groups: [{ title: 'Fixes', lines: [`Line of ${version}`] }],
});
const of = (...versions: string[]) => latest(versions.map(release));
const shown = (minor: string, ...versions: string[]) => ({
  minor,
  releases: versions.map(release),
});

describe('the releases What’s new shows', () => {
  it('is the one release there is', () => {
    expect(of('2.0.0')).toEqual(shown('2.0', '2.0.0'));
  });

  it('keeps an X.Y.0 under its fixes, newest first', () => {
    expect(of('2.0.1', '2.0.0')).toEqual(shown('2.0', '2.0.1', '2.0.0'));
  });

  it('leaves out an older X.Y, one whose number starts the same too', () => {
    expect(of('2.10.0', '2.1.0', '2.0.0')).toEqual(shown('2.10', '2.10.0'));
  });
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
