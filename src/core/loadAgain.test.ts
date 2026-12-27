import { describe, expect, it, vi } from 'vitest';
import * as parts from './loadAgain.ts';

const { loadAgain } = parts;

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

describe('a part’s files, fetched before its import() (#1612)', () => {
  const made = (fetch: (file: string) => Promise<Response>) => {
    vi.stubGlobal('fetch', vi.fn(fetch));
    const told = vi.fn();
    vi.stubGlobal('window', { dispatchEvent: told });
    // index.html linked one, and runs the other as its script.
    const inPage = ['link[href="/linked.js"]', 'script[src="/main.js"]'];
    vi.stubGlobal('document', {
      querySelector: (s: string) => (s.split(',').some((one) => inPage.includes(one)) ? {} : null),
    });
    const preload = vi.fn((load: () => Promise<unknown>) => load());
    const whole = parts.wholeFirst(preload as never, (dep) => `/${dep}`);
    expect(whole).toBeTypeOf('function');
    return { whole, preload, told };
  };
  const arrives = () => Promise.resolve(new Response(''));
  const drops = () => Promise.reject(new TypeError('Failed to fetch'));

  it('leaves import() alone until every script has arrived, and says which failed', async () => {
    let down = true;
    const { whole, preload, told } = made((file) =>
      down && file === '/b.js' ? drops() : arrives(),
    );
    const part = () =>
      whole(() => Promise.resolve('the part'), ['a.js', 'b.js', 'linked.js', 'main.js']);
    await expect(part()).rejects.toThrow('Failed to fetch');
    expect(preload).not.toHaveBeenCalled();
    expect(told).toHaveBeenCalledWith(expect.objectContaining({ type: 'vite:preloadError' }));
    down = false;
    await expect(part()).resolves.toBe('the part');
    await expect(part()).resolves.toBe('the part');
    // a.js once, b.js again after it failed: what arrived is not asked for twice.
    expect(vi.mocked(fetch).mock.calls.map(([file]) => file)).toEqual(['/a.js', '/b.js', '/b.js']);
    vi.unstubAllGlobals();
  });

  it('counts a refused script as missing, and leaves a stylesheet to Vite', async () => {
    const { whole, preload } = made(() => Promise.resolve(new Response('', { status: 404 })));
    await expect(whole(() => Promise.resolve('part'), ['gone.js'])).rejects.toThrow(
      '404: /gone.js',
    );
    expect(preload).not.toHaveBeenCalled();
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(whole(() => Promise.resolve('part'), ['gone.css'])).resolves.toBe('part');
    await expect(whole(() => Promise.resolve('alone'), [])).resolves.toBe('alone');
    expect(warned).toHaveBeenCalledOnce();
    warned.mockRestore();
    vi.unstubAllGlobals();
  });
});
