import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { subjects } from '../../subjects/index.ts';
import {
  BETWEEN_MS,
  GONE_MS,
  MAX_LETTERS,
  tap,
  taps,
  telegraphQueue,
  UNIT_MS,
  words,
  type Telling,
} from './telegraph.ts';

const load = subjects.find((s) => s.morseCode)?.morseCode;
if (!load) throw new Error('No subject has a Morse table');
const codeFor = await load();
const U = UNIT_MS;
const units = (name: string) => taps(name, codeFor).blinks.map((b) => [b.at / U, b.ms / U]);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('a name as taps', () => {
  it('keys the app’s own Morse, with letter and word gaps', () => {
    expect(units('et a')).toEqual([
      [0, 1],
      [4, 3],
      [14, 1],
      [16, 3],
    ]);
  });

  it('leaves out what has no code, accented letters too', () => {
    expect(units('Eדנה é!')).toEqual(units('E'));
    expect(taps('E', codeFor).named).toBe(true);
  });

  it.each(['דנה', 'ليرون', '★ ☺', '', '   '])('gives two short taps for “%s”', (name) => {
    const t = taps(name, codeFor);
    expect(t.named).toBe(false);
    expect(units(name)).toEqual([
      [0, 1],
      [3, 1],
    ]);
  });

  it('stops after the most letters, over several words', () => {
    expect(taps(`${'e'.repeat(6)} ${'e'.repeat(60)}`, codeFor).blinks).toHaveLength(MAX_LETTERS);
  });

  it('never blinks three times a second, even through many dots', () => {
    const { blinks } = taps('5555555555', codeFor);
    for (let i = 1; i < blinks.length; i++)
      expect((blinks[i]?.at ?? 0) - (blinks[i - 1]?.at ?? 0)).toBeGreaterThanOrEqual(400);
  });
});

function telling(over: Partial<Telling> = {}) {
  const lamp: boolean[] = [];
  const silence = vi.fn();
  const to: Telling = {
    code: () => Promise.resolve(codeFor),
    sound: vi.fn(() => silence),
    quiet: () => false,
    moving: () => true,
    lamp: (lit) => lamp.push(lit),
    say: vi.fn(),
    ...over,
  };
  return { to, lamp, silence };
}

