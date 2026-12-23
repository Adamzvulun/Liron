import { afterEach, describe, expect, it, vi } from 'vitest';
import { navigate } from './router.ts';

function at(pathname: string, search: string) {
  const pushState = vi.fn();
  vi.stubGlobal('window', {
    location: { pathname, search },
    history: { pushState },
    dispatchEvent: vi.fn(),
  });
  return pushState;
}

describe('going somewhere (#1015)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('leaves a view of a page for the page itself', () => {
    const pushState = at('/house', '?view=corner');
    navigate('/house');
    expect(pushState).toHaveBeenCalledWith(null, '', '/house');
  });

  it.each([
    ['/house', ''],
    ['/house', '?view=corner'],
  ])('does nothing where you already are: %s%s', (path, query) => {
    const pushState = at(path, query);
    navigate(path + query);
    expect(pushState).not.toHaveBeenCalled();
  });
});
