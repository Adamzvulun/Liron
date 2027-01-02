import { guardTap } from '../../../core/player/useDialogFocus.ts';
import { Xp } from '../../../core/player/Xp.tsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SubjectApi } from '../../../core/subject.ts';
import { MorsePlayer } from '../player.ts';
import { schedule } from '../timing.ts';
import {
  applyTrial,
  speedOf,
  parseProgress,
  pendingTrial,
  reportRun,
  skippedTrials,
  unlockedChars,
  weightsFor,
  type MorseProgress,
} from './progress.ts';
import { Review, Run } from './Lesson.tsx';
import { replayResult, type RunScore } from './score.ts';
import { NotSaved } from '../../../core/ui/NotSaved.tsx';
import './lesson.css';
import { ContractPaid } from '../../../core/player/ContractPaid.tsx';
import { NextStep } from '../../../core/road/NextStep.tsx';
import { REPLAY_NOT_SAVED, usePlayingAgain, useDoneBefore } from '../../../core/road/replay.ts';
import { ReplayEnd } from '../../../core/road/ReplayEnd.tsx';
import { Button } from '../../../core/ui/Button.tsx';
import { FailedCard } from '../../../core/ui/FailedCard.tsx';
import { isLost, moveFocus } from '../../../core/ui/screenFocus.ts';
import { CHAPTERS } from '../questline.ts';
import { useAfresh } from '../../../core/road/roadHere.ts';

// A chapter's trial (#34): with every lamp lit, copy the trial's characters (50) at its accuracy
// (90%) to open the gate. Passing unlocks the next chapter's first character and pays the
// trial's XP; failing costs nothing but the attempt.
// `skipped` (#1548) is the first trial of a chapter the player was placed past: the letters up to
// that chapter's end, the same XP, and the lesson stays where it is.

type Stage =
  { kind: 'intro' } | { kind: 'run' } | { kind: 'result'; score: RunScore; passed: boolean };

