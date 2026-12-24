import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const token = (sub?: string) => `Bearer x.${btoa(JSON.stringify({ sub }))}.y`;
const assign = vi.fn();
const sent = vi.fn(async () => new Response());
const load = async () => {
  vi.resetModules(); // a new page
  const switching = { now: false };
  vi.doMock('./accounts.ts', () => ({ isSwitching: () => switching.now }));
  return { ...(await import('./pageAccount.ts')), switching };
};
const send = (f: typeof fetch, auth: string, path = '/rest/v1/rpc/save_session', method = 'POST') =>
  f(`https://x.test${path}`, { method, headers: { Authorization: auth } });

beforeEach(() => {
  vi.stubGlobal('window', { location: { assign } });
  vi.stubGlobal('fetch', sent);
});
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('a page is for one account (#1142)', () => {
  it('sends for its own account, and for a key that names none', async () => {
    const { isPageAccount, pageFetch } = await load();
    await send(pageFetch, token('B')); // nobody signed in yet: nothing to guard
    expect(isPageAccount('A')).toBe(true);
    await send(pageFetch, token('A'));
    await send(pageFetch, token());
    await send(pageFetch, 'Bearer sb_publishable_key');
    expect(sent).toHaveBeenCalledTimes(4);
    expect(assign).not.toHaveBeenCalled();
  });

  it.each([
    ['/rest/v1/rpc/save_session', 'POST'],
    ['/rest/v1/profiles', 'PATCH'],
    ['/rest/v1/subject_progress', 'GET'],
    ['/auth/v1/user', 'PUT'], // a new password
    ['/auth/v1/logout', 'POST'],
  ])('sends nothing for another account (%s), and starts afresh', async (path, method) => {
    const { isPageAccount, pageFetch } = await load();
    isPageAccount('A');
    await expect(send(pageFetch, token('B'), path, method)).rejects.toThrow('another account');
    expect(sent).not.toHaveBeenCalled();
    expect(assign).toHaveBeenCalledWith('/');
  });

  it('lets a switch read who it switches to, and leaves the reload to it', async () => {
    const { isPageAccount, pageFetch, switching } = await load();
    isPageAccount('A');
    switching.now = true;
    await send(pageFetch, token('B'), '/auth/v1/user', 'GET');
    expect(sent).toHaveBeenCalledOnce();
    await expect(send(pageFetch, token('B'))).rejects.toThrow();
    expect(isPageAccount('B')).toBe(false);
    expect(assign).not.toHaveBeenCalled();
  });

  it('gives our own functions the token of its account only, and reloads nothing (#1146)', async () => {
    const { isPageAccount, ownSession } = await load();
    let id = 'A';
    const client = {
      auth: {
        getSession: async () => ({ data: { session: { access_token: id, user: { id } } } }),
      },
    } as unknown as Parameters<typeof ownSession>[0];
    // Before the page knows its account: the stored one, without claiming it.
    await expect(ownSession(client)).resolves.toMatchObject({ access_token: 'A' });
    isPageAccount('B');
    await expect(ownSession(client)).resolves.toBeNull();
    id = 'B';
    await expect(ownSession(client)).resolves.toMatchObject({ access_token: 'B' });
    expect(assign).not.toHaveBeenCalled();
  });
});
