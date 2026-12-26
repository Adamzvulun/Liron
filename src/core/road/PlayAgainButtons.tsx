import { Button } from '../ui/Button.tsx';
import { usePlayingAgain } from './replay.ts';

/** The end of a step played again (replay.ts): the way back, and once more. */
export function PlayAgainButtons() {
  const playing = usePlayingAgain();
  if (!playing) return null;
  return (
    <>
      <Button onClick={playing.back}>Back to your journey</Button>
      <Button kind="plain" onClick={playing.again}>
        Play again
      </Button>
    </>
  );
}
