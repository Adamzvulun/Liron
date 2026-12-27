import { LoadFailed } from './LoadFailed.tsx';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { startEnroll, verifyCode, type Enrollment, type MfaClient } from './mfa.ts';

const NO_ANSWER = 'No answer. Check your connection and try again.';
const WRONG = 'That code didn’t work. Check the code in your app and try again.';

export function CodeForm({
  intro,
  busy,
  message,
  onSubmit,
}: {
  intro: string;
  busy: boolean;
  message: string | null;
  onSubmit: (code: string) => Promise<boolean | undefined>;
}) {
  const [code, setCode] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    // A refused code leaves focus on the box with the digits selected, ready to retype.
    if ((await onSubmit(code.trim())) === false) {
      input.current?.focus();
      input.current?.select();
    }
  };
  return (
    <form className="admin-mfa__form" onSubmit={submit}>
      <p className="admin-mfa__text">{intro}</p>
      <label className="admin-mfa__label">
        6-digit code
        <input
          ref={input}
          autoFocus
          className="admin-mfa__input"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          required
          value={code}
          // Apps show “123 456”; a maxLength would cut that before the space could go.
          onChange={(e) => setCode(e.target.value.replace(/\s/g, '').slice(0, 6))}
        />
      </label>
      <button className="admin-mfa__button" type="submit" disabled={busy}>
        {busy ? 'Checking…' : 'Verify'}
      </button>
      {message && (
        <p role="alert" className="admin-mfa__alert">
          {message}
        </p>
      )}
    </form>
  );
}

export function EnrollView(props: {
  enrollment: Enrollment | 'error' | null;
  busy: boolean;
  message: string | null;
  onSubmit: (code: string) => Promise<boolean | undefined>;
  onRetry?: () => void;
}) {
  const { enrollment } = props;
  if (enrollment === null) return <p className="place__loading">Getting your code ready…</p>;
  if (enrollment === 'error')
    return <LoadFailed onRetry={props.onRetry}>Couldn’t set up the code.</LoadFailed>;
  return (
    <>
      <img
        src={enrollment.qr}
        alt="QR code to scan with your authenticator app"
        width={200}
        height={200}
        className="admin-mfa__qr"
      />
      <p>
        Can’t scan it? Type this key into your app: <code>{enrollment.secret}</code>
      </p>
      <CodeForm
        intro="Scan the code with an authenticator app, then enter the 6-digit code it shows."
        busy={props.busy}
        message={props.message}
        onSubmit={props.onSubmit}
      />
      <p>Add a second authenticator on another device too: there are no recovery codes.</p>
    </>
  );
}

/** Both screens: asks for the code (or sets up the first factor), then tells the page to look again. */
export function MfaStep({
  client,
  factorId,
  onDone,
}: {
  client: MfaClient;
  factorId: string | null;
  onDone: () => void;
}) {
  const [enrollment, setEnrollment] = useState<Enrollment | 'error' | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const started = useRef(false);
  const enroll = () => void startEnroll(client).then((e) => setEnrollment(e ?? 'error'));
  useEffect(() => {
    if (factorId) return;
    // StrictMode runs this twice in development; a second enroll would remove the first's factor.
    if (started.current) return;
    started.current = true;
    enroll();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- enroll is client's alone
  }, [client, factorId]);
  const id = factorId ?? (enrollment && enrollment !== 'error' ? enrollment.factorId : null);
  const submit = async (code: string) => {
    if (busy || !id) return true;
    setBusy(true);
    setMessage(null);
    const ok = await verifyCode(client, id, code);
    setBusy(false);
    if (ok === true) onDone();
    else setMessage(ok === 'noAnswer' ? NO_ANSWER : WRONG);
    return ok === true;
  };
  return (
    <main className="place-screen admin" data-ground="cobble">
      <h1 className="visually-hidden">Admin</h1>
      <div className="admin__panel admin-mfa">
        {factorId ? (
          <CodeForm
            intro="Enter the 6-digit code from your authenticator app."
            busy={busy}
            message={message}
            onSubmit={submit}
          />
        ) : (
          <EnrollView
            enrollment={enrollment}
            busy={busy}
            message={message}
            onSubmit={submit}
            onRetry={() => {
              setEnrollment(null);
              enroll();
            }}
          />
        )}
      </div>
    </main>
  );
}
