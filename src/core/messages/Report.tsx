import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../auth/supabase.ts';
import { OpenRow } from '../player/SettingsRows.tsx';
import { Button } from '../ui/Button.tsx';
import '../ui/panel.css';
import { answeredLine, day, myMessages, type Client, type Message } from './api.ts';
import { putAway, submitDraft, useDraft } from './draft.ts';
import { Fields } from './Fields.tsx';
import { said } from './said.ts';
import { lastVisited } from './lastPlace.ts';
import './messages.css';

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
        <Fields kind={kind} words={words} />
        <p className="panel__note">
          Sent with your name, the last place you visited ({lastVisited()}), the version (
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
