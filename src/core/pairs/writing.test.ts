import { afterEach, describe, expect, it, vi } from 'vitest';
import { keepWriting, readWriting } from './writing.ts';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the switch for sounds in writing (#1913)', () => {
  it('is off until turned on, and is remembered on the device', () => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
    });
    expect(readWriting()).toBe(false);
    keepWriting(true);
    expect(readWriting()).toBe(true);
    keepWriting(false);
    expect(readWriting()).toBe(false);
  });

  it('never fails when storage is off', () => {
    const off = () => {
      throw new Error('SecurityError');
    };
    vi.stubGlobal('localStorage', { getItem: off, setItem: off });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(() => keepWriting(true)).not.toThrow();
    expect(readWriting()).toBe(false);
  });
});
