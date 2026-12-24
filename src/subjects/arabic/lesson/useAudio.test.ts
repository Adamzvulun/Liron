import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SubjectApi } from '../../../core/subject.ts';
import { heardNothing, noteOf, QUIET } from './soundState.ts';
import { STALL_MS, useAudio } from './useAudio.ts';

// There is no DOM here: the hook's refs and callback are all it needs to be called once.
vi.mock('react', async (real) => ({
  ...(await real<typeof import('react')>()),
  useRef: (current: unknown) => ({ current }),
  useCallback: (f: unknown) => f,
  useMemo: (f: () => unknown) => f(),
  useEffect: () => {},
  useLayoutEffect: () => {},
}));

/** What the next `play()` of a recording does. */
let next: () => Promise<void> = () => Promise.resolve();
vi.stubGlobal(
  'Audio',
  class {
    play = () => next();
    pause = () => {};
  },
);

const useHook = () => {
  const mediaUrl = vi.fn(async (p: string) => `${p}?signed`);
  return { mediaUrl, play: useAudio({ mediaUrl } as unknown as SubjectApi) };
};
const refuses = (name: string) => () => Promise.reject(new DOMException('no', name));

describe('useAudio says how a play ended (#1373)', () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  afterEach(() => (next = () => Promise.resolve()));

  it('tells a recording that won’t load from one that played', async () => {
    const { play } = useHook();
    expect(await play('a.mp3')).toBe('played');
    next = refuses('NotSupportedError');
    expect(await play('a.mp3')).toBe('failed');
  });

  it('asks for a new link after a failed one, so “Try again” can work', async () => {
    const { play, mediaUrl } = useHook();
    next = refuses('NotSupportedError');
    await play('a.mp3');
    next = () => Promise.resolve();
    await play('a.mp3');
    expect(mediaUrl).toHaveBeenCalledTimes(2);
  });

  it('keeps the link when the browser only wants a tap first', async () => {
    const { play, mediaUrl } = useHook();
    next = refuses('NotAllowedError');
    expect(await play('a.mp3')).toBe('blocked');
    await play('a.mp3');
    expect(mediaUrl).toHaveBeenCalledTimes(1);
  });

  it('counts the ten seconds from the card’s first try, however often Play is pressed', async () => {
    vi.useFakeTimers();
    const { play } = useHook();
    next = () => new Promise<void>(() => {});
    const card = {};
    const stalled = vi.fn();
    void play('a.mp3', stalled, card);
    for (let i = 0; i < 3; i++) {
      await vi.advanceTimersByTimeAsync(3000);
      void play('a.mp3', stalled, card);
    }
    await vi.advanceTimersByTimeAsync(STALL_MS - 9000);
    expect(stalled).toHaveBeenCalledTimes(1);
    // Once said, the next try has its ten seconds afresh.
    void play('a.mp3', stalled, card);
    await vi.advanceTimersByTimeAsync(STALL_MS - 1);
    expect(stalled).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(stalled).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('stops a play still waiting when its card goes, and only that card’s', async () => {
    const { play } = useHook();
    let sound: (() => void) | undefined;
    next = () => new Promise<void>((done) => (sound = done));
    const card = {};
    const result = play('a.mp3', undefined, card);
    await vi.waitFor(() => expect(sound).toBeDefined());
    play.drop?.(card);
    // Even one that would still have sounded counts for nothing.
    sound?.();
    expect(await result).toBe('overtaken');
    // Another card’s going leaves this one’s play alone.
    const other = play('a.mp3', undefined, card);
    await vi.waitFor(() => expect(sound).toBeDefined());
    play.drop?.({});
    sound?.();
    expect(await other).toBe('played');
  });

  it('says a recording has stalled after ten seconds, and still says if it then plays', async () => {
    vi.useFakeTimers();
    const { play, mediaUrl } = useHook();
    let arrive = () => {};
    next = () => new Promise<void>((done) => (arrive = done));
    const stalled = vi.fn();
    const result = play('a.mp3', stalled);
    await vi.advanceTimersByTimeAsync(STALL_MS - 1);
    expect(stalled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(stalled).toHaveBeenCalledTimes(1);
    arrive();
    expect(await result).toBe('played');
    // The next play doesn’t wait on the link that stalled.
    next = () => Promise.resolve();
    await play('a.mp3', stalled);
    await vi.advanceTimersByTimeAsync(STALL_MS * 2);
    expect(mediaUrl).toHaveBeenCalledTimes(2);
    expect(stalled).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('holds nothing back on a page another account has taken', async () => {
    const { play, mediaUrl } = useHook();
    mediaUrl.mockRejectedValueOnce(new DOMException('other', 'PageLeftError'));
    expect(await play('a.mp3')).toBe('unsaved');
  });

  it('doesn’t count a play that a newer one overtook', async () => {
    const { play } = useHook();
    next = refuses('AbortError');
    const first = play('a.mp3');
    const second = play('b.mp3');
    expect(await first).toBe('overtaken');
    await second;
  });
});

describe('what a card knows about its recordings (#1373)', () => {
  const failed = noteOf(QUIET, 'a', 'failed');

  it('knows what has been heard, which is what a question by ear waits for', () => {
    expect(QUIET.heard).toEqual([]);
    expect(noteOf(QUIET, 'a', 'played').heard).toEqual(['a']);
    expect(noteOf(failed, 'a', 'failed').heard).toEqual([]);
  });

  it('holds a question whose recording was never heard, until it plays', () => {
    expect(heardNothing(failed, ['a'])).toBe(true);
    const played = noteOf({ ...failed, busy: true }, 'a', 'played');
    expect(heardNothing(played, ['a'])).toBe(false);
    expect(played.last).toBeNull();
  });

  it('doesn’t hold one that was heard and only failed to replay', () => {
    expect(heardNothing(noteOf(noteOf(QUIET, 'a', 'played'), 'a', 'failed'), ['a'])).toBe(false);
  });

  it('keeps holding when a different recording plays', () => {
    expect(heardNothing(noteOf(failed, 'b', 'played'), ['a', 'b'])).toBe(true);
  });
});
