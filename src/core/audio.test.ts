import { describe, expect, it, vi } from 'vitest';
import { setVolume } from './sound/sound.ts';
import {
  holdForRecording,
  newAudioContext,
  newRecording,
  preferPlayback,
  resumeOnGesture,
  wakeAudio,
} from './audio.ts';
import { pauseLessons } from './pause.ts';

describe('preferPlayback (iOS silent switch)', () => {
  it('asks Safari for a playback session', () => {
    const nav = { audioSession: { type: 'auto' } };
    preferPlayback(nav);
    expect(nav.audioSession.type).toBe('playback');
  });

  it('does nothing where there is no Audio Session API', () => {
    expect(() => preferPlayback({})).not.toThrow();
    expect(() => preferPlayback(undefined)).not.toThrow();
  });

  it('keeps the default if the browser refuses', () => {
    const nav = {
      audioSession: {
        get type() {
          return 'auto';
        },
        set type(_: string) {
          throw new TypeError('locked');
        },
      },
    };
    expect(() => preferPlayback(nav)).not.toThrow();
  });
});

describe('holdForRecording (#1585)', () => {
  const nav = (type: string) => ({ audioSession: { type } });

  it('records in play-and-record, then plays back again', () => {
    const n = nav('playback');
    const letGo = holdForRecording(n);
    expect(n.audioSession.type).toBe('play-and-record');
    letGo();
    expect(n.audioSession.type).toBe('playback');
  });

  it('leaves any other session alone', () => {
    const n = nav('auto');
    const letGo = holdForRecording(n);
    expect(n.audioSession.type).toBe('auto');
    letGo();
    expect(n.audioSession.type).toBe('auto');
  });

  it('keeps sound asked for meanwhile until the recording ends', () => {
    const n = nav('auto');
    const letGo = holdForRecording(n);
    preferPlayback(n);
    expect(n.audioSession.type).toBe('auto');
    letGo();
    expect(n.audioSession.type).toBe('playback');
  });

  it('waits for the last of two recordings, and counts each once', () => {
    const n = nav('playback');
    const one = holdForRecording(n);
    const two = holdForRecording(n);
    one();
    one();
    preferPlayback(n);
    expect(n.audioSession.type).toBe('play-and-record');
    two();
    expect(n.audioSession.type).toBe('playback');
  });

  it('does nothing without a session, or with one that can’t be set', () => {
    expect(() => holdForRecording({})()).not.toThrow();
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const locked = {
      audioSession: {
        get type() {
          return 'playback';
        },
        set type(_: string) {
          throw new TypeError('locked');
        },
      },
    };
    expect(() => holdForRecording(locked)()).not.toThrow();
    warned.mockRestore();
  });
});

describe('resumeOnGesture (review, 2026-11-15)', () => {
  it('resumes a suspended context on the next tap, once', async () => {
    const target = new EventTarget();
    let resumed = 0;
    const ctx = {
      state: 'suspended',
      resume: async () => {
        resumed += 1;
        ctx.state = 'running';
      },
    };
    resumeOnGesture(ctx as unknown as AudioContext, target);
    target.dispatchEvent(new Event('pointerdown'));
    target.dispatchEvent(new Event('keydown'));
    await Promise.resolve();
    expect(resumed).toBe(1);
  });

  it('leaves a running context alone', () => {
    const target = new EventTarget();
    const ctx = { state: 'running', resume: vi.fn() };
    resumeOnGesture(ctx as unknown as AudioContext, target);
    target.dispatchEvent(new Event('pointerdown'));
    expect(ctx.resume).not.toHaveBeenCalled();
  });
});

class FakeContext {
  state = 'running';
  suspend = vi.fn(async () => void (this.state = 'suspended'));
  resume = vi.fn(async () => void (this.state = 'running'));
}

