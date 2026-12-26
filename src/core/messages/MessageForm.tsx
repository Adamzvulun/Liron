// The form over whatever the player is doing (#1555): mounted once, last in App, and opened by any
// MessageIcon. Settings keeps its own row, with the answers (Report.tsx).
import { useEffect, useId, useRef, useState } from 'react';
import { supabase } from '../auth/supabase.ts';
import { reportError } from '../errorReport.ts';
import { fetchAhead } from '../placeCode.ts';
import { useDialogFocus } from '../player/useDialogFocus.ts';
import { useBackStep, useBackTidy } from '../ui/backStep.ts';
import { Button } from '../ui/Button.tsx';
import { Reload } from '../ui/Reload.tsx';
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
  /** Times the form’s file didn’t load, kept from one opening to the next. */
  const [failures, setFailures] = useState(0);
  useEffect(() => {
    if (!client) return;
    const timer = setTimeout(() => {
      // Safari has no requestIdleCallback.
      if ('requestIdleCallback' in window) window.requestIdleCallback(() => fetchAhead(fetchBoard));
      else fetchAhead(fetchBoard);
    }, QUIET_MS);
    return () => clearTimeout(timer);
  }, [client]);
  if (!open || !client) return null;
  return <Form client={client} failures={failures} failed={() => setFailures((n) => n + 1)} />;
}

const close = () => setMessageOpen(false);

function Form({
  client,
  failures,
  failed,
}: {
  client: Client;
  failures: number;
  failed: () => void;
}) {
  const [Board, setBoard] = useState(board);
  const [lost, setLost] = useState(false);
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
    if (Board || lost) return;
    let waiting = true;
    fetchBoard().then(
      (got) => waiting && setBoard(() => got),
      (e: unknown) => {
        console.error('Waymark: the message form didn’t load', e);
        reportError(e);
        if (!waiting) return;
        setLost(true);
        failed();
      },
    );
    // Closed meanwhile: what arrives opens nothing.
    return () => {
      waiting = false;
    };
    // Asked once for each try.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Board, lost]);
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
            {/* One line that stays, so what it comes to say is read out. */}
            <p className="panel__note" role="status">
              {lost ? 'The message form couldn’t open. Check your connection. ' : 'Opening…'}
              {/* A release since this page loaded has other files: only a reload finds them. */}
              {lost && failures > 1 && <Reload />}
            </p>
            {lost && <Button onClick={() => setLost(false)}>Try again</Button>}
            <Button kind="plain" onClick={close}>
              Close
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
