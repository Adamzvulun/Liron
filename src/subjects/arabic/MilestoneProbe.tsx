import { useEffect, useState } from 'react';
import { probePercent } from '../../core/milestone/milestone.ts';
import { guardTap } from '../../core/player/useDialogFocus.ts';
import { Button } from '../../core/ui/Button.tsx';
import { PlaceWait } from '../../core/ui/PlaceWait.tsx';
import { moveFocus } from '../../core/ui/screenFocus.ts';
import type { SubjectApi } from '../../core/subject.ts';
import { coreWordsFrom, sameChapter, wordQuestions, type WordQuestion } from './core/coreWords.ts';
import { probeWords } from './milestone.ts';
import { parseProgress } from './progress.ts';
import { DECK } from './words.ts';

/**
 * The milestone check's probe: Read words from the chapters you've passed. It plays no sound and
 * saves no review or rating; only the score is handed back.
 */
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
  const [questions, setQuestions] = useState<WordQuestion[] | null>(null);
  const [right, setRight] = useState(0);
  const [at, setAt] = useState(0);
  useEffect(() => {
    let live = true;
    Promise.all([api.peek(), api.privateContent(DECK)]).then(
      ([state, deck]) => {
        if (!live) return;
        const chapters = coreWordsFrom(deck.items);
        const words = probeWords(chapters, parseProgress(state), Math.random);
        // Wrong answers by chapter alone, not by kind, so that months stay comparable (#1855).
        const qs = wordQuestions(words, chapters.flat(), Math.random, ['read'], sameChapter);
        if (qs.length === 0) onDone(null);
        else setQuestions(qs);
      },
      (e: unknown) => {
        console.warn('The check’s words couldn’t be loaded', e);
        if (live) onFail();
      },
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the probe is built once
  }, [api]);
  const q = questions?.[at];
  // Nothing to ask and the save on its way: no words are coming, and no press is taken.
  if (busy && !questions) return null;
  if (!questions || !q)
    return (
      <PlaceWait of="answer" className="milestone__note" onLeave={onSkip}>
        Setting out the words…
      </PlaceWait>
    );
  const pick = (choice: string) => {
    // The next word’s choices come under the finger: a double tap’s second answers nothing.
    guardTap();
    const total = right + (choice === q.answer ? 1 : 0);
    setRight(total);
    if (at + 1 < questions.length) setAt(at + 1);
    else onDone(probePercent(total, questions.length));
  };
  return (
    <div className="milestone__probe">
      <p className="milestone__kicker">
        Read · {at + 1} of {questions.length}
      </p>
      <p className="milestone__prompt">What does this word mean?</p>
      {/* A new word takes the focus: the keyboard keeps its place and a screen reader meets it. */}
      <p className="milestone__word" key={at} ref={at > 0 ? moveFocus : undefined}>
        <bdi lang="ar" dir="rtl">
          {q.word.arabic}
        </bdi>
      </p>
      <div className="milestone__choices" role="group" aria-label="Choices">
        {q.choices.map((c) => (
          <Button key={c} kind="plain" busy={busy} onClick={() => pick(c)}>
            {c}
          </Button>
        ))}
      </div>
      <Button kind="quiet" busy={busy} onClick={onSkip}>
        Leave
      </Button>
    </div>
  );
}
