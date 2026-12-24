// A recording that couldn't play is said so, with the way on (#1373).
import type { MouseEvent } from 'react';
import { focusStation } from '../../../core/ui/screenFocus.ts';
import { Button } from '../../../core/ui/Button.tsx';
import type { useSound } from './useSound.ts';

/** After “Try again” works, its button is gone: the keyboard goes back to the card’s play button. */
function retryFrom(e: MouseEvent<HTMLButtonElement>, sound: ReturnType<typeof useSound>) {
  const card = e.currentTarget.closest('.lesson__card');
  void sound.retry()?.then((result) => {
    if (result !== 'played') return;
    requestAnimationFrame(() => {
      if (document.activeElement !== document.body) return;
      card
        ?.querySelector<HTMLElement>('.arabic__listen, .arabic__play, [role=group] button')
        ?.focus();
    });
  });
}

/** The line and its buttons. `onSkip` is for a question asked by ear, outside a trial. */
export function SoundNotice({
  sound,
  onSkip,
}: {
  sound: ReturnType<typeof useSound>;
  onSkip?: (() => void) | undefined;
}) {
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
          <Button kind="plain" busy={sound.busy} onClick={(e) => retryFrom(e, sound)}>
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
