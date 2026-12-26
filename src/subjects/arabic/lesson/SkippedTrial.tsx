// The first trial a placed player was put past (#1550), faced from Your journey: the Painted Sign
// or a regular's, whichever is next.
import { useEffect, useRef, useState } from 'react';
import type { SubjectApi } from '../../../core/subject.ts';
import { Button } from '../../../core/ui/Button.tsx';
import { FailedCard } from '../../../core/ui/FailedCard.tsx';
import { WordLessons } from '../core/WordLessons.tsx';
import { parseProgress, skippedTrials } from '../progress.ts';
import { CHAPTER } from '../questline.ts';
import { Trial } from './Trial.tsx';

export function SkippedTrial({ api, onLeave }: { api: SubjectApi; onLeave: () => void }) {
  // Read once, so passing it doesn't swap in the next one under the result.
  const [next, setNext] = useState<{ road: number | undefined }>();
  const [failed, setFailed] = useState(false);
  // A double tap on the way back to the journey would go back twice.
  const gone = useRef(false);
  const leave = () => {
    if (gone.current) return;
    gone.current = true;
    onLeave();
  };
  useEffect(() => {
    let live = true;
    api.loadState().then(
      (s) => live && setNext({ road: skippedTrials(parseProgress(s))[0] }),
      (e: unknown) => {
        console.error(e);
        if (live) setFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, [api]);

  if (failed) return <FailedCard>The inn’s ledger couldn’t be read.</FailedCard>;
  if (!next) return <p className="arabic__loading">Lighting the lamps…</p>;
  if (next.road === undefined)
    return (
      <div className="lesson__card wood-board lesson__start">
        <p>No trial from before your start is waiting.</p>
        <Button onClick={leave}>Back to your journey</Button>
      </div>
    );
  return next.road === CHAPTER.number ? (
    <Trial api={api} onLeave={leave} />
  ) : (
    <WordLessons api={api} trial skipped={next.road} onLeave={leave} />
  );
}
