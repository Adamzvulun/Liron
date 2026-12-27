import { describe, expect, it, vi } from 'vitest';
import { STARTER } from '../layout.ts';
import { SAVE_WAIT_MS } from '../savesFirst.ts';
import { pendingSave, saveLanded, saveLost, sendRoom, takeLost } from './lostSave.ts';

it('keeps a lost save until it is told, once, for its own room', () => {
  expect(takeLost('home')).toBe(false);
  saveLost('home');
  expect(takeLost('roof')).toBe(false);
  expect(takeLost('home')).toBe(true);
  expect(takeLost('home')).toBe(false);
});

it('forgets it when a later save lands', () => {
  saveLost('roof');
  saveLanded('roof');
  expect(takeLost('roof')).toBe(false);
});

describe('a save on its way', () => {
  const [a, b] = [{ ...STARTER }, { ...STARTER, pieces: [] }];
  const held = () => {
    let land = () => {};
    const sent = new Promise<void>((done) => (land = done));
    return { send: () => sent, land };
  };

  it('stays pending, as the newest, until the last one answers', async () => {
    const [first, second] = [held(), held()];
    const one = sendRoom('home', a, first.send);
    const two = sendRoom('home', b, second.send);
    first.land();
    await one;
    expect(pendingSave('home')?.room).toBe(b);
    second.land();
    await two;
    expect(pendingSave('home')).toBeUndefined();
  });

  it('is late after the wait, and gone when it fails', async () => {
    vi.useFakeTimers();
    let fail: (e: Error) => void = () => {};
    const sent = new Promise<void>((_, no) => (fail = no));
    const one = sendRoom('roof', a, () => sent);
    expect(pendingSave('roof')?.late).toBe(false);
    vi.advanceTimersByTime(SAVE_WAIT_MS);
    expect(pendingSave('roof')?.late).toBe(true);
    fail(new Error('no'));
    await expect(one).rejects.toThrow('no');
    expect(pendingSave('roof')).toBeUndefined();
    vi.useRealTimers();
  });
});

it('leaves nothing pending when the later of two saves fails after the first landed', async () => {
  const [a, b] = [{ ...STARTER }, { ...STARTER, pieces: [] }];
  const one = sendRoom('home', a, () => Promise.resolve());
  const two = sendRoom('home', b, () => Promise.reject(new Error('no')));
  await one;
  await expect(two).rejects.toThrow('no');
  // Nothing on its way: the room shows the last that landed.
  expect(pendingSave('home')).toBeUndefined();
});
