import { describe, expect, it } from 'vitest';
import config from '../vite.config.ts';

describe('the square’s pictures in the build (#1041)', () => {
  it('writes no picture or figure shape into a script as text, however small', () => {
    const inline = config.build?.assetsInlineLimit;
    expect(inline).toBeTypeOf('function');
    if (typeof inline !== 'function') return;
    expect(inline('square-lit-market.avif', Buffer.alloc(100))).toBe(false);
    expect(inline('kufi.json', Buffer.alloc(100))).toBe(false);
    expect(inline('dot.svg', Buffer.alloc(100))).toBeUndefined();
  });
});
