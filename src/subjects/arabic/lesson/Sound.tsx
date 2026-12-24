// A recording that couldn't play is said so, with the way on (#1373).
import { useEffect, useRef } from 'react';
import { focusStation, isLost, moveFocus } from '../../../core/ui/screenFocus.ts';
import { Button } from '../../../core/ui/Button.tsx';
import type { useSound } from './useSound.ts';

/** The line and its buttons. `onSkip` is for a question asked by ear, outside a trial. */
export function SoundNotice({
  sound,
  onSkip,
}: {
  sound: ReturnType<typeof useSound>;
  onSkip?: (() => void) | undefined;
}) {
  // “Try again” goes once it has worked: the keyboard goes back to the card’s play button.
  const card = useRef<Element | null>(null);
  useEffect(() => {
    if (sound.problem || !card.current) return;
    const spot = card.current.querySelector('.arabic__listen, .arabic__play, [role=group] button');
    card.current = null;
    if (isLost(document.activeElement)) moveFocus(spot);
  }, [sound.problem]);
  if (!sound.problem) return null;
  const failed = sound.problem === 'failed';
  return (
    <div className="lesson__warning arabic__sound-note">
      <p role="alert">
        {/* A new element for each try, so a second failure is read out again. */}
        <span key={sound.tries}>
          {failed
            ? 'This recording couldn’t play. Check your connection.'
            : 'Your browser didn’t start the sound by itself. Press play to hear it.'}
          {failed && onSkip && ' Skipping doesn’t count for or against you.'}
        </span>
      </p>
      {failed && (
        <div className="lesson__actions">
          <Button
            kind="plain"
            busy={sound.busy}
            onClick={(e) => {
              card.current = e.currentTarget.closest('.wood-board');
              void sound.retry();
            }}
          >
            Try again
          </Button>
          {onSkip && (
            <Button
              kind="plain"
              onClick={() => {
                // This button goes with the question: the keyboard goes to the next one’s title.
                focusStation();
                onSkip();
              }}
            >
              Skip it
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
