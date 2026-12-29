import { describe, expect, it, vi } from 'vitest';
import { checkInvite, inviteCode, inviteLink, JOIN_PROBLEM, joinWithInvite } from './invites.ts';

const CODE = 'ab'.repeat(32);

const answering = (body: unknown, status = 200) =>
  vi.fn(async () => Response.json(body, { status })) as unknown as typeof fetch;

describe('invite links (ADR 0052)', () => {
  it('a link is the join page with the code in its fragment', () => {
    expect(inviteLink('https://waymark.example', CODE)).toBe(
      `https://waymark.example/join#${CODE}`,
    );
  });

  it('reads the code only on the join page', () => {
    expect(inviteCode('/join', `#${CODE}`)).toBe(CODE);
    expect(inviteCode('/join/', `#${CODE.toUpperCase()}`)).toBe(CODE);
    expect(inviteCode('/', `#${CODE}`)).toBeNull();
    expect(inviteCode('/join', '#short')).toBeNull();
    expect(inviteCode('/join', '#access_token=x&type=invite')).toBeNull();
  });

  it('a check says open, closed, not set up or failed', async () => {
    const state = async (fetchFn: typeof fetch) => (await checkInvite(CODE, fetchFn)).state;
    expect(await state(answering({ open: true }))).toBe('open');
    expect(await state(answering({ open: false }))).toBe('closed');
    expect(await state(answering({ error: 'not-set-up' }, 503))).toBe('not-set-up');
    expect(await state(answering({ error: 'failed' }, 502))).toBe('failed');
    const offline = vi.fn(async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    expect(await state(offline)).toBe('failed');
    // Cut off with no time limit reached: that is no “closed”.
    const garbled = vi.fn(async () => new Response('{"open":')) as unknown as typeof fetch;
    expect(await state(garbled)).toBe('failed');
  });

  it('an open link says who sent it, if they chose a name', async () => {
    expect(await checkInvite(CODE, answering({ open: true, from: ' Adam ' }))).toEqual({
      state: 'open',
      from: 'Adam',
    });
    expect((await checkInvite(CODE, answering({ open: true }))).from).toBeNull();
    expect((await checkInvite(CODE, answering({ open: true, from: 7 }))).from).toBeNull();
    expect((await checkInvite(CODE, answering({ open: false, from: 'Adam' }))).from).toBeNull();
  });

  it('a check that isn’t answered in 15 seconds has failed (#1414)', async () => {
    const limit = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(limit.signal);
    // Answers, then is cut off while the body is read.
    const fetchFn = vi.fn(async () => {
      limit.abort();
      return new Response('{"open":');
    });
    const check = await checkInvite(CODE, fetchFn as unknown as typeof fetch);
    expect(fetchFn).toHaveBeenCalledWith(
      '/api/join',
      expect.objectContaining({ signal: limit.signal }),
    );
    expect(timeout).toHaveBeenCalledWith(15_000);
    expect(check.state).toBe('failed');
    timeout.mockRestore();
  });

  it('joining answers null when the account is made, else what went wrong', async () => {
    const join = { code: CODE, email: 'f@x.com', password: 'long enough' };
    const fetchFn = answering({ ok: true });
    expect(await joinWithInvite(join, fetchFn)).toBeNull();
    expect(vi.mocked(fetchFn).mock.calls[0]?.[0]).toBe('/api/join');
    expect(JSON.parse(String(vi.mocked(fetchFn).mock.calls[0]?.[1]?.body))).toEqual({
      action: 'join',
      ...join,
    });
    for (const error of [
      'used',
      'email-taken',
      'weak-password',
      'too-long',
      'unsure',
      'not-set-up',
    ])
      expect(await joinWithInvite(join, answering({ error }, 409))).toBe(error);
    expect(await joinWithInvite(join, answering({ error: 'odd' }, 500))).toBe('failed');
  });
});

it('names the connection when joining gets no answer (#1414)', async () => {
  const down = vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }) as unknown as typeof fetch;
  const join = { code: CODE, email: 'f@x.com', password: 'long enough' };
  const problem = await joinWithInvite(join, down);
  expect(down).toHaveBeenCalledTimes(1);
  expect(JOIN_PROBLEM[problem ?? 'failed']).toContain('Check your connection');
});
