import { signOutHere } from '../auth/accounts.ts';
import { pageOwner } from '../auth/pageAccount.ts';
import { supabase } from '../auth/supabase.ts';
import { SIGNED_OUT } from './noAnswer.ts';

/** Under words that say the sign-in ran out: the app’s own sign-out, which lands on sign-in. */
export function SignInAgain({ after }: { after: string | null | undefined }) {
  if (!after?.includes(SIGNED_OUT)) return null;
  return (
    <button
      type="button"
      className="admin__tab"
      onClick={() => {
        if (supabase)
          void signOutHere(supabase, pageOwner(), true).catch((e: unknown) =>
            console.error('Waymark: signing out failed', e),
          );
      }}
    >
      Sign in again
    </button>
  );
}
