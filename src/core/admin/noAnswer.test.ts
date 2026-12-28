import { describe, expect, it, vi } from 'vitest';
import { post, send } from './messageApi.ts';
import { verifyCode, type MfaClient } from './mfa.ts';
import { trouble, WAIT_MS, within } from './noAnswer.ts';
import { markFixed } from './errorFixed.ts';
import { declineRequest, manageUser } from './requests.ts';

/** `sends` answers each post in turn; `board` each read of the board (null: it can't be read). */
const fake = (sends: (string | null)[], board: (string | null)[]) => {
  const rpc = vi.fn(() => {
    const message = sends.shift();
    const call = Promise.resolve({ error: message ? { message } : null });
    return Object.assign(call, { abortSignal: () => call });
  });
  const read = () => {
    const on = board.shift();
    return Promise.resolve(
      on === null || on === undefined
        ? { data: null, error: { message: 'TypeError: Failed to fetch' } }
        : { data: on ? [{ text: on }] : [], error: null },
    );
  };
  const chain = { select: () => chain, order: () => chain, limit: () => chain, abortSignal: read };
  return { rpc, client: { rpc, from: () => chain } as never };
};
const LOST = 'TypeError: Failed to fetch';

describe('Post with no answer', () => {
  it('reads the board before it sends the same text again', async () => {
    // Lost and unreadable; still unreadable; readable, and there it is.
    const k = fake([LOST], [null, null, 'hi']);
    const maybe = { current: '' };
    expect(await post(k.client, 'hi ', 7, maybe)).toBe('maybeUp');
    expect(await post(k.client, 'hi', 7, maybe)).toBe('maybeUp');
    expect(await post(k.client, 'hi', 7, maybe)).toBe('up');
    expect(k.rpc).toHaveBeenCalledTimes(1);
  });
  it('knows its own text with a line break at the end, which the server keeps', async () => {
    const k = fake([LOST], ['hi\n']);
    expect(await post(k.client, 'hi\n', 7, { current: '' })).toBe('up');
  });
  it('sends again only once the board is read without it', async () => {
    const k = fake([LOST, null], ['old', '']);
    const maybe = { current: '' };
    expect(await post(k.client, 'hi', 7, maybe)).toBe('notUp');
    expect(await post(k.client, 'hi', 7, maybe)).toBe('posted');
    expect(k.rpc).toHaveBeenCalledTimes(2);
  });
  it('tells a sign-in that ran out from a refusal', async () => {
    const k = fake(['JWT expired', 'text must be 1 to 280 characters'], []);
    expect(await post(k.client, 'hi', 7, { current: '' })).toBe('signedOut');
    expect(await post(k.client, 'hi', 7, { current: '' })).toBe('failed');
  });
});

describe('trouble', () => {
  it('knows each engine’s words for no answer, and each way to be signed out', () => {
    for (const m of [
      'TypeError: Load failed',
      'TypeError: NetworkError when attempting to fetch resource.',
      'AbortError',
    ])
      expect(trouble(m), m).toBe('noAnswer');
    for (const m of ['permission denied for function admin_reset_progress', 'ban: 401'])
      expect(trouble(m), m).toBe('signedOut');
    expect(trouble('admins only')).toBe('refused');
  });
});

describe('the keeper’s code', () => {
  const client = (error: object) =>
    ({ auth: { mfa: { challengeAndVerify: async () => ({ error }) } } }) as unknown as MfaClient;
  it('is not called wrong when nothing came back', async () => {
    expect(await verifyCode(client({ message: 'Failed to fetch' }), 'f', '123456')).toBe(
      'noAnswer',
    );
    expect(await verifyCode(client({ message: 'Invalid TOTP code' }), 'f', '123456')).toBe(false);
  });
});

describe('a server that gave up', () => {
  it('leaves the outcome open: our own function’s answer, and a gateway’s before the database', async () => {
    for (const m of ['ban: 500', 'unban: 502', 'delete: 504', 'gateway: 502'])
      expect(trouble(m), m).toBe('noAnswer');
    for (const m of ['ban: 403', 'ban: 404', 'ban: 503']) expect(trouble(m), m).toBe('refused');
    const rpc = vi.fn(async () => ({
      error: { message: 'upstream request timeout' },
      status: 504,
    }));
    const said = await send({ rpc } as never, 'admin_reset_progress').catch(
      (e: Error) => e.message,
    );
    expect(rpc).toHaveBeenCalledWith('admin_reset_progress', undefined);
    expect(trouble(String(said))).toBe('noAnswer');
  });
});

describe('Decline, Mark as fixed, the switches and the code (#1415)', () => {
  const gatewayGaveUp = { rpc: vi.fn(async () => ({ error: { message: 'x' }, status: 504 })) };
  const group = { message: 'm', version: '1' } as never;
  it('keep a gateway’s giving up as no answer', async () => {
    expect(await markFixed(gatewayGaveUp as never, group)).toBe('noAnswer');
    const said = await declineRequest(gatewayGaveUp as never, 'a').catch((e: Error) => e.message);
    expect(trouble(String(said))).toBe('noAnswer');
  });
  it('can be told to stop waiting', async () => {
    const fetchFn = vi.fn(async () => new Response('{}'));
    const signal = new AbortController().signal;
    await manageUser('ban', 'u', 't', fetchFn, signal);
    expect(fetchFn).toHaveBeenCalledWith('/api/admin', expect.objectContaining({ signal }));
    const late = new AbortController();
    const never = within(new Promise(() => {}), late.signal).catch((e: Error) => e.message);
    late.abort();
    expect(await never).toBe('AbortError');
  });
  it('gives up on a code check that is never answered', async () => {
    vi.useFakeTimers();
    const client = { auth: { mfa: { challengeAndVerify: () => new Promise(() => {}) } } };
    let said: unknown = 'waiting';
    void verifyCode(client as unknown as MfaClient, 'f', '123456').then((v) => (said = v));
    await vi.advanceTimersByTimeAsync(WAIT_MS);
    expect(said).toBe('noAnswer');
    vi.useRealTimers();
  });
  it('lets a right code in when the session refresh is never answered', async () => {
    vi.useFakeTimers();
    const client = {
      auth: {
        mfa: { challengeAndVerify: async () => ({ error: null }) },
        refreshSession: () => new Promise(() => {}),
      },
    };
    let said: unknown = 'waiting';
    void verifyCode(client as unknown as MfaClient, 'f', '123456').then((v) => (said = v));
    await vi.advanceTimersByTimeAsync(WAIT_MS);
    expect(said).toBe(true);
    vi.useRealTimers();
  });
});
