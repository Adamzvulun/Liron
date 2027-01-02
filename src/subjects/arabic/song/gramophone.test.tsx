import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SongList } from './Gramophone.tsx';
import { loadShelf, noSongs, playSong } from './gramophone.ts';

const yt = vi.hoisted(() => ({
  load: vi.fn(),
  hold: { ready: vi.fn(), changed: vi.fn(), off: vi.fn() },
}));
vi.mock('./youtube.ts', () => ({
  loadYouTube: yt.load,
  holdVideo: () => yt.hold,
  setVoices: vi.fn(),
  YT_HOST: 'https://www.youtube-nocookie.com',
}));

/** A stand-in database that notes every call made to it. */
function db(book: string[], songs: object[], error: Error | null = null) {
  const asked: string[] = [];
  const from = (table: string) => {
    asked.push(table);
    const q: Record<string, unknown> = {};
    for (const m of ['select', 'order', 'limit', 'in'])
      q[m] = () => {
        asked.push(m);
        return q;
      };
    q.then = (done: (r: unknown) => unknown) =>
      done({ data: table === 'songbook' ? book.map((video_id) => ({ video_id })) : songs, error });
    return q;
  };
  return { db: { from } as unknown as Parameters<typeof loadShelf>[0], asked };
}
const song = (video_id: string, state: string) => ({ video_id, title: video_id, state, lines: [] });

describe('the songs learned', () => {
  it('are the songbook’s written-down songs, latest first, read and nothing else', async () => {
    const d = db(['b', 'x', 'a'], [song('a', 'ready'), song('b', 'ready'), song('x', 'failed')]);
    const api = { peek: vi.fn() };
    expect((await loadShelf(d.db, api)).songs.map((s) => s.video)).toEqual(['b', 'a']);
    expect(new Set(d.asked)).toEqual(
      new Set(['songbook', 'songs', 'select', 'order', 'limit', 'in']),
    );
  });

  it('with none, says whether the singer’s corner is reached', async () => {
    const d = db([], []);
    const shelf = await loadShelf(d.db, { peek: () => Promise.resolve(null) });
    expect(shelf).toEqual({ songs: [], open: false });
    expect(noSongs(false)).toContain('after chapter 5');
    expect(noSongs(true)).not.toContain('chapter');
  });

  it('fails, not empty, when the songbook can’t be read', async () => {
    const d = db([], [], new Error('offline'));
    await expect(loadShelf(d.db, { peek: vi.fn() })).rejects.toThrow('offline');
  });

  it('are listed by title, the chosen one marked', () => {
    const html = renderToStaticMarkup(
      <SongList
        shelf={{ songs: [{ video: 'a', title: 'First' }], open: true }}
        playing="a"
        choose={() => {}}
      />,
    );
    expect(html).toContain('First');
    expect(html).toContain('aria-current="true"');
  });
});

describe('playing one', () => {
  afterEach(() => vi.clearAllMocks());

  function player() {
    const made: { options: Record<string, never>; p: Record<string, ReturnType<typeof vi.fn>> }[] =
      [];
    const Player = vi.fn(function (_: unknown, options: Record<string, never>) {
      const p = { playVideo: vi.fn(), destroy: vi.fn() };
      made.push({ options, p });
      return p;
    });
    const host = {
      ownerDocument: { createElement: () => ({}) },
      append: vi.fn(),
      replaceChildren: vi.fn(),
    };
    return { made, Player, host: host as unknown as HTMLElement, raw: host };
  }
  const events = (o: Record<string, never>) =>
    (o as unknown as { events: { onReady(): void; onError(e: { data: number }): void } }).events;
  const never = (): never => {
    throw new Error('No player was made');
  };
  const settle = () => new Promise((r) => setTimeout(r));

  it('plays in YouTube’s player on the no-cookie host, and stop takes it away', async () => {
    const f = player();
    yt.load.mockResolvedValue({ Player: f.Player });
    const stop = playSong(f.host, 'vid', vi.fn());
    await settle();
    const [{ options, p } = never()] = f.made;
    expect(options).toMatchObject({ videoId: 'vid', host: 'https://www.youtube-nocookie.com' });
    events(options).onReady();
    expect(p.playVideo).toHaveBeenCalled();
    stop();
    expect(p.destroy).toHaveBeenCalled();
    expect(yt.hold.off).toHaveBeenCalled();
    expect(f.raw.replaceChildren).toHaveBeenCalled();
  });

  it('stopped before YouTube loads, makes no player', async () => {
    const f = player();
    yt.load.mockResolvedValue({ Player: f.Player });
    playSong(f.host, 'vid', vi.fn())();
    await settle();
    expect(f.Player).not.toHaveBeenCalled();
  });

  it('says why a video isn’t playing', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const f = player();
    const trouble = vi.fn();
    yt.load.mockResolvedValueOnce({ Player: f.Player }).mockRejectedValueOnce(new Error('off'));
    playSong(f.host, 'vid', trouble);
    await settle();
    for (const data of [101, 150, 5]) events((f.made[0] ?? never()).options).onError({ data });
    playSong(f.host, 'vid', trouble);
    await settle();
    expect(trouble.mock.calls.flat()).toEqual(['cant', 'cant', 'broken', 'lost']);
  });
});
