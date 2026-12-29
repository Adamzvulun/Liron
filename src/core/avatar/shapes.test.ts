import { describe, expect, it, vi } from 'vitest';
import { shapeStore, type Sources } from './shapes.ts';

/** A store whose files arrive when the test says. */
function slow(keys: string[]) {
  const send = new Map<string, () => Promise<void>>();
  const sources: Sources = Object.fromEntries(
    keys.map((k) => [
      k,
      () =>
        new Promise((done) => {
          send.set(k, async () => {
            done({});
            await new Promise((next) => setTimeout(next));
          });
        }),
    ]),
  );
  return { store: shapeStore(sources), send: (k: string) => send.get(k)?.() };
}

describe('who hears that shapes are in', () => {
  it('tells one waiting once, when all it needs is in, whoever asked for it', async () => {
    const { store, send } = slow(['body', 'lamp', 'hat']);
    const heard = vi.fn();
    store.whenHere?.(['body', 'lamp'], heard);
    void store.load(['body', 'lamp', 'hat']);
    await send('body');
    expect(heard).toHaveBeenCalledTimes(0);
    await send('lamp');
    expect(heard).toHaveBeenCalledTimes(1);
    await send('hat');
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('tells each of 20 figures for its own piece alone, and no one who has all or has left', async () => {
    const keys = Array.from({ length: 20 }, (_, i) => `piece${i}`);
    const { store, send } = slow(['body', ...keys]);
    void store.load(['body']);
    await send('body');
    const heard = keys.map(() => vi.fn());
    keys.forEach((k, i) => store.whenHere?.(['body', k], heard[i] as () => void));
    const [had, left] = [vi.fn(), vi.fn()];
    store.whenHere?.(['body'], had);
    store.whenHere?.(['piece0'], left)?.();
    for (const k of keys) {
      void store.load([k]);
      await send(k);
    }
    expect(heard.map((h) => h.mock.calls.length)).toEqual(keys.map(() => 1));
    expect([had.mock.calls.length, left.mock.calls.length]).toEqual([0, 0]);
  });
});

describe('a player’s try', () => {
  it('is not lost in a load that was already failing (#1694)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const asked: { give: (data: unknown) => void; fail: (error: Error) => void }[] = [];
    const source = vi.fn(
      () => new Promise<unknown>((give, fail) => void asked.push({ give, fail })),
    );
    const store = shapeStore({ hat: source });
    void store.load(['hat']);
    let pressed: Promise<void> | undefined;
    expect(() => (pressed = store.retry(['hat']))).not.toThrow();
    expect(source).toHaveBeenCalledTimes(1);
    asked[0]?.fail(new Error('down'));
    await vi.waitFor(() => expect(source).toHaveBeenCalledTimes(2));
    asked[1]?.give({});
    await pressed;
    expect(store.ready(['hat'])).toBe(true);
    vi.restoreAllMocks();
  });

  it('is one request with nothing on its way', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const source = vi.fn(() => Promise.reject(new Error('down')));
    const store = shapeStore({ hat: source });
    let pressed: Promise<void> | undefined;
    expect(() => (pressed = store.retry(['hat']))).not.toThrow();
    await pressed;
    expect(source).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
  });
});
