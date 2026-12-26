// The form over whatever the player is doing (#1555): mounted once, last in App, and opened by any
// MessageIcon. Settings keeps its own row, with the answers (Report.tsx).
import { useEffect, useId, useRef, useState } from 'react';
import { supabase } from '../auth/supabase.ts';
import { reportError } from '../errorReport.ts';
import { fetchAhead } from '../placeCode.ts';
import { useDialogFocus } from '../player/useDialogFocus.ts';
import { useBackStep, useBackTidy } from '../ui/backStep.ts';
import { Button } from '../ui/Button.tsx';
import { FailedCard } from '../ui/FailedCard.tsx';
import '../ui/panel.css';
import type { Client } from './api.ts';
import { board, fetchBoard } from './boardPart.ts';
import { fitKeyboard, holdLesson } from './hold.ts';
import { lastPlace } from './lastPlace.ts';
import { setMessageOpen, useMessageOpen } from './open.ts';

/** After the page's own reads and pictures (ADR 0071), so the first press opens at once. */
const QUIET_MS = 2000;

export function MessageForm({ client = supabase }: { client?: Client | null }) {
  const open = useMessageOpen();
  useBackTidy();
  /** Set while the form couldn't be had: how often, and the icon that asked. */
  const [lost, setLost] = useState<{ tries: number; from: HTMLElement | null } | null>(null);
  useEffect(() => {
    if (!client) return;
    const timer = setTimeout(() => {
      // Safari has no requestIdleCallback.
      if ('requestIdleCallback' in window) window.requestIdleCallback(() => fetchAhead(fetchBoard));
      else fetchAhead(fetchBoard);
    }, QUIET_MS);
    return () => clearTimeout(timer);
  }, [client]);
  if (!client) return null;
  if (open)
    return (
      <Form
        client={client}
        arrived={() => setLost(null)}
        failed={(from) => {
          setLost((was) => ({ tries: was ? was.tries + 1 : 0, from }));
          close();
        }}
      />
    );
  if (!lost) return null;
  return (
    <div className="message-lost wood-board">
      <FailedCard
        className="panel__note"
        retry={{
          tries: lost.tries,
          again: () => {
            lost.from?.focus();
            setMessageOpen(true);
          },
        }}
      >
        The message form couldn’t open.
      </FailedCard>
      <Button
        kind="plain"
        onClick={() => {
          lost.from?.focus();
          setLost(null);
        }}
      >
        Close
      </Button>
    </div>
  );
}

const close = () => setMessageOpen(false);

function Form({
  client,
  arrived,
  failed,
}: {
  client: Client;
  arrived: () => void;
  failed: (from: HTMLElement | null) => void;
}) {
  const [Board, setBoard] = useState(board);
  // The icon, before the board takes the focus from it.
  const [from] = useState(() => (globalThis.document?.activeElement ?? null) as HTMLElement | null);
  // Where it was opened: what the line says is what is sent.
  const [place] = useState(lastPlace);
  const dialog = useDialogFocus<HTMLDivElement>();
  const back = useRef<HTMLDivElement>(null);
  const id = useId();
  useBackStep(() => {
    close();
    return false;
  });
  // From the press, not from when the form arrives.
  useEffect(() => holdLesson(document), []);
  useEffect(() => {
    if (Board) return arrived();
    let waiting = true;
    fetchBoard().then(
      (got) => waiting && setBoard(() => got),
      (e: unknown) => {
        console.error('Waymark: the message form didn’t load', e);
        reportError(e);
        if (waiting) failed(from);
      },
    );
    // Closed meanwhile: what arrives opens nothing.
    return () => {
      waiting = false;
    };
    // Asked once for this opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Board]);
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
        ref={dialog}
        className="dialog__board wood-board message__board"
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
      >
        <h2 id={id} className="dialog__title">
          Report a problem or send an idea
        </h2>
        {Board ? (
          <Board client={client} place={place} close={close} />
        ) : (
          <>
            <p className="panel__note" role="status">
              Opening…
            </p>
            <Button kind="plain" onClick={close}>
              Close
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
