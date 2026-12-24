import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SubjectApi } from '../../../core/subject.ts';
import { heardNothing, noteOf, QUIET } from './soundState.ts';
import { useAudio } from './useAudio.ts';

// There is no DOM here: the hook's refs and callback are all it needs to be called once.
vi.mock('react', async (real) => ({
  ...(await real<typeof import('react')>()),
  useRef: (current: unknown) => ({ current }),
  useCallback: (f: unknown) => f,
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
  const failed = noteOf(QUIET, 'a', 'failed', false);

  it('holds a question whose recording was never heard, until it plays', () => {
    expect(heardNothing(failed, ['a'])).toBe(true);
    const played = noteOf({ ...failed, busy: true }, 'a', 'played', true);
    expect(heardNothing(played, ['a'])).toBe(false);
    expect(played.last).toBeNull();
  });

  it('doesn’t hold one that was heard and only failed to replay', () => {
    expect(heardNothing(noteOf(QUIET, 'a', 'failed', true), ['a'])).toBe(false);
  });

  it('keeps holding when a different recording plays', () => {
    expect(heardNothing(noteOf(failed, 'b', 'played', true), ['a', 'b'])).toBe(true);
  });
});
