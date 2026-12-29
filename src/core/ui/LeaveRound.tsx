import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { openStep } from './backStep.ts';
import { playsOn, question, useAnyRound } from './leaveRound.ts';
import './leaveRound.css';

export function LeaveRound() {
  return useAnyRound() ? <Asking /> : null;
}

function Asking() {
  const [asked, setAsked] = useState(false);
  const line = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    const { ask, playOn: takeBack, done } = question(setAsked);
    const close = openStep((at) => {
      if (ask(at)) return true;
      close();
      closed = true;
      // The press took out this round's own entry: one more leaves the station.
      setTimeout(() => window.history.back());
      return false;
    });
    let closed = false;
    // Playing on takes the question back, so a later Back asks again.
    const playOn = (e: Event) => {
      if (e.target instanceof Element && e.target.closest('.back')) return;
      if (e instanceof KeyboardEvent && !playsOn(e)) return;
      takeBack();
    };
    window.addEventListener('click', playOn, true);
    window.addEventListener('keydown', playOn, true);
    return () => {
      done();
      window.removeEventListener('click', playOn, true);
      window.removeEventListener('keydown', playOn, true);
      if (!closed) close();
    };
  }, []);
  useEffect(() => {
    if (asked) line.current?.scrollIntoView?.({ block: 'nearest' });
  }, [asked]);
  return (
    <p ref={line} className={asked ? 'leave-round' : 'visually-hidden'} role="status">
      {asked && 'This round isn’t finished. Keep playing, or go back again to leave without it.'}
    </p>
  );
}
