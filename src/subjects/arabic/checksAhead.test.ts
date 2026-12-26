// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

const asked = vi.hoisted(() => ({ schema: 0 }));
vi.mock('./Caravanserai.tsx', () => ({ Caravanserai: () => null }));
vi.mock('./milestone.ts', () => ({ kit: {} }));

afterEach(() => {
  vi.doUnmock('../../core/content/schema.ts');
  vi.restoreAllMocks();
  asked.schema = 0;
});

/** The subject, freshly loaded, with the deck’s checks counted or failing. */
async function arabicWith(checks: () => object) {
  vi.resetModules();
  vi.doMock('../../core/content/schema.ts', () => {
    asked.schema++;
    return checks();
  });
  return (await import('./index.ts')).arabic;
}

describe('the deck’s row checks (#1611)', () => {
  it.each(['fetchHall', 'milestone'] as const)(
    'are asked for beside %s, not at the first read of the deck',
    async (way) => {
      const arabic = await arabicWith(() => ({}));
      expect(asked.schema).toBe(0);
      await arabic[way]?.();
      await vi.waitFor(() => expect(asked.schema).toBe(1));
    },
  );

  it('that don’t arrive are logged, and the hall still opens', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {});
    const arabic = await arabicWith(() => {
      throw new Error('offline');
    });
    await expect(arabic.fetchHall?.()).resolves.toHaveProperty('Caravanserai');
    await vi.waitFor(() =>
      expect(said).toHaveBeenCalledWith(
        'Waymark: the deck’s checks didn’t load ahead',
        expect.anything(),
      ),
    );
  });
});
