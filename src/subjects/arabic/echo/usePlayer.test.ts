// Every state of a play against every way out of it (#1373).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SubjectApi } from '../../../core/subject.ts';
import { pauseLessons } from '../../../core/pause.ts';
import { STALL_MS } from '../lesson/useAudio.ts';
import { usePlayer } from './usePlayer.ts';

// There is no DOM here: the hook is called once, and `leave` is what unmounting runs.
let leave = () => {};
vi.mock('react', async (real) => ({
  ...(await real<typeof import('react')>()),
  useRef: (current: unknown) => ({ current }),
  useCallback: (f: unknown) => f,
  useEffect: (effect: () => () => void) => (leave = effect()),
  useLayoutEffect: () => {},
}));

/** The recordings asked to play, oldest first. */
let audios: Fake[] = [];
class Fake extends EventTarget {
  sounding = false;
  sound = () => {};
  fail: (name: string) => void = () => {};
  play = () =>
    new Promise<void>((done, fail) => {
      audios.push(this);
      this.sound = () => ((this.sounding = true), done());
      this.fail = (name) => fail(new DOMException('no', name));
    });
  pause = () => {
    this.fail('AbortError');
    if (this.sounding) this.dispatchEvent(new Event('pause'));
    this.sounding = false;
  };
}
vi.stubGlobal('Audio', Fake);

function useHook(link: () => Promise<string> = () => Promise.resolve('signed')) {
  const mediaUrl = vi.fn(link);
  const player = usePlayer({ mediaUrl } as unknown as SubjectApi);
  const news = { start: vi.fn(), blocked: vi.fn(), stall: vi.fn() };
  const press = () => player.play('a.mp3', 1, news);
  return { player, mediaUrl, news, press };
}
const never = () => new Promise<string>(() => {});
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

const WAYS = {
  stop: (p: ReturnType<typeof usePlayer>) => p.stop(),
  leaving: () => leave(),
  'a second press': (p: ReturnType<typeof usePlayer>) => void p.play('b.mp3'),
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  audios = [];
  vi.useRealTimers();
});

describe.each(Object.entries(WAYS))('usePlayer, the way out: %s', (_, out) => {
  it('ends a play still asking for its link, which then never sounds or stalls', async () => {
    let arrive: (url: string) => void = () => {};
    let first = true;
    const { player, news, press } = useHook(() => {
      if (!first) return never();
      first = false;
      return new Promise((done) => (arrive = done));
    });
    const result = press();
    out(player);
    expect(await result).toBe('stopped');
    arrive('late');
    await tick(STALL_MS * 2);
    expect(audios).toHaveLength(0);
    expect(news.stall).not.toHaveBeenCalled();
  });

  it('ends a play whose recording is still loading', async () => {
    const { player, news, press } = useHook();
    const result = press();
    await tick();
    out(player);
    expect(await result).toBe('stopped');
    await tick(STALL_MS * 2);
    expect(news.start).not.toHaveBeenCalled();
    expect(news.stall).not.toHaveBeenCalled();
  });

  it('ends a play that is sounding as one that was heard', async () => {
    const { player, press } = useHook();
    const result = press();
    await tick();
    audios[0]?.sound();
    await tick();
    out(player);
    expect(await result).toBe('played');
  });
});

describe('usePlayer, stalled and after', () => {
  it.each([
    ['the link', never],
    ['the recording', undefined],
  ])('answers “failed” when %s is still not there after ten seconds', async (_, link) => {
    const { news, press } = useHook(link);
    const result = press();
    await tick(STALL_MS);
    expect(await result).toBe('failed');
    expect(news.stall).toHaveBeenCalledTimes(1);
  });

  it('says when a stalled recording starts after all', async () => {
    const { news, press } = useHook();
    void press();
    await tick(STALL_MS);
    audios[0]?.sound();
    await tick();
    expect(news.start).toHaveBeenCalledTimes(1);
  });

  it('gives a press after Stop its own ten seconds', async () => {
    const { player, news, press } = useHook(never);
    void press();
    await tick(STALL_MS - 1);
    player.stop();
    await tick(STALL_MS);
    void press();
    await tick(1);
    expect(news.stall).not.toHaveBeenCalled();
  });

  it('plays on the press after a refusal', async () => {
    const { news, press } = useHook();
    const refused = press();
    await tick();
    audios[0]?.fail('NotAllowedError');
    expect(await refused).toBe('played');
    expect(news.blocked).toHaveBeenCalledTimes(1);
    void press();
    await tick();
    audios[1]?.sound();
    await tick();
    expect(news.start).toHaveBeenCalledTimes(1);
  });

  it('answers “failed” for a recording that won’t load', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { press } = useHook();
    const result = press();
    await tick();
    audios[0]?.fail('NotSupportedError');
    expect(await result).toBe('failed');
  });
});

describe('usePlayer, a paused lesson (#1555)', () => {
  it('doesn’t take the pause for the recording’s end', async () => {
    const { player, press } = useHook();
    const ended = vi.fn();
    void press().then(ended);
    await tick();
    audios[0]?.sound();
    await tick();
    const resume = pauseLessons();
    await tick(STALL_MS * 2);
    expect(audios[0]?.sounding).toBe(false);
    expect(ended).not.toHaveBeenCalled();
    resume();
    audios.at(-1)?.sound();
    await tick();
    player.stop();
    await tick();
    expect(ended).toHaveBeenCalledWith('played');
  });
});

describe('usePlayer, your take beside the speaker (#1412)', () => {
  it('holds your take unheard until the speaker sounds, then starts it where the speaker did', async () => {
    const { player } = useHook();
    void player.play('a.mp3', 0.75, undefined, { url: 'blob:take', from: 2 });
    await tick();
    const [speaker, you] = audios as (Fake & Partial<HTMLAudioElement>)[];
    // Both are asked to play at once, while the press still counts.
    you?.sound();
    await tick();
    expect(you).toMatchObject({ muted: true, loop: true });
    speaker?.sound();
    await tick();
    expect(you).toMatchObject({ muted: false, loop: false, currentTime: 2 });
    expect(speaker?.currentTime).toBeUndefined();
  });
});
