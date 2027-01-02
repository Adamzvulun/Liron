import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { workElsewhere } from '../staleTab.ts';
import { Button } from '../ui/Button.tsx';
import { Panel } from '../ui/Panel.tsx';
import { isAuthApiError, isAuthRetryableFetchError } from '@supabase/auth-js';
import { passwordTyped, savePassword, signOutHere, signedInId } from './accounts.ts';
import { isPageAccount, pageOwner } from './pageAccount.ts';
import {
  CHECK_MS,
  EXPIRED,
  forgetGateLinkError,
  gateLinkError,
  linkUnchecked,
  passing,
} from './linkError.ts';
import { settings, supabase, waitingBehind } from './supabase.ts';
import { PlacePicture } from '../places/PlacePicture.tsx';
import { useTitle } from '../useTitle.ts';
import { MIN_PASSWORD, passwordProblem, passwordRefused } from './password.ts';
import { PasswordField } from './PasswordField.tsx';
import { signInRefused } from './signIn.ts';
import {
  checkInvite,
  JOIN_PROBLEM,
  joinWithInvite,
  type InviteState,
  type JoinProblem,
} from './invites.ts';
import './auth.css';

/** The gates, shut or open, and one panel in front of them. */
function Gate({
  title,
  open = false,
  titleRef,
  children,
}: {
  title: string;
  open?: boolean;
  titleRef?: Ref<HTMLHeadingElement>;
  children: ReactNode;
}) {
  useTitle(title);
  return (
    <main className="auth behind-window">
      <PlacePicture place={open ? 'gate-open' : 'gate'} />
      <p className="auth__brand wood-board">Waymark</p>
      <Panel as="h1" title={title} titleRef={titleRef} className="auth__panel">
        {children}
      </Panel>
    </main>
  );
}

/** 'busy': the sign-in service answered, but not about the link. */
type LinkFailure = 'offline' | 'busy' | 'expired';

const FAILED: Record<LinkFailure, string> = {
  offline: 'Check your connection and try again.',
  busy: 'Signing in isn’t working just now. Wait a minute, then try again.',
  expired: EXPIRED,
};

/** The browser lock a tab holds while it takes a link in. */
const LINK = 'waymark:link';

/** How long a tab waits for another one’s link: it may hang, as a signed-in `initialize()` has no limit. */
const TURN_MS = 15_000;

/**
 * Runs `run` in one tab at a time, so a second waiting link sees what the first did (#1440).
 * 'stalled', with nothing run, when the other tab takes too long. A browser that refuses the lock
 * runs it anyway.
 */
async function inTurn<T>(run: () => Promise<T>): Promise<T | 'stalled'> {
  const signal = AbortSignal.timeout(TURN_MS);
  try {
    return await navigator.locks.request(LINK, { signal }, run);
  } catch (e) {
    console.error('Waymark: no lock for an emailed link', e);
    return signal.aborted ? 'stalled' : run();
  }
}

/**
 * Asks the sign-in service about the link's token before auth-js does: refused as
 * `session_not_found`, auth-js removes the *stored* session, somebody else's here (#1431).
 */
