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
    expect(pushState).toHaveBeenCalledWith({ wmFrom: '/house?view=corner' }, '', '/house');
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

describe('the way back (#1678)', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** A window at `path`, whose entry was come to from `wmFrom`. */
  function entry(path: string, wmFrom?: string) {
    const history = {
      state: wmFrom ? { wmFrom } : null,
      pushState: vi.fn(),
      replaceState: vi.fn(),
      back: vi.fn(),
    };
    const pops: ((e: unknown) => void)[] = [];
    const [pathname, search = ''] = path.split(/(?=\?)/);
    vi.stubGlobal('window', {
      location: { pathname, search },
      history,
      dispatchEvent: vi.fn(),
      addEventListener: (_: string, hear: (e: unknown) => void) => pops.push(hear),
    });
    return { history, pop: () => pops.forEach((hear) => hear({ stopImmediatePropagation() {} })) };
  }
  /** The router as it loads in that window, so that it hears its Back. */
  async function load(path: string, wmFrom?: string) {
    const at = entry(path, wmFrom);
    vi.resetModules();
    return { ...at, router: await import('./router.ts') };
  }

  it('keeps where an entry was come from, and a replace keeps it too', async () => {
    const pushed = await load('/guidebook?page=market', '/guidebook');
    pushed.router.navigate('/market');
    expect(pushed.history.pushState).toHaveBeenCalledWith(
      { wmFrom: '/guidebook?page=market' },
      '',
      '/market',
    );
    pushed.router.navigate('/guidebook?page=you', { replace: true });
    expect(pushed.history.replaceState).toHaveBeenCalledWith(
      { wmFrom: '/guidebook' },
      '',
      '/guidebook?page=you',
    );
  });

  it('keeps the hash, which can be a window over the page', async () => {
    const { history, router } = await load('/house');
    Object.assign(window.location, { hash: '#fellowship' });
    router.navigate('/house/friend');
    expect(history.pushState).toHaveBeenCalledWith(
      { wmFrom: '/house#fellowship' },
      '',
      '/house/friend',
    );
  });

  it('after a reload, is one step back however often pressed, until that step has landed', async () => {
    const { history, pop, router } = await load('/whats-new', '/settings');
    router.goUp('/settings');
    router.goUp('/settings');
    expect(history.back).toHaveBeenCalledTimes(1);
    expect(history.pushState).not.toHaveBeenCalled();
    pop();
    router.goUp('/settings');
    expect(history.back).toHaveBeenCalledTimes(2);
  });

  it('can be pressed again after a Back that was held to ask about something unsaved', async () => {
    const { history, pop, router } = await load('/whats-new', '/settings');
    router.holdBack(() => true);
    router.goUp('/settings');
    pop();
    router.goUp('/settings');
    expect(history.back).toHaveBeenCalledTimes(2);
  });

  it('takes this entry’s place when nothing of ours is behind, and else goes there anew', async () => {
    const opened = await load('/whats-new');
    opened.router.goUp('/', true);
    expect(opened.history.replaceState).toHaveBeenCalledWith(null, '', '/');
    const kept = await load('/house');
    kept.router.goUp('/');
    expect(kept.history.pushState).toHaveBeenCalledWith({ wmFrom: '/house' }, '', '/');
    const other = await load('/market', '/guidebook?page=market');
    other.router.goUp('/', true);
    expect(other.history.pushState).toHaveBeenCalledWith({ wmFrom: '/market' }, '', '/');
    expect(other.history.back).not.toHaveBeenCalled();
  });
});
