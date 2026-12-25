import { afterEach, describe, expect, it, vi } from 'vitest';
import { artOf, within } from './hit.ts';

describe('the pictures a tap reads', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('asks for one that failed again, and keeps one that didn’t', () => {
    const asked: { src?: string; onerror?: () => void }[] = [];
    vi.stubGlobal('Image', function () {
      const image = {};
      asked.push(image);
      return image;
    });
    artOf('piece.avif');
    artOf('piece.avif');
    expect(asked).toHaveLength(1);
    asked[0]?.onerror?.();
    artOf('piece.avif');
    expect(asked).toHaveLength(2);
  });
});

describe('a finger’s reach (#1473)', () => {
  it('finds what is nearest, within reach alone', () => {
    const past = (edge: number) => (x: number) => (x >= edge ? Math.round(x) : null);
    // Just past the nearest ring that gets there, not the farthest.
    expect(within(0, 0, 24, past(10))).toBe(12);
    expect(within(0, 0, 24, past(25))).toBeNull();
  });
});
