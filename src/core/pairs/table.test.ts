import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pauseLessons } from '../pause.ts';
import { ANSWER_WAIT_MS } from '../player/player.ts';
import { somePairs } from './pairs.fixture.ts';
import { createTable, STALL_MS, TURN_BACK_MS } from './table.ts';

vi.mock('../errorReport.ts', () => ({ reportError: vi.fn() }));

// Cards stay as dealt: sound, sign, sound, sign …
const inOrder = () => 0.999999;
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

/** A table whose sounds end only when the test says. */
function table(
  finish = vi.fn<(key: string) => Promise<{ paid: number }>>(async () => ({ paid: 10 })),
) {
  const sounds: { stop: AbortSignal; end(): void; fail(): void }[] = [];
  const play = (stop: AbortSignal) =>
    new Promise<void>((end, fail) => sounds.push({ stop, end, fail: () => fail(new Error('no')) }));
  const pick = vi.fn(() => somePairs(4, play));
  return { t: createTable(pick, finish, inOrder), sounds, finish, pick };
}
const finishAll = (t: ReturnType<typeof table>['t']) => {
  for (let i = 0; i < 8; i++) t.press(i);
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the table of Pairs (#1913)', () => {
  it('sounds one card at a time, and plays an open sound card again', () => {
    const { t, sounds } = table();
    t.press(0);
    t.press(0);
    expect(sounds.map((s) => s.stop.aborted)).toEqual([true, false]);
    t.press(2);
    expect(sounds.map((s) => s.stop.aborted)).toEqual([true, true, false]);
    expect(t.get().playing).toBe(2);
  });

  it('a third card, a sign pressed again or a found card does nothing', async () => {
    const { t, sounds } = table();
    t.press(1);
    t.press(1);
    t.press(3);
    t.press(4);
    expect(sounds).toHaveLength(0);
    expect(t.get().game.open).toEqual([1, 3]);
    await tick(TURN_BACK_MS);
    t.press(0);
    t.press(1);
    t.press(0);
    expect(sounds).toHaveLength(1);
  });

  it('turns two back only once the sound has ended and a moment more', async () => {
    const { t, sounds } = table();
    t.press(0);
    t.press(3);
    await tick(TURN_BACK_MS * 3);
    expect(t.get().game.open).toEqual([0, 3]);
    sounds[0]?.end();
    await tick(TURN_BACK_MS - 1);
    expect(t.get().game.open).toEqual([0, 3]);
    // Heard again just before: the moment starts over.
    t.press(0);
    await tick(TURN_BACK_MS);
    expect(t.get().game.open).toEqual([0, 3]);
    sounds[1]?.end();
    await tick(TURN_BACK_MS);
    expect(t.get().game.open).toEqual([]);
  });

  it('waits while lessons are paused', async () => {
    const { t } = table();
    t.press(1);
    t.press(3);
    const resume = pauseLessons();
    await tick(TURN_BACK_MS * 3);
    expect(t.get().game.open).toEqual([1, 3]);
    resume();
    await tick(TURN_BACK_MS);
    expect(t.get().game.open).toEqual([]);
  });

  it('marks a sound that fails or never ends, and the game goes on', async () => {
    const { t, sounds } = table();
    t.press(0);
    sounds[0]?.fail();
    await tick();
    expect([t.get().playing, [...t.get().mute]]).toEqual([null, ['p0']]);
    t.press(2);
    await tick(STALL_MS);
    expect([t.get().playing, [...t.get().mute], sounds[1]?.stop.aborted]).toEqual([
      null,
      ['p0', 'p1'],
      true,
    ]);
    await tick(TURN_BACK_MS);
    expect(t.get().game.open).toEqual([]);
    // Tried again, it may play after all.
    t.press(0);
    expect([...t.get().mute]).toEqual(['p1']);
  });

  it('a play that throws at once is marked too', async () => {
    const t = createTable(
      () =>
        somePairs(4, () => {
          throw new Error('no audio');
        }),
      async () => ({ paid: 0 }),
      inOrder,
    );
    t.press(0);
    await tick();
    expect([...t.get().mute]).toEqual(['p0']);
  });

  it('asks for the gold once, when the game ends, with a key', async () => {
    const { t, finish } = table();
    for (let i = 0; i < 7; i++) t.press(i);
    expect(finish).not.toHaveBeenCalled();
    t.press(7);
    t.press(7);
    t.askAgain();
    expect(t.get().gold).toEqual({ paid: null, lost: false, asking: true });
    await tick();
    expect(finish).toHaveBeenCalledTimes(1);
    expect(finish.mock.calls[0]?.[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(t.get().gold).toEqual({ paid: 10, lost: false, asking: false });
    t.askAgain();
    expect(finish).toHaveBeenCalledTimes(1);
  });

  it('keeps the key after a lost answer and asks again with it', async () => {
    const finish = vi
      .fn<(key: string) => Promise<{ paid: number }>>()
      .mockRejectedValueOnce(new Error('lost'))
      .mockResolvedValue({ paid: 0 });
    const { t } = table(finish);
    finishAll(t);
    await tick();
    expect(t.get().gold).toEqual({ paid: null, lost: true, asking: false });
    t.askAgain();
    t.askAgain();
    expect(t.get().gold).toEqual({ paid: null, lost: true, asking: true });
    await tick();
    expect(finish).toHaveBeenCalledTimes(2);
    expect(finish.mock.calls[1]).toEqual(finish.mock.calls[0]);
    expect(t.get().gold).toEqual({ paid: 0, lost: false, asking: false });
  });

  it('calls an answer that is slow lost, and still takes it when it comes', async () => {
    let answer: (a: { paid: number }) => void = () => {};
    const { t } = table(vi.fn(() => new Promise<{ paid: number }>((r) => (answer = r))));
    finishAll(t);
    await tick(ANSWER_WAIT_MS);
    expect(t.get().gold).toEqual({ paid: null, lost: true, asking: false });
    answer({ paid: 10 });
    await tick();
    expect(t.get().gold).toEqual({ paid: 10, lost: false, asking: false });
  });

  it('a new game gets new cards and a new key, and no old answer lands in it', async () => {
    const answers: ((a: { paid: number }) => void)[] = [];
    const finish = vi.fn<(key: string) => Promise<{ paid: number }>>(
      () => new Promise((r) => answers.push(r)),
    );
    const { t, pick, sounds } = table(finish);
    t.again();
    expect(pick).toHaveBeenCalledTimes(1);
    finishAll(t);
    t.again();
    t.again();
    expect(pick).toHaveBeenCalledTimes(2);
    expect(sounds.at(-1)?.stop.aborted).toBe(true);
    answers[0]?.({ paid: 10 });
    await tick(ANSWER_WAIT_MS);
    expect([t.get().gold, t.get().game.turns]).toEqual([null, 0]);
    finishAll(t);
    expect(finish.mock.calls[1]?.[0]).not.toBe(finish.mock.calls[0]?.[0]);
  });

  it('leaving stops the sound and the timers', async () => {
    const { t, sounds } = table();
    t.press(1);
    t.press(2);
    t.leave();
    expect([sounds[0]?.stop.aborted, t.get().playing]).toEqual([true, null]);
    expect(vi.getTimerCount()).toBe(0);
    await tick(TURN_BACK_MS);
    expect(t.get().game.open).toEqual([1, 2]);
  });
});
