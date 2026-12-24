import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newStory } from './storySeen.ts';

const refuse = () => {
  throw new Error('blocked');
};

describe('the story a hall has shown (#1009)', () => {
  const stored = new Map<string, string>();
  const storage = {
    getItem: (k: string) => stored.get(k) ?? null,
    setItem: (k: string, v: string) => void stored.set(k, v),
  };
  beforeEach(() => {
    stored.clear();
    vi.stubGlobal('localStorage', { ...storage });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('is new with nothing stored, then seen', () => {
    expect(newStory('a', 'morse', '1:M')).toBe(true);
    expect(stored.get('waymark:story-seen:a:morse')).toBe('1:M');
    expect(newStory('a', 'morse', '1:M')).toBe(false);
  });

  it('is new again for a new line and for a new chapter', () => {
    newStory('a', 'morse', '1:M');
    expect(newStory('a', 'morse', '1:U')).toBe(true);
    expect(newStory('a', 'morse', '2:P')).toBe(true);
  });

  it('is kept per player and per subject', () => {
    newStory('a', 'morse', '1:M');
    expect(newStory('b', 'morse', '1:M')).toBe(true);
    expect(newStory('a', 'arabic', '1:M')).toBe(true);
    expect(newStory('a', 'morse', '1:M')).toBe(false);
  });

  it.each(['getItem', 'setItem'] as const)('is not news when %s is refused', (call) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('localStorage', { ...storage, [call]: refuse });
    expect(newStory('a', 'morse', '1:M')).toBe(false);
    expect(warn).toHaveBeenCalled();
  });
});
