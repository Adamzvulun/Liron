import type { Session } from '@supabase/auth-js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { endKept, isBehind, isSwitching, switched } from './accounts.ts';
import { needsNewPassword } from './config.ts';
import { isPageAccount, leftBehind } from './pageAccount.ts';
import { supabase, waitingLink } from './supabase.ts';

export type AuthState =
  | { status: 'loading' }
  | { status: 'signedOut' }
  | { status: 'setPassword'; session: Session }
  | { status: 'signedIn'; session: Session };

/** Tracks the login state. Links from invite or reset emails lead to the "Set your password" step. */
export function useAuth(): [AuthState, () => void] {
  const [state, setState] = useState<AuthState>({ status: 'loading' });
  // Read once at start-up, before auth-js clears the token fragment from the URL.
  // A link that waited (#1431) may be taken in before this mounts: it was one of those.
  const wantsPassword = useRef(waitingLink !== '' || needsNewPassword(window.location.hash));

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
      else if (wantsPassword.current) setState({ status: 'setPassword', session });
      else setState({ status: 'signedIn', session });
    };

    const client = supabase;
    const signedOut = async () => {
      const gone = last;
      // Another tab's switch may put the session straight back: then this was no sign-out.
      await switched();
      if ((await client.auth.getSession()).data.session) return;
      endKept(gone);
      apply(null);
    };
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (session) last = session.user.id;
      if (event === 'PASSWORD_RECOVERY') wantsPassword.current = true;
      if (event === 'SIGNED_OUT') {
        // This page's own switch reloads by itself.
        if (!isSwitching()) void signedOut().catch((e: unknown) => console.error(e));
        return;
      }
      if (opened) apply(session);
    });
    const open = (session: Session | null) => {
      if (session) last = session.user.id;
      // An emailed link is a fresh sign-in: it replaces a copy kept from before. Once, as it
      // opens: a tab left on "Set your password" hears of every later session too (#1111).
      if (session && wantsPassword.current) endKept(session.user.id);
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
      data.subscription.unsubscribe();
      window.removeEventListener('pageshow', restored);
    };
  }, []);

  const passwordChosen = useCallback(() => {
    wantsPassword.current = false;
    setState((s) => (s.status === 'setPassword' ? { status: 'signedIn', session: s.session } : s));
  }, []);

  return [state, passwordChosen];
}
