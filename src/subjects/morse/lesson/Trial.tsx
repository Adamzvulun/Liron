import { Xp } from '../../../core/player/Xp.tsx';
import { useEffect, useMemo, useState } from 'react';
import type { SubjectApi } from '../../../core/subject.ts';
import { MorsePlayer } from '../player.ts';
import { schedule } from '../timing.ts';
import {
  applyTrial,
  speedOf,
  parseProgress,
  pendingTrial,
  reportRun,
  unlockedChars,
  weightsFor,
  type MorseProgress,
} from './progress.ts';
import { Review, Run } from './Lesson.tsx';
import type { RunScore } from './score.ts';
import './lesson.css';
import { NextStep } from '../../../core/road/NextStep.tsx';
import { REPLAY_NOT_SAVED, usePlayingAgain } from '../../../core/road/replay.ts';
import { ReplayEnd } from '../../../core/road/ReplayEnd.tsx';
import { Button } from '../../../core/ui/Button.tsx';
import { FailedCard } from '../../../core/ui/FailedCard.tsx';
import { CHAPTERS } from '../questline.ts';

// A chapter's trial (#34): with every lamp lit, copy the trial's characters (50) at its accuracy
// (90%) to open the gate. Passing unlocks the next chapter's first character and pays the
// trial's XP; failing costs nothing but the attempt.

type Stage =
  { kind: 'intro' } | { kind: 'run' } | { kind: 'result'; score: RunScore; passed: boolean };

export function Trial({ api, onLeave }: { api: SubjectApi; onLeave: () => void }) {
  const player = useMemo(() => new MorsePlayer(), []);
  useEffect(() => () => player.close(), [player]);
  const replay = usePlayingAgain() !== null;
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
        setChapter(pendingTrial(p));
      },
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [api]);

  if (failed) {
    return <FailedCard>The tower’s records couldn’t be read.</FailedCard>;
  }
  if (!progress) return <p className="lesson__loading">Lighting the lamps…</p>;
  if (!chapter) {
    return (
      <p className="lesson__card wood-board">
        No gate is closed right now. Light the next lamps first.
      </p>
    );
  }
  const { trial } = chapter;
  const unlocked = unlockedChars(progress);
  const speed = speedOf(progress);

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
      {saveFailed && (
        <p className="lesson__warning" role="alert">
          {replay
            ? REPLAY_NOT_SAVED
            : 'Your trial couldn’t be saved. Check your connection and try again.'}
        </p>
      )}
      {stage.kind === 'intro' && (
        <div className="lesson__card wood-board lesson__start">
          <p className="lesson__kicker">Chapter {chapter.number} · Trial</p>
          <h2 className="lesson__title">{trial.name}</h2>
          {replay ? (
            // The trial's own words name the mark and the gate.
            <p>{trial.chars} characters. Type or tap each one as you hear it.</p>
          ) : (
            <>
              <p>{trial.text}</p>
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
              setStage({ kind: 'run' });
            }}
          >
            Face the trial
          </Button>
        </div>
      )}
      {stage.kind === 'run' && (
        <Run
          unlocked={unlocked}
          weights={weightsFor(progress, new Set())}
          speed={speed}
          seconds={0}
          count={trial.chars}
          player={player}
          onDone={finish}
        />
      )}
      {stage.kind === 'result' && replay && (
        <div className="lesson__card wood-board lesson__start">
          <ReplayEnd
            kind="letters"
            share={stage.score.accuracy}
            score={`${Math.round(stage.score.accuracy * 100)}%`}
          >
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
          {stage.passed ? (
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
                <Button onClick={() => setStage({ kind: 'run' })}>Try again</Button>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
