import type { Session } from '@supabase/auth-js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { claimOf, endKept, isBehind, isSwitching, readOther, switched } from './accounts.ts';
import { isPageAccount, leftBehind } from './pageAccount.ts';
import { passwordWanted, switchedUnder, wantPassword } from './passwordWish.ts';
import { openedByLink, supabase } from './supabase.ts';

export type AuthState =
  | { status: 'loading' }
  | { status: 'signedOut' }
  | { status: 'setPassword'; session: Session }
  | { status: 'signedIn'; session: Session };

/** The looks for a login after hearing of a sign-out, and the ms between them: about a second. */
const LOOKS = 20;
const BETWEEN = 50;

/**
 * Whether the sign-in is the one the link made: its token, or a renewal of it, which keeps the
 * `session_id` (getSession renews first where the device's clock runs ahead).
 */
function fromLink(token: string): boolean {
  const session = openedByLink && claimOf(openedByLink, 'session_id');
  return token === openedByLink || (!!session && claimOf(token, 'session_id') === session);
}

/** Tracks the login state. Links from invite or reset emails lead to the "Set your password" step. */
export function useAuth(): [AuthState, () => void] {
  const [state, setState] = useState<AuthState>({ status: 'loading' });
  // The account this page asks for a password; '' for none.
  const wantsPassword = useRef('');

  useEffect(() => {
    if (!supabase) return;
    let who = ''; // the account this page last showed
    // The account last signed in, shown here or not: the one a later sign-out ends.
    let last = '';
    // Which account the page opens on is what getSession answers, not what another tab says first:
    // an emailed link for someone else may still be on its way in (#1142).
    let opened = false;
    const apply = (session: Session | null) => {
      // Another account than this page's is never shown: the page starts afresh (#1142).
      if (session && !isPageAccount(session.user.id)) return;
      if (session) who = session.user.id;
      if (!session) setState({ status: 'signedOut' });
      else if (wantsPassword.current === session.user.id)
        setState({ status: 'setPassword', session });
      else setState({ status: 'signedIn', session });
    };

    const client = supabase;
    let live = true;
    // Safari's engine can tell of a sign-out some ms before its storage shows it (#1453).
    const signedOut = async () => {
      const gone = last;
      // One kept after this was heard (“Sign in to another account”) isn't what it ends.
      const kept = readOther()?.refresh_token;
      for (let look = 0; look < LOOKS; look++) {
        // Another tab's switch may put the session straight back: then this was no sign-out.
        await switched();
        if (!live || isSwitching()) return;
        const { session } = (await client.auth.getSession()).data;
        if (!session) {
          wantsPassword.current = '';
          if (readOther()?.refresh_token === kept) endKept(gone);
          apply(null);
          return;
        }
        // Someone else is in: a switch, not a sign-out.
        if (gone && session.user.id !== gone) return;
        await new Promise((done) => setTimeout(done, BETWEEN));
      }
    };
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (session) last = session.user.id;
      // auth-js tells every tab of a reset link. One signed in stays where it is; one signed out
      // asks too, in case the link's tab closes before the password is saved (#1440).
      if (event === 'PASSWORD_RECOVERY' && opened && !who && session) {
        wantsPassword.current = session.user.id;
        wantPassword(session.user.id);
      }
      if (event === 'SIGNED_OUT') {
        // This page's own switch reloads by itself.
        if (!isSwitching()) void signedOut().catch((e: unknown) => console.error(e));
        return;
      }
      if (opened) apply(session);
    });
    const open = (session: Session | null) => {
      if (session) last = session.user.id;
      if (session) {
        const id = session.user.id;
        // The link was taken only if it made this sign-in: a failed one asks nothing.
        if (openedByLink && fromLink(session.access_token)) {
          wantsPassword.current = id;
          wantPassword(id);
          // An emailed link is a fresh sign-in: it replaces a copy kept from before. Once, as it
          // opens: a tab left on "Set your password" hears of every later session too (#1111).
          endKept(id);
        } else if (!switchedUnder && passwordWanted(id)) wantsPassword.current = id;
      }
      opened = true;
      apply(session);
    };
    void supabase.auth.getSession().then(
      ({ data: { session } }) => open(session),
      (e: unknown) => {
        console.error('Waymark: reading the sign-in failed', e);
        open(null);
      },
    );
    // Back can bring a page out of the browser's memory, still showing an account that isn't
    // signed in anymore (#1111): only then it starts afresh, so a finished round stays. So does a
    // page left behind, even once the device is back: it can save nothing more (#1146).
    const restored = (e: PageTransitionEvent) => {
      if (e.persisted && (leftBehind() || isBehind(client, who))) window.location.reload();
    };
    window.addEventListener('pageshow', restored);
    return () => {
      live = false;
      data.subscription.unsubscribe();
      window.removeEventListener('pageshow', restored);
    };
  }, []);

  const passwordChosen = useCallback(() => {
    wantsPassword.current = '';
    setState((s) => (s.status === 'setPassword' ? { status: 'signedIn', session: s.session } : s));
  }, []);

  return [state, passwordChosen];
}
