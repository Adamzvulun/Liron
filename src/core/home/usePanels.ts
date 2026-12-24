// Which panel is open over a room of Your House (§5): both views use it.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PANELS } from './layout.ts';

export type Panel = (typeof PANELS)[number];

export const TITLES: Record<Panel, string> = {
  wardrobe: 'Wardrobe',
  trophies: 'Trophies',
  ledger: 'Ledger',
  fellowship: 'Fellowship',
};

export const isPanel = (s: string): s is Panel => (PANELS as readonly string[]).includes(s);

/** Which panel is open, the address's at first; closing it gives focus back to what opened it. */
export function usePanels(panels: Partial<Record<Panel, ReactNode>>) {
  const [open, setOpen] = useState<Panel | null>(() => {
    const hash = window.location.hash.slice(1);
    return isPanel(hash) && panels[hash] ? hash : null;
  });
  // What had focus when a panel opened, given it back when it closes: the panels move focus as
  // they open, so the dialog itself can't tell.
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (open || !opener.current) return;
    if (opener.current.isConnected) opener.current.focus();
    opener.current = null;
  }, [open]);
  const openPanel = (panel: Panel) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setOpen(panel);
  };
  return { open, openPanel, closePanel: () => setOpen(null) };
}
