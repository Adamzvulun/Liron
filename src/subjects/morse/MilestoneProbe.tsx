import { useEffect, useState } from 'react';
import type { SubjectApi } from '../../core/subject.ts';
import { PlaceWait } from '../../core/ui/PlaceWait.tsx';
import { parseProgress, type MorseProgress } from './lesson/progress.ts';
import { LongCopy } from './words/LongCopy.tsx';
import './lesson/lesson.css';
import './words/words.css';

/** The milestone check's probe: one Long Copy, scored in percent and never saved as a round. */
export function MilestoneProbe({
  api,
  busy,
  onDone,
  onSkip,
  onFail,
}: {
  api: SubjectApi;
  busy: boolean;
  onDone: (percent: number | null) => void;
  onSkip: () => void;
  onFail: () => void;
}) {
  const [progress, setProgress] = useState<MorseProgress | null>(null);
  useEffect(() => {
    // Left while waiting: a late failure must not move the check on again.
    let live = true;
    void api.peek().then(
      (s) => live && setProgress(parseProgress(s)),
      (e: unknown) => {
        console.warn('The check’s line couldn’t be loaded', e);
        if (live) onFail();
      },
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- loaded once; a re-render mustn't restart the line
  }, [api]);
  if (!progress)
    return (
      <PlaceWait of="answer" className="ledger__note" onLeave={onSkip}>
        Tuning the radio…
      </PlaceWait>
    );
  return (
    <LongCopy
      api={api}
      progress={progress}
      busy={busy}
      onScore={(s) => onDone(Math.round(s * 100))}
      onAgain={onSkip}
      onLeave={onSkip}
    />
  );
}
