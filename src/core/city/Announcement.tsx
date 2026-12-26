import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Db } from '../auth/db.ts';
import { Button } from '../ui/Button.tsx';
import { loadAnnouncement, type Message } from './loadAnnouncement.ts';

const KEY = 'waymark.announcement.closed';

const closedId = () => {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

/** A closable card with the admin's message. The text is plain text: React escapes it. */
export function AnnouncementCard({
  message,
  onClose,
}: {
  message: Message | null;
  onClose: () => void;
}) {
  // Two lines (sideways three); a longer message has More, which opens it in full.
  const text = useRef<HTMLParagraphElement>(null);
  const [long, setLong] = useState(false);
  const [open, setOpen] = useState(false);
  /** When More was pressed, on the clock of an event’s `timeStamp`. */
  const openedAt = useRef(-Infinity);
  useLayoutEffect(() => {
    const el = text.current;
    if (!el || open) return;
    const fit = () => setLong(el.scrollHeight > el.clientHeight + 1);
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    // A turned phone, larger text, a font arriving late, or Nour's card gone.
    const watch = new ResizeObserver(() => requestAnimationFrame(fit));
    watch.observe(el);
    void document.fonts.ready.then(fit);
    return () => watch.disconnect();
  }, [message, open]);
  const more = long && !open;
  // The status region stands, empty, before its words: one born with them is often not read out.
  return (
    <aside
      className={
        message ? `announce wood-board${open ? ' announce--open' : ''}` : 'visually-hidden'
      }
      {...(message ? { 'aria-label': 'A message from Waymark' } : { role: 'none' })}
    >
      <p ref={text} className="announce__text" role="status">
        {message?.text}
      </p>
      {message && (
        // Its own ground: opened, it stays put while the words pass under it.
        <div className="announce__act">
          <Button
            kind="plain"
            aria-expanded={long ? open : undefined}
            // A double press meant for More must not close the message unread (as Panel’s
            // `settle`). Nor does a held Enter, which repeats past that.
            onKeyDown={(e) => e.repeat && e.key === 'Enter' && e.preventDefault()}
            onClick={(e) => {
              if (more) {
                openedAt.current = e.timeStamp;
                setOpen(true);
              } else if (e.timeStamp - openedAt.current >= 400) onClose();
            }}
          >
            {more ? 'More' : 'Close'}
            <span className="visually-hidden"> message</span>
          </Button>
        </div>
      )}
    </aside>
  );
}

export function Announcement({ client }: { client: Pick<Db, 'from'> | null }) {
  const [message, setMessage] = useState<Message | null>(null);
  useEffect(() => {
    if (!client) return;
    let live = true;
    void loadAnnouncement(client).then((m) => {
      if (live && m && closedId() !== String(m.id)) setMessage(m);
    });
    return () => {
      live = false;
    };
  }, [client]);
  const close = () => {
    try {
      if (message) window.localStorage.setItem(KEY, String(message.id));
    } catch {
      /* private mode: it will show again next visit */
    }
    setMessage(null);
    // The card unmounts with focus on it: hand focus to the top bar's first control.
    document.querySelector<HTMLElement>('.lobby__top a, .lobby__top button')?.focus();
  };
  return <AnnouncementCard message={message} onClose={close} />;
}
