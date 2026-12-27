import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deviceStorage } from '../auth/accounts.ts';
import { AdminView } from './Admin.tsx';
import { adminStep, startEnroll, verifyCode, type MfaClient } from './mfa.ts';
import { CodeForm, EnrollView } from './MfaStep.tsx';
import { WAIT_MS } from './noAnswer.ts';

afterEach(() => vi.unstubAllGlobals());

interface Setup {
  admin?: boolean;
  listed?: boolean | 'error';
  levels?: { currentLevel: string; nextLevel: string } | 'error' | 'throw';
  verified?: string[];
  unverified?: string[];
  verifyError?: boolean;
}
function fake(o: Setup = {}) {
  const mfa = {
    getAuthenticatorAssuranceLevel: vi.fn(async () => {
      if (o.levels === 'throw') throw new Error('bad jwt');
      if (o.levels === 'error' || !o.levels) return { data: null, error: { message: 'x' } };
      return { data: o.levels, error: null };
    }),
    listFactors: vi.fn(async () => ({
      data: {
        totp: (o.verified ?? []).map((id) => ({ id })),
        all: [
          ...(o.verified ?? []).map((id) => ({ id, factor_type: 'totp', status: 'verified' })),
          ...(o.unverified ?? []).map((id) => ({ id, factor_type: 'totp', status: 'unverified' })),
        ],
      },
      error: null,
    })),
    unenroll: vi.fn(async () => ({ data: {}, error: null })),
    enroll: vi.fn(async () => ({
      data: { id: 'new', totp: { qr_code: 'data:image/svg+xml;utf-8,<svg/>', secret: 'ABCD' } },
      error: null,
    })),
    challengeAndVerify: vi.fn(async () =>
      o.verifyError ? { data: null, error: { message: 'bad' } } : { data: {}, error: null },
    ),
  };
  const refreshSession = vi.fn(async () => ({ data: {}, error: null }));
  const client = {
    rpc: async (fn: string) =>
      fn === 'admin_listed'
        ? o.listed === 'error'
          ? { data: null, error: { message: 'x' } }
          : { data: o.listed ?? true, error: null }
        : { data: o.admin ?? false, error: null },
    auth: { mfa, refreshSession },
  };
  return { client: client as unknown as MfaClient, mfa, refreshSession };
}

describe('adminStep', () => {
  it('aal2 admin: tabs, and no second-factor call', async () => {
    const { client, mfa } = fake({ admin: true });
    expect(await adminStep(client)).toEqual({ kind: 'tabs' });
    expect(mfa.getAuthenticatorAssuranceLevel).not.toHaveBeenCalled();
  });
  it('a factor at aal1: the code box for that factor', async () => {
    const { client } = fake({
      levels: { currentLevel: 'aal1', nextLevel: 'aal2' },
      verified: ['f1'],
    });
    expect(await adminStep(client)).toEqual({ kind: 'code', factorId: 'f1' });
  });
  it('no factor: setup', async () => {
    const { client } = fake({ levels: { currentLevel: 'aal1', nextLevel: 'aal1' } });
    expect(await adminStep(client)).toEqual({ kind: 'enroll' });
  });
  it('a check that fails is never a way in, and can be asked again (#1415)', async () => {
    expect(await adminStep(fake({ levels: 'error' }).client)).toEqual({ kind: 'failed' });
    expect(await adminStep(fake({ levels: 'throw' }).client)).toEqual({ kind: 'failed' });
    const { client } = fake({ admin: true });
    client.rpc = (async () => ({
      data: true,
      error: { message: 'x' },
    })) as unknown as MfaClient['rpc'];
    expect(await adminStep(client)).toEqual({ kind: 'failed' });
  });
  it('aal2 without admin is the lost page', async () => {
    expect(
      await adminStep(fake({ levels: { currentLevel: 'aal2', nextLevel: 'aal2' } }).client),
    ).toEqual({ kind: 'lost' });
  });
  it('aal1 needing aal2 but no listed factor is lost, not a crash', async () => {
    const { client } = fake({ levels: { currentLevel: 'aal1', nextLevel: 'aal2' } });
    expect(await adminStep(client)).toEqual({ kind: 'lost' });
  });
});

describe('an account that is not listed', () => {
  it('never sees setup or the code box, and the factor check is not even made', async () => {
    const levels = { currentLevel: 'aal1', nextLevel: 'aal1' };
    for (const listed of [false, 'error'] as const) {
      const none = fake({ listed, levels });
      const no = { kind: listed === false ? 'lost' : 'failed' };
      expect(await adminStep(none.client)).toEqual(no);
      const has = fake({
        listed,
        levels: { currentLevel: 'aal1', nextLevel: 'aal2' },
        verified: ['f1'],
      });
      expect(await adminStep(has.client)).toEqual(no);
      expect(has.mfa.getAuthenticatorAssuranceLevel).not.toHaveBeenCalled();
    }
  });
});

