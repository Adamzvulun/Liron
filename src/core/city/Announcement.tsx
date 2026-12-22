import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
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
  if (!message) return null;
  return (
    <aside className="announce wood-board" aria-label="A message from Waymark">
      <p className="announce__text">{message.text}</p>
      <Button kind="plain" onClick={onClose}>
        Close
        <span className="visually-hidden"> message</span>
      </Button>
    </aside>
  );
}

export function Announcement({ client }: { client: Pick<SupabaseClient, 'from'> | null }) {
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
