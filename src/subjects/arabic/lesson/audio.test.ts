import { describe, expect, it } from 'vitest';
import { linkCache } from './useAudio.ts';

describe('linkCache (security review L1)', () => {
  it('plays our own /audio/ files as they are: never signed, never prepared (#566)', async () => {
    const asked: string[] = [];
    const batches: string[][] = [];
    const get = linkCache(
      async (p) => {
        asked.push(p);
        return `${p}?signed`;
      },
      () => 0,
      async (ps) => {
        batches.push([...ps]);
        return new Map(ps.map((p) => [p, `${p}?signed`]));
      },
    );
    get.prepare(['/audio/phrases/salam.mp3', 'deck/a.mp3']);
    expect(await get('/audio/phrases/salam.mp3')).toBe('/audio/phrases/salam.mp3');
    expect(await get('deck/a.mp3')).toBe('deck/a.mp3?signed');
    expect(batches).toEqual([['deck/a.mp3']]);
    expect(asked).toEqual([]);
  });

  it('reuses a link while it is fresh and renews it before it expires', async () => {
    let t = 0;
    let n = 0;
    const get = linkCache(
      async (p) => `${p}?v=${++n}`,
      () => t,
    );
    expect(await get('a.mp3')).toBe('a.mp3?v=1');
    t = 8 * 60_000;
    expect(await get('a.mp3')).toBe('a.mp3?v=1');
    t = 9 * 60_000 + 1;
    expect(await get('a.mp3')).toBe('a.mp3?v=2');
  });

  it('forgets a failed fetch so the next play tries again', async () => {
    let fail = true;
    const get = linkCache(async (p) => {
      if (fail) throw new Error('offline');
      return p;
    });
    await expect(get('a.mp3')).rejects.toThrow('offline');
    fail = false;
    await Promise.resolve();
    expect(await get('a.mp3')).toBe('a.mp3');
  });

  it('signs a session’s links in one request, and asks singly for any it missed (#124)', async () => {
    const single: string[] = [];
    const batches: string[][] = [];
    const get = linkCache(
      async (p) => {
        single.push(p);
        return `${p}?one`;
      },
      () => 0,
      async (ps) => {
        batches.push([...ps]);
        return new Map(ps.filter((p) => p !== 'c.mp3').map((p) => [p, `${p}?batch`]));
      },
    );
    get.prepare(['a.mp3', 'b.mp3', 'a.mp3', 'c.mp3']);
    get.prepare(['a.mp3']); // already asked for: no new request
    expect(await get('a.mp3')).toBe('a.mp3?batch');
    expect(await get('b.mp3')).toBe('b.mp3?batch');
    expect(await get('c.mp3')).toBe('c.mp3?one');
    expect(batches).toEqual([['a.mp3', 'b.mp3', 'c.mp3']]);
    expect(single).toEqual(['c.mp3']);
  });
});
