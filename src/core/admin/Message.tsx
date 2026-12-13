import { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '../auth/supabase.ts';
import { send } from './messageApi.ts';

export const MAX_TEXT = 280;
export const MAX_DAYS = 30;
type Client = Pick<SupabaseClient, 'rpc'>;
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
  const ok = used >= 1 && used <= MAX_TEXT && Number(days) >= 1 && Number(days) <= MAX_DAYS;
  return (
    <>
      <p>One plain-text message to every player, shown on the square until it expires.</p>
      <p>
        <label htmlFor="msg-text">Message</label>
        <br />
        <textarea
          id="msg-text"
          rows={4}
          maxLength={MAX_TEXT}
          value={text}
          aria-describedby="msg-count"
          onChange={(e) => onText(e.target.value)}
        />
      </p>
      <p id="msg-count">
        {used} of {MAX_TEXT} characters
      </p>
      <p>
        <label htmlFor="msg-days">Days to show (1 to {MAX_DAYS})</label>{' '}
        <input
          id="msg-days"
          type="number"
          min={1}
          max={MAX_DAYS}
          value={days}
          onChange={(e) => onDays(e.target.value)}
        />
      </p>
      <p>
        <button type="button" className="admin__tab" disabled={!ok} onClick={onPost}>
          Post
        </button>{' '}
        {asking ? (
          <>
            <span role="status">Clear the message for everyone?</span>{' '}
            <button type="button" className="admin__tab" onClick={onClear}>
              Yes, clear
            </button>{' '}
            <button type="button" className="admin__tab" onClick={() => onAsk(false)}>
              Keep
            </button>
          </>
        ) : (
          <button type="button" className="admin__tab" onClick={() => onAsk(true)}>
            Clear
          </button>
        )}
      </p>
      {note && <p role={note === 'failed' ? 'alert' : 'status'}>{NOTES[note]}</p>}
    </>
  );
}

export function Message({ client = supabase }: { client?: Client | null }) {
  const [text, setText] = useState('');
  const [days, setDays] = useState('7');
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const [busy, setBusy] = useState(false);
  const run = (fn: string, args: Record<string, unknown> | undefined, done: Note) => {
    if (!client || busy) return; // a double tap sends once
    setBusy(true);
    setAsking(false);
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
      onAsk={setAsking}
      onClear={() => run('admin_clear_announcement', undefined, 'cleared')}
    />
  );
}
