// The form over whatever the player is doing (#1555): mounted once, last in App, and opened by any
// MessageIcon. Settings keeps its own row, with the answers (Report.tsx).
import { useEffect, useId, useRef, useState } from 'react';
import { supabase } from '../auth/supabase.ts';
import { useDialogFocus } from '../player/useDialogFocus.ts';
import { useBackStep, useBackTidy } from '../ui/backStep.ts';
import { Button } from '../ui/Button.tsx';
import '../ui/panel.css';
import type { Client } from './api.ts';
import { putAway, submitDraft, useDraft } from './draft.ts';
import { Fields } from './Fields.tsx';
import { said } from './said.ts';
import { fitKeyboard, holdLesson } from './hold.ts';
import { lastPlace } from './lastPlace.ts';
import { setMessageOpen, useMessageOpen } from './open.ts';

export function MessageForm({ client = supabase }: { client?: Client | null }) {
  const open = useMessageOpen();
  useBackTidy();
  return open && client ? <Form client={client} /> : null;
}

const close = () => setMessageOpen(false);

function Form({ client }: { client: Client }) {
  const { kind, words, news } = useDraft();
  // Where it was opened: what the line says is what is sent.
  const [place] = useState(lastPlace);
  const board = useDialogFocus<HTMLDivElement>();
  const back = useRef<HTMLDivElement>(null);
  const id = useId();
  useBackStep(() => {
    close();
    return false;
  });
  useEffect(() => {
    const release = holdLesson(document);
    return () => {
      release();
      // What was said of a send has been seen; a failure and the words stay (draft.ts).
      putAway();
    };
  }, []);
  useEffect(() => {
    const view = window.visualViewport;
    const el = back.current;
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
    <div
      ref={back}
      className="dialog message"
      role="presentation"
      // So a click beside the board keeps focus in here, where Escape is heard.
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.nativeEvent.isComposing) return;
        // Nothing under the form hears it: its own lists close on Escape too.
        e.stopPropagation();
        if (!e.repeat) close();
      }}
    >
      <div
        ref={board}
        className="dialog__board wood-board message__board"
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
      >
        <h2 id={id} className="dialog__title">
          Report a problem or send an idea
        </h2>
        <form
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
      </div>
    </div>
  );
}
