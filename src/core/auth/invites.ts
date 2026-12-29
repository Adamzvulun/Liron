import type { Db } from './db.ts';
import { signInRefused } from './signIn.ts';

// Invite links (ADR 0052): the link an inviter sends, and joining with it. The server side is
// api/join.ts and the database's invite functions (20270110000000_invite_links.sql).

/** Where an invite link leads: the join page, with the code in the fragment (never sent to a server log). */
export const inviteLink = (origin: string, code: string) => `${origin}/join#${code}`;

/** The code in a join page's fragment, or null if there isn't one. */
export function inviteCode(path: string, hash: string): string | null {
  if (!/^\/join\/?$/.test(path)) return null;
  return /^#?([0-9a-f]{64})$/i.exec(hash)?.[1]?.toLowerCase() ?? null;
}

/** Making links, for an inviter's Settings. */
export interface InviteSource {
  /** Whether this player may make links. */
  canInvite(): Promise<boolean>;
  /** Whether this site can make accounts from links (its server has the secret key). */
  ready(): Promise<boolean>;
  /** A new link's code; throws `InviteError` when it can't. */
  make(): Promise<string>;
}

export class InviteError extends Error {
  constructor(readonly reason: 'full' | 'failed') {
    super(`invite ${reason}`);
  }
}

/** Making links through the database's own functions; only an inviter may. */
export const supabaseInvites = (client: Db): InviteSource => ({
  canInvite: async () => {
    const { data, error } = await client.rpc('can_invite');
    return !error && data === true;
  },
  // A code that can't be real: the answer says only whether the server is set up.
  ready: async () => (await checkInvite('0'.repeat(64))).state !== 'not-set-up',
  make: async () => {
    const { data, error } = await client.rpc('make_invite');
    if (error || typeof data !== 'string')
      throw new InviteError(error?.hint === 'full' ? 'full' : 'failed');
    return data;
  },
});

export type InviteState = 'open' | 'closed' | 'not-set-up' | 'failed';
/** A link's state, and the name of whoever sent it (null if they have none, or it's closed). */
export interface InviteCheck {
  state: InviteState;
  from: string | null;
}
export type JoinProblem =
  | 'used'
  | 'email-taken'
  | 'weak-password'
  | 'too-long'
  | 'unsure'
  | 'not-set-up'
  | 'offline'
  | 'failed';

/** How long a check may take before the page offers another try (#1414). Joining has no limit. */
const CHECK_MS = 15_000;

const post = async (body: object, fetchFn: typeof fetch, signal?: AbortSignal) => {
  const res = await fetchFn('/api/join', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  const answer = (await res.json().catch(() => ({}))) as {
    open?: unknown;
    from?: unknown;
    ok?: unknown;
    error?: unknown;
  };
  return { res, answer };
};

/** Whether a link can still be used, and who sent it. */
export async function checkInvite(
  code: string,
  fetchFn: typeof fetch = fetch,
): Promise<InviteCheck> {
  const only = (state: InviteState): InviteCheck => ({ state, from: null });
  try {
    const signal = AbortSignal.timeout(CHECK_MS);
    const { res, answer } = await post({ action: 'check', code }, fetchFn, signal);
    if (answer.error === 'not-set-up') return only('not-set-up');
    if (!res.ok) return only('failed');
    // A body cut off mid-answer reads as empty: that is no “closed”.
    if (answer.open === false) return only('closed');
    if (answer.open !== true) return only('failed');
    const from = typeof answer.from === 'string' ? answer.from.trim().slice(0, 40) : '';
    return { state: 'open', from: from || null };
  } catch {
    return only('failed');
  }
}

const PROBLEMS: readonly JoinProblem[] = [
  'used',
  'email-taken',
  'weak-password',
  'too-long',
  'unsure',
  'not-set-up',
];

/** Makes the account; null when it's made, else what went wrong. */
export async function joinWithInvite(
  join: { code: string; email: string; password: string },
  fetchFn: typeof fetch = fetch,
): Promise<JoinProblem | null> {
  try {
    const { res, answer } = await post({ action: 'join', ...join }, fetchFn);
    if (res.ok && answer.ok === true) return null;
    return PROBLEMS.find((p) => p === answer.error) ?? 'failed';
  } catch (error) {
    console.warn('The join request got no answer', error);
    return 'offline';
  }
}

/** What the join page says for each problem. */
export const JOIN_PROBLEM: Record<JoinProblem, string> = {
  used: 'This invite link has expired or has already been used. Ask for a new one.',
  'email-taken': 'An account with this email already exists. Sign in instead.',
  'weak-password': 'That password is too easy to guess. Try a longer one.',
  'too-long': 'Password is too long. Use a shorter one.',
  unsure:
    'Something went wrong, and your account may have been created. Try signing in with this email and password. If that doesn’t work, ask for a new link.',
  'not-set-up': 'Invites aren’t set up on this site yet.',
  offline: signInRefused({}),
  failed: 'Couldn’t create your account. Try again.',
};
