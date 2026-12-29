import { describe, expect, it } from 'vitest';
import { unplayable } from './unplayable.ts';

const refused = (name: string) => Promise.reject(new DOMException('no', name));

describe('unplayable (#1671)', () => {
  it('is true for a recording that can’t be played', async () => {
    await expect(unplayable(refused('NotSupportedError'))).resolves.toBe(true);
    await expect(unplayable(refused('EncodingError'))).resolves.toBe(true);
  });

  it('is false once it plays, when the browser refuses, and when the play is cut short', async () => {
    await expect(unplayable(Promise.resolve())).resolves.toBe(false);
    await expect(unplayable(refused('NotAllowedError'))).resolves.toBe(false);
    await expect(unplayable(refused('AbortError'))).resolves.toBe(false);
  });
});
