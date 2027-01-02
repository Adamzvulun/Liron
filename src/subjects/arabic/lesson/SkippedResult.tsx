// The result of a trial faced from Your journey by a placed player (#1550): no gate opens and no
// chapter begins, for they are past both.
import type { SubjectApi } from '../../../core/subject.ts';
import { NotSaved } from '../../../core/ui/NotSaved.tsx';
import type { ReactNode } from 'react';
import { Button } from '../../../core/ui/Button.tsx';
import { skippedTrials, type ArabicProgress } from '../progress.ts';
import { ContractPaid } from '../../../core/player/ContractPaid.tsx';

/** Said under a pass whose chest the database holds back until the earlier trials are passed. */
export function ChestWaits({ progress: p, trial }: { progress: ArabicProgress; trial: number }) {
  const count = Array.from({ length: trial - 1 }, (_, i) => i + 1).filter((n) =>
    n === 1 ? !p.guest : !p.words.trials.includes(n),
  ).length;
  if (count === 0) return null;
  const one = count === 1;
  // Your journey offers them only to a player placed past them; else the road comes to them.
  const listed = skippedTrials(p).some((n) => n < trial);
  return (
    <p>
      This trial’s chest comes once you pass the earlier {one ? 'trial' : 'trials'} too.{' '}
      {listed
        ? `${one ? 'It’s' : 'They’re'} in Your journey.`
        : `The road brings you to ${one ? 'it' : 'them'}.`}
    </p>
  );
}

export function SkippedResult({
  name,
  score,
  accuracy,
  passed,
  xp,
  chest,
  onAgain,
  onLeave,
  saves,
  children,
}: {
  name: string;
  score: string;
  accuracy: number;
  passed: boolean;
  xp: number;
  /** The note that its chest waits, if it does. */
  chest: ReactNode;
  onAgain: () => void;
  onLeave: () => void;
  /** For the box after the buttons while its save waits. */
  saves?: Pick<SubjectApi, 'watchSaves' | 'saveNow'>;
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
          {chest}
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
      <ContractPaid />
      {saves && <NotSaved api={saves} result />}
    </div>
  );
}
