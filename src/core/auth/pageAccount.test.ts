import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const token = (sub?: string) => `Bearer x.${btoa(JSON.stringify({ sub }))}.y`;
const assign = vi.fn();
const noted = vi.fn();
const sent = vi.fn(async () => new Response());
const device = { id: '' };
const load = async () => {
  vi.resetModules(); // a new page
  const switching = { now: false };
  vi.doMock('./accounts.ts', async (actual) => ({
    ...(await actual<typeof import('./accounts.ts')>()),
    isSwitching: () => switching.now,
    signedInId: () => device.id,
  }));
  return { ...(await import('./pageAccount.ts')), switching };
};
const send = (f: typeof fetch, auth: string, path = '/rest/v1/rpc/save_session', method = 'POST') =>
  f(`https://x.test${path}`, { method, headers: { Authorization: auth } });

beforeEach(() => {
  vi.stubGlobal('window', { location: { assign } });
  vi.stubGlobal('sessionStorage', { setItem: noted });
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
    // The tab that reloads for this doesn’t ask for that account’s password (#1797).
    expect(noted).toHaveBeenCalledWith('waymark-switched-under', '1');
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

describe('an emailed link for another account may wait (#1431)', () => {
  const link = (type: string, sub?: string) =>
    `#access_token=${token(sub).slice('Bearer '.length)}&refresh_token=r&type=${type}`;

  it.each(['recovery', 'invite'])(
    'names the account of a %s link for someone else',
    async (type) => {
      const { linkForAnother } = await load();
      device.id = 'A';
      expect(linkForAnother?.(link(type, 'B'))).toBe('B');
    },
  );

  it.each([
    ['the same account', 'A', link('recovery', 'A')],
    ['nobody signed in', '', link('recovery', 'B')],
    ['another kind of link', 'A', link('magiclink', 'B')],
    ['a token that names no account', 'A', link('recovery')],
    ['a token that can’t be read', 'A', '#access_token=nonsense&type=recovery'],
    ['a link that didn’t work', 'A', '#error_code=otp_expired&type=recovery'],
    ['no fragment', 'A', ''],
  ])('lets through %s', async (_, here, hash) => {
    const { linkForAnother } = await load();
    device.id = here;
    expect(linkForAnother?.(hash)).toBe('');
  });
});