async function linkFailure(): Promise<LinkFailure | null> {
  if (!settings.ok) return null;
  const { url, publishableKey } = settings.config;
  const token = new URLSearchParams(window.location.hash.slice(1)).get('access_token');
  try {
    const { ok, status } = await fetch(`${url.replace(/\/$/, '')}/auth/v1/user`, {
      headers: { apikey: publishableKey, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(CHECK_MS),
    });
    if (ok) return null;
    console.error('Waymark: an emailed link was refused', status);
    return passing(status) ? 'busy' : 'expired';
  } catch (e) {
    console.error('Waymark: an emailed link couldn’t be checked', e);
    return 'offline';
  }
}

/**
 * In front of an emailed link for another account than the one signed in (#1431): taking it in
 * reloads that account's other tabs, so with work in one of them it asks first, and goes on by
 * itself once that is saved. Until then nothing is stored, and the link's token is only asked about.
 * Once another account has signed in since it began to wait, only a press opens it (#1440).
 */
export function WaitingLinkScreen({
  link,
  wait,
  onOpen,
}: {
  link: string;
  wait: ReactNode;
  onOpen: () => void;
}) {
  // How many other tabs hold work, once it asks.
  const [tabs, setTabs] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<LinkFailure | null>(null);
  const [moved, setMoved] = useState(false);
  const [stalled, setStalled] = useState(false);
  const stuck = useRef(false);
  const going = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const asks = tabs !== null;

  // Another account than this link's and the one it waited behind: the player hasn't been asked.
  const since = useCallback(() => !['', link, waitingBehind].includes(signedInId()), [link]);

  // The one way in, pressed or by itself; `told` once the screen says what it costs since another
  // account signed in, `alone` for a press after another tab stalled: it waits for none. A link that fails must not show the screens of the account still signed in:
  // it was one to set a password, and would set theirs.
  const open = useCallback(
    async (told = false, alone = false) => {
      if (going.current) return;
      going.current = true;
      setBusy(true);
      const other = () => !['', link].includes(signedInId());
      const attempt = async () => {
        if (!told && since()) return 'moved';
        const refused = other() ? await linkFailure() : null;
        if (refused) return refused;
        const answer = await supabase?.auth.initialize();
        if (!answer?.error) return null;
        console.error('Waymark: an emailed link couldn’t be opened', answer.error);
        const e = answer.error;
        if (!other()) return null;
        // No status, no answer: the connection. Not by status alone: auth-js gives a link it
        // can't read a 500.
        if (isAuthRetryableFetchError(e)) return e.status ? 'busy' : 'offline';
        return isAuthApiError(e) && passing(e.status) ? 'busy' : 'expired';
      };
      const failure = await (alone ? attempt() : inTurn(attempt));
      if (failure === 'moved' || failure === 'stalled') {
        going.current = false;
        setBusy(false);
        // From here only a press opens it.
        stuck.current = true;
        if (failure === 'moved') setMoved(true);
        else setStalled(true);
      } else if (failure) setFailed(failure);
      else onOpen();
    },
    [link, onOpen, since],
  );

  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    let seen: string[] = [];
    let checked = false;
    const look = async () => {
      if (since()) return setMoved(true);
      const here = signedInId();
      // A browser that doesn't answer: the first time as if nothing is held, later as last seen.
      const holding = new Set<string>();
      seen = here && here !== link ? await workElsewhere(here, seen, holding) : [];
      if (!live || going.current || stuck.current) return;
      if (!seen.length) return void open();
      if (!checked) {
        // An expired link says so before the player finishes anything for it (#1440). Any other
        // failure may pass by the time it is opened.
        const refused = await linkFailure();
        if (!live || going.current) return;
        checked = true;
        if (refused === 'expired') {
          going.current = true;
          return setFailed(refused);
        }
      }
      // A browser that didn’t answer counts none: the last count stands.
      setTabs((last) => holding.size || last || 0);
      timer = setTimeout(() => void look(), 1000);
    };
    void look();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [link, open, since]);

  const shown = asks || moved || stalled;
  useEffect(() => {
    if (shown || failed) heading.current?.focus();
  }, [shown, failed]);

  if (!shown && !failed) return wait;

  return (
    <Gate title={failed ? 'This link didn’t open' : 'Before you go on'} titleRef={heading}>
      <p className="auth__text">
        This link is for a different account than the one signed in on this device.
      </p>
      {failed ? (
        <div className="auth__form">
          <p className="auth__message auth__message--error" role="alert">
            {FAILED[failed]}
          </p>
          {failed !== 'expired' && (
            <Button onClick={() => window.location.reload()}>Try again</Button>
          )}
          {/* Replaced, so the link's token leaves the address and Back. */}
          <Button kind="quiet" onClick={() => window.location.replace('/')}>
            Stay signed in
          </Button>
        </div>
      ) : (
        <>
          <p className="auth__text" role="alert">
            {moved ? (
              <>
                A different account has signed in on this device while this page waited. Opening
                this link now signs that account out, and anything not saved yet in its tabs is
                lost, such as a new password.
              </>
            ) : stalled ? (
              <>
                Another tab has been opening a link for a while, so this one hasn’t opened yet. Try
                again to open it now, or close that tab first.
              </>
            ) : (
              <>
                Your progress in {(tabs ?? 0) > 1 ? 'other tabs' : 'another tab'} isn’t all saved
                yet, and opening this link now would lose it. Finish any round or chat you have open
                there. It then saves by itself once you’re online, and this page goes on by itself.
              </>
            )}
          </p>
          <Button busy={busy} onClick={() => void open(moved, stalled)}>
            {stalled && !moved ? 'Try again' : 'Open the link anyway'}
          </Button>
        </>
      )}
    </Gate>
  );
}

