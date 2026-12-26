// @vitest-environment node
import type { Db } from '../auth/db.ts';
import { describe, expect, it, vi } from 'vitest';
import { loadPrivatePack } from './privateContent.ts';

const schema = vi.hoisted(() => ({ asked: false }));
vi.mock('./schema.ts', async (real) => {
  schema.asked = true;
  return real();
});

/** A client whose requests wait for ever. */
const silent = () => {
  const builder: Record<string, unknown> = { then: () => {} };
  for (const step of ['select', 'eq', 'order', 'range']) builder[step] = () => builder;
  return { from: () => builder } as unknown as Db;
};

/** A client with nothing in it. */
const empty = () => {
  const builder: Record<string, unknown> = {
    then: (ok: (a: object) => void) => ok({ data: [], error: null }),
  };
  for (const step of ['select', 'eq', 'order', 'range']) builder[step] = () => builder;
  return { from: () => builder } as unknown as Db;
};

describe('the row checks (#1611)', () => {
  it('aren’t loaded with the app, and are asked for beside the first request', async () => {
    expect(schema.asked).toBe(false);
    const client = silent();
    const from = vi.spyOn(client, 'from');
    void loadPrivatePack(client, 'arabic', 'deck');
    // Before any await: the rows don’t wait for the checks.
    expect(from).toHaveBeenCalled();
    await vi.waitFor(() => expect(schema.asked).toBe(true));
  });

  it('fail the read like any other when they don’t arrive, and are asked for again', async () => {
    vi.resetModules();
    const fresh = await import('./privateContent.ts');
    vi.doMock('./schema.ts', () => {
      throw new Error('offline');
    });
    await expect(fresh.loadPrivatePack(empty(), 'arabic', 'deck')).rejects.toThrow();
    vi.doUnmock('./schema.ts');
    await expect(fresh.loadPrivatePack(empty(), 'arabic', 'deck')).resolves.toEqual({
      items: [],
      lessons: [],
    });
  });
});
