import { useEffect } from 'react';
import { guardTap } from '../player/useDialogFocus.ts';
import { Button } from '../ui/Button.tsx';
import { usePlayingAgain } from './replay.ts';

/** The end of a step played again (replay.ts): the way back, and once more. */
export function PlayAgainButtons() {
  const playing = usePlayingAgain();
  const shown = playing !== null;
  // They take the place of the last answer: the second of a double tap on it presses neither.
  useEffect(() => {
    if (shown) guardTap();
  }, [shown]);
  if (!playing) return null;
  return (
    <>
      <Button onClick={playing.back}>
        {playing.opened ? 'Back to the keeper’s room' : 'Back to your journey'}
      </Button>
      <Button kind="plain" onClick={playing.again}>
        {playing.first ? 'Play once more' : 'Play again'}
      </Button>
    </>
  );
}
