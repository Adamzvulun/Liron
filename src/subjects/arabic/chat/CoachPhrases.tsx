import { FitWord } from '../ArabicText.tsx';
import { useState } from 'react';
import type { SubjectApi } from '../../../core/subject.ts';
import type { ReviewGrade } from '../../../core/srs/grades.ts';
import { Button } from '../../../core/ui/Button.tsx';
import { useRound } from '../../../core/ui/leaveRound.ts';
import { ContractPaid } from '../../../core/player/ContractPaid.tsx';
import type { ArabicProgress } from '../progress.ts';
import { lineInHebrew, type Glossary } from './innChat.ts';
import { Glosses } from './Glosses.tsx';
import { NotSaved } from '../../../core/ui/NotSaved.tsx';

// The Coach's phrases (ADR 0007, 0038): the tips you kept come back when they're due. You see
// what you said and why it wasn't quite right, try to say it the Palestinian way, then check.

type Tip = ArabicProgress['chat']['tips'][number];

export function CoachPhrases({
  api,
  tips,
  glossary,
  onDone,
}: {
  api: SubjectApi;
  tips: readonly Tip[];
  /** Our glosses of the word path's deck words, shown under the better line. */
  glossary: Glossary;
  onDone: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const [grades, setGrades] = useState<{ itemId: string; grade: ReviewGrade }[]>([]);
  const [saveFailed, setSaveFailed] = useState(false);
  const tip = tips[index];
  useRound(index > 0 && !!tip); // the grades are saved only after the last tip

  const grade = (g: ReviewGrade) => {
    if (!tip) return;
    const all = [...grades, { itemId: tip.id, grade: g }];
    setGrades(all);
    setOpen(false);
    setIndex(index + 1);
    if (index + 1 >= tips.length)
      api.saveSession({ reviews: all }).then(
        () => setSaveFailed(false),
        () => setSaveFailed(true),
      );
  };

  if (!tip)
    return (
      <div className="lesson__card wood-board lesson__start">
        <p className="lesson__kicker">The Coach’s phrases · done</p>
        {saveFailed && <NotSaved api={api} />}
        <p>
          {grades.filter((g) => g.grade === 'good').length} of {grades.length} said the Palestinian
          way. They’ll come back when it’s time.
        </p>
        <div className="lesson__actions">
          <Button onClick={onDone}>Back to the table</Button>
        </div>
        <ContractPaid />
      </div>
    );

  return (
    <div className="lesson__card wood-board arabic__question">
      <p className="lesson__kicker">
        The Coach’s phrases · {index + 1} of {tips.length}
      </p>
      <p>You said:</p>
      <p className="arabic__coach-said-big" lang="ar" dir="rtl">
        <FitWord>{tip.said}</FitWord>
      </p>
      <h2 className="lesson__subtitle">How would a Palestinian say it?</h2>
      {open ? (
        <>
          <p className="arabic__coach-better" lang="ar" dir="rtl">
            <FitWord>{tip.better}</FitWord>
          </p>
          <p className="arabic__bubble-he" lang="he" dir="rtl">
            {lineInHebrew(tip.better)}
          </p>
          <Glosses line={tip.better} glossary={glossary} />
          <p className="arabic__coach-why">{tip.why}</p>
          <div className="lesson__actions" data-answers>
            <Button kind="plain" onClick={() => grade('again')}>
              Not yet
            </Button>
            <Button onClick={() => grade('good')}>I had it</Button>
          </div>
        </>
      ) : (
        <div className="lesson__actions">
          <Button autoFocus onClick={() => setOpen(true)}>
            Show
          </Button>
        </div>
      )}
    </div>
  );
}
