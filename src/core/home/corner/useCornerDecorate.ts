// Opening Decorate in the corner room (#1025), and what it needs from the player's other room.
import { useEffect, useRef, useState } from 'react';
import { parseLayout, type RoomId } from '../layout.ts';

/**
 * Whether Decorate is open, and what is in the player's other room, which stays out of the tray
 * (null until read). Focus goes back to the button that opened it.
 */
export function useCornerDecorate(onLoad: (where: RoomId) => Promise<unknown>) {
  const [elsewhere, setElsewhere] = useState<string[] | null>(null);
  useEffect(() => {
    let live = true;
    onLoad('roof').then(
      (raw) => live && setElsewhere(parseLayout(raw)?.pieces.map((p) => p.id) ?? []),
      (error: unknown) => {
        // As today's house: a roof that can't be read counts as closed.
        console.warn('The roof couldn’t be read.', error);
        if (live) setElsewhere([]);
      },
    );
    return () => {
      live = false;
    };
  }, [onLoad]);
  const [decorating, setDecorating] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const was = useRef(false);
  useEffect(() => {
    // With a picture missing there is no Decorate: the failure line’s Reload has the focus.
    if (was.current && !decorating)
      (button.current ?? document.querySelector<HTMLElement>('.corner__failed button'))?.focus();
    was.current = decorating;
  }, [decorating]);
  return { elsewhere, decorating, setDecorating, button };
}
