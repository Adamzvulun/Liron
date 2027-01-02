import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { ErrorBoundary } from '../ErrorBoundary.tsx';
import { lazyAgain } from '../lazyAgain.tsx';
import { adminPart } from './adminPart.ts';
import type { MfaClient } from './mfa.ts';
import type { ServicesSource } from '../services.ts';
import { guardButtons, guardPage, useDoublePress } from '../player/useDialogFocus.ts';
import { navigate, useHistoryState, usePath } from '../router.ts';
import { ADMIN_PATH } from './path.ts';
import { levelOf, RoomContext, type Room } from './room.ts';
import './keeper.css';

const Admin = lazyAgain(
  () => adminPart().then((m) => m.Admin),
  <p className="place__loading">Knocking at the door…</p>,
);

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex="0"]';

/**
 * The keeper's room (ADR 0067): a full-screen sheet over the city that hosts the admin steps.
 * Focus starts on the close button and stays inside; Escape, the button and the browser's Back
 * step out through history (room.ts), asking first where something half-written would be dropped,
 * and the purse puts focus back on its button. Not useDialogFocus: the admin tabs' roving tabindex=-1
 * would count as its first or last stop. Its guard against a doubled press it shares.
 */
export function KeeperSheet({
  client,
  lost,
  services,
}: {
  client: MfaClient | null;
  lost: ReactNode;
  services?: ServicesSource;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const guard = useDoublePress();
  useEffect(() => {
    sheet.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
  }, []);
  const path = usePath();
  const state = useHistoryState();
  const level = levelOf(state, path);
  const atRef = useRef(level);
  // The drawn entry's place in the history; undefined where the browser can't say.
  const entryRef = useRef<number | undefined>(undefined);
  useEffect(() => {
    atRef.current = level;
    entryRef.current = window.navigation?.currentEntry?.index;
    // `state` too: the Back button's menu can jump between two entries of one level.
  }, [level, state]);
  const goingRef = useRef<Room['goingRef']['current']>(null);
  const asksRef = useRef<Room['asksRef']['current']>(null);
  const leave = (to: 0 | 1) => {
    if (goingRef.current !== null || atRef.current <= to) return;
    // At /admin the room has no entry of its own to step off: the square takes its place.
    const swap = to === 0 && window.location.pathname === ADMIN_PATH;
    const steps = atRef.current - (swap ? 1 : to);
    const square = () => navigate('/', { replace: true });
    if (steps === 0) return square();
    goingRef.current = 'leaving';
    // The room shuts a moment from now: the second of a doubled press is already too late for it.
    guardPage();
    if (swap) window.addEventListener('popstate', square, { once: true });
    window.history.go(-steps);
  };
  const ask = (to: 0 | 1) => {
    if (!asksRef.current?.(to)) leave(to);
  };
  const onKey = (e: KeyboardEvent) => {
    // The question is portaled out of the sheet: its keys are its own.
    if (!sheet.current?.contains(e.target as Node)) return;
    guard.onKeyDown(e);
    if (e.key === 'Escape') {
      e.stopPropagation();
      if (!e.repeat) ask(0);
      return;
    }
    if (e.key !== 'Tab') return;
    const all = [...(sheet.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].filter(
      // What CSS hides (the list’s table below 900 px) has no box, and takes no focus.
      (el) => el.getClientRects().length > 0 && el.tabIndex >= 0,
    );
    const first = all[0];
    const last = all[all.length - 1];
    if (!first || !last) return;
    const at = document.activeElement;
    // Whether any stop lies that way: a note that takes focus may stand after the last one.
    const none = (side: number) => !all.some((el) => (at?.compareDocumentPosition(el) ?? 0) & side);
    // The sheet itself, focused by a click on its words, is no place in the order.
    const outside = at === sheet.current || !sheet.current?.contains(at);
    if (e.shiftKey && (outside || none(Node.DOCUMENT_POSITION_PRECEDING))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (outside || none(Node.DOCUMENT_POSITION_FOLLOWING))) {
      e.preventDefault();
      first.focus();
    }
  };
  return (
    <div
      ref={sheet}
      className="keeper"
      role="dialog"
      aria-modal="true"
      aria-labelledby="keeper-title"
      // So a click on its words keeps focus in here, where Escape is heard.
      tabIndex={-1}
      onKeyDown={onKey}
      onKeyUp={guard.onKeyUp}
      // Portals too: the way back and the leaving question.
      onClickCapture={guardButtons}
    >
      <div className="keeper__head">
        {/* An opened player's way back stands here, in the title's place (Players.tsx). */}
        <div id="keeper-back" className="keeper__back" />
        <h2 id="keeper-title" className="keeper__title">
          Keeper’s room
        </h2>
        <button
          type="button"
          className="keeper__close"
          aria-label="Close the keeper’s room"
          data-autofocus
          onClick={() => ask(0)}
        >
          ×
        </button>
      </div>
      <div className="keeper__body">
        <ErrorBoundary inApp within>
          <RoomContext.Provider value={{ atRef, entryRef, goingRef, asksRef, leave, ask }}>
            <Admin client={client} lost={lost} services={services} />
          </RoomContext.Provider>
        </ErrorBoundary>
      </div>
    </div>
  );
}
