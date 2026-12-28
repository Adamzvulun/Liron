import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { preferPlayback } from '../../../core/audio.ts';
import { pauseLessons } from '../../../core/pause.ts';
import { RecorderCore, type RecorderState } from './useRecorder.ts';

function fakeStream() {
  const track = {
    stopped: false,
    stop() {
      this.stopped = true;
    },
  };
  return { track, stream: { getTracks: () => [track] } as unknown as MediaStream };
}

interface Fails {
  failMake?: boolean;
  failStart?: boolean;
  deny?: boolean;
  /** The name of the error the microphone answers with. */
  error?: string;
  /** `onstop` comes later than `stop()`, as in a browser. */
  lateStop?: boolean;
  media?: { getUserMedia(): Promise<MediaStream> };
}

function setup(opts: Fails = {}) {
  const opened: ReturnType<typeof fakeStream>[] = [];
  let resolve: (() => void)[] = [];
  const media = {
    getUserMedia: () =>
      new Promise<MediaStream>((ok, no) => {
        resolve.push(() => {
          if (opts.deny) return no(new DOMException('refused', 'NotAllowedError'));
          if (opts.error) return no(new DOMException('a fake failure', opts.error));
          const s = fakeStream();
          opened.push(s);
          ok(s.stream);
        });
      }),
  };
  let made: { state: string } | undefined;
  const make = () => {
    if (opts.failMake) throw new Error('no recorder');
    const rec = {
      state: 'inactive',
      mimeType: 'audio/webm',
      ondataavailable: null as ((e: { data: Blob }) => void) | null,
      onstop: null as (() => void) | null,
      start() {
        if (opts.failStart) throw new DOMException('no start', 'NotSupportedError');
        this.state = 'recording';
      },
      pause() {
        this.state = 'paused';
      },
      resume() {
        this.state = 'recording';
      },
      stop() {
        this.state = 'inactive';
        if (opts.lateStop) queueMicrotask(() => this.onstop?.());
        else this.onstop?.();
      },
    };
    made = rec;
    return rec as unknown as MediaRecorder;
  };
  const states: RecorderState[] = [];
  const blobs: Blob[] = [];
  const core = new RecorderCore(
    opts.media ?? media,
    make,
    (s) => states.push(s),
    (b) => blobs.push(b),
  );
  const answer = async () => {
    const r = resolve;
    resolve = [];
    r.forEach((f) => f());
    await new Promise((ok) => setTimeout(ok, 0));
  };
  return { core, opened, states, blobs, answer, made: () => made };
}

describe('RecorderCore (security review M4)', () => {
  it('records, then releases the microphone on stop', async () => {
    const t = setup();
    const started = t.core.start();
    await t.answer();
    await started;
    expect(t.states).toEqual(['starting', 'recording']);
    t.core.stop();
    expect(t.opened[0]?.track.stopped).toBe(true);
    expect(t.blobs).toHaveLength(1);
    expect(t.states.at(-1)).toBe('idle');
  });

  it('ignores a second start while the first is pending, so only one stream opens', async () => {
    const t = setup();
    void t.core.start();
    void t.core.start();
    await t.answer();
    expect(t.opened).toHaveLength(1);
    t.core.stop();
    expect(t.opened.every((s) => s.track.stopped)).toBe(true);
  });

  it('stops the stream if the recorder cannot be made', async () => {
    const t = setup({ failMake: true });
    void t.core.start();
    await t.answer();
    expect(t.opened[0]?.track.stopped).toBe(true);
    expect(t.states.at(-1)).toBe('failed');
  });

  it('reports a refused microphone', async () => {
    const t = setup({ deny: true });
    void t.core.start();
    await t.answer();
    expect(t.states.at(-1)).toBe('denied');
  });

  it('releases a stream that arrives after leaving the screen', async () => {
    const t = setup();
    void t.core.start();
    t.core.dispose();
    await t.answer();
    expect(t.opened[0]?.track.stopped).toBe(true);
    expect(t.blobs).toHaveLength(0);
  });

  it('stops recording when leaving mid-recording', async () => {
    const t = setup();
    void t.core.start();
    await t.answer();
    t.core.dispose();
    expect(t.opened[0]?.track.stopped).toBe(true);
    expect(t.blobs).toHaveLength(0);
  });
});

describe('RecorderCore, Stop while the browser still asks (#1708)', () => {
  it('lets the stream go as it arrives, and records nothing', async () => {
    const t = setup();
    const started = t.core.start();
    t.core.stop();
    await t.answer();
    expect(await started).toBe(false);
    expect(t.opened[0]?.track.stopped).toBe(true);
    expect(t.made()).toBeUndefined();
    expect(t.states).toEqual(['starting', 'idle']);
  });

  it('records once when asked again before the answer', async () => {
    const t = setup();
    void t.core.start();
    t.core.stop();
    const again = t.core.start();
    await t.answer();
    expect(await again).toBe(true);
    expect(t.opened).toHaveLength(1);
    expect(t.made()?.state).toBe('recording');
    t.core.dispose();
  });

  it('records on the next press, after one that was stopped', async () => {
    const t = setup();
    void t.core.start();
    t.core.stop();
    await t.answer();
    const next = t.core.start();
    await t.answer();
    expect(await next).toBe(true);
    t.core.dispose();
  });

  it('hands over no take that is thrown away, and the next one as usual', async () => {
    const t = setup();
    void t.core.start();
    await t.answer();
    t.core.stop(true);
    expect(t.opened[0]?.track.stopped).toBe(true);
    expect(t.blobs).toHaveLength(0);
    expect(t.states.at(-1)).toBe('idle');
    void t.core.start();
    await t.answer();
    t.core.stop();
    expect(t.blobs).toHaveLength(1);
  });
});

