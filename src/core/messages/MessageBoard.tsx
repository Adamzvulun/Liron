// The message form itself (#1555): loaded after the page is up (boardPart.ts), inside MessageForm's
// board, so the first load doesn't carry it.
import { useEffect, useRef } from 'react';
import { Button } from '../ui/Button.tsx';
import type { Client } from './api.ts';
import { fitKeyboard } from './fit.ts';
import { putAway, submitDraft, useDraft } from './draft.ts';
import { Fields } from './Fields.tsx';
import { said } from './said.ts';

export function MessageBoard({
  client,
  place,
  close,
}: {
  client: Client;
  place: string;
  close: () => void;
}) {
  const { kind, words, news } = useDraft();
  // What was said of a send has been seen; a failure and the words stay (draft.ts).
  useEffect(() => () => putAway(), []);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const view = window.visualViewport;
    // The window over the lesson, which is MessageForm’s and already there.
    const el = form.current?.closest<HTMLElement>('.message');
    if (!view || !el) return;
    const fit = () => fitKeyboard(el, view, window.innerHeight);
    const shrunk = () => {
      fit();
      const at = document.activeElement;
      if (at?.matches('textarea, select')) at.scrollIntoView({ block: 'nearest' });
    };
    fit();
    view.addEventListener('resize', shrunk);
    view.addEventListener('scroll', fit);
    return () => {
      view.removeEventListener('resize', shrunk);
      view.removeEventListener('scroll', fit);
    };
  }, []);
  return (
    <form
      ref={form}
      className="settings__form"
      onSubmit={(e) => {
        e.preventDefault();
        void submitDraft(client, place);
      }}
    >
      <Fields kind={kind} words={words} />
      <p className="panel__note">
        Sent with your name, where you are (<strong>{place}</strong>), the version (
        {__APP_VERSION__}), and your browser and window size. Nothing you typed or recorded in a
        lesson goes along. Only Adam, who runs Waymark, reads it.
      </p>
      <div className="dialog__foot message__foot">
        <p className="panel__note message__news" role="status">
          {news === 'sent'
            ? 'Sent. Adam will read it, and any answer appears in Settings.'
            : said(news)}
        </p>
        {/* dialog__go: the gold under the drawn face, which axe can't read. */}
        <Button type="submit" className="dialog__go" busy={news === 'sending'}>
          {news === 'sending' ? 'Sending…' : 'Send'}
        </Button>
        <Button kind="plain" onClick={close}>
          Close
        </Button>
      </div>
    </form>
  );
}
