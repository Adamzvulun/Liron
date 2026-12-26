// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

const zod = vi.hoisted(() => ({ loaded: false }));
vi.mock('zod/mini', async (real) => {
  zod.loaded = true;
  return real();
});

describe('zod under a CSP that forbids eval', () => {
  it('is set up without loading zod, which the first load has no use for (#1611)', async () => {
    await import('./strictCsp.ts');
    expect(zod.loaded).toBe(false);
  });

  // Fails if an update of zod stops reading the setting from the global.
  it('reads the setting, and never tries to make a function from text', async () => {
    await import('./strictCsp.ts');
    const made = vi.fn();
    vi.stubGlobal(
      'Function',
      new Proxy(Function, {
        construct: (target, args) => (made(), Reflect.construct(target, args)),
      }),
    );
    try {
      const z = await import('zod/mini');
      expect(z.config().jitless).toBe(true);
      // What zod’s compiled objects ask before they build a function; `zod/mini` objects don’t.
      expect(z.core.util.allowsEval.value).toBe(false);
      expect(made).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
