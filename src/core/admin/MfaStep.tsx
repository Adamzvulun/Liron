import { useEffect, useState, type FormEvent } from 'react';
import { startEnroll, verifyCode, type Enrollment, type MfaClient } from './mfa.ts';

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
  onSubmit: (code: string) => void;
}) {
  const [code, setCode] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit(code.trim());
  };
  return (
    <form className="auth__form" onSubmit={submit}>
      <p className="auth__text auth__text--tight">{intro}</p>
      <label className="auth__label">
        6-digit code
        <input
          className="auth__input"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          required
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
      </label>
      <button className="auth__button" type="submit" disabled={busy}>
        {busy ? 'Checking…' : 'Verify'}
      </button>
      {message && <p role="alert">{message}</p>}
    </form>
  );
}

export function EnrollView(props: {
  enrollment: Enrollment | 'error' | null;
  busy: boolean;
  message: string | null;
  onSubmit: (code: string) => void;
}) {
  const { enrollment } = props;
  if (enrollment === null) return <p className="place__loading">Getting your code ready…</p>;
  if (enrollment === 'error')
    return <p role="alert">Couldn’t set up the code. Reload to try again.</p>;
  return (
    <>
      <img
        src={enrollment.qr}
        alt="QR code to scan with your authenticator app"
        width={200}
        height={200}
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
  useEffect(() => {
    if (factorId) return;
    let live = true;
    void startEnroll(client).then((e) => live && setEnrollment(e ?? 'error'));
    return () => {
      live = false;
    };
  }, [client, factorId]);
  const id = factorId ?? (enrollment && enrollment !== 'error' ? enrollment.factorId : null);
  const submit = async (code: string) => {
    if (busy || !id) return;
    setBusy(true);
    setMessage(null);
    const ok = await verifyCode(client, id, code);
    setBusy(false);
    if (ok) onDone();
    else setMessage(WRONG);
  };
  return (
    <main className="place-screen admin" data-ground="cobble">
      <h1 className="place-screen__title">Admin</h1>
      <div className="admin__panel">
        {factorId ? (
          <CodeForm
            intro="Enter the 6-digit code from your authenticator app."
            busy={busy}
            message={message}
            onSubmit={submit}
          />
        ) : (
          <EnrollView enrollment={enrollment} busy={busy} message={message} onSubmit={submit} />
        )}
      </div>
    </main>
  );
}
