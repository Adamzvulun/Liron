import { useEffect, useState } from 'react';
import type { Db } from '../auth/db.ts';
import { supabase } from '../auth/supabase.ts';
import { send } from './messageApi.ts';
import { useDraft } from './draft.ts';

export const MAX_TEXT = 280;
export const MAX_DAYS = 30;
type Client = Pick<Db, 'rpc'>;
type Note = 'posted' | 'cleared' | 'failed' | null;

const NOTES = {
  posted: 'Posted. Players will see it on the square.',
  cleared: 'Cleared. No message is showing.',
  failed: 'Couldn’t do that. Check the text and days, then try again.',
};

export function MessageView({
  text,
  days,
  asking,
  note,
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
        <button type="button" className="admin__tab admin__tab--go" disabled={!ok} onClick={onPost}>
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
      {note && <p role={note === 'failed' ? 'alert' : 'status'}>{NOTES[note]}</p>}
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
  // Clear and its confirm swap places, so focus follows: to Keep, and back to Clear.
  const [focus, setFocus] = useState<string | null>(null);
  useEffect(() => {
    if (focus) document.getElementById(focus)?.focus();
  }, [focus, asking]);
  const ask = (yes: boolean) => {
    setAsking(yes);
    setFocus(yes ? 'msg-keep' : 'msg-clear');
  };
  const run = (fn: string, args: Record<string, unknown> | undefined, done: Note) => {
    if (!client || busy) return; // a double tap sends once
    setBusy(true);
    setAsking(false);
    setFocus('msg-clear');
    send(client, fn, args)
      .then(() => {
        setNote(done);
        if (done === 'posted') setText('');
      })
      .catch(() => setNote('failed'))
      .finally(() => setBusy(false));
  };
  return (
    <MessageView
      text={text}
      days={days}
      asking={asking}
      note={note}
      onText={setText}
      onDays={setDays}
      onPost={() =>
        run('admin_post_announcement', { p_text: text, p_days: Number(days) }, 'posted')
      }
      onAsk={ask}
      onClear={() => run('admin_clear_announcement', undefined, 'cleared')}
    />
  );
}
