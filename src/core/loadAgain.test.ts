import { describe, expect, it, vi } from 'vitest';
import { loadAgain } from './loadAgain.ts';

describe('loading a file that failed (#1311)', () => {
  it('asks again where the error names no file, and keeps what loaded', async () => {
    const load = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new TypeError('Importing a module script failed.'))
      .mockResolvedValue('the file');
    const part = loadAgain(load);
    expect(part).toBeTypeOf('function');
    await expect(part()).rejects.toThrow();
    await expect(part()).resolves.toBe('the file');
    await expect(part()).resolves.toBe('the file');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('asks under a new address once the error names the file', async () => {
    const named = new TypeError(
      'Failed to fetch dynamically imported module: https://example.invalid/assets/part-x.js',
    );
    const load = vi.fn<() => Promise<string>>().mockRejectedValue(named);
    const part = loadAgain(load);
    expect(part).toBeTypeOf('function');
    await expect(part()).rejects.toThrow();
    await expect(part()).rejects.toThrow();
    // The second go went to the address, not to the import() the browser has given up on.
    expect(load).toHaveBeenCalledOnce();
  });

  it('asks a missing stylesheet again with a screen only, and says it is missing', async () => {
    // A page where one sheet failed, and fails again when asked.
    let fail: (e: { target: unknown }) => void = () => {};
    vi.stubGlobal('document', {
      addEventListener: (_: string, f: typeof fail) => (fail = f),
    });
    class Sheet {
      rel = 'stylesheet';
      href = 'hall.css';
      onerror = () => {};
      cloneNode = () => new Sheet();
      replaceWith = (next: Sheet) => queueMicrotask(() => next.onerror());
    }
    vi.stubGlobal('HTMLLinkElement', Sheet);
    const told = vi.fn();
    vi.stubGlobal('window', { dispatchEvent: told });
    vi.resetModules();
    const fresh = await import('./loadAgain.ts');
    const words = fresh.loadAgain(() => Promise.resolve('words'));
    const hall = fresh.loadAgain(() => Promise.resolve('hall'), true);
    await fresh.loadAgain(() => Promise.resolve('first'))(); // from here failures are noted
    fail({ target: new Sheet() });
    await expect(words()).resolves.toBe('words');
    await expect(hall()).rejects.toThrow('Unable to preload CSS');
    expect(told).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'vite:preloadError', payload: expect.any(Error) }),
    );
    vi.unstubAllGlobals();
  });
});
