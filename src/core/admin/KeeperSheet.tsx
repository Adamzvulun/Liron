import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import type { MfaClient } from './mfa.ts';
import type { ServicesSource } from '../services.ts';
import { useDoublePress } from '../player/useDialogFocus.ts';
import { holdBack, navigate, useHistoryState, usePath } from '../router.ts';
import { ADMIN_PATH } from './path.ts';
import { hasDraft, levelOf, RoomBack } from './room.ts';
import { LeaveQuestion } from './LeaveQuestion.tsx';
import './keeper.css';

const Admin = lazy(() => import('./Admin.tsx').then((m) => ({ default: m.Admin })));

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
  const level = levelOf(useHistoryState(), path);
  const at = useRef(level);
  useEffect(() => {
    at.current = level;
  }, [level]);
  /** The level the keeper asked to leave for, while the question is up. */
  const [asking, setAsking] = useState<0 | 1 | null>(null);
  /** A step of our own is under way: 'leaving', or the level a Back was undone to ask about. */
  const going = useRef<'leaving' | 0 | 1 | null>(null);
  const drops = (to: number) => hasDraft(to === 0 ? undefined : 'gift');
  const leave = (to: 0 | 1) => {
    if (going.current !== null || at.current <= to) return;
    // At /admin the room has no entry of its own to step off: the square takes its place.
    const swap = to === 0 && window.location.pathname === ADMIN_PATH;
    const steps = at.current - (swap ? 1 : to);
    const square = () => navigate('/', { replace: true });
    if (steps === 0) return square();
    going.current = 'leaving';
    if (swap) window.addEventListener('popstate', square, { once: true });
    window.history.go(-steps);
  };
  const ask = (to: 0 | 1) => (drops(to) ? setAsking(to) : leave(to));
  useEffect(
    () =>
      holdBack(() => {
        const to = levelOf(window.history.state, window.location.pathname);
        const from = at.current;
        const was = going.current;
        going.current = null;
        if (was === 'leaving') return false;
        if (was !== null) {
          // Only now: a redraw before the step forward would read the other entry.
          setAsking(was);
          return true;
        }
        if (to >= from || !drops(to)) return false;
        // Step forward again, so nothing typed is unmounted.
        going.current = to as 0 | 1;
        window.history.go(from - to);
        return true;
      }),
    [],
  );
  const onKey = (e: KeyboardEvent) => {
    guard.onKeyDown(e);
    if (e.key === 'Escape') {
      e.stopPropagation();
      if (!e.repeat) ask(0);
      return;
    }
    if (e.key !== 'Tab') return;
    const all = [...(sheet.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].filter(
      (el) => !el.closest('[hidden]') && el.tabIndex >= 0,
    );
    const first = all[0];
    const last = all[all.length - 1];
    if (!first || !last) return;
    const at = document.activeElement;
    // The sheet itself, focused by a click on its words, is no place in the order.
    const outside = at === sheet.current || !sheet.current?.contains(at);
    if (e.shiftKey && (at === first || outside)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (at === last || outside)) {
      e.preventDefault();
      first.focus();
    }
  };
  return (
    <>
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
          <Suspense fallback={<p className="place__loading">Knocking at the door…</p>}>
            <RoomBack.Provider value={() => ask(1)}>
              <Admin client={client} lost={lost} services={services} />
            </RoomBack.Provider>
          </Suspense>
        </div>
      </div>
      {asking !== null && (
        <LeaveQuestion
          onKeep={() => setAsking(null)}
          onDrop={() => {
            setAsking(null);
            leave(asking);
          }}
        />
      )}
    </>
  );
}
