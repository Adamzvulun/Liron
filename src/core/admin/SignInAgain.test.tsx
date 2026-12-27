import { expect, it, vi } from 'vitest';
import { SignInAgain } from './SignInAgain.tsx';
import { SIGNED_OUT } from './noAnswer.ts';

const signOutHere = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('../auth/accounts.ts', () => ({ signOutHere }));
vi.mock('../auth/pageAccount.ts', () => ({ pageOwner: () => 'me' }));
vi.mock('../auth/supabase.ts', () => ({ supabase: {} }));

// A sign-in that ran out is not the player leaving: what waits on the device stays (#1698).
it('signs out keeping the rounds that wait', () => {
  SignInAgain({ after: SIGNED_OUT })?.props.onClick();
  expect(signOutHere).toHaveBeenCalledWith({}, 'me', true);
});