describe('verifyCode', () => {
  it('a right code verifies, then refreshes the session', async () => {
    const { client, mfa, refreshSession } = fake();
    expect(await verifyCode(client, 'f1', '123456')).toBe(true);
    expect(mfa.challengeAndVerify).toHaveBeenCalledWith({ factorId: 'f1', code: '123456' });
    expect(refreshSession).toHaveBeenCalledTimes(1);
  });
  it('a right code is still true when the refresh fails; adminStep decides', async () => {
    const { client, refreshSession } = fake();
    refreshSession.mockResolvedValueOnce({ data: {}, error: { message: 'x' } } as never);
    expect(await verifyCode(client, 'f1', '123456')).toBe(true);
  });
  it('a wrong code is false and does not refresh', async () => {
    const { client, refreshSession } = fake({ verifyError: true });
    expect(await verifyCode(client, 'f1', '123456')).toBe(false);
    expect(refreshSession).not.toHaveBeenCalled();
  });
  it('a malformed code never reaches the server', async () => {
    const { client, mfa } = fake();
    for (const code of ['', '12345', '1234567', 'abcdef', '12 456']) {
      expect(await verifyCode(client, 'f1', code)).toBe(false);
    }
    expect(mfa.challengeAndVerify).not.toHaveBeenCalled();
  });
});

describe('startEnroll', () => {
  it('removes an unverified leftover before enrolling, and keeps a verified factor', async () => {
    const { client, mfa } = fake({ verified: ['v'], unverified: ['old'] });
    expect(await startEnroll(client)).toEqual({
      factorId: 'new',
      qr: 'data:image/svg+xml;utf-8,<svg/>',
      secret: 'ABCD',
    });
    expect(mfa.unenroll).toHaveBeenCalledTimes(1);
    expect(mfa.unenroll).toHaveBeenCalledWith({ factorId: 'old' });
  });
  it('a failed enroll is null', async () => {
    const { client, mfa } = fake();
    mfa.enroll.mockResolvedValueOnce({ data: null, error: { message: 'x' } } as never);
    expect(await startEnroll(client)).toBeNull();
  });
});

describe('the screens', () => {
  const LOST = <p>Lost?</p>;
  // That a right code calls onDone and the sheet then shows the sections is the e2e 'a right code opens the tabs'.
  it('the code step is a labelled one-time-code box in a sheet body, not a page', () => {
    const html = renderToStaticMarkup(
      <AdminView
        step={{ kind: 'code', factorId: 'f' }}
        lost={LOST}
        client={fake().client}
        onStep={() => {}}
      />,
    );
    expect(html).toContain('6-digit code');
    expect(html).toContain('inputMode="numeric"');
    expect(html).toContain('autoComplete="one-time-code"');
    expect(html).not.toContain('tablist');
    expect(html).toContain('admin-mfa__button');
    expect(html).not.toContain('auth__');
    // The sheet's title names the room; the step keeps only a hidden heading.
    expect(html).toContain('<h1 class="visually-hidden">Admin</h1>');
  });
  it('setup shows the QR with alt text, the secret as text and the second-device line', () => {
    const html = renderToStaticMarkup(
      <EnrollView
        enrollment={{ factorId: 'n', qr: 'data:image/svg+xml;utf-8,<svg/>', secret: 'ABCD' }}
        busy={false}
        message={null}
        onSubmit={async () => true}
      />,
    );
    expect(html).toMatch(/<img src="data:image[^>]*alt="QR code/);
    expect(html).toContain('<code>ABCD</code>');
    expect(html).toContain('second authenticator on another device');
  });
  it('a wrong-code message is an alert', () => {
    const html = renderToStaticMarkup(
      <CodeForm
        intro="x"
        busy={false}
        message="That code didn’t work."
        onSubmit={async () => true}
      />,
    );
    expect(html).toContain('role="alert"');
  });
});

describe('verifyCode answered late (#1191)', () => {
  it('stores nothing after a sign-out, and says it didn’t work', async () => {
    const KEY = 'sb-127-auth-token';
    const session = JSON.stringify({ user: { id: 'A' } });
    const stored = new Map([[KEY, session]]);
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => stored.get(k) ?? null,
      setItem: (k: string, v: string) => void stored.set(k, v),
      removeItem: (k: string) => void stored.delete(k),
      get length() {
        return stored.size;
      },
      key: (n: number) => [...stored.keys()][n] ?? null,
    });
    const { client, mfa, refreshSession } = fake();
    mfa.challengeAndVerify.mockImplementationOnce(async () => {
      stored.clear(); // signed out in another tab meanwhile
      deviceStorage()?.setItem(KEY, session); // as auth-js stores what it was answered
      return { data: {}, error: null };
    });
    expect(await verifyCode(client, 'f1', '123456')).toBe(false);
    expect(refreshSession).not.toHaveBeenCalled();
    expect(stored.has(KEY)).toBe(false);
  });
});

describe('a keeper check that hangs', () => {
  afterEach(() => vi.useRealTimers());
  it('gives up after the room’s time limit, and lets nobody in (#1415)', async () => {
    vi.useFakeTimers();
    const rpc = vi.fn(() => new Promise<never>(() => {}));
    let step: unknown = 'still knocking';
    void adminStep({ rpc } as unknown as MfaClient).then((s) => (step = s));
    await vi.advanceTimersByTimeAsync(WAIT_MS - 1);
    expect(rpc).toHaveBeenCalledWith('is_admin');
    expect(step).toBe('still knocking');
    await vi.advanceTimersByTimeAsync(1);
    expect(step).toEqual({ kind: 'failed' });
  });
});
