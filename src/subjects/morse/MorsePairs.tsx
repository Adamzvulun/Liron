// Pairs in the Signal Tower (#1913): the shared table with Morse's cards.
import { useEffect, useState } from 'react';
import { Pairs } from '../../core/pairs/Pairs.tsx';
import type { SubjectApi } from '../../core/subject.ts';
import { FailedCard } from '../../core/ui/FailedCard.tsx';
import { charWpmOf, parseProgress, type MorseProgress } from './lesson/progress.ts';
import { fewLine, missingChars, morsePair, morsePairs } from './pairs.tsx';
import { MorsePlayer } from './player.ts';
import './lesson/lesson.css';

export function MorsePairs({ api }: { api: SubjectApi }) {
  const [progress, setProgress] = useState<MorseProgress | null>(null);
  const [failed, setFailed] = useState(false);
  const [player] = useState(() => new MorsePlayer());
  // Playing again after a close makes a new context, so this may run twice.
  useEffect(() => () => player.close(), [player]);
  useEffect(() => {
    let live = true;
    api.loadState().then(
      (s) => live && setProgress(parseProgress(s)),
      (e: unknown) => {
        console.warn('pairs: the records couldn’t be read', e);
        if (live) setFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, [api]);

  if (failed) return <FailedCard>The tower’s records couldn’t be read.</FailedCard>;
  if (!progress) return <p className="lesson__loading">Lighting the lamps…</p>;
  const missing = missingChars(progress);
  return (
    <Pairs
      intro="Half the cards play a letter, half show one. Turn over two. If they belong together, they stay open."
      few={missing ? fewLine(missing) : null}
      sample={morsePair('K', player, charWpmOf(progress))}
      pick={() => morsePairs(progress, player)}
      finish={(key) => api.finishPairs(key)}
    />
  );
}
