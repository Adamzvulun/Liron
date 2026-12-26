import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Player } from '../player/player.ts';
import { NEWS, newsId } from './releases.ts';
import { WhatsNew } from './WhatsNew.tsx';

const headings = (seen: readonly string[] | undefined, unread: object = {}) => {
  const profile = seen ? { guideSeen: seen } : null;
  const state = { profile, wallet: profile && {}, error: null, ...unread };
  const player = { subscribe: () => () => true, getSnapshot: () => state } as unknown as Player;
  return [...renderToStaticMarkup(<WhatsNew player={player} />).matchAll(/<h2[^>]*>(.*?)</g)].map(
    (m) => m[1],
  );
};
const minor = (v: string) => v.slice(0, v.lastIndexOf('.'));
const all = [...new Set(NEWS.releases.map((r) => minor(r.version)))].map((m) => `New in ${m}`);
const newest = NEWS.releases[0]?.version ?? '';

describe('What’s new (#1600)', () => {
  it('has a heading per X.Y missed since 2.0.0, then the plans', () => {
    // Every X.Y above 2.0 in the content.
    const missed = all.filter((h) => h !== 'New in 2.0');
    expect(headings(['welcome'])).toEqual([...missed, 'What’s planned']);
  });

  it('shows the newest only while unread, to a new player and to one up to date', () => {
    for (const seen of [undefined, [], ['welcome', newsId(newest)]])
      expect(headings(seen)).toEqual([all[0], 'What’s planned']);
  });

  it('counts a profile as read only once the records are, not a saved name’s stand-in', () => {
    // Read as it stands, it would mark the newest release, or list what a real one missed.
    for (const unread of [{ error: 'offline', wallet: null }, { wallet: null }, { error: 'x' }])
      expect(headings(['welcome'], unread)).toEqual([all[0], 'What’s planned']);
  });
});
