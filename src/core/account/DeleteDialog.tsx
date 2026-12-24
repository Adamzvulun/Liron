import { useId, useState } from 'react';
import { PasswordField } from '../auth/PasswordField.tsx';
import { useDialogFocus } from '../player/useDialogFocus.ts';
import { Button } from '../ui/Button.tsx';
import '../ui/panel.css';
import { DELETE_WORD, deleteWordOk } from './account.ts';
import './account.css';

/** What Settings' last rows do; absent where there is no database. */
export interface AccountSource {
  /** Saves the player's data as a file; resolves false if it couldn't. */
  download: () => Promise<boolean>;
  /** Deletes the account after the password; resolves to null once gone, else what to tell the player. */
  remove: (password: string) => Promise<string | null>;
}

/** A message that has just arrived, brought into view (#1209): large text or a short screen. */
const inView = (el: HTMLElement | null) => el?.scrollIntoView({ block: 'nearest' });

/** Deleting the account (#500): what goes, your data first, then the password and a word. */
export function DeleteDialog({ source, onClose }: { source: AccountSource; onClose: () => void }) {
  // The dialog itself, not a button: long words would open scrolled past its title (#1209).
  const board = useDialogFocus<HTMLDivElement>();
  const titleId = useId();
  const [password, setPassword] = useState('');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [status, setStatus] = useState('');
  const [unsaved, setUnsaved] = useState(false);
  const ready = password !== '' && deleteWordOk(typed) && !busy;
  const [saving, setSaving] = useState(false);
  const keep = async () => {
    setSaving(true);
    // Cleared first, so the same answer twice comes into view twice.
    setSaved(false);
    setUnsaved(false);
    const ok = await source.download();
    setSaving(false);
    setSaved(ok);
    setUnsaved(!ok);
  };
  const remove = async () => {
    setBusy(true);
    setStatus('');
    const refused = await source.remove(password);
    // On success the page starts afresh at the goodbye; only a refusal comes back here.
    if (refused) {
      setBusy(false);
      setStatus(refused);
    }
  };
  return (
    <div
      className="dialog"
      role="presentation"
      onKeyDown={(e) => e.key === 'Escape' && !busy && onClose()}
    >
      <div
        ref={board}
        tabIndex={-1}
        className="dialog__board wood-board delete"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <h2 id={titleId} className="dialog__title">
          Delete your account?
        </h2>
        <p>
          This removes your progress, your room, your notes and chats, your login, and any request
          to join the testing made with your email. Your friends keep their own, and lose you from
          their list. Songs you added, and your fixes and pasted lyrics, stay in the shared songs
          without your name.
        </p>
        <p className="delete__final">
          It is final. There is no undo, and no one can bring it back.
        </p>
        <Button kind="plain" busy={saving} onClick={() => void keep()}>
          {saving ? 'Saving…' : 'Download my data first'}
        </Button>
        <p className="panel__note" role="status">
          {saved && <span ref={inView}>Saved to your downloads.</span>}
        </p>
        {/* Only while there is one, so the form's alert is otherwise the only one. */}
        {unsaved && (
          <p ref={inView} className="panel__note" role="alert">
            Couldn’t save your data. Try again.
          </p>
        )}
        <form
          className="delete__form"
          onSubmit={(e) => {
            e.preventDefault();
            if (ready) void remove();
          }}
        >
          <PasswordField
            label="Your password"
            autoComplete="current-password"
            value={password}
            onChange={setPassword}
            className="delete__field"
          />
          <label className="delete__field">
            Type {DELETE_WORD} to confirm
            <input
              className="panel__input"
              type="text"
              value={typed}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              onChange={(e) => setTyped(e.target.value)}
            />
          </label>
          <span className="panel__note" role="alert">
            {status && <span ref={inView}>{status}</span>}
          </span>
          <div className="delete__buttons">
            <Button type="submit" kind="danger" disabled={!ready}>
              {busy ? 'Deleting…' : 'Delete my account for good'}
            </Button>
            <Button kind="plain" disabled={busy} onClick={onClose}>
              Keep my account
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
