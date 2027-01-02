import { useEffect, useState } from 'react';
import { lessonNow } from '../../../core/pause.ts';
import type { SubjectApi } from '../../../core/subject.ts';
import { LESSON_COUNT } from '../letters.ts';
import { applyTrial, parseProgress, skippedTrials, type ArabicProgress } from '../progress.ts';
import { ChestWaits, SkippedResult } from './SkippedResult.tsx';
import { CHAPTER, questStatus } from '../questline.ts';
import { ArabicText } from '../ArabicText.tsx';
import { DECK, wordsFrom, type Word } from '../words.ts';
import { readQuestions, seeded, type Question, sessionAudio } from './questions.ts';
import { reportSession, scoreOf, xpFor, type Answer } from './report.ts';
import { LettersEnd, Practice } from './ScriptLesson.tsx';
import { useAudio } from './useAudio.ts';
import { NextStep } from '../../../core/road/NextStep.tsx';
import { REPLAY_NOT_SAVED, usePlayingAgain, useDoneBefore } from '../../../core/road/replay.ts';
import { Button } from '../../../core/ui/Button.tsx';
import { FailedCard } from '../../../core/ui/FailedCard.tsx';
import { NoDeck } from '../NoDeck.tsx';
import { NotSaved } from '../../../core/ui/NotSaved.tsx';
import { useAfresh } from '../../../core/road/roadHere.ts';
import { isLost, moveFocus } from '../../../core/ui/screenFocus.ts';

type Stage =
  | { kind: 'start' }
  | { kind: 'practice'; questions: Question[]; index: number; answers: Answer[]; startedAt: number }
  | { kind: 'result'; answers: Answer[]; passed: boolean };

/**
 * The Painted Sign (#43), the trial at the end of "The Long Road In" chapter 1: read the inn's
 * signs, words from every letter, at 90% or better. Passing makes you ضيف, a guest of the house.
 * With `onLeave` it was faced from Your journey by a player placed past it (#1550): the same
 * trial, and the lessons stay where they are.
 */
