import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SAVE_WAIT_MS, savesFirst, StillSaving } from './savesFirst.ts';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** A save that has been sent and not answered. */
function hung() {
  let land = () => {};
  const sent = new Promise<void>((done) => (land = done));
  return { sent, land };
}

describe('reading a room after the saves on their way (#1283)', () => {
  it('with nothing on its way, reads at once', async () => {
    // In a function of its own, so code without it fails here, on the assertion.
    await expect((async () => savesFirst().read(() => 'room'))()).resolves.toBe('room');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('gives up after a while and never reads what may be older', async () => {
    const room = savesFirst();
    const save = hung();
    void room.save(() => save.sent);
    const read = vi.fn(() => 'room');
    const answer = expect(room.read(read)).rejects.toBeInstanceOf(StillSaving);
    await vi.advanceTimersByTimeAsync(SAVE_WAIT_MS);
    await answer;
    expect(read).not.toHaveBeenCalled();
  });

  it('reads the newest once the slow save lands, late or not', async () => {
    const room = savesFirst();
    const save = hung();
    let kept = 'old';
    void room.save(() => save.sent.then(() => (kept = 'new')));
    const first = expect(room.read(() => kept)).rejects.toBeInstanceOf(StillSaving);
    await vi.advanceTimersByTimeAsync(SAVE_WAIT_MS);
    await first;
    const second = room.read(() => kept);
    save.land();
    await expect(second).resolves.toBe('new');
    await expect(room.read(() => kept)).resolves.toBe('new');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('waits for a later save too, and a failed one holds nothing up', async () => {
    const room = savesFirst();
    const save = hung();
    void room.save(() => save.sent);
    room.save(() => Promise.reject(new Error('offline'))).catch(() => {});
    const read = vi.fn(() => 'room');
    const answer = room.read(read);
    await vi.advanceTimersByTimeAsync(SAVE_WAIT_MS - 1);
    expect(read).not.toHaveBeenCalled();
    save.land();
    await expect(answer).resolves.toBe('room');
  });

  it('sends a save only once the one before it is answered, failed or not (#1387)', async () => {
    const room = savesFirst();
    const save = hung();
    const sent: string[] = [];
    const send = (name: string, answer: Promise<void>) => () => {
      sent.push(name);
      return answer;
    };
    room
      .save(
        send(
          'first',
          save.sent.then(() => Promise.reject(new Error('lost'))),
        ),
      )
      .catch(() => {});
    const second = room.save(send('second', Promise.resolve()));
    await vi.advanceTimersByTimeAsync(SAVE_WAIT_MS * 3);
    expect(sent).toEqual(['first']);
    save.land();
    await second;
    expect(sent).toEqual(['first', 'second']);
  });
});
