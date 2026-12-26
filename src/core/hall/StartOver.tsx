// The way back for a placed player (#1548, #1550): start the lessons again from the first one. It
// asks once more first. Shown only while the player was placed.
import { useEffect, useRef, useState } from 'react';
import { guardTap } from '../player/useDialogFocus.ts';
import { Button } from '../ui/Button.tsx';
import './startOver.css';

export function StartOver({
  placed,
  failed,
  onStart,
  from,
}: {
  placed: number;
  /** Where the lessons start, as the player reads it: “K and M”, “lesson 1”. */
  from: string;
  /** The last try wasn't saved, and was undone. */
  failed: boolean;
  onStart: () => void;
}) {
  const [step, setStep] = useState<'idle' | 'asking' | 'started'>('idle');
  const trigger = useRef<HTMLButtonElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const done = useRef<HTMLParagraphElement>(null);
  /** The buttons swap places, so the focus follows; not as the panel first opens. */
  const move = useRef(false);
  useEffect(() => {
    if (!move.current) return;
    (step === 'asking' ? keep : placed ? trigger : done).current?.focus();
  }, [step, placed]);
  const to = (next: typeof step) => {
    // The second tap of a double tap presses nothing that came under the finger.
    guardTap();
    move.current = true;
    setStep(next);
  };

  if (!placed)
    return step === 'started' ? (
      <p ref={done} tabIndex={-1} role="status">
        Your lessons start again from {from}.
      </p>
    ) : null;
  return (
    <div className="start-over">
      {step === 'asking' ? (
        <>
          <p>
            Your lessons start again from {from}. Your trials, ranks, records and everything you’ve
            earned stay.
          </p>
          <div className="start-over__ways">
            <Button ref={keep} kind="plain" onClick={() => to('idle')}>
              Keep my place
            </Button>
            <Button
              kind="plain"
              onClick={() => {
                to('started');
                onStart();
              }}
            >
              Start again from lesson 1
            </Button>
          </div>
        </>
      ) : (
        <Button ref={trigger} kind="plain" onClick={() => to('asking')}>
          Start from the beginning
        </Button>
      )}
      {failed && step !== 'asking' && (
        <p className="lesson__warning" role="alert">
          Couldn’t start over. Check your connection and try again.
        </p>
      )}
    </div>
  );
}