/** After an account is deleted (#500): a word of thanks, then the way back to the gates. */
export function GoodbyeScreen({ onDone }: { onDone: () => void }) {
  return (
    <Gate title="Goodbye" open>
      <p className="auth__text">
        Your account and everything in it are gone. Thank you for the time you spent here, and safe
        travels.
      </p>
      <Button onClick={onDone}>Back to the gates</Button>
    </Gate>
  );
}

/** Login for invited people only: sign-ups are switched off in Supabase (docs/process/SUPABASE.md). */
export function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  // Signing in, or asking for a reset link: two views of one panel, sharing the email typed.
  // 'back' is 'signin' again: “Try again” takes the keyboard only as the page opens.
  const [view, setView] = useState<'signin' | 'reset' | 'back'>('signin');
  const unchecked = linkUnchecked();
  const uncheckedId = useId();
  // An emailed link that didn't work opened this page (#1414): said until the player goes on.
  const [message, setMessage] = useState<{ kind: 'error' | 'info'; text: string } | null>(() =>
    gateLinkError() ? { kind: 'error', text: gateLinkError() } : null,
  );
  const show = (next: 'signin' | 'reset') => {
    forgetGateLinkError();
    setView(next === 'signin' ? 'back' : next);
    setMessage(null);
  };

  async function signIn(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    forgetGateLinkError();
    setBusy(true);
    setMessage(null);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setBusy(false);
    if (!error) return passwordTyped(data.user.id);
    // Only a refused login means a wrong password; offline or a busy server isn't the player's
    // fault, and shouldn't send them to reset it (review, 2026-11-15).
    setMessage({ kind: 'error', text: signInRefused(error) });
  }

  async function sendLink(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setMessage(null);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: window.location.origin,
    });
    setBusy(false);
    setMessage(
      error
        ? { kind: 'error', text: 'Couldn’t send the email. Try again in a while.' }
        : {
            kind: 'info',
            // Supabase's own mail reaches only the projects' owner (SUPABASE.md), so friends are
            // told who can help instead of waiting for nothing (#324).
            text: 'If an account exists for that email, we’ve sent a password reset link. Didn’t get it within a few minutes? Ask whoever invited you to reset your password.',
          },
    );
  }

  const emailField = (
    <label className="auth__label">
      Email
      <input
        className="panel__input"
        type="email"
        autoComplete="email"
        inputMode="email"
        autoCapitalize="off"
        spellCheck={false}
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
    </label>
  );

  if (view === 'reset') {
    return (
      <Gate title="Reset your password">
        <form className="auth__form" onSubmit={sendLink}>
          <p className="auth__text auth__text--tight">
            Enter your email and we’ll send you a link to reset your password.
          </p>
          {emailField}
          <Button type="submit" busy={busy}>
            {busy ? 'Sending…' : 'Send reset email'}
          </Button>
          {message && <Said message={message} />}
          <Button kind="quiet" busy={busy} onClick={() => show('signin')}>
            Back to sign in
          </Button>
        </form>
      </Gate>
    );
  }

  return (
    <Gate title="Sign in">
      <form className="auth__form" onSubmit={signIn}>
        {/* A link that couldn't be checked is still in the address: a reload tries it (#1917). */}
        {unchecked && (
          <>
            <p id={uncheckedId} className="auth__message auth__message--error" role="alert">
              This link didn’t open. {FAILED[unchecked]}
            </p>
            <Button
              kind="plain"
              autoFocus={view === 'signin'}
              aria-describedby={uncheckedId}
              onClick={() => window.location.reload()}
            >
              Try again
            </Button>
          </>
        )}
        {emailField}
        <PasswordField
          label="Password"
          autoComplete="current-password"
          value={password}
          onChange={setPassword}
        />
        <Button type="submit" busy={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </Button>
        {message && <Said message={message} />}
        <Button kind="quiet" busy={busy} onClick={() => show('reset')}>
          Forgot your password?
        </Button>
        <p className="panel__note">
          New here? Waymark is invite-only. Open the invite link you were sent, or sign in with the
          email and password you were given.
        </p>
      </form>
    </Gate>
  );
}

