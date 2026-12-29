import { asOwner } from '../auth/accounts.ts';
import type { Db } from '../auth/db.ts';
import { trouble, waiting, within } from './noAnswer.ts';

/** What the /admin page shows: the tabs, the lost page, the code box, or the first-time setup. */
export type Step =
  | { kind: 'tabs' }
  | { kind: 'lost' }
  /** The check got no answer: nothing is known, so nothing is shown but a way to ask again. */
  | { kind: 'failed' }
  | { kind: 'code'; factorId: string }
  | { kind: 'enroll' };

export type MfaClient = Pick<Db, 'rpc'> & {
  auth: Pick<Db['auth'], 'refreshSession'> & {
    mfa: Pick<
      Db['auth']['mfa'],
      | 'getAuthenticatorAssuranceLevel'
      | 'listFactors'
      | 'enroll'
      | 'unenroll'
      | 'challengeAndVerify'
    >;
  };
};

const LOST: Step = { kind: 'lost' };
const FAILED: Step = { kind: 'failed' };

/**
 * The database decides (is_admin is true only at aal2); this only picks what to ask for when it
 * says no. An error is 'failed', never a crash and never a way in. Setup and the code box are offered only to a listed admin (admin_listed).
 */
export function adminStep(client: MfaClient): Promise<Step> {
  const late = waiting();
  // One limit for the whole check: the sign-in calls take no signal of their own.
  return Promise.race([
    askStep(client),
    new Promise<Step>((done) => late.addEventListener('abort', () => done(FAILED))),
  ]);
}

async function askStep(client: MfaClient): Promise<Step> {
  try {
    const { data: yes, error: askError } = await client.rpc('is_admin');
    if (askError) return FAILED;
    if (yes === true) return { kind: 'tabs' };
    // Only a listed account is offered the code screens; everyone else sees the lost page.
    const { data: listed, error: listError } = await client.rpc('admin_listed');
    if (listError) return FAILED;
    if (listed !== true) return LOST;
    const { data, error } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
    if (error || !data) return FAILED;
    if (data.currentLevel === 'aal1' && data.nextLevel === 'aal2') {
      const { data: f, error: e } = await client.auth.mfa.listFactors();
      const id = f?.totp[0]?.id; // totp lists only the verified ones
      if (e) return FAILED;
      return id ? { kind: 'code', factorId: id } : LOST;
    }
    if (data.currentLevel === 'aal1' && data.nextLevel === 'aal1') return { kind: 'enroll' };
    return LOST;
  } catch (e) {
    console.warn('admin: the keeper check', e);
    return FAILED;
  }
}

export interface Enrollment {
  factorId: string;
  qr: string;
  secret: string;
}

/** Supabase keeps an unverified factor forever, and a second enroll would pile up beside it: remove those first. */
export async function startEnroll(client: MfaClient): Promise<Enrollment | null> {
  try {
    const { data: list } = await client.auth.mfa.listFactors();
    for (const f of list?.all ?? []) {
      if (f.factor_type === 'totp' && f.status === 'unverified') {
        await client.auth.mfa.unenroll({ factorId: f.id });
      }
    }
    const { data, error } = await client.auth.mfa.enroll({ factorType: 'totp' });
    if (error || !data) return null;
    return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
  } catch {
    return null;
  }
}

/** 'noAnswer' when nothing came back, so the code was never judged. */
const unheard = (e: unknown) =>
  trouble(
    e instanceof Error || (e && typeof e === 'object') ? String((e as Error).message) : '',
  ) === 'noAnswer'
    ? ('noAnswer' as const)
    : false;

/** True when the code was right (the session is then refreshed to aal2, best effort); a malformed code isn't even sent. */
export async function verifyCode(
  client: MfaClient,
  factorId: string,
  code: string,
): Promise<boolean | 'noAnswer'> {
  if (!/^\d{6}$/.test(code)) return false;
  try {
    const { error } = await within(
      asOwner(() => client.auth.mfa.challengeAndVerify({ factorId, code })),
      waiting(),
    );
    if (error) return unheard(error);
    // The code was right. If the refresh fails, adminStep re-checks and decides; it isn't a wrong code.
    await within(client.auth.refreshSession(), waiting()).catch((e: unknown) =>
      console.warn('mfa: refresh', e),
    );
    return true;
  } catch (e) {
    console.warn('mfa: verify', e);
    return unheard(e);
  }
}
