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
});
