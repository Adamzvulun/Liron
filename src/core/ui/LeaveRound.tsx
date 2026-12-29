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
    // not playing on, nor is the key that presses it; typing with the focus left there is.
    const playOn = (e: Event) => {
      const key = e instanceof KeyboardEvent ? e : null;
      if (key && !playsOn(key)) return;
      const onBack = e.target instanceof Element && e.target.closest('.back');
      if (onBack && (!key || key.key === 'Enter' || key.key === ' ')) return;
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
  useEffect(() => {
    if (asked) line.current?.scrollIntoView?.({ block: 'nearest' });
  }, [asked]);
  return (
    <p ref={line} className={asked ? 'leave-round' : 'visually-hidden'} role="status">
      {asked && 'This round isn’t finished. Keep playing, or go back again to leave without it.'}
    </p>
  );
}