describe('RecorderCore, a paused lesson (#1555)', () => {
  it('records nothing while paused, also when the microphone opens meanwhile', async () => {
    const t = setup();
    const resume = pauseLessons();
    void t.core.start();
    await t.answer();
    expect(t.made()?.state).toBe('paused');
    resume();
    expect(t.made()?.state).toBe('recording');
    const again = pauseLessons();
    expect(t.made()?.state).toBe('paused');
    again();
    t.core.dispose();
  });
});

// Safari gives the microphone only to an “auto” or “play-and-record” session (#1585).
describe('RecorderCore, iPhone’s audio session', () => {
  let type = 'auto';
  /** The session's type at each change and at each track's stop. */
  let log: string[] = [];
  const session = {
    get type() {
      return type;
    },
    set type(next: string) {
      type = next;
      log.push(`set ${next}`);
    },
  };
  beforeEach(() => {
    vi.stubGlobal('navigator', { audioSession: session });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    type = 'auto';
    preferPlayback();
    log = [];
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function safari(opts: Fails = {}) {
    const answers: (() => void)[] = [];
    const media = {
      getUserMedia: () =>
        new Promise<MediaStream>((ok, no) => {
          if (type !== 'auto' && type !== 'play-and-record')
            return no(new DOMException('not compatible', 'InvalidStateError'));
          answers.push(() => {
            if (opts.error) return no(new DOMException('a fake failure', opts.error));
            const stop = () => log.push('tracks stopped');
            ok({ getTracks: () => [{ stop }] } as unknown as MediaStream);
          });
        }),
    };
    const t = setup({ lateStop: true, ...opts, media });
    const answer = async () => {
      answers.splice(0).forEach((f) => f());
      await new Promise((ok) => setTimeout(ok, 0));
    };
    return { ...t, answer };
  }
  const ROUND = ['set play-and-record', 'tracks stopped', 'set playback'];

  it('records after playback sound, and plays back once the tracks have stopped', async () => {
    const t = safari();
    const started = t.core.start();
    await t.answer();
    expect(await started).toBe(true);
    preferPlayback();
    expect(type).toBe('play-and-record');
    t.core.stop();
    // Not yet: `onstop` hasn't come.
    expect(type).toBe('play-and-record');
    await t.answer();
    expect(log).toEqual(ROUND);
  });

  it.each([
    ['the recorder can’t be made', { failMake: true }],
    ['the recorder won’t start', { failStart: true }],
  ])('plays back after %s', async (_, fails) => {
    const t = safari(fails);
    const started = t.core.start();
    await t.answer();
    expect(await started).toBe(false);
    // A track may be stopped twice; what matters is that the session comes back after.
    expect(log.filter((e, i) => e !== log[i - 1])).toEqual(ROUND);
    expect(t.states.at(-1)).toBe('failed');
  });

  it.each([
    ['NotAllowedError', 'denied'],
    ['SecurityError', 'denied'],
    ['NotFoundError', 'missing'],
    ['NotReadableError', 'failed'],
    ['AbortError', 'failed'],
    ['InvalidStateError', 'failed'],
  ])('plays back after %s, which reads as %s', async (error, state) => {
    const t = safari({ error });
    void t.core.start();
    await t.answer();
    expect(t.states).toEqual(['starting', state]);
    expect(log).toEqual(['set play-and-record', 'set playback']);
  });

  it('records on the next try after a failure', async () => {
    const opts: Fails = { error: 'NotReadableError' };
    // The same object is read at each answer.
    const answers: (() => void)[] = [];
    const media = {
      getUserMedia: () =>
        new Promise<MediaStream>((ok, no) => {
          answers.push(() =>
            opts.error
              ? no(new DOMException('a fake failure', opts.error))
              : ok(fakeStream().stream),
          );
        }),
    };
    const t = setup({ media });
    const first = t.core.start();
    answers.shift()?.();
    expect(await first).toBe(false);
    delete opts.error;
    const second = t.core.start();
    answers.shift()?.();
    expect(await second).toBe(true);
    expect(t.states).toEqual(['starting', 'failed', 'starting', 'recording']);
    t.core.dispose();
  });

  it('plays back after leaving mid-recording', async () => {
    const t = safari();
    void t.core.start();
    await t.answer();
    t.core.dispose();
    await t.answer();
    expect(log).toEqual(ROUND);
  });

  it('left while the question is open: releases the stream first, then plays back', async () => {
    const t = safari();
    void t.core.start();
    t.core.dispose();
    expect(type).toBe('play-and-record');
    await t.answer();
    expect(log).toEqual(ROUND);
  });

  it('one screen’s end leaves the session to the other’s recording', async () => {
    const one = safari();
    const two = safari();
    void one.core.start();
    await one.answer();
    void two.core.start();
    await two.answer();
    one.core.dispose();
    await one.answer();
    expect(type).toBe('play-and-record');
    two.core.stop();
    await two.answer();
    expect(type).toBe('playback');
  });
});
