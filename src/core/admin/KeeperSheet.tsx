import { lazy, Suspense, useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import type { MfaClient } from './mfa.ts';
import type { ServicesSource } from '../services.ts';
import './keeper.css';

const Admin = lazy(() => import('./Admin.tsx').then((m) => ({ default: m.Admin })));

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex="0"]';

/**
 * The keeper's room (ADR 0067): a full-screen sheet over the city that hosts the admin steps.
 * Focus starts on the close button and stays inside; Escape and the button call onClose, and the
 * purse puts focus back on its button. Not useDialogFocus: the admin tabs' roving tabindex=-1
 * would count as its first or last stop.
 */
export function KeeperSheet({
  client,
  lost,
  services,
  onClose,
}: {
  client: MfaClient | null;
  lost: ReactNode;
  services?: ServicesSource;
  onClose: () => void;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => {
    sheet.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
  }, []);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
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
    if (e.shiftKey && (at === first || !sheet.current?.contains(at))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (at === last || !sheet.current?.contains(at))) {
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
      onKeyDown={onKey}
    >
      <div className="keeper__head">
        <h2 id="keeper-title" className="keeper__title">
          Keeper’s room
        </h2>
        <button
          type="button"
          className="keeper__close"
          aria-label="Close the keeper’s room"
          data-autofocus
          onClick={onClose}
        >
          ×
        </button>
      </div>
      <div className="keeper__body">
        <Suspense fallback={<p className="place__loading">Knocking at the door…</p>}>
          <Admin client={client} lost={lost} services={services} />
        </Suspense>
      </div>
    </div>
  );
}
