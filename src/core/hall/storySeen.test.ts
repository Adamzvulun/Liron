import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dueStory, holdStory, newStory } from './storySeen.ts';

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
    expect(newStory('a', 'morse', '1:intro')).toBe(true);
    expect(stored.get('waymark:story-seen:a:morse')).toBe('1:intro');
    expect(newStory('a', 'morse', '1:intro')).toBe(false);
  });

  it('opens a chapter’s end and the next one’s start, each once', () => {
    newStory('a', 'morse', '1:intro');
    expect(newStory('a', 'morse', '1:outro')).toBe(true);
    expect(newStory('a', 'morse', '2:intro')).toBe(true);
    expect(newStory('a', 'morse', '2:intro')).toBe(false);
  });

  it('never opens a part in between, and leaves what is stored', () => {
    expect(newStory('a', 'morse', '1:U')).toBe(false);
    expect(stored.size).toBe(0);
    newStory('a', 'morse', '1:intro');
    expect(newStory('a', 'morse', '1:U')).toBe(false);
    expect(newStory('a', 'arabic', '1:3')).toBe(false);
    expect(stored.get('waymark:story-seen:a:morse')).toBe('1:intro');
    expect(newStory('a', 'morse', '1:intro')).toBe(false);
    expect(newStory('a', 'morse', '1:outro')).toBe(true);
  });

  it('remembers an intro after another one was shown', () => {
    newStory('a', 'arabic', '126:intro');
    newStory('a', 'arabic', '7:intro');
    expect(newStory('a', 'arabic', '126:intro')).toBe(false);
  });

  it('keeps a held-back start due until it is shown, a lamp or two later', () => {
    expect(dueStory('a', 'morse', '1:intro')).toBe('1:intro');
    holdStory('a', 'morse');
    expect(dueStory('a', 'morse', '1:U')).toBe('1:intro');
    expect(newStory('a', 'morse', '1:intro')).toBe(true);
    expect(dueStory('a', 'morse', '1:U')).toBeUndefined();
    expect(dueStory('a', 'morse', '1:intro')).toBeUndefined();
  });

  it('opens a start the hall missed: the chapter’s first part was never visited', () => {
    newStory('a', 'morse', '1:intro');
    expect(dueStory('a', 'morse', '2:T')).toBe('2:intro');
  });

  it('gives a first visit mid-chapter nothing until the next chapter', () => {
    expect(dueStory('a', 'morse', '2:T')).toBeUndefined();
    expect(dueStory('a', 'morse', '2:O')).toBeUndefined();
    expect(dueStory('a', 'morse', '2:intro')).toBeUndefined();
    expect(dueStory('a', 'morse', '3:J')).toBe('3:intro');
    // Another player, another hall: each has their own first visit.
    expect(dueStory('b', 'morse', '1:intro')).toBe('1:intro');
  });

  it('doesn’t take a newcomer to the hall mid-chapter for one who was there before', () => {
    expect(dueStory('a', 'morse', '1:U', true)).toBe('1:intro');
    holdStory('a', 'morse');
    expect(dueStory('a', 'morse', '1:R')).toBe('1:intro');
  });

  it('keeps what is stored when holding back, and drops an earlier chapter’s start', () => {
    holdStory('a', 'morse');
    expect(stored.get('waymark:story-seen:a:morse')).toBe('');
    expect(dueStory('a', 'morse', '2:A')).toBe('2:intro');
    newStory('a', 'morse', '2:intro');
    holdStory('a', 'morse');
    expect(stored.get('waymark:story-seen:a:morse')).toBe('2:intro');
    expect(dueStory('a', 'morse', '1:outro')).toBe('1:outro');
  });

  it('doesn’t bring up a chapter’s start after its end', () => {
    newStory('a', 'morse', '1:outro');
    expect(dueStory('a', 'morse', '1:outro')).toBeUndefined();
    expect(dueStory('a', 'morse', '1:U')).toBeUndefined();
    expect(dueStory('a', 'morse', '1:intro')).toBeUndefined();
  });

  it('is kept per player and per subject', () => {
    newStory('a', 'morse', '1:intro');
    expect(newStory('b', 'morse', '1:intro')).toBe(true);
    expect(newStory('a', 'arabic', '1:intro')).toBe(true);
    expect(newStory('a', 'morse', '1:intro')).toBe(false);
  });

  it.each(['getItem', 'setItem'] as const)('is not news when %s is refused', (call) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('localStorage', { ...storage, [call]: refuse });
    expect(newStory('a', 'morse', '1:intro')).toBe(false);
    expect(warn).toHaveBeenCalled();
  });

  it('has nothing due, mid-chapter either, when storage can’t be written', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('localStorage', { ...storage, setItem: refuse });
    expect(dueStory('a', 'morse', '1:U')).toBeUndefined();
    expect(() => holdStory('a', 'morse')).not.toThrow();
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('has nothing due, and holds nothing, when storage is blocked', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('localStorage', { getItem: refuse, setItem: refuse });
    expect(() => holdStory('a', 'morse')).not.toThrow();
    expect(dueStory('a', 'morse', '1:intro')).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(2);
  });
});
