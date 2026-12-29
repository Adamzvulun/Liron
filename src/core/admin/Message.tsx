import { LoadFailed } from './LoadFailed.tsx';
import { useEffect, useRef, useState } from 'react';
import type { Db } from '../auth/db.ts';
import { supabase } from '../auth/supabase.ts';
import { board, post, send, type Board } from './messageApi.ts';
import { dayText } from './players.ts';
import { SIGNED_OUT, trouble, waiting } from './noAnswer.ts';
import { SignInAgain } from './SignInAgain.tsx';
import { leavesAsked, useDraft } from './draft.ts';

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
  upEarlier: 'Your earlier message is on the board, so nothing more was sent.',
  notUp: 'No answer, and your message isn’t on the board. You can post it again.',
  maybeUp: 'No answer. The message may be up. Post checks the board before it sends again.',
  maybeCleared: 'No answer. The message may have been cleared.',
};
const GOOD: Note[] = ['posted', 'cleared', 'up', 'upEarlier'];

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
  up,
  replacing,
  onReread,
  onReplace,
  onKeepUp,
}: {
  /** The message on the board; 'error' when it couldn’t be read. */
  up?: Board | null | 'error';
  /** Post is being asked about: it would replace what is up, or may. */
  replacing?: 'up' | 'unread' | null;
  onReread?: () => void;
  onReplace?: () => void;
  onKeepUp?: () => void;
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
      {up === 'error' ? (
        <LoadFailed onRetry={onReread}>Couldn’t read the message that is up.</LoadFailed>
      ) : (
        up && (
          <p className="admin-message__up">
            <b>On the board now{up.until && `, until ${dayText(up.until)}`}:</b>{' '}
            <span dir="auto">{up.text}</span>
          </p>
        )
      )}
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
        {replacing ? (
          <>
            <span id="msg-post-ask">
              {replacing === 'up'
                ? 'Replace the message that is up?'
                : 'Couldn’t read the board. Post anyway, replacing any message that is up?'}
            </span>
            <button
              type="button"
              className="admin__tab"
              aria-describedby="msg-post-ask"
              // Days may have been changed since Post was pressed.
              disabled={!ok}
              onClick={onReplace}
            >
              Yes, post
            </button>
            <button
              id="msg-post-keep"
              type="button"
              className="admin__tab"
              aria-describedby="msg-post-ask"
              onClick={onKeepUp}
            >
              Keep
            </button>
          </>
        ) : (
          <button
            id="msg-post"
            type="button"
            className="admin__tab admin__tab--go"
            disabled={!ok}
            // Not `disabled` while it waits, so the keyboard’s place stays.
            aria-disabled={busy || undefined}
            onClick={onPost}
          >
            Post
          </button>
        )}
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
  // What is on its way. Only that is not a draft: × asks before the send, and for what is typed since.
  const [sent, setSent] = useState<string | null>(null);
  // Sent with no answer: it may be up, so “hasn’t been sent” can’t be said of it.
  const [unsure, setUnsure] = useState('');
  // Known to be up: not unsent either, though the box stays when only Days changed.
  const [posted, setPosted] = useState('');
  const said = text.trim();
  useDraft('message', said !== '' && sent !== text && posted !== said, unsure === said);
  // The boxes as they are now, for an answer that arrives renders later.
  const latest = useRef({ text, days });
  // The room closed, by “Discard it”: what is still being read sends nothing.
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);
  const maybe = useRef('');
  // Clear and its confirm swap places, so focus follows: to Keep, and back to Clear.
  const [focus, setFocus] = useState<string | null>(null);
  const [replacing, setReplacing] = useState<'up' | 'unread' | null>(null);
  useEffect(() => {
    if (focus) document.getElementById(focus)?.focus();
  }, [focus, asking, replacing]);
  const [up, setUp] = useState<Board | null | 'error'>(null);
  // Read again after each call, and on Try again.
  const [reads, setReads] = useState(0);
  useEffect(() => {
    if (!client) return;
    let live = true;
    board(client, waiting()).then(
      (b) => live && setUp(b),
      (e: unknown) => {
        console.warn('message: reading the board', e);
        if (live) setUp('error');
      },
    );
    return () => {
      live = false;
    };
  }, [client, reads]);
  const ask = (yes: boolean) => {
    setAsking(yes);
    // One question at a time: two would each have a “Keep”.
    if (yes) setReplacing(null);
    setFocus(yes ? 'msg-keep' : 'msg-clear');
  };
  const run = (call: (c: Client) => Promise<Note>) => {
    if (!client || busy) return; // a double tap sends once
    setBusy(true);
    setNote(null);
    setAsking(false);
    void call(client)
      .then((n) => {
        // “This message” is only said of what the box still holds.
        setNote(n === 'up' && latest.current.text !== text ? 'upEarlier' : n);
        // By the outcome: “may be up” only while the board couldn’t tell.
        if (n === 'maybeUp') setUnsure(text.trim());
        else if (n === 'notUp' || n === 'up' || n === 'posted' || n === 'cleared') setUnsure('');
        if (n === 'up' || n === 'posted') setPosted(text.trim());
        else if (n === 'cleared' || n === 'maybeCleared') setPosted('');
        if (n !== 'posted' && n !== 'up') return;
        // Changed since the press: not what was posted, so it stays.
        if (latest.current.text !== text || latest.current.days !== days) return;
        // Post goes off with its text gone: its focus moves to Clear, which stays.
        if (document.activeElement?.textContent === 'Post')
          document.getElementById('msg-clear')?.focus();
        latest.current.text = '';
        setText('');
      })
      .finally(() => {
        setBusy(false);
        setSent(null);
        setReads((n) => n + 1);
      });
  };
  /** True until the keeper asks to leave, or has left, after this press. */
  const stillWanted = () => {
    const at = leavesAsked();
    return () => !gone.current && leavesAsked() === at;
  };
  const postIt = (c: Client, wanted = stillWanted()) =>
    post(c, text, Number(days), maybe, () => {
      if (!wanted()) return false;
      setSent(text);
      return true;
    });
  // The board is read at the press: another device may have posted since the room opened.
  const askFirst = async (c: Client) => {
    const said = text.trim();
    const wanted = stillWanted();
    const on = await board(c, waiting()).catch((e: unknown) => {
      console.warn('message: reading the board', e);
      const why = trouble(e instanceof Error ? e.message : '');
      return why === 'signedOut' ? why : ('unread' as const);
    });
    // Asked to leave meanwhile: no question of ours either, over that one.
    if (!wanted()) return null;
    if (on === 'signedOut') return on;
    // Our own unanswered post: nothing is sent while the board can’t show whether it is up.
    if (on === 'unread' && maybe.current === said) return 'maybeUp';
    // Nothing to replace, or our own is there: `post` settles that one and sends nothing.
    if (on === null || (on !== 'unread' && maybe.current === said && on.text.trim() === said))
      return postIt(c, wanted);
    setAsking(false); // Clear may have been pressed while the board was read
    setReplacing(on === 'unread' ? 'unread' : 'up');
    setFocus('msg-post-keep');
    return null;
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
      up={up}
      replacing={replacing}
      onReread={() => {
        setUp(null);
        setReads((n) => n + 1);
      }}
      onReplace={() => {
        if (busy) return;
        setReplacing(null);
        setFocus('msg-post');
        run((c) => postIt(c));
      }}
      onKeepUp={() => {
        setReplacing(null);
        // Post is off with Days out of range, and takes no focus: Days does.
        const n = Number(days);
        setFocus(Number.isInteger(n) && n >= 1 && n <= MAX_DAYS ? 'msg-post' : 'msg-days');
      }}
      onText={(t) => {
        latest.current.text = t;
        setText(t);
        // Typed since: “This message” would now mean the new words.
        setNote((n) => (n === 'up' ? null : n));
        setReplacing(null);
      }}
      onDays={(d) => {
        latest.current.days = d;
        setDays(d);
      }}
      onPost={() => run(askFirst)}
      onAsk={ask}
      onClear={clear}
    />
  );
}
