import { afterEach, describe, expect, it, vi } from 'vitest';
import { artOf } from './hit.ts';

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