export function Trial({
  api,
  onLeave,
  skipped = false,
}: {
  api: SubjectApi;
  onLeave: () => void;
  skipped?: boolean;
}) {
  // A double tap on the way back to the journey would go back twice.
  const afresh = useAfresh();
  const gone = useRef(false);
  const leave = () => {
    if (gone.current) return;
    gone.current = true;
    onLeave();
  };
  const player = useMemo(() => new MorsePlayer(), []);
  useEffect(() => () => player.close(), [player]);
  const replay = usePlayingAgain() !== null;
  const before = useDoneBefore();
  const [progress, setProgress] = useState<MorseProgress | null>(null);
  const [failed, setFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [stage, setStage] = useState<Stage>({ kind: 'intro' });
  /** The trial being faced; kept after passing, when progress no longer has it pending. */
  const [chapter, setChapter] = useState<ReturnType<typeof pendingTrial>>(undefined);

  useEffect(() => {
    let live = true;
    api.loadState().then(
      (s) => {
        if (!live) return;
        const p = parseProgress(s);
        setProgress(p);
        setChapter(skipped ? skippedTrials(p)[0] : pendingTrial(p));
      },
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [api, skipped]);

  // As in the lessons: a card that takes its button with it hands the focus to the new title.
  useEffect(() => {
    if (isLost(document.activeElement)) moveFocus(document.querySelector('section.lesson h2'));
  }, [stage.kind]);

  if (failed) {
    return <FailedCard>The tower’s records couldn’t be read.</FailedCard>;
  }
  if (!progress) return <p className="lesson__loading">Lighting the lamps…</p>;
  if (!chapter) {
    return skipped ? (
      <div className="lesson__card wood-board lesson__start">
        <p>No trial from before your start is waiting.</p>
        <Button onClick={leave}>Back to your journey</Button>
      </div>
    ) : (
      <p className="lesson__card wood-board">
        No gate is closed right now. Light the next lamps first.
      </p>
    );
  }
  const { trial } = chapter;
  // A skipped trial plays its own chapter's letters and those before, not all that are open now.
  const end = CHAPTERS.slice(0, chapter.number).reduce((n, c) => n + c.letters.length, 0);
  const played = skipped ? { ...progress, unlocked: end } : progress;
  const unlocked = unlockedChars(played);
  // The database pays a trial's chest only after the one before it.
  const missed = CHAPTERS.filter(
    (c) => c.number < chapter.number && !progress.trials.includes(c.number),
  ).length;
  const speed = speedOf(progress);

  const face = () => afresh() || setStage({ kind: 'run' });

  const finish = (score: RunScore) => {
    const at = new Date();
    const { next, passed } = applyTrial(progress, chapter, score, at);
    setProgress(next);
    setStage({ kind: 'result', score, passed });
    const plan = score.results.map((r) => r.char).join('');
    const seconds = schedule(plan.replace(/(.{5})/g, '$1 '), speed).duration;
    // The trial's XP goes in the run's own save: paid apart, a failure lost it for good, since
    // the trial no longer waits to be retried (review, 2026-11-15).
    reportRun(api, next, score, false, seconds, at, passed ? trial.xp : 0).then(
      () => setSaveFailed(false),
      () => setSaveFailed(true),
    );
  };

  return (
    <section className="lesson" aria-label={`Trial: ${trial.name}`}>
      {saveFailed &&
        // A skipped trial’s result has its box after its buttons.
        !(stage.kind === 'result' && !replay && skipped) &&
        (replay ? (
          <p className="lesson__warning" role="alert">
            {REPLAY_NOT_SAVED}
          </p>
        ) : (
          <NotSaved api={api} />
        ))}
      {stage.kind === 'intro' && (
        <div className="lesson__card wood-board lesson__start">
          <p className="lesson__kicker">Chapter {chapter.number} · Trial</p>
          <h2 className="lesson__title">{trial.name}</h2>
          {before ? (
            // Played again, there is no gate to open and no mark to pass.
            <p>{trial.chars} characters. Type or tap each one as you hear it.</p>
          ) : (
            <>
              {skipped ? (
                // The trial's own words are about a gate that is shut; this player is past it.
                <p>
                  The letters up to the end of chapter {chapter.number}. Type or tap each one as you
                  hear it.
                </p>
              ) : (
                <p>{trial.text}</p>
              )}
              <p className="lesson__note">
                {trial.chars} characters · {Math.round(trial.accuracy * 100)}% to pass
                <span className="round-xp"> · </span>
                <Xp>{trial.xp}</Xp>
              </p>
            </>
          )}
          <Button
            onClick={() => {
              void player.unlock();
              // The keys come under the finger: a double tap’s second types none.
              guardTap();
              face();
            }}
          >
            Face the trial
          </Button>
        </div>
      )}
      {stage.kind === 'run' && (
        <Run
          asks
          unlocked={unlocked}
          weights={weightsFor(played, new Set())}
          speed={speed}
          seconds={0}
          count={trial.chars}
          player={player}
          onDone={finish}
        />
      )}
      {stage.kind === 'result' && replay && (
        <div className="lesson__card wood-board lesson__start">
          <ReplayEnd kind="letters" {...replayResult(stage.score)}>
            <Review score={stage.score} player={player} charWpm={speed.charWpm} />
          </ReplayEnd>
        </div>
      )}
      {stage.kind === 'result' && !replay && (
        <div className="lesson__card wood-board lesson__start">
          <p className={`lesson__pct${stage.passed ? ' is-good' : ''}`}>
            {Math.round(stage.score.accuracy * 100)}%
          </p>
          <p className="lesson__kicker">
            {stage.score.right} of {stage.score.played} right
            {stage.score.extra > 0 ? ` · ${stage.score.extra} extra` : ''}
          </p>
          {skipped ? (
            <>
              <h2 className="lesson__title">{stage.passed ? 'Trial passed' : 'Not this time'}</h2>
              {stage.passed ? (
                <>
                  <p className="lesson__note">
                    <Xp>{trial.xp}</Xp>
                  </p>
                  <p>Your lessons stay where they are.</p>
                  <Button onClick={leave}>Back to your journey</Button>
                </>
              ) : (
                <>
                  <p>
                    {trial.name} needs {Math.round(trial.accuracy * 100)}%. Try again now, or come
                    back to it later.
                  </p>
                  <div className="lesson__actions">
                    <Button kind="plain" onClick={leave}>
                      Back to your journey
                    </Button>
                    <Button onClick={face}>Try again</Button>
                  </div>
                </>
              )}
              <ContractPaid />
              <NotSaved api={api} result />
            </>
          ) : stage.passed ? (
            <>
              <h2 className="lesson__title">The gate opens</h2>
              <p>{chapter.outro}</p>
              <p className="lesson__note">
                <Xp>{trial.xp}</Xp>
                <span className="round-xp"> ·</span>{' '}
                {chapter === CHAPTERS[CHAPTERS.length - 1]
                  ? 'every lamp in the tower is lit'
                  : 'a new chapter begins'}
              </p>
              {missed > 0 && (
                <p>
                  This trial’s chest comes once you pass the earlier{' '}
                  {missed === 1 ? 'trial too. It’s' : 'trials too. They’re'} in Your journey.
                </p>
              )}
              <NextStep told={chapter.outro} />
              <Button onClick={onLeave}>Back to the tower hall</Button>
            </>
          ) : (
            <>
              <h2 className="lesson__title">The gate holds</h2>
              <p>
                {trial.name} needs {Math.round(trial.accuracy * 100)}%. Practice in the lessons, or
                try again now.
              </p>
              <div className="lesson__actions">
                <NextStep />
                <Button kind="plain" onClick={onLeave}>
                  Back to the hall
                </Button>
                <Button onClick={face}>Try again</Button>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
