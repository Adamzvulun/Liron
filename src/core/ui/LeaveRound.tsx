import { useLayoutEffect, useRef, useState } from 'react';
import { openStep } from './backStep.ts';
import { spaceIsForButton } from './spaceKey.ts';
import { playsOn, question, useAnyRound } from './leaveRound.ts';
import './leaveRound.css';

const GAP = 8;

export function LeaveRound() {
  return useAnyRound() ? <Asking /> : null;
}

function Asking() {
  const [asked, setAsked] = useState(false);
  const line = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    let close: (() => void) | undefined;
    const drop = () => {
      close?.();
      close = undefined;
    };
    const { ask, playOn: takeBack, done } = question(setAsked, drop);
    close = openStep((at) => {
      if (ask(at)) return true;
      drop();
      // The press took out this round's own entry: one more leaves the station.
      setTimeout(() => window.history.back());
      return false;
    });
    // Playing on takes the question back, so a later Back asks again. A click on the way back is
    // not playing on, nor is the key that presses it; typing with the focus left there is, and
    // lets the focus go, so the Enter that answers isn't the button’s.
    const playOn = (e: Event) => {
      const key = e instanceof KeyboardEvent ? e : null;
      if (key && !playsOn(key)) return;
      const onBack = e.target instanceof Element && e.target.closest<HTMLElement>('.back');
      if (onBack) {
        if (!key || key.key === 'Enter' || (key.key === ' ' && spaceIsForButton(onBack))) return;
        onBack.blur();
      }
      takeBack();
    };
    window.addEventListener('click', playOn, true);
    window.addEventListener('keydown', playOn, true);
    return () => {
      done();
      window.removeEventListener('click', playOn, true);
      window.removeEventListener('keydown', playOn, true);
      drop();
    };
  }, []);
  // Fixed over the page (leaveRound.css): nothing moves, and no scroll the browser puts back after
  // its Back can hide it. It only has to keep clear of the way back and of the focused control.
  useLayoutEffect(() => {
    const box = line.current;
    if (!asked || !box) return;
    // A phone's keyboard shows only part of the page's window.
    const view = window.visualViewport;
    const place = () => {
      box.style.top = box.style.bottom = '';
      const { top: edge, height } = box.getBoundingClientRect();
      let top = edge + (view?.offsetTop ?? 0);
      for (const back of document.querySelectorAll('.back')) {
        const r = back.getBoundingClientRect();
        if (r.height && r.bottom > 0 && r.top < top + height) top = Math.max(top, r.bottom + GAP);
      }
      const held = document.activeElement;
      const r = held !== document.body ? held?.getBoundingClientRect() : undefined;
      if (r && r.top < top + height && r.bottom > top) {
        box.style.top = 'auto';
        const under = view ? window.innerHeight - view.height - view.offsetTop : 0;
        box.style.bottom = `${Math.max(0, under) + GAP}px`;
      } else box.style.top = `${top}px`;
    };
    place();
    window.addEventListener('scroll', place, { passive: true });
    window.addEventListener('resize', place);
    view?.addEventListener('scroll', place);
    view?.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place);
      window.removeEventListener('resize', place);
      view?.removeEventListener('scroll', place);
      view?.removeEventListener('resize', place);
      box.style.top = box.style.bottom = '';
    };
  }, [asked]);
  return (
    <p ref={line} className={asked ? 'leave-round' : 'visually-hidden'} role="status">
      {asked && 'This round isn’t finished. Keep playing, or go back again to leave without it.'}
    </p>
  );
}
