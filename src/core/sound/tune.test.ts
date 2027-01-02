import { afterEach, describe, expect, it, vi } from 'vitest';
import * as synth from './citySound.ts';
import { armSound, resetSoundForTests, setVolume, tune } from './sound.ts';

vi.mock('./citySound.ts', () => ({ start: vi.fn(), apply: vi.fn(), notes: vi.fn() }));

const note = [{ at: 0, dur: 0.1, hz: 600, gain: 0.1 }];
const tapOnce = () => {
  armSound({
    addEventListener: (type: string, f: (e: unknown) => void) => type === 'keydown' && f({}),
    removeEventListener: () => {},
  } as unknown as Document);
};
const settle = () => new Promise((r) => setTimeout(r, 20));

afterEach(() => {
  resetSoundForTests();
  vi.mocked(synth.notes).mockReset();
});

describe('the house’s notes', () => {
  it('are not heard before the first tap', async () => {
    tune('tones', note);
    await settle();
    expect(synth.notes).not.toHaveBeenCalled();
  });

  it('play after it at their kind’s volume, and stop when told', async () => {
    const stop = vi.fn();
    vi.mocked(synth.notes).mockReturnValue(stop);
    tapOnce();
    const end = tune('tones', note);
    await settle();
    expect(synth.notes).toHaveBeenCalledWith('tones', note);
    end();
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('are not played when their slider is off, or when stopped before the synthesizer came', async () => {
    tapOnce();
    tune('clicks', note)();
    setVolume('tones', 0);
    tune('tones', note);
    await settle();
    expect(synth.notes).not.toHaveBeenCalled();
    setVolume('tones', 100);
  });
});