describe('tapping one name', () => {
  it('sounds, blinks with the taps, writes the name and ends dark', async () => {
    const { to, lamp } = telling();
    const done = vi.fn();
    tap('et', to, done);
    await vi.advanceTimersByTimeAsync(10 * U);
    expect(to.sound).toHaveBeenCalledWith([
      { at: 0, dur: U / 1000, hz: 600, gain: 0.25 },
      { at: (4 * U) / 1000, dur: (3 * U) / 1000, hz: 600, gain: 0.25 },
    ]);
    expect(to.say).toHaveBeenCalledWith(words('et', true));
    expect(lamp.filter(Boolean)).toHaveLength(2);
    expect(lamp.at(-1)).toBe(false);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('where nothing moves, is lit once for as long as it taps', async () => {
    const { to, lamp } = telling({ moving: () => false });
    tap('et', to, vi.fn());
    await vi.advanceTimersByTimeAsync(6 * U);
    expect(lamp).toEqual([true]);
    await vi.advanceTimersByTimeAsync(U);
    expect(lamp.slice(1).every((lit) => !lit)).toBe(true);
  });

  it('over a lesson or a song, blinks and says without sound', async () => {
    const { to, lamp } = telling({ quiet: () => true });
    tap('e', to, vi.fn());
    await vi.advanceTimersByTimeAsync(U);
    expect(to.sound).not.toHaveBeenCalled();
    expect(to.say).toHaveBeenCalledTimes(1);
    expect(lamp).toContain(true);
  });

  it('still says who came when the table can’t be loaded', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { to } = telling({ code: () => Promise.reject(new Error('offline')) });
    tap('Dana', to, vi.fn());
    await vi.advanceTimersByTimeAsync(0);
    expect(to.say).toHaveBeenCalledWith(words('Dana', false));
  });

  it('cut off, falls silent and dark; cut before the table came, never starts', async () => {
    const { to, lamp, silence } = telling();
    const done = vi.fn();
    const cut = tap('e', to, done);
    await vi.advanceTimersByTimeAsync(0);
    cut();
    await vi.advanceTimersByTimeAsync(10 * U);
    expect(silence).toHaveBeenCalledTimes(1);
    expect(lamp.at(-1)).toBe(false);
    expect(done).not.toHaveBeenCalled();
    const late = telling();
    tap('e', late.to, done)();
    await vi.advanceTimersByTimeAsync(10 * U);
    expect(late.to.say).not.toHaveBeenCalled();
  });
});

const dana = { id: 'd', name: 'Dana' };
const omer = { id: 'o', name: 'Omer' };
const noa = { id: 'n', name: 'Noa' };

function table() {
  const tapped: string[] = [];
  const cut = vi.fn();
  const nobody = vi.fn();
  /** Each name takes a second. */
  const queue = telegraphQueue((name, done) => {
    tapped.push(name);
    const t = setTimeout(done, 1000);
    return () => {
      clearTimeout(t);
      cut();
    };
  }, nobody);
  return { queue, tapped, cut, nobody, run: () => vi.advanceTimersByTime(60_000) };
}

describe('who is tapped, and when', () => {
  it('no friend: nothing, and a press says nobody is visiting', () => {
    const t = table();
    t.queue.visitors([]);
    t.queue.use();
    expect(t.tapped).toEqual([]);
    expect(t.nobody).toHaveBeenCalledTimes(1);
  });

  it('one friend, once a visit', () => {
    const t = table();
    t.queue.visitors([dana]);
    t.run();
    t.queue.visitors([dana]);
    t.run();
    expect(t.tapped).toEqual(['Dana']);
  });

  it('three at once, one after another in order', () => {
    const t = table();
    t.queue.visitors([dana, omer, noa]);
    expect(t.tapped).toEqual(['Dana']);
    vi.advanceTimersByTime(1000 + BETWEEN_MS - 1);
    expect(t.tapped).toEqual(['Dana']);
    vi.advanceTimersByTime(1);
    expect(t.tapped).toEqual(['Dana', 'Omer']);
    t.run();
    expect(t.tapped).toEqual(['Dana', 'Omer', 'Noa']);
  });

  it('a dropped line and back is the same visit; gone long, a new one', () => {
    const t = table();
    t.queue.visitors([dana]);
    t.run();
    t.queue.visitors([]);
    vi.advanceTimersByTime(GONE_MS - 1);
    t.queue.visitors([dana]);
    t.run();
    expect(t.tapped).toEqual(['Dana']);
    t.queue.visitors([]);
    vi.advanceTimersByTime(GONE_MS);
    t.queue.visitors([dana]);
    expect(t.tapped).toEqual(['Dana', 'Dana']);
  });

  it('one who leaves before their turn is passed over, and tapped on coming back', () => {
    const t = table();
    t.queue.visitors([dana, omer]);
    t.queue.visitors([dana]);
    t.run();
    expect(t.tapped).toEqual(['Dana']);
    t.queue.visitors([dana, omer]);
    expect(t.tapped).toEqual(['Dana', 'Omer']);
  });

  it('a press taps whoever is in; a second press while it taps does nothing', () => {
    const t = table();
    t.queue.visitors([dana]);
    t.run();
    t.queue.use();
    t.queue.use();
    t.run();
    expect(t.tapped).toEqual(['Dana', 'Dana']);
  });

  it('held (hidden, roof, Decorate): cut, silent, then goes on with who waited', () => {
    const t = table();
    t.queue.visitors([dana, omer]);
    t.queue.hold(true);
    expect(t.cut).toHaveBeenCalledTimes(1);
    t.queue.visitors([dana, omer, noa]);
    t.queue.use();
    t.run();
    expect(t.tapped).toEqual(['Dana']);
    t.queue.hold(false);
    t.run();
    expect(t.tapped).toEqual(['Dana', 'Omer', 'Noa']);
  });

  it.each(['stop', 'end'] as const)('%s cuts the taps and leaves no timer', (how) => {
    const t = table();
    t.queue.visitors([dana, omer]);
    t.queue.visitors([dana]);
    t.queue[how]();
    expect(t.cut).toHaveBeenCalledTimes(1);
    t.run();
    expect(t.tapped).toEqual(['Dana']);
    expect(vi.getTimerCount()).toBe(0);
  });
});