export function Trial({ api, onLeave }: { api: SubjectApi; onLeave?: () => void }) {
  const afresh = useAfresh();
  const replay = usePlayingAgain() !== null;
  const before = useDoneBefore();
  const [progress, setProgress] = useState<ArabicProgress | null>(null);
  const [words, setWords] = useState<Word[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [stage, setStage] = useState<Stage>({ kind: 'start' });
  const play = useAudio(api, stage?.kind === 'practice' ? sessionAudio(stage.questions) : []);
  const trial = CHAPTER.trial;

  useEffect(() => {
    let live = true;
    Promise.all([api.loadState(), api.privateContent(DECK)]).then(
      ([state, pack]) => {
        if (!live) return;
        setProgress(parseProgress(state));
        setWords(wordsFrom(pack.items));
      },
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [api]);

  // As in the lessons: a card that takes its button with it hands the focus to the new title.
  const view = stage.kind === 'practice' ? stage.index : stage.kind;
  useEffect(() => {
    if (isLost(document.activeElement)) moveFocus(document.querySelector('section.lesson h2'));
  }, [view]);

  if (failed) return <FailedCard>The inn’s ledger couldn’t be read.</FailedCard>;
  if (!progress || !words) return <p className="arabic__loading">Lighting the lamps…</p>;
  if (words.length === 0) return <NoDeck what="words" />;
  // Reached by its address before every milestone is lit (code review, 2026-11-04).
  if (!onLeave && !progress.guest && !questStatus(progress).trialReady)
    return skippedTrials(progress).includes(CHAPTER.number) ? (
      <p className="lesson__card wood-board">{trial.name} is waiting in Your journey.</p>
    ) : (
      <p className="lesson__card wood-board">
        {/* The milestones a player was placed past never light. */}
        Not yet:{' '}
        {progress.placed > 0
          ? 'pass the rest of the lessons'
          : `light all ${CHAPTER.lessons} milestones on the road`}{' '}
        first.
      </p>
    );

  const begin = () => {
    if (afresh()) return;
    setStage({
      kind: 'practice',
      questions: readQuestions(
        words,
        LESSON_COUNT,
        seeded(Date.now()),
        trial.words,
        progress.knownChoices,
        // A trial's every answer is checked: nothing read aloud and judged by yourself.
        false,
      ),
      index: 0,
      answers: [],
      startedAt: lessonNow(),
    });
  };

  const finish = (answers: Answer[], startedAt: number) => {
    const { next, passed } = applyTrial(progress, scoreOf(answers), trial.accuracy);
    setProgress(next);
    setStage({ kind: 'result', answers, passed });
    reportSession(
      api,
      next,
      answers,
      passed ? trial.xp : 0,
      (lessonNow() - startedAt) / 1000,
      undefined,
      undefined,
      passed ? CHAPTER.number : undefined,
    ).then(
      () => setSaveFailed(false),
      () => setSaveFailed(true),
    );
  };

  const current = stage.kind === 'practice' ? stage.questions[stage.index] : undefined;
  return (
    <section className="lesson arabic" aria-label="Trial">
      {saveFailed &&
        // A skipped trial’s result has its box after its buttons.
        !(stage.kind === 'result' && !replay && onLeave) &&
        (before ? (
          <p className="lesson__warning" role="alert">
            {REPLAY_NOT_SAVED}
          </p>
        ) : (
          <NotSaved api={api} />
        ))}
      {stage.kind === 'start' && (
        <div className="lesson__card wood-board lesson__start">
          <p className="lesson__kicker">Trial · {CHAPTER.questline} · Chapter 1</p>
          <h2 className="lesson__title">{trial.name}</h2>
          {/* The trial’s own words name the mark and what passing gives. */}
          <p>{before ? `Read ${trial.words} words from all your letters.` : trial.text}</p>
          {!before && progress.guest && (
            <p className="arabic__note">You’re already a guest here. This run is practice.</p>
          )}
          <Button onClick={begin}>Read the sign</Button>
        </div>
      )}
      {stage.kind === 'practice' && stage.questions.length === 0 && (
        <p className="lesson__card wood-board">
          No words are ready for this yet: the deck has none that use only the letters you’ve met.
          Meet the next letters first.
        </p>
      )}
      {stage.kind === 'practice' && current && (
        <Practice
          key={stage.index}
          question={current}
          index={stage.index}
          count={stage.questions.length}
          play={play}
          before={stage.answers.map((a) => a.right)}
          onAnswered={(answer) => {
            const answers = [...stage.answers, answer];
            if (stage.index + 1 >= stage.questions.length) finish(answers, stage.startedAt);
            else setStage({ ...stage, index: stage.index + 1, answers });
          }}
        />
      )}
      {stage.kind === 'result' && replay && <LettersEnd answers={stage.answers} />}
      {stage.kind === 'result' && !replay && onLeave && (
        <SkippedResult
          name={trial.name}
          score={`${Math.round(scoreOf(stage.answers) * 100)}%`}
          accuracy={trial.accuracy}
          passed={stage.passed}
          xp={xpFor(stage.answers, stage.passed ? trial.xp : 0)}
          chest={<ChestWaits progress={progress} trial={CHAPTER.number} />}
          onAgain={begin}
          onLeave={onLeave}
          saves={api}
        >
          <p className="arabic__rank-won">
            You are <bdi lang="ar">ضيف</bdi>, a guest of the house.
          </p>
        </SkippedResult>
      )}
      {stage.kind === 'result' && !replay && !onLeave && (
        <div className="lesson__card wood-board lesson__start">
          <h2 className="lesson__kicker">{trial.name}</h2>
          <p className="arabic__pct">{Math.round(scoreOf(stage.answers) * 100)}%</p>
          {stage.passed ? (
            <>
              <blockquote className="arabic__beat">
                <ArabicText text={CHAPTER.outro} />
              </blockquote>
              <p className="arabic__rank-won">
                You are <bdi lang="ar">ضيف</bdi>, a guest of the house.
              </p>
            </>
          ) : (
            <p>
              {progress.guest
                ? 'Good practice. The sign still reads the same.'
                : `You need ${Math.round(trial.accuracy * 100)}% to pass. The innkeeper waits: try again when you’re ready.`}
            </p>
          )}
          <p className="arabic__xp">+{xpFor(stage.answers, stage.passed ? trial.xp : 0)} XP</p>
          <NextStep />
          {!stage.passed && <Button onClick={begin}>Try again</Button>}
        </div>
      )}
    </section>
  );
}