describe('a paused lesson’s sound (#1555)', () => {
  vi.stubGlobal('AudioContext', FakeContext);
  const make = () => newAudioContext() as unknown as FakeContext;

  it('suspends what was running and resumes only that', () => {
    const running = make();
    const asleep = make();
    const closed = make();
    asleep.state = 'suspended';
    closed.state = 'closed';
    const resume = pauseLessons();
    expect(running.suspend).toHaveBeenCalledTimes(1);
    resume();
    expect(running.resume).toHaveBeenCalledTimes(1);
    expect(asleep.resume).not.toHaveBeenCalled();
    expect(closed.suspend).not.toHaveBeenCalled();
    running.state = asleep.state = 'closed';
  });

  it('keeps one made or woken meanwhile silent until it goes on', async () => {
    const resume = pauseLessons();
    expect(resume).toBeTypeOf('function');
    const made = make();
    expect(made.suspend).toHaveBeenCalledTimes(1);
    await wakeAudio(made as unknown as AudioContext);
    expect(made.resume).not.toHaveBeenCalled();
    resume();
    expect(made.resume).toHaveBeenCalledTimes(1);
    made.state = 'closed';
  });

  it('holds one still waking, which reads as suspended', () => {
    const ctx = make();
    ctx.state = 'suspended';
    ctx.resume.mockImplementationOnce(() => new Promise<undefined>(() => {}));
    void wakeAudio(ctx as unknown as AudioContext);
    const resume = pauseLessons();
    expect(ctx.suspend).toHaveBeenCalledTimes(1);
    ctx.state = 'closed';
    resume();
  });

  it('isn’t woken by a tap on the form', () => {
    const target = new EventTarget();
    const ctx = { state: 'suspended', resume: vi.fn(async () => {}) };
    resumeOnGesture(ctx as unknown as AudioContext, target);
    const resume = pauseLessons();
    target.dispatchEvent(new Event('pointerdown'));
    expect(ctx.resume).not.toHaveBeenCalled();
    resume?.();
    target.dispatchEvent(new Event('pointerdown'));
    expect(ctx.resume).toHaveBeenCalledTimes(1);
  });

  it('leaves a live line’s sound on, and lets a tap on the form wake it (#1574)', async () => {
    const resume = pauseLessons();
    const wire = newAudioContext(undefined, true) as unknown as FakeContext;
    expect(wire.suspend).not.toHaveBeenCalled();
    wire.state = 'suspended';
    await wakeAudio(wire as unknown as AudioContext);
    expect(wire.resume).toHaveBeenCalledTimes(1);
    resume();
    // One the browser made asleep, with the form already over it.
    vi.stubGlobal(
      'AudioContext',
      class extends FakeContext {
        override state = 'suspended';
      },
    );
    const target = new EventTarget();
    vi.stubGlobal('addEventListener', target.addEventListener.bind(target));
    vi.stubGlobal('removeEventListener', target.removeEventListener.bind(target));
    const again = pauseLessons();
    const asleep = newAudioContext(undefined, true) as unknown as FakeContext;
    target.dispatchEvent(new Event('pointerdown'));
    expect(asleep.resume).toHaveBeenCalledTimes(1);
    again();
    // Not `unstubAllGlobals`: the recordings below stubbed theirs as the file was read.
    vi.stubGlobal('addEventListener', undefined);
    vi.stubGlobal('removeEventListener', undefined);
    vi.stubGlobal('AudioContext', FakeContext);
    wire.state = 'closed';
  });
});

/** An audio element as far as playing and pausing go. */
class FakeRecording extends EventTarget {
  paused = true;
  ended = false;
  started = 0;
  refuse: ((e: Error) => void) | null = null;
  slow = false;
  play() {
    this.paused = false;
    this.started += 1;
    if (!this.slow) return Promise.resolve();
    return new Promise<void>((_, fail) => (this.refuse = fail));
  }
  pause() {
    if (this.paused) return;
    this.paused = true;
    this.refuse?.(new DOMException('interrupted', 'AbortError'));
    this.dispatchEvent(new Event('pause'));
  }
}

describe('a paused lesson’s recordings (#1555)', () => {
  vi.stubGlobal('Audio', FakeRecording);
  const make = () => {
    const audio = newRecording('a.mp3') ?? new Audio('a.mp3');
    const heard = vi.fn();
    audio.addEventListener('pause', heard);
    return { audio, fake: audio as unknown as FakeRecording, heard };
  };

  it('pauses one that sounds, unheard by the screen, and plays it on', async () => {
    const { audio, fake, heard } = make();
    await audio.play();
    const resume = pauseLessons();
    expect(fake.paused).toBe(true);
    expect(heard).not.toHaveBeenCalled();
    resume();
    expect(fake.paused).toBe(false);
    audio.pause();
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('tells the screen when it stops one that is held, which stays stopped', async () => {
    const { audio, fake, heard } = make();
    await audio.play();
    const resume = pauseLessons();
    audio.pause();
    expect(heard).toHaveBeenCalledTimes(1);
    resume?.();
    expect(fake.started).toBe(1);
  });

  it('holds one asked to play meanwhile, and drops it if the screen stops it', async () => {
    const one = make();
    const two = make();
    const resume = pauseLessons();
    const waits = one.audio.play();
    const dropped = two.audio.play().catch((e: Error) => e.name);
    expect(one.fake.started).toBe(0);
    two.audio.pause();
    expect(await dropped).toBe('AbortError');
    resume();
    await waits;
    expect(one.fake.started).toBeGreaterThan(0);
    expect(two.fake.started).toBe(0);
    one.audio.pause();
  });

  it('keeps the voices’ volume, held and gone on', async () => {
    setVolume('voices', 50);
    const { audio } = make();
    await audio.play();
    const resume = pauseLessons();
    resume();
    expect(audio.volume).toBe(0.25);
    audio.pause();
    setVolume('voices', 100);
  });

  it('tells the screen when a held one is refused as the lesson goes on', async () => {
    const { audio, fake } = make();
    await audio.play();
    const failed = vi.fn();
    audio.addEventListener('error', failed);
    const resume = pauseLessons();
    fake.slow = true;
    resume();
    fake.refuse?.(new DOMException('not allowed', 'NotAllowedError'));
    await vi.waitFor(() => expect(failed).toHaveBeenCalledTimes(1));
    audio.pause();
  });

  it('doesn’t fail one paused while still starting', async () => {
    const { audio, fake } = make();
    fake.slow = true;
    const failed = vi.fn();
    const playing = audio.play().catch(failed);
    const resume = pauseLessons();
    expect(fake.paused).toBe(true);
    await Promise.resolve();
    fake.slow = false;
    resume();
    await playing;
    expect(failed).not.toHaveBeenCalled();
    expect(fake.paused).toBe(false);
    audio.pause();
  });
});
