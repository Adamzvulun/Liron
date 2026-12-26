import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { supabase } from '../auth/supabase.ts';
import { OpenRow } from '../player/SettingsRows.tsx';
import { Button } from '../ui/Button.tsx';
import '../ui/panel.css';
import {
  answeredLine,
  day,
  MAX_WORDS,
  myMessages,
  type Client,
  type Kind,
  type Message,
} from './api.ts';
import { editDraft, putAway, submitDraft, useDraft, type News } from './draft.ts';
import { lastPlace } from './lastPlace.ts';
import './messages.css';

const WORDS = {
  blank: 'Write your message first.',
  sent: 'Sent. Adam will read it, and any answer appears here.',
  failed: 'Couldn’t send it. Try again.',
  limit: 'You’ve sent 5 in the last day. Try again tomorrow.',
  full: 'Waymark has had too many messages today. Try again tomorrow.',
};
const said = (news: News) => (news === '' || news === 'sending' ? '' : WORDS[news]);

/** "Report a problem or send an idea" in Settings (#1515); nothing with no database. */
export function Report({ client = supabase }: { client?: Client | null }) {
  return client && <ReportRow client={client} />;
}

/** What is written is kept in draft.ts: closing the row, or leaving Settings, throws the form away. */
function ReportRow({ client }: { client: Client }) {
  const { kind, words, news, arrived } = useDraft();
  const [messages, setMessages] = useState<Message[]>([]);
  const [unread, setUnread] = useState(false);
  const reads = useRef(0);
  const id = useId();

  const read = useCallback(() => {
    const mine = ++reads.current;
    myMessages(client).then(
      (all) => {
        // An older read that answers late must not take a newer one's place.
        if (mine !== reads.current) return;
        setMessages(all);
        setUnread(false);
      },
      (e: unknown) => {
        console.warn('messages: list', e);
        if (mine === reads.current) setUnread(true);
      },
    );
  }, [client]);
  // Again when one arrives, also one sent from a form that is gone.
  useEffect(() => read(), [read, arrived]);

  return (
    <OpenRow
      title="Report a problem or send an idea"
      note={answeredLine(messages) || 'Only Adam reads it'}
      closedNote={news === 'sending' ? 'Sending…' : said(news)}
      onToggle={(open) => {
        if (open) {
          // Emptied first, so a second failure is read out too.
          setUnread(false);
          read();
          // Closing a part that has said it was sent starts it over.
        } else if (news === 'sent') putAway();
      }}
    >
      <form
        className="settings__form"
        onSubmit={(e) => {
          e.preventDefault();
          void submitDraft(client);
        }}
      >
        <label className="settings__field">
          What is it?
          <select
            className="panel__input"
            value={kind}
            onChange={(e) => editDraft({ kind: e.target.value as Kind })}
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
            dir="auto"
            rows={5}
            maxLength={MAX_WORDS}
            aria-describedby={`${id}-hint ${id}-count`}
            value={words}
            onChange={(e) => editDraft({ words: e.target.value })}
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
      <p className="panel__note" role="status">
        {unread && 'Couldn’t load your messages. Try again later.'}
      </p>
      {messages.length > 0 && <Sent messages={messages} />}
    </OpenRow>
  );
}

/** Words whose first letter is Arabic or Hebrew: as `dir="auto"` reads them. */
const RIGHT_TO_LEFT = /^\P{L}*(?=\p{L})[\p{Script=Arabic}\p{Script=Hebrew}]/u;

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
            <p className="report__words" dir="auto">
              {m.body}
            </p>
            {m.answer && (
              <p className="report__words report__answer">
                <strong>Adam:</strong>{' '}
                <bdi className={RIGHT_TO_LEFT.test(m.answer) ? 'report__rtl' : undefined}>
                  {m.answer}
                </bdi>
              </p>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
