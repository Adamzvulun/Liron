import { useRound } from '../../../core/ui/leaveRound.ts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SubjectApi } from '../../../core/subject.ts';
import { charLabel, MORSE_CHARS } from '../code.ts';
import { lessonNow, lessonTimeout } from '../../../core/pause.ts';
import { spaceIsForButton } from '../../../core/ui/spaceKey.ts';
import { MorsePlayer } from '../player.ts';
import { schedule } from '../timing.ts';
import { buildRun, GROUP_SIZE, RUN_SECONDS, type RunPlan } from './build.ts';
import {
  applyRun,
  pendingTrial,
  speedOf,
  isWarmup,
  newestChar,
  nextChar,
  notBegun,
  parseProgress,
  reportRun,
  toMeet as charsToMeet,
  unlockedChars,
  weightsFor,
  type MorseProgress,
  speedWords,
} from './progress.ts';
import { climb } from './ladder.ts';
import { GATE_RUNS, replayResult, scoreCopy, SKIP, type RunScore } from './score.ts';
import { NotSaved } from '../../../core/ui/NotSaved.tsx';
import './lesson.css';
import { ContractPaid } from '../../../core/player/ContractPaid.tsx';
import { NextStep } from '../../../core/road/NextStep.tsx';
import { REPLAY_NOT_SAVED, usePlayingAgain, useDoneBefore } from '../../../core/road/replay.ts';
import { ReplayEnd } from '../../../core/road/ReplayEnd.tsx';
import { guardTap } from '../../../core/player/useDialogFocus.ts';
import { Button } from '../../../core/ui/Button.tsx';
import { FailedCard } from '../../../core/ui/FailedCard.tsx';
import { isLost, moveFocus } from '../../../core/ui/screenFocus.ts';
import { useAfresh } from '../../../core/road/roadHere.ts';

// The Koch receive lesson (#31): meet each new character, copy one-minute runs, and light the
// next lamp after two runs in a row at 90% (docs/game/morse-lessons.md, ADR 0028). Progress is
// the Morse subject's saved state; every run feeds spaced repetition, the receive rating and XP.

const MEET_TRIALS = 10;
const KOCH = MORSE_CHARS.map((c) => c.char);

type Stage =
  | { kind: 'start' }
  | { kind: 'meet'; char: string; step: 'listen' | 'drill'; answered?: boolean }
  | { kind: 'run'; warmup: boolean }
  | { kind: 'result'; score: RunScore; passed: boolean; warmup: boolean; rung: number | null };

/** `?run=short` makes a run 4 seconds instead of one minute (for tests: enough for a few letters). */
const runSeconds = () =>
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('run') === 'short'
    ? 4
    : RUN_SECONDS;

