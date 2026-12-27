import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Button } from '../ui/Button.tsx';
import { guardPage, guardTap } from '../player/useDialogFocus.ts';
import { firstSeen, moveFocus, screenSpot } from '../ui/screenFocus.ts';
import { useGuide } from './context.ts';
import './guide.css';

/**
 * A first-visit card (the-guide.md §3.4, R11–R13; #411): what a place or station is for, in two
 * sentences, the first time the player opens it. It doesn't block anything: the player can use
 * the place with it showing, and their first action anywhere else closes it, as Got it does.
 * Subjects place it in their own halls (their words, their speaker); the platform remembers it.
 */
export function FirstVisit({
  id,
  title,
  text,
  speaker,
}: {
  /** Its id in `guide_seen`: cardId(…) from seen.ts. */
  id: string;
  title: string;
  text: string;
  /** Who says it, if anyone: the innkeeper, say. */
  speaker?: string;
}) {
  const guide = useGuide();
  const [closed, setClosed] = useState(false);
  const card = useRef<HTMLElement>(null);
  const showing = Boolean(guide && !guide.seen.has(id) && !closed);
  useEffect(() => {
    if (!showing || !guide) return;
    const close = (e: Event) => {
      if (e.target instanceof Node && card.current?.contains(e.target)) return;
      document.removeEventListener('click', close, true);
      // After the action has had its click: the card gone at once would move what is under the
      // pointer before it is read (a tap on the corner room's floor).
      setTimeout(() => {
        const { clientX, clientY } = e as MouseEvent;
        const was = document.elementFromPoint(clientX, clientY);
        flushSync(() => setClosed(true));
        // The screen may reflow as the card goes (the house): then a double tap’s second presses
        // nothing that moved under the finger. A key tapped twice, unmoved, is left alone.
        if (document.elementFromPoint(clientX, clientY) !== was) guardTap();
        guide.mark(id);
      });
    };
    // Capture, so the first action closes the card even if it stops the click going further.
    document.addEventListener('click', close, true);
    return () => document.removeEventListener('click', close, true);
  }, [showing, guide, id]);
  if (!showing || !guide) return null;
  return (
    <section ref={card} className="first-visit wood-board" aria-label={`About ${title}`}>
      <p className="first-visit__title">{title}</p>
      <p className="first-visit__text">{text}</p>
      {speaker && <p className="first-visit__who">— {speaker}</p>}
      <div className="first-visit__foot">
        <Button
          kind="plain"
          className="first-visit__done"
          onClick={() => {
            // The button goes with the card: the focus stays on this screen.
            // A place with no room or station to name: its way back, say.
            moveFocus(screenSpot() ?? firstSeen(card.current));
            // A held Enter doesn't follow where the focus went.
            guardPage();
            // Nor does a double tap press what lay under the card.
            guardTap();
            setClosed(true);
            guide.mark(id);
          }}
        >
          Got it
        </Button>
      </div>
    </section>
  );
}
