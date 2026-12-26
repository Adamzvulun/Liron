import { describe, expect, it, vi } from 'vitest';
import { fetchAhead } from './placeCode.ts';

describe('asking for a place’s code early (#137)', () => {
  it('asks once however often, a second time only after a failure, and throws nothing', async () => {
    const fine = vi.fn(() => Promise.resolve('here'));
    fetchAhead?.(fine);
    fetchAhead?.(fine);
    const failing = vi.fn(() => Promise.reject(new Error('offline')));
    fetchAhead?.(failing);
    fetchAhead?.(failing);
    await new Promise((done) => setTimeout(done));
    expect(fine).toHaveBeenCalledTimes(1);
    expect(failing).toHaveBeenCalledTimes(2);
  });
});
