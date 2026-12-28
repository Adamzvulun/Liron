import { afterEach, describe, expect, it, vi } from 'vitest';
import { hasSound, recordingHasSound } from './silence.ts';

const RATE = 16000;

// Made sounds only, never a person's voice. A fixed seed: the same noise every run.
let seed = 1;
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const amplitude = (db: number) => 10 ** (db / 20);
const make = (seconds: number, at: (t: number) => number) =>
  Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => at(i / RATE));
/** Hiss as noise suppression and gain leave it. */
const hiss = (db: number) => (): number => (random() * 2 - 1) * amplitude(db) * Math.sqrt(3);
const hum = (hz: number, db: number) => (t: number) =>
  Math.sin(2 * Math.PI * hz * t) * amplitude(db) * Math.SQRT2;
/** Tone in syllables of 0.2 s with gaps, between `from` and `to`, over hiss. */
const word =
  (db: number, from: number, to: number, floor = -70) =>
  (t: number) =>
    hiss(floor)() + (t >= from && t < to && t % 0.3 < 0.2 ? hum(220, db)(t) : 0);

describe('hasSound', () => {
  it('finds nothing in silence, hiss, a hum or an offset', () => {
    expect(
      hasSound(
        make(2, () => 0),
        RATE,
      ),
    ).toBe(false);
    expect(hasSound(make(2, hiss(-55)), RATE)).toBe(false);
    for (const hz of [50, 60, 120, 1000]) expect(hasSound(make(2, hum(hz, -30)), RATE)).toBe(false);
    expect(
      hasSound(
        make(2, (t) => 0.2 + hum(50, -40)(t)),
        RATE,
      ),
    ).toBe(false);
    // Too faint to be anyone, however much it rises and falls.
    expect(hasSound(make(2, word(-68, 0.5, 1.5, -90)), RATE)).toBe(false);
  });

  it('finds nothing in a short tap, or a click in a long silence', () => {
    expect(
      hasSound(
        make(0, () => 0),
        RATE,
      ),
    ).toBe(false);
    expect(hasSound(make(0.2, word(-20, 0, 0.2)), RATE)).toBe(false);
    expect(hasSound(make(3, word(-10, 1, 1.03)), RATE)).toBe(false);
  });

  it('finds quiet speech, a word between long pauses, and speech with no pause around it', () => {
    expect(hasSound(make(2, word(-50, 0.3, 1.7)), RATE)).toBe(true);
    expect(hasSound(make(10, word(-30, 5.1, 5.3)), RATE)).toBe(true);
    expect(hasSound(make(1.5, word(-20, 0, 1.5)), RATE)).toBe(true);
  });

  it('finds a word over a hum', () => {
    const over = make(3, (t) => hum(50, -45)(t) + word(-30, 1, 2)(t));
    expect(hasSound(over, RATE)).toBe(true);
  });
});

describe('recordingHasSound', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const decodes = (decodeAudioData: () => Promise<unknown>) =>
    vi.stubGlobal(
      'OfflineAudioContext',
      class {
        decodeAudioData = decodeAudioData;
      },
    );
  const audio = (...channels: Float32Array[]) => ({
    sampleRate: RATE,
    numberOfChannels: channels.length,
    getChannelData: (c: number) => channels[c],
  });
  const blob = new Blob(['x']);

  it('answers for what was decoded, on any channel', async () => {
    const quiet = make(1, () => 0);
    decodes(() => Promise.resolve(audio(quiet)));
    await expect(recordingHasSound(blob)).resolves.toBe(false);
    decodes(() => Promise.resolve(audio(quiet, make(1, word(-30, 0.2, 0.8)))));
    await expect(recordingHasSound(blob)).resolves.toBe(true);
  });

  it('counts an unreadable recording as something', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    decodes(() => Promise.reject(new Error('EncodingError')));
    await expect(recordingHasSound(blob)).resolves.toBe(true);
    vi.stubGlobal('OfflineAudioContext', undefined);
    await expect(recordingHasSound(blob)).resolves.toBe(true);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('counts a recording that takes too long to decode as something', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    decodes(() => new Promise(() => {}));
    const answer = recordingHasSound(blob);
    await vi.advanceTimersByTimeAsync(3000);
    await expect(answer).resolves.toBe(true);
  });
});
