import { describe, expect, it, vi } from 'vitest';
import type { SubjectApi } from '../subject.ts';
import { adminFor, doorApi, withLevel, type AtLevel } from './level.ts';

// A made-up subject: each door's level is saved under the door's name.
const at: AtLevel = (state, door, level) => ({ ...(state as object), [door]: level });
const saved = { gate: 3 };
const api = { loadState: async () => saved } as unknown as SubjectApi;
const yes = Promise.resolve(true);

describe('withLevel', () => {
  it('shows the level to an admin only', async () => {
    expect(await withLevel(api, at, 'gate', 9, yes).loadState()).toEqual({ gate: 9 });
    expect(await withLevel(api, at, 'gate', 9, Promise.resolve(false)).loadState()).toBe(saved);
  });
});

describe('doorApi and adminFor', () => {
  it('gives the plain api without a level, for another view, or with no door', () => {
    expect(doorApi(api, at, 'gate', 'gate', undefined, yes)).toBe(api);
    expect(doorApi(api, at, 'gate', 'well', 4, yes)).toBe(api);
    expect(doorApi(api, at, null, 'gate', 4, yes)).toBe(api);
    expect(doorApi(api, at, 'gate', 'gate', 4, yes)).not.toBe(api);
  });
  it('treats a rejected check as no', async () => {
    const shown = doorApi(api, at, 'gate', 'gate', 4, Promise.reject(new Error('x')));
    expect(await shown.loadState()).toBe(saved);
  });
  it('asks nobody without a level or a client, and answers no on an error', async () => {
    const rpc = vi.fn(async () => ({ data: true, error: null }));
    const client = { rpc } as never;
    expect(await adminFor(client, undefined)).toBe(false);
    expect(await adminFor(null, 4)).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    expect(await adminFor(client, 4)).toBe(true);
    expect(await adminFor({ rpc: async () => Promise.reject(new Error('x')) } as never, 4)).toBe(
      false,
    );
  });
  it('gives up on a hung check after 3 s', async () => {
    vi.useFakeTimers();
    const hung = adminFor({ rpc: () => new Promise(() => {}) } as never, 4);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await hung).toBe(false);
    vi.useRealTimers();
  });
});
