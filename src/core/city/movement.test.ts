import { afterEach, expect, test, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetModules();
});

/** The switch as a fresh page finds it, with this in the browser's storage. */
async function page(stored: Map<string, string>, full = false) {
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => stored.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (full) throw new Error('full');
      stored.set(k, v);
    },
  });
  vi.resetModules();
  return import('./movement.ts');
}

test('on by default, and off stays off after a reload', async () => {
  const stored = new Map<string, string>();
  const first = await page(stored);
  expect(first.movementOn()).toBe(true);
  first.setMovement(false);
  first.setMovement(false);
  expect((await page(stored)).movementOn()).toBe(false);
  (await page(stored)).setMovement(true);
  expect((await page(stored)).movementOn()).toBe(true);
});

test('a browser that keeps nothing holds the choice for the page, and says so', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const m = await page(new Map(), true);
  m.setMovement(false);
  expect(m.movementOn()).toBe(false);
  expect(warn).toHaveBeenCalled();
});
