import { useEffect, useRef, useState } from 'react';
import type { Db } from '../auth/db.ts';
import { supabase } from '../auth/supabase.ts';
import { post, send } from './messageApi.ts';
import { SIGNED_OUT, trouble, waiting } from './noAnswer.ts';
import { SignInAgain } from './SignInAgain.tsx';
import { useDraft } from './draft.ts';

export const MAX_TEXT = 280;
export const MAX_DAYS = 30;
type Client = Pick<Db, 'rpc' | 'from'>;
type Note = keyof typeof NOTES | null;

const NOTES = {
  posted: 'Posted. Players will see it on the square.',
  cleared: 'Cleared. No message is showing.',
  failed: 'Couldn’t do that. Check the text and days, then try again.',
  signedOut: `${SIGNED_OUT}, so nothing was changed.`,
  up: 'This message is on the board, so nothing more was sent.',
  notUp: 'No answer, and your message isn’t on the board. You can post it again.',
  maybeUp: 'No answer. The message may be up. Post checks the board before it sends again.',
  maybeCleared: 'No answer. The message may have been cleared.',
};
const GOOD: Note[] = ['posted', 'cleared', 'up'];

export function MessageView({
  text,
  days,
  asking,
  note,
  busy = false,
  onText,
  onDays,
  onPost,
  onAsk,
  onClear,
}: {
  text: string;
  days: string;
  asking: boolean;
  note: Note;
  busy?: boolean;
  onText: (t: string) => void;
  onDays: (d: string) => void;
  onPost: () => void;
  onAsk: (asking: boolean) => void;
  onClear: () => void;
}) {
  const used = text.trim().length;
  const ok =
    used >= 1 &&
    used <= MAX_TEXT &&
    Number.isInteger(Number(days)) &&
    Number(days) >= 1 &&
    Number(days) <= MAX_DAYS;
  return (
    <div className="tool">
      <p className="tool__lede">
        One plain-text message to every player, shown on the square until it expires.
      </p>
      <div className="tool__field">
        <label htmlFor="msg-text">Message</label>
        <textarea
          id="msg-text"
          rows={4}
          maxLength={MAX_TEXT}
          value={text}
          aria-describedby="msg-count"
          onChange={(e) => onText(e.target.value)}
        />
      </div>
      <p id="msg-count" className="tool__count" role={used >= 260 ? 'status' : undefined}>
        {used} of {MAX_TEXT} characters
      </p>
      <div className="tool__field">
        <label htmlFor="msg-days">Days to show (1 to {MAX_DAYS})</label>
        <input
          id="msg-days"
          type="number"
          min={1}
          max={MAX_DAYS}
          value={days}
          onChange={(e) => onDays(e.target.value)}
        />
      </div>
      <div className="tool__actions">
        <button
          type="button"
          className="admin__tab admin__tab--go"
          disabled={!ok}
          // Not `disabled` while it waits, so the keyboard’s place stays.
          aria-disabled={busy || undefined}
          onClick={onPost}
        >
          Post
        </button>
        {asking ? (
          <>
            <span role="status">Clear the message for everyone?</span>
            <button id="msg-yes" type="button" className="admin__tab" onClick={onClear}>
              Yes, clear
            </button>
            <button id="msg-keep" type="button" className="admin__tab" onClick={() => onAsk(false)}>
              Keep
            </button>
          </>
        ) : (
          <button id="msg-clear" type="button" className="admin__tab" onClick={() => onAsk(true)}>
            Clear
          </button>
        )}
      </div>
      {note && <p role={GOOD.includes(note) ? 'status' : 'alert'}>{NOTES[note]}</p>}
      <SignInAgain after={note && NOTES[note]} />
    </div>
  );
}

export function Message({ client = supabase }: { client?: Client | null }) {
  const [text, setText] = useState('');
  const [days, setDays] = useState('7');
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const [busy, setBusy] = useState(false);
  useDraft('message', !busy && text.trim() !== '');
  const maybe = useRef('');
  // Clear and its confirm swap places, so focus follows: to Keep, and back to Clear.
  const [focus, setFocus] = useState<string | null>(null);
  useEffect(() => {
    if (focus) document.getElementById(focus)?.focus();
  }, [focus, asking]);
  const ask = (yes: boolean) => {
    setAsking(yes);
    setFocus(yes ? 'msg-keep' : 'msg-clear');
  };
  const run = (call: (c: Client) => Promise<NonNullable<Note>>) => {
    if (!client || busy) return; // a double tap sends once
    setBusy(true);
    setNote(null);
    setAsking(false);
    void call(client)
      .then((n) => {
        setNote(n);
        if (n !== 'posted' && n !== 'up') return;
        // Post goes off with its text gone: its focus moves to Clear, which stays.
        if (document.activeElement?.textContent === 'Post')
          document.getElementById('msg-clear')?.focus();
        setText('');
      })
      .finally(() => setBusy(false));
  };
  const clear = () => {
    if (!client || busy) return;
    setFocus('msg-clear'); // the confirm is about to go
    run((c) =>
      send(c, 'admin_clear_announcement', undefined, waiting()).then(
        () => {
          maybe.current = '';
          return 'cleared' as const;
        },
        (e: unknown) => {
          console.warn('message: clear', e);
          const why = trouble(e instanceof Error ? e.message : '');
          return why === 'signedOut' ? why : why === 'noAnswer' ? 'maybeCleared' : 'failed';
        },
      ),
    );
  };
  return (
    <MessageView
      text={text}
      days={days}
      asking={asking}
      note={note}
      busy={busy}
      onText={setText}
      onDays={setDays}
      onPost={() => run((c) => post(c, text, Number(days), maybe))}
      onAsk={ask}
      onClear={clear}
    />
  );
}
