// The result of a trial faced from Your journey by a placed player (#1550): no gate opens and no
// chapter begins, for they are past both.
import type { ReactNode } from 'react';
import { Button } from '../../../core/ui/Button.tsx';

/** Said under a pass whose chest the database holds back until the earlier trials are passed. */
export function ChestWaits({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <p>
      Its chest comes once you pass the earlier {count === 1 ? 'trial' : 'trials'} too.{' '}
      {count === 1 ? 'It’s' : 'They’re'} in Your journey.
    </p>
  );
}

export function SkippedResult({
  name,
  score,
  accuracy,
  passed,
  xp,
  chestWaits,
  onAgain,
  onLeave,
  children,
}: {
  name: string;
  score: string;
  accuracy: number;
  passed: boolean;
  xp: number;
  /** How many earlier trials its chest waits for. */
  chestWaits: number;
  onAgain: () => void;
  onLeave: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="lesson__card wood-board lesson__start">
      <p className="lesson__kicker">{name}</p>
      <p className="arabic__pct">{score}</p>
      <h2 className="lesson__title">{passed ? 'Trial passed' : 'Not this time'}</h2>
      <p className="arabic__xp">+{xp} XP</p>
      {passed ? (
        <>
          {children}
          <p>Your lessons stay where they are.</p>
          <ChestWaits count={chestWaits} />
          <Button onClick={onLeave}>Back to your journey</Button>
        </>
      ) : (
        <>
          <p>
            {name} needs {Math.round(accuracy * 100)}%. Try again now, or come back to it later.
          </p>
          <div className="lesson__actions">
            <Button kind="plain" onClick={onLeave}>
              Back to your journey
            </Button>
            <Button onClick={onAgain}>Try again</Button>
          </div>
        </>
      )}
    </div>
  );
}
