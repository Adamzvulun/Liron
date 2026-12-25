import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { supabase } from '../auth/supabase.ts';
import { OpenRow } from '../player/SettingsRows.tsx';
import { Button } from '../ui/Button.tsx';
import '../ui/panel.css';
import {
  MAX_WORDS,
  myMessages,
  sender,
  type Client,
  type Kind,
  type Message,
  type Outcome,
} from './api.ts';
import { lastPlace } from './lastPlace.ts';
import './messages.css';

const WORDS = {
  blank: 'Write your message first.',
  sent: 'Sent. Adam will read it, and any answer appears here.',
  failed: 'Couldn’t send it. Try again.',
  limit: 'You’ve sent 5 in the last day. Try again tomorrow.',
  full: 'Waymark has had too many messages today. Try again tomorrow.',
};
type News = Outcome | 'blank' | 'sending' | '';
const said = (news: News) => (news === '' || news === 'sending' ? '' : WORDS[news]);

const day = (at: string) =>
  new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

/** The closed row's line when Adam has answered the message he closed last. */
export function answeredLine(messages: readonly Message[]) {
  let last: Message | undefined;
  for (const m of messages)
    if (m.closed_at && !(last?.closed_at && last.closed_at > m.closed_at)) last = m;
  return last?.answer && last.closed_at ? `Adam answered on ${day(last.closed_at)}` : '';
}

/** "Report a problem or send an idea" in Settings (#1515); nothing with no database. */
export function Report({ client = supabase }: { client?: Client | null }) {
  return client && <ReportRow client={client} />;
}

/** Everything is kept here, not in the form, which closing the row throws away. */
function ReportRow({ client }: { client: Client }) {
  const [send] = useState(() => sender(client));
  const [kind, setKind] = useState<Kind>('bug');
  const [words, setWords] = useState('');
  const [news, setNews] = useState<News>('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [unread, setUnread] = useState(false);
  const reads = useRef(0);
  const id = useId();

  const read = useCallback(() => {
    const mine = ++reads.current;
    setUnread(false);
    myMessages(client).then(
      // An older read that answers late must not take a newer one's place.
      (all) => mine === reads.current && setMessages(all),
      (e: unknown) => {
        console.warn('messages: list', e);
        if (mine === reads.current) setUnread(true);
      },
    );
  }, [client]);
  useEffect(read, [read]);

  const submit = async () => {
    const trimmed = words.trim();
    if (!trimmed) {
      // The second tap of a double tap finds the box just emptied: “Sent” stays said.
      if (news !== 'sent' && news !== 'sending') setNews('blank');
      return;
    }
    const going = send(kind, trimmed, lastPlace());
    setNews('sending');
    const outcome = await going;
    if (!outcome) return;
    setNews(outcome);
    if (outcome !== 'sent') return;
    // Words typed while it was on its way stay.
    setWords((now) => (now.trim() === trimmed ? '' : now));
    read();
  };

  const edited = () => setNews((now) => (now === 'sending' ? now : ''));

  return (
    <OpenRow
      title="Report a problem or send an idea"
      note={answeredLine(messages) || 'Only Adam reads it'}
      closedNote={news === 'sending' ? 'Sending…' : said(news)}
      onToggle={(open) => {
        if (open) read();
        // Closing a part that has said it was sent starts it over.
        else if (news === 'sent') setNews('');
      }}
    >
      <form
        className="settings__form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label className="settings__field">
          What is it?
          <select
            className="panel__input"
            value={kind}
            onChange={(e) => {
              setKind(e.target.value as Kind);
              edited();
            }}
          >
            <option value="bug">Something is broken</option>
            <option value="idea">An idea or a fix</option>
            <option value="other">A complaint or something else</option>
          </select>
        </label>
        <label className="settings__field">
          Your message
          <textarea
            className="panel__input report__box"
            rows={5}
            maxLength={MAX_WORDS}
            aria-describedby={`${id}-hint ${id}-count`}
            value={words}
            onChange={(e) => {
              setWords(e.target.value);
              edited();
            }}
          />
        </label>
        <span id={`${id}-count`} className="panel__note report__count">
          {words.length.toLocaleString('en-US')} / {MAX_WORDS.toLocaleString('en-US')}
        </span>
        <p id={`${id}-hint`} className="panel__note">
          Please leave out passwords and other people’s private details.
        </p>
        <p className="panel__note">
          Sent with your name, the last place you visited ({lastPlace()}), the version (
          {__APP_VERSION__}), and your browser and window size. Only Adam, who runs Waymark, reads
          it.
        </p>
        <Button type="submit" kind="plain" busy={news === 'sending'}>
          {news === 'sending' ? 'Sending…' : 'Send'}
        </Button>
        <p className="panel__note" role="status">
          {said(news)}
        </p>
      </form>
      <p className="panel__note report__unread" role="status">
        {unread && 'Couldn’t load your messages. Try again later.'}
      </p>
      {messages.length > 0 && <Sent messages={messages} />}
    </OpenRow>
  );
}

/** What the player has sent, newest first. The words are text: no HTML, no links. */
export function Sent({ messages }: { messages: readonly Message[] }) {
  return (
    <>
      <h3 className="report__heading">Your messages</h3>
      <ul className="report__list">
        {messages.map((m) => (
          <li key={m.id}>
            <p className="report__meta">
              <time dateTime={m.created_at}>{day(m.created_at)}</time>
              <strong>{m.closed_at ? 'Closed' : 'Waiting'}</strong>
            </p>
            <p className="report__words">{m.body}</p>
            {m.answer && (
              <p className="report__words report__answer">
                <strong>Adam:</strong> {m.answer}
              </p>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