export function KochLesson({ api, onTest }: { api: SubjectApi; onTest?: () => void }) {
  const afresh = useAfresh();
  const player = useMemo(() => new MorsePlayer(), []);
  useEffect(() => () => player.close(), [player]);
  const [seconds] = useState(runSeconds);
  const replay = usePlayingAgain() !== null;
  const before = useDoneBefore();

  const [progress, setProgress] = useState<MorseProgress | null>(null);
  const [failed, setFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [due, setDue] = useState<Set<string>>(new Set());
  const [stage, setStage] = useState<Stage>({ kind: 'start' });
  // A letter being met is saved when done: before its first answer there is nothing to lose.
  const inRound = stage.kind === 'run' || (stage.kind === 'meet' && !!stage.answered);
  useEffect(() => (inRound ? api.holdRound() : undefined), [api, inRound]);

  useEffect(() => {
    let live = true;
    Promise.all([api.loadState(), api.dueItems({ limit: 100 })])
      .then(([state, dueItems]) => {
        if (!live) return;
        setProgress(parseProgress(state));
        setDue(new Set(dueItems.map((d) => d.itemId.replace(/^char:/, ''))));
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [api]);

  // A press that changes the card takes its button with it: the focus goes to the new title,
  // not to the page or a ring round the whole lesson (#1413). And the second of a double tap takes
  // nothing on the new card (#1586). Keys are never held back.
  const view = stage.kind === 'meet' ? `${stage.char} ${stage.step}` : stage.kind;
  useEffect(() => {
    guardTap();
    if (isLost(document.activeElement)) moveFocus(document.querySelector('section.lesson h2'));
  }, [view]);

  if (failed) {
    return <FailedCard>The tower’s records couldn’t be read.</FailedCard>;
  }
  if (!progress) return <p className="lesson__loading">Lighting the lamps…</p>;

  const unlocked = unlockedChars(progress);
  const newest = newestChar(progress);
  const lessonNo = progress.unlocked - 1;
  const meeting = charsToMeet(progress);
  const speed = speedOf(progress);

  const save = (next: MorseProgress) => {
    setProgress(next);
    api.saveState(next).catch(() => setSaveFailed(true));
  };

  const startRun = () => setStage({ kind: 'run', warmup: isWarmup(progress, new Date()) });

  const begin = () => {
    if (afresh()) return;
    void player.unlock();
    const first = meeting[0];
    if (first) setStage({ kind: 'meet', char: first, step: 'listen' });
    else startRun();
  };

  const doneMeeting = (char: string) => {
    const next = { ...progress, met: [...progress.met, char] };
    save(next);
    const another = charsToMeet(next)[0];
    if (another) setStage({ kind: 'meet', char: another, step: 'listen' });
    else startRun();
  };

  const finishRun = (score: RunScore, warmup: boolean) => {
    const at = new Date();
    const run = applyRun(progress, score, at, warmup);
    const { unlockedNow } = run;
    const { next, rung } = climb(
      progress,
      run.next,
      score,
      at,
      warmup,
      runSeconds() === RUN_SECONDS ? undefined : 1, // a test's short run
    );
    // A replay saves none of this, so its header stays as it was.
    if (!replay) setProgress(next);
    setStage({ kind: 'result', score, passed: unlockedNow, warmup, rung });
    reportRun(api, next, score, unlockedNow, seconds, at).then(
      () => setSaveFailed(false),
      () => setSaveFailed(true),
    );
    setDue((d) => new Set([...d].filter((c) => !score.byChar.has(c))));
  };

  return (
    <section className="lesson" aria-label={`Lesson ${lessonNo}`}>
      <header className="lesson__top">
        <span className="lesson__badge">Lesson {lessonNo}</span>
        <span className="lesson__letters" aria-label="Letters you have">
          {unlocked.map((c) => (
            <span key={c} className={c === newest ? 'is-new' : undefined}>
              {c}
            </span>
          ))}
        </span>
        <span className="lesson__speed">{speedWords(speed)}</span>
      </header>
      {saveFailed &&
        // A passed run has no way on of the road’s, so its box is after its buttons.
        !(stage.kind === 'result' && stage.passed && !replay) &&
        (replay ? (
          <p className="lesson__warning" role="alert">
            {REPLAY_NOT_SAVED}
          </p>
        ) : (
          <NotSaved api={api} />
        ))}

      {stage.kind === 'start' && (
        <StartCard
          lessonNo={lessonNo}
          newChars={meeting.length ? meeting : newest ? [newest] : unlocked}
          gateDone={trailingPasses(progress.recent)}
          warmup={isWarmup(progress, new Date())}
          trial={pendingTrial(progress)?.trial.name}
          allLit={progress.unlocked >= MORSE_CHARS.length}
          replay={before}
          onBegin={begin}
          onTest={!replay && notBegun(progress) ? onTest : undefined}
        />
      )}
      {stage.kind === 'meet' && (
        <Meet
          key={stage.char + stage.step}
          char={stage.char}
          step={stage.step}
          known={unlocked.filter((c) => c !== stage.char)}
          player={player}
          charWpm={speed.charWpm}
          effWpm={speed.effWpm}
          onListened={() => setStage({ ...stage, step: 'drill' })}
          onAnswer={() => setStage({ ...stage, answered: true })}
          onDone={() => doneMeeting(stage.char)}
        />
      )}
      {stage.kind === 'run' && (
        <Run
          asks
          unlocked={unlocked}
          newChar={stage.warmup ? undefined : newest}
          weights={weightsFor(progress, due)}
          speed={speed}
          seconds={seconds}
          player={player}
          onDone={(score) => finishRun(score, stage.warmup)}
        />
      )}
      {stage.kind === 'result' && (
        <Result
          score={stage.score}
          passed={stage.passed}
          warmup={stage.warmup}
          rung={stage.rung}
          runsAtGate={stage.passed ? GATE_RUNS : trailingPasses(progress.recent)}
          trialName={pendingTrial(progress)?.trial.name}
          nextChar={stage.passed ? unlocked[unlocked.length - 1] : nextChar(progress)}
          player={player}
          charWpm={speed.charWpm}
          onAgain={startRun}
          onUnlock={() => afresh() || setStage({ kind: 'start' })}
          saves={api}
        />
      )}
    </section>
  );
}

/** How many of the latest runs in a row were at 90% or better. */
function trailingPasses(history: readonly number[]): number {
  let n = 0;
  for (let i = history.length - 1; i >= 0 && (history[i] ?? 0) >= 0.9; i--) n++;
  return n;
}

function StartCard({
  lessonNo,
  newChars,
  gateDone,
  warmup,
  trial,
  allLit,
  replay,
  onBegin,
  onTest,
}: {
  lessonNo: number;
  newChars: string[];
  gateDone: number;
  warmup: boolean;
  /** The trial that holds the next lamp, if one does: runs then light nothing. */
  trial?: string;
  /** Every character learned and no trial left: runs keep the ear, and light nothing. */
  allLit: boolean;
  /** A lamp played again: nothing here counts. */
  replay: boolean;
  onBegin: () => void;
  /** The way to the entrance test (#1549), for a player who hasn't begun. */
  onTest?: () => void;
}) {
  // While a trial holds the gate, runs are practice; promising a lamp misled (review, 2026-11-15).
  if (trial && !replay) {
    return (
      <div className="lesson__card wood-board lesson__start">
        <h2 className="lesson__title">Practice your letters</h2>
        <p>
          The next lamp waits behind the trial, <strong>{trial}</strong>, in the tower hall. Runs
          here keep your ear sharp for it.
        </p>
        <Button onClick={onBegin}>Begin</Button>
      </div>
    );
  }
  if (allLit && !replay) {
    return (
      <div className="lesson__card wood-board lesson__start">
        <h2 className="lesson__title">Keep your ear sharp</h2>
        <p>
          Every lamp in the tower is lit. Runs here keep all {MORSE_CHARS.length} characters fresh,
          at full speed.
        </p>
        <Button onClick={onBegin}>Begin</Button>
      </div>
    );
  }
  return (
    <div className="lesson__card wood-board lesson__start">
      <div className="lesson__lamps" aria-hidden="true">
        {newChars.map((c) => (
          <span key={c} className="lesson__lamp lesson__lamp--small">
            {c}
          </span>
        ))}
      </div>
      <h2 className="lesson__title">
        {lessonNo === 1 ? 'Hear K and M' : `Add ${newChars.map(charLabel).join(' and ')}`}
      </h2>
      <p>
        Characters play at full speed. Type or tap each one as you hear it.
        {!replay && ' Two runs in a row at 90% light the next lamp.'}
      </p>
      {warmup ? (
        <p className="lesson__note">Welcome back. The first run is a warm-up for your ear.</p>
      ) : (
        gateDone > 0 && <p className="lesson__note">1 of 2 runs done. One more at 90%.</p>
      )}
      <Button onClick={onBegin}>{onTest ? 'Start from the beginning' : 'Begin'}</Button>
      {onTest && (
        <Button
          kind="plain"
          onClick={() => {
            // The second tap of a double tap must not start the test.
            guardTap();
            onTest();
          }}
        >
          I already know some
        </Button>
      )}
    </div>
  );
}

/** Meet a new character: hear it with its letter, then tell it apart from ones you know. */
function Meet({
  char,
  step,
  known,
  player,
  charWpm,
  effWpm,
  onListened,
  onAnswer,
  onDone,
}: {
  char: string;
  step: 'listen' | 'drill';
  known: string[];
  player: MorsePlayer;
  charWpm: number;
  effWpm: number;
  onListened: () => void;
  onAnswer: () => void;
  onDone: () => void;
}) {
  const hear = useCallback(
    (text: string) => player.play(text, { charWpm, effWpm }),
    [player, charWpm, effWpm],
  );
  useEffect(() => {
    if (step === 'listen') void hear(`${char} ${char} ${char}`);
  }, [step, char, hear]);

  if (step === 'listen') {
    return (
      <div className="lesson__card wood-board lesson__meet">
        <h2 className="lesson__kicker">New sound</h2>
        <span className="lesson__lamp" aria-live="polite">
          {char}
        </span>
        <p>This is {char}. Listen to its rhythm, don’t count it.</p>
        <div className="lesson__actions">
          <Button kind="plain" onClick={() => void hear(char)}>
            Hear it again
          </Button>
          <Button onClick={onListened}>I’ve got it</Button>
        </div>
      </div>
    );
  }
  return <Drill char={char} known={known} hear={hear} onAnswer={onAnswer} onDone={onDone} />;
}

function Drill({
  char,
  known,
  hear,
  onAnswer,
  onDone,
}: {
  char: string;
  known: string[];
  hear: (text: string) => Promise<unknown>;
  onAnswer: () => void;
  onDone: () => void;
}) {
  const choices = useMemo(() => [char, ...known.slice(-2)].sort(), [char, known]);
  const [trial, setTrial] = useState(0);
  const [answer, setAnswer] = useState(() => pickTarget(char, choices));
  const [feedback, setFeedback] = useState<'right' | 'wrong' | null>(null);
  const [picked, setPicked] = useState<string | null>(null);

  useEffect(() => {
    void hear(answer);
  }, [answer, trial, hear]);
  // The pause after an answer ends with the screen (review, 2026-11-15).
  const pause = useRef(() => {});
  useEffect(() => () => pause.current(), []);
  useRound(trial > 0 || feedback !== null);

  const choose = (c: string) => {
    if (feedback) return;
    onAnswer();
    const right = c === answer;
    setFeedback(right ? 'right' : 'wrong');
    setPicked(c);
    pause.current = lessonTimeout(
      () => {
        setFeedback(null);
        setPicked(null);
        if (trial + 1 >= MEET_TRIALS) return onDone();
        setTrial((t) => t + 1);
        setAnswer(pickTarget(char, choices));
      },
      right ? 500 : 1200,
    );
    if (!right) void hear(answer);
  };

  return (
    <div className="lesson__card wood-board lesson__meet">
      <h2 className="lesson__kicker">
        Which one was it? {trial + 1} / {MEET_TRIALS}
      </h2>
      <div className="lesson__choices">
        {choices.map((c) => (
          <button
            key={c}
            type="button"
            className={`lesson__choice${feedback && c === answer ? ` is-${feedback === 'right' ? 'right' : 'answer'}` : ''}${feedback === 'wrong' && c === picked ? ' is-wrong' : ''}`}
            onClick={() => choose(c)}
          >
            {c}
          </button>
        ))}
      </div>
      <p className="lesson__feedback" aria-live="polite">
        {feedback === 'wrong'
          ? `Not quite: it was ${answer}.`
          : feedback === 'right'
            ? 'Right!'
            : ''}
      </p>
      <Button kind="plain" onClick={() => void hear(answer)}>
        Play again
      </Button>
    </div>
  );
}

function pickTarget(newChar: string, choices: string[]): string {
  // The new one half the time, so it gets the practice.
  if (Math.random() < 0.5) return newChar;
  const others = choices.filter((c) => c !== newChar);
  return others[Math.floor(Math.random() * others.length)] ?? newChar;
}

/** One copy run: groups play, you type or tap what you hear. */
export function Run({
  unlocked,
  newChar,
  weights,
  speed,
  seconds,
  count,
  player,
  plan: given,
  asks,
  onDone,
}: {
  /** Leaving mid-run is asked about first (the entrance test tells the player to leave at any time). */
  asks?: boolean;
  /** The letters to play, instead of a run built here (the entrance test). */
  plan?: RunPlan;
  unlocked: string[];
  newChar?: string;
  weights: ReadonlyMap<string, number>;
  speed: { charWpm: number; effWpm: number };
  seconds: number;
  /** A fixed number of characters instead of a length in time (trials). */
  count?: number;
  player: MorsePlayer;
  onDone: (score: RunScore) => void;
}) {
  const plan = useMemo(
    () => given ?? buildRun(unlocked, speed, { newChar, weights, seconds, count }),
    // A new run each time the component mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const total = useMemo(() => schedule(plan.groups.join(' '), speed).duration, [plan, speed]);
  const [copied, setCopied] = useState<string[]>([]);
  const copiedRef = useRef<string[]>([]);
  const [progress, setProgress] = useState(0);
  const [playing, setPlaying] = useState(true);
  useRound(!!asks && copied.length > 0);

  const add = useCallback((c: string) => {
    copiedRef.current = c === '⌫' ? copiedRef.current.slice(0, -1) : [...copiedRef.current, c];
    setCopied(copiedRef.current);
  }, []);

  useEffect(() => {
    let stopped = false;
    let frame = 0;
    const started = lessonNow();
    const tick = () => {
      setProgress(Math.min(1, (lessonNow() - started) / 1000 / total));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    let last = () => {};
    const finish = () => {
      cancelAnimationFrame(frame);
      if (stopped) return;
      setPlaying(false);
      // A moment to type the last character. Leaving meanwhile cancels the run (review,
      // 2026-11-15): it mustn't save after the hall has loaded.
      last = lessonTimeout(() => onDone(scoreCopy(plan.chars, copiedRef.current)), 1200);
    };
    // If the sound can't start (the browser refused), the run still ends with what was copied.
    player.play(plan.groups.join(' '), speed).then((pb) => pb.done.then(finish), finish);
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      last();
      player.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // Space on the message icon opens the form (#1555), unless a click or tap left the focus there.
      const icon = e.target instanceof Element && e.target.closest('.message-icon');
      if (e.key === ' ' && icon && spaceIsForButton(icon)) return;
      const k = e.key.toUpperCase();
      if (unlocked.includes(k)) add(k);
      else if (e.key === ' ') add(SKIP);
      else if (e.key === 'Backspace') add('⌫');
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [unlocked, add]);

  const groups: string[] = [];
  for (let i = 0; i < copied.length; i += GROUP_SIZE)
    groups.push(copied.slice(i, i + GROUP_SIZE).join(''));

  return (
    <div className="lesson__run">
      <div className="lesson__card wood-board lesson__copy">
        <div
          className="lesson__progress"
          role="progressbar"
          aria-label="Run"
          aria-valuenow={Math.round(progress * 100)}
        >
          <span style={{ width: `${progress * 100}%` }} />
        </div>
        <h2 className="lesson__kicker">
          {playing ? 'Listening… copy what you hear' : 'Run finished'}
        </h2>
        <div className="lesson__copied" aria-live="off" data-testid="copied">
          {groups.length ? (
            groups.map((g, i) => <span key={i}>{g}</span>)
          ) : (
            <span className="lesson__hint">Your copy appears here</span>
          )}
        </div>
        <p className="lesson__keys">
          On a keyboard: type the letters · space skips one · backspace fixes
        </p>
      </div>
      <div className="lesson__pad" aria-label="Letter keys">
        {unlocked.map((c) => (
          <button key={c} type="button" className="lesson__key" onClick={() => add(c)}>
            {c}
          </button>
        ))}
      </div>
      <div className="lesson__aux">
        <button type="button" className="lesson__key lesson__key--aux" onClick={() => add(SKIP)}>
          {SKIP} Skip
        </button>
        <button
          type="button"
          className="lesson__key lesson__key--aux"
          onClick={() => add('⌫')}
          aria-label="Delete"
        >
          ⌫
        </button>
      </div>
    </div>
  );
}

function Result({
  score,
  passed,
  warmup,
  rung,
  trialName,
  runsAtGate,
  nextChar,
  player,
  charWpm,
  onAgain,
  onUnlock,
  saves,
}: {
  score: RunScore;
  passed: boolean;
  warmup: boolean;
  /** The speed-ladder rung this run opened. */
  rung: number | null;
  /** The chapter's trial, if it holds the gate now. */
  trialName?: string;
  runsAtGate: number;
  nextChar?: string;
  player: MorsePlayer;
  charWpm: number;
  onAgain: () => void;
  onUnlock: () => void;
  saves: SubjectApi;
}) {
  const pct = Math.round(score.accuracy * 100);
  const review = <Review score={score} player={player} charWpm={charWpm} />;
  if (usePlayingAgain())
    return (
      <div className="lesson__card wood-board lesson__start">
        <ReplayEnd kind="letters" {...replayResult(score)}>
          {review}
        </ReplayEnd>
      </div>
    );

  return (
    <div className="lesson__result">
      <div className="lesson__card wood-board lesson__score is-koch">
        <p className={`lesson__pct${score.accuracy >= 0.9 ? ' is-good' : ''}`}>{pct}%</p>
        <h2 className="lesson__kicker">
          {score.right} of {score.played} right
          {score.extra > 0 ? ` · ${score.extra} extra` : ''}
        </h2>
        <div
          className="lesson__gate"
          role="img"
          aria-label={`${runsAtGate} of ${GATE_RUNS} runs at 90%`}
        >
          {Array.from({ length: GATE_RUNS }, (_, i) => (
            <span key={i} className={i < runsAtGate ? 'is-lit' : undefined} />
          ))}
        </div>
        {rung && (
          <p className="lesson__title" role="status">
            A new rung opens: {rung} wpm! Your letters play at {rung} from now on, unless you chose
            a speed on the dial.
          </p>
        )}
        {passed ? (
          <>
            <p className="lesson__title">
              {nextChar ? `Two in a row! ${nextChar} is next.` : 'Every letter is lit!'}
            </p>
            {nextChar && <Button onClick={onUnlock}>Meet {nextChar}</Button>}
            <ContractPaid />
          </>
        ) : (
          <>
            <p>
              {trialName
                ? `Every lamp of this chapter is lit. ${trialName} waits in the tower hall; these runs keep your ear sharp.`
                : warmup
                  ? 'Warm-up done. Now the runs count toward the next lamp.'
                  : !nextChar
                    ? 'Every letter is lit. Keep your ear sharp.'
                    : score.accuracy >= 0.9
                      ? 'One more run at 90% lights the next lamp.'
                      : 'Keep going: two runs in a row at 90% light the next lamp.'}
            </p>
            <NextStep onHere={onAgain} again="Next run" />
          </>
        )}
      </div>

      <div className="lesson__card wood-board lesson__review">{review}</div>
      {passed && <NotSaved api={saves} result />}
    </div>
  );
}

/** A run's review: what played against what you copied, then each letter. */
export function Review({
  score,
  player,
  charWpm,
}: {
  score: RunScore;
  player: MorsePlayer;
  charWpm: number;
}) {
  const groups: RunScore['results'][] = [];
  for (let i = 0; i < score.results.length; i += GROUP_SIZE)
    groups.push(score.results.slice(i, i + GROUP_SIZE));
  const hear = (c: string) => void player.play(c, { charWpm });
  const letters = [...score.byChar.entries()].sort(
    (a, b) => KOCH.indexOf(a[0]) - KOCH.indexOf(b[0]),
  );
  return (
    <>
      <h3 className="lesson__subtitle">What played · what you copied</h3>
      {score.results.some((r) => !r.right) && (
        <p className="lesson__keys">Tap a red letter to hear it again.</p>
      )}
      <div className="lesson__groups">
        {groups.map((g, i) => (
          <span key={i} className="lesson__group">
            {g.map((r, j) =>
              r.right ? (
                <span key={j} className="lesson__cell">
                  {r.char}
                </span>
              ) : (
                <button
                  key={j}
                  type="button"
                  className="lesson__cell is-miss"
                  onClick={() => hear(r.char)}
                  aria-label={`${r.char}, you copied ${r.copied && r.copied !== SKIP ? r.copied : 'nothing'}. Hear ${r.char}`}
                >
                  {r.char}
                  <small>{r.copied || '–'}</small>
                </button>
              ),
            )}
          </span>
        ))}
      </div>
      <h3 className="lesson__subtitle">Each letter</h3>
      <ul className="lesson__bars">
        {letters.map(([c, t]) => (
          <li key={c}>
            <span className="lesson__bar-char">{c}</span>
            <span className="lesson__bar">
              <span style={{ width: `${(t.right / t.played) * 100}%` }} />
            </span>
            <span className="lesson__bar-pct">{Math.round((t.right / t.played) * 100)}%</span>
          </li>
        ))}
      </ul>
    </>
  );
}
