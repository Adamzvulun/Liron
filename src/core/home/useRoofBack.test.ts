// Back while the roof is being bought is “Not now” (#1407): you aren’t taken up.
import { expect, it, vi } from 'vitest';
import { STARTER } from './layout.ts';
import { useRoof } from './useRoof.ts';

const set = vi.hoisted(() => vi.fn());
vi.mock('react', () => ({
  useState: (first: unknown) => [first, set],
  useRef: (current: unknown) => ({ current }),
  useEffect: () => {},
}));

it('a Back while the purchase is on its way keeps you downstairs', async () => {
  const page = new EventTarget();
  vi.stubGlobal('window', page);
  vi.stubGlobal('document', new EventTarget());
  const roofs = useRoof(
    () => Promise.resolve(STARTER),
    () => {
      page.dispatchEvent(new Event('popstate'));
      return Promise.resolve(null);
    },
  );
  await roofs.open();
  expect(set).toHaveBeenCalledWith(expect.objectContaining({ pieces: STARTER.pieces }));
  expect(set).not.toHaveBeenCalledWith('roof');
  vi.unstubAllGlobals();
});