/** A sign-in or link message, under the button it answers. */
function Said({ message }: { message: { kind: 'error' | 'info'; text: string } }) {
  return (
    <p className={`auth__message auth__message--${message.kind}`} role="status">
      {message.text}
    </p>
  );
}

/** Shown after following an invite or reset link. */
export function SetPasswordScreen({ email, onDone }: { email?: string; onDone: () => void }) {
  const hintId = useId();
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Rounds kept on this device wait for the account (#1698): leaving here gives no warning.
  function signOut() {
    // Another tab may have put someone else on the device: then this page starts afresh (#1142).
    const here = signedInId();
    if (here && !isPageAccount(here)) return;
    if (supabase)
      void signOutHere(supabase, pageOwner(), true).catch((e: unknown) =>
        console.error('Waymark: signing out failed', e),
      );
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    // The same rules, and the same words, as Settings' Password row.
    const problem = passwordProblem(password, again);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    const { error } = await savePassword(supabase, password, true).catch((e: unknown) => {
      console.error('Waymark: saving the password failed', e);
      return { error: { code: undefined } };
    });
    setBusy(false);
    // A password Supabase refuses says why, as Settings does (review, 2026-11-19). Other
    // refusals keep this screen's own words: "sign out and in" means nothing on an invite link.
    if (!error) onDone();
    else if (error.code === 'weak_password' || error.code === 'same_password')
      setError(passwordRefused(error.code));
    else setError('Couldn’t save the password. Try again.');
  }

  return (
    <Gate title="Set your password">
      <form className="auth__form" onSubmit={save}>
        {email && (
          <>
            <p className="auth__text auth__text--tight">
              Enter a new password for <strong className="auth__email">{email}</strong>.
            </p>
            {/* For password managers: the account the new password belongs to. */}
            <input type="email" autoComplete="username" value={email} readOnly hidden />
          </>
        )}
        <PasswordField
          label="New password"
          autoComplete="new-password"
          minLength={MIN_PASSWORD}
          describedBy={hintId}
          value={password}
          onChange={setPassword}
        />
        <p id={hintId} className="panel__note">
          At least {MIN_PASSWORD} characters.
        </p>
        <PasswordField
          label="Confirm password"
          autoComplete="new-password"
          value={again}
          onChange={setAgain}
        />
        <Button type="submit" busy={busy}>
          {busy ? 'Saving…' : 'Save new password'}
        </Button>
        {error && (
          <p className="auth__message auth__message--error" role="status">
            {error}
          </p>
        )}
        {/* The way out for whoever this screen isn’t for. */}
        <Button kind="quiet" busy={busy} onClick={signOut}>
          Sign out
        </Button>
      </form>
    </Gate>
  );
}

/** Leaves the join page for the sign-in screen. */
const toSignIn = () => window.location.assign('/login');

/**
 * A second try says “Checking…” at least this long, so the second of a double tap (500 ms,
 * `useDialogFocus`) finds nothing to press, however fast the answer (#1414).
 */
const RETRY_MS = 500;

/**
 * The page an invite link opens (ADR 0052): the friend chooses their own email and password,
 * the server makes the account, and they're signed in.
 */
export function JoinScreen({ code }: { code: string }) {
  const hintId = useId();
  const [state, setState] = useState<InviteState | 'checking'>('checking');
  const [from, setFrom] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [taken, setTaken] = useState(false);
  const [made, setMade] = useState(false);
  // A try whose answer never came: the account may have been made, and the link used by it.
  const lost = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let live = true;
    const shown = tries ? new Promise((done) => setTimeout(done, RETRY_MS)) : null;
    void Promise.all([checkInvite(code), shown]).then(([check]) => {
      if (!live) return;
      setState(check.state);
      setFrom(check.from);
    });
    return () => {
      live = false;
    };
  }, [code, tries]);

  function tryAgain() {
    // The button goes with the press: the title, which stays, takes the keyboard’s place.
    heading.current?.focus();
    setState('checking');
    setTries(tries + 1);
  }

  async function create(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    const problem = passwordProblem(password, again);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    setTaken(false);
    const refused: JoinProblem | null = await joinWithInvite({
      code,
      email: email.trim(),
      password,
    });
    if (refused) {
      setBusy(false);
      const unsure = refused === 'used' && lost.current;
      if (refused === 'offline') lost.current = true;
      if (refused === 'used' && !unsure) setState('closed');
      else if (refused === 'not-set-up') setState('not-set-up');
      else {
        setError(JOIN_PROBLEM[unsure ? 'unsure' : refused]);
        setTaken(unsure || refused === 'email-taken' || refused === 'unsure');
      }
      return;
    }
    // The account is made: sign in with it, on the square's own address.
    window.history.replaceState(null, '', '/');
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (signInError) {
      // The account is made; only signing in failed (a blip, say). Say so, rather than drop
      // them on an empty sign-in screen thinking the invite failed.
      setBusy(false);
      setMade(true);
    }
  }

  if (made) {
    return (
      <Gate title="Your account is ready" titleRef={heading}>
        <p className="auth__text">
          Sign in with <strong className="auth__email">{email.trim()}</strong> and the password you
          just chose.
        </p>
        <Button onClick={toSignIn}>Sign in</Button>
      </Gate>
    );
  }

  if (state === 'checking') {
    return (
      <Gate title="Create your account" titleRef={heading}>
        <p className="auth__text auth__loading" role="status">
          Checking your invite…
        </p>
      </Gate>
    );
  }
  if (state !== 'open') {
    const text =
      state === 'closed'
        ? JOIN_PROBLEM.used
        : state === 'not-set-up'
          ? JOIN_PROBLEM['not-set-up']
          : 'Couldn’t check your invite. Check your connection and try again.';
    return (
      <Gate
        title={state === 'closed' ? 'Invite link expired' : 'Create your account'}
        titleRef={heading}
      >
        {/* Keyed, so it is a new element after “Checking…” and said again, same words or not. */}
        <p key="said" className="auth__text" role="alert">
          {text}
        </p>
        {state === 'failed' && <Button onClick={tryAgain}>Try again</Button>}
        <Button kind="quiet" onClick={toSignIn}>
          Go to sign in
        </Button>
      </Gate>
    );
  }
  return (
    <Gate title="Create your account" titleRef={heading}>
      <form className="auth__form" onSubmit={create}>
        <p className="auth__text auth__text--tight">
          {from ? (
            <>
              <strong className="auth__email">{from}</strong> invited you to Waymark.
            </>
          ) : (
            'You’ve been invited to Waymark.'
          )}
        </p>
        <label className="auth__label">
          Email
          <input
            className="panel__input"
            type="email"
            autoComplete="username"
            inputMode="email"
            autoCapitalize="off"
            spellCheck={false}
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <PasswordField
          label="Password"
          autoComplete="new-password"
          minLength={MIN_PASSWORD}
          describedBy={hintId}
          value={password}
          onChange={setPassword}
        />
        <p id={hintId} className="panel__note">
          At least {MIN_PASSWORD} characters.
        </p>
        <PasswordField
          label="Confirm password"
          autoComplete="new-password"
          value={again}
          onChange={setAgain}
        />
        <Button type="submit" busy={busy}>
          {busy ? 'Creating account…' : 'Create account'}
        </Button>
        {error && (
          <p className="auth__message auth__message--error" role="status">
            {error}
          </p>
        )}
        <Button kind="quiet" onClick={toSignIn}>
          {taken ? 'Sign in' : 'Already have an account? Sign in'}
        </Button>
      </form>
    </Gate>
  );
}

/** The build has no Supabase settings (e.g. a fresh local checkout without `.env.local`). */
export function NotConfiguredScreen({ missing }: { missing: string[] }) {
  return (
    <Gate title="Not set up yet">
      <p className="auth__text">This copy of Waymark has no login settings. Missing:</p>
      <ul className="auth__text">
        {missing.map((m) => (
          <li key={m}>
            <code>{m}</code>
          </li>
        ))}
      </ul>
      <p className="auth__text">See docs/process/SUPABASE.md.</p>
    </Gate>
  );
}
