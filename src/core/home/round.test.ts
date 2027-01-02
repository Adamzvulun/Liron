import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onHidden, oneRound } from './round.ts';
import { SONG, SONG_MS } from './songbird.ts';

const doc = {
  hidden: false,
  heard: new Set<() => void>(),
  addEventListener: (_: string, f: () => void) => doc.heard.add(f),
  removeEventListener: (_: string, f: () => void) => doc.heard.delete(f),
};
let frames: ((now: number) => void)[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  doc.hidden = false;
  frames = [];
  vi.stubGlobal('document', doc);
  vi.stubGlobal('requestAnimationFrame', (f: (now: number) => void) => frames.push(f));
  vi.stubGlobal('cancelAnimationFrame', () => (frames = []));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('one round', () => {
  it('starts once however often it is pressed, then stands and may go again', () => {
    const tell = vi.fn();
    const silence = vi.fn();
    const begin = vi.fn(() => silence);
    const round = oneRound(1000, tell, { begin });
    round.start();
    round.start();
    vi.advanceTimersByTime(999);
    round.start();
    expect(begin).toHaveBeenCalledTimes(1);
    expect(tell.mock.calls).toEqual([[0]]);
    vi.advanceTimersByTime(1);
    expect(tell.mock.calls).toEqual([[0], [null]]);
    expect(silence).toHaveBeenCalledTimes(1);
    round.start();
    expect(begin).toHaveBeenCalledTimes(2);
  });

  it('tells its progress each frame, and asks for none once stopped', () => {
    const tell = vi.fn();
    const round = oneRound(1000, tell, { frames: true });
    round.start();
    frames.shift()?.(50);
    frames.shift()?.(550);
    expect(tell).toHaveBeenLastCalledWith(0.5);
    round.stop();
    expect(tell).toHaveBeenLastCalledWith(null);
    expect(frames).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('without frames asks for none', () => {
    oneRound(1000, vi.fn()).start();
    expect(frames).toHaveLength(0);
  });

  it('does not start in a hidden tab, and a stop while standing says nothing', () => {
    const tell = vi.fn();
    const round = oneRound(1000, tell);
    round.stop();
    doc.hidden = true;
    round.start();
    expect(tell).not.toHaveBeenCalled();
  });

  it('hears the tab being hidden, until told to stop listening', () => {
    const run = vi.fn();
    const off = onHidden(run);
    doc.heard.forEach((f) => f());
    expect(run).not.toHaveBeenCalled();
    doc.hidden = true;
    doc.heard.forEach((f) => f());
    expect(run).toHaveBeenCalledTimes(1);
    off();
    expect(doc.heard.size).toBe(0);
  });
});

describe('the songbird’s tune', () => {
  it('lasts 2 to 4 seconds and ends within its picture', () => {
    const end = Math.max(...SONG.map((c) => c.at + c.dur));
    expect(end).toBeGreaterThan(2);
    expect(end * 1000).toBeLessThanOrEqual(SONG_MS);
    expect(SONG_MS).toBeLessThanOrEqual(4000);
  });
});
