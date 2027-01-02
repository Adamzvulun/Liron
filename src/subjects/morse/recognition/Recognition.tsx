import { useRound } from '../../../core/ui/leaveRound.ts';
import { Xp } from '../../../core/player/Xp.tsx';
import { ComboMark } from '../../../core/progress/ComboMark.tsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { SubjectApi } from '../../../core/subject.ts';
import { lessonNow, lessonTimeout } from '../../../core/pause.ts';
import { MorsePlayer } from '../player.ts';
import { charWpmOf, parseProgress, unlockedChars, type MorseProgress } from '../lesson/progress.ts';
import { applyRound, reportRound, xpForRound } from './report.ts';
import {
  FUSE_MS,
  pickNext,
  pointsFor,
  ROUND_SECONDS,
  summarize,
  type Attempt,
  type RoundSummary,
} from './game.ts';
import { NotSaved } from '../../../core/ui/NotSaved.tsx';
import '../lesson/lesson.css';
import { usePlayingAgain } from '../../../core/road/replay.ts';
import './recognition.css';
import { NextStep } from '../../../core/road/NextStep.tsx';
import { Button } from '../../../core/ui/Button.tsx';
import { FailedCard } from '../../../core/ui/FailedCard.tsx';
import { useAfresh } from '../../../core/road/roadHere.ts';

// Instant Recognition (#32): a character plays, you press it before the lamp goes out. Only
// characters unlocked in the Koch lessons are used. Each round saves the personal best and each
// letter's reaction time (slow letters come up more next time), rates each letter in the receive
// skill, and pays XP (report.ts).

/** `?run=short` makes a round 10 seconds (for tests). */
const roundSeconds = () =>
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('run') === 'short'
    ? 10
    : ROUND_SECONDS;

type Phase = 'ready' | 'playing' | 'done';

/** The last answer, shown until the next letter plays. */
interface Feedback {
  right: boolean;
  char: string;
  ms: number;
  /** Whether each earlier answer in the round was right, for the combo mark. */
  before: boolean[];
}

/** A live region for the combo mark (#822): it is there from the start, so the mark is announced. */
export function ComboLine({ feedback }: { feedback: Feedback | null }) {
  return <div aria-live="polite">{feedback?.right && <ComboMark before={feedback.before} />}</div>;
}

export function Recognition({ api }: { api: SubjectApi }) {
  const afresh = useAfresh();
  const [progress, setProgress] = useState<MorseProgress | null>(null);
  const [failed, setFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [phase, setPhase] = useState<Phase>('ready');
  const [summary, setSummary] = useState<RoundSummary | null>(null);
  const [bestBefore, setBestBefore] = useState(0);
  const [seconds] = useState(roundSeconds);
  /** The latest progress, for the round's end (the round must not restart when it changes). */
  const latest = useRef<MorseProgress | null>(null);
  const replay = usePlayingAgain() !== null;

  const finish = useCallback(
    (attempts: Attempt[]) => {
      const before = latest.current;
      if (!before) return;
      const s = summarize(attempts);
      const next = applyRound(before, s);
      // A replay saves none of this, so no best it shows is beaten by it.
      if (!replay) {
        latest.current = next;
        setProgress(next);
      }
      setBestBefore(before.recognition.best);
      setSummary(s);
      setPhase('done');
      reportRound(api, next, attempts, s, seconds, s.points > before.recognition.best).then(
        () => setSaveFailed(false),
        () => setSaveFailed(true),
      );
    },
    [api, replay, seconds],
  );

  useEffect(() => {
    let live = true;
    api.loadState().then(
      (s) => {
        if (!live) return;
        const p = parseProgress(s);
        latest.current = p;
        setProgress(p);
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
  const chars = unlockedChars(progress);
  const best = progress.recognition.best;

  const play = () => afresh() || setPhase('playing');

  return (
    <section className="lesson ir" aria-label="Instant Recognition">
      {phase === 'ready' && (
        <div className="lesson__card wood-board lesson__start">
          <span className="lesson__lamp lesson__lamp--small" aria-hidden="true">
            ⚡
          </span>
          <h2 className="lesson__title">Instant Recognition</h2>
          <p>
            A letter plays once. Press it before the lamp goes out. The faster you are, the more
            points you score. The round lasts {seconds} seconds.
          </p>
          <p className="lesson__note">Your letters: {chars.join(' ')}</p>
          {best > 0 && <p className="lesson__keys">Your best: {best} points</p>}
          <Button onClick={play}>Start round</Button>
        </div>
      )}
      {saveFailed && <NotSaved api={api} />}
      {phase === 'playing' && (
        <Round
          chars={chars}
          charWpm={charWpmOf(progress)}
          seconds={seconds}
          startAvg={progress.recognition.avgMs}
          onDone={finish}
        />
      )}
      {phase === 'done' && summary && (
        <Summary
          summary={summary}
          best={best}
          isBest={summary.points > bestBefore}
          xp={xpForRound(summary)}
          onAgain={play}
        />
      )}
    </section>
  );
}

interface Current {
  char: string;
  /** Audio-clock time when the sound ends and the fuse starts. */
  endsAt: number;
  /** Sound length in ms, so the lamp starts dimming when the sound ends. */
  soundMs: number;
  n: number;
}

function Round({
  chars,
  charWpm,
  seconds,
  startAvg,
  onDone,
}: {
  chars: string[];
  charWpm: number;
  seconds: number;
  /** Each letter's saved reaction time, so slow letters come up more from the start. */
  startAvg: Readonly<Record<string, number>>;
  onDone: (attempts: Attempt[]) => void;
}) {
  const [current, setCurrent] = useState<Current | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [score, setScore] = useState(0);
  const [left, setLeft] = useState(seconds);
  const [began, setBegan] = useState(false);
  useRound(began);
  /** Set once the round starts; the letter keys call it. */
  const press = useRef<(k: string) => void>(() => {});

  // The whole round lives in this effect: it starts on mount and stops on unmount.
  useEffect(() => {
    const player = new MorsePlayer();
    const attempts: Attempt[] = [];
    const avg = new Map<string, number>(Object.entries(startAvg));
    const recent: string[] = [];
    const startedAt = lessonNow();
    let now: Current | null = null;
    let fuse = () => {};
    let pause = () => {};
    let n = 0;
    let over = false;

    const next = async () => {
      if (over) return;
      if ((lessonNow() - startedAt) / 1000 >= seconds) {
        over = true;
        onDone(attempts);
        return;
      }
      const char = pickNext(chars, avg, recent);
      recent.push(char);
      const pb = await player.play(char, { charWpm });
      const endsAt = pb.startsAt + (pb.chars[0]?.end ?? 0);
      const soundMs = Math.max(0, (endsAt - player.now()) * 1000);
      now = { char, endsAt, soundMs, n: ++n };
      setCurrent(now);
      fuse = lessonTimeout(() => answer(''), soundMs + FUSE_MS);
    };

    const answer = (pressed: string) => {
      if (!now || over) return;
      const { char, endsAt } = now;
      now = null;
      fuse();
      const ms = pressed ? Math.max(0, Math.round((player.now() - endsAt) * 1000)) : FUSE_MS;
      const attempt: Attempt = { char, pressed, right: pressed === char, ms };
      attempts.push(attempt);
      if (pressed) setBegan(true);
      const prev = avg.get(char);
      avg.set(
        char,
        attempt.right
          ? prev === undefined
            ? ms
            : 0.6 * prev + 0.4 * ms
          : Math.max(prev ?? 0, FUSE_MS),
      );
      setScore((s) => s + pointsFor(attempt));
      setFeedback({
        right: attempt.right,
        char,
        ms,
        before: attempts.slice(0, -1).map((a) => a.right),
      });
      setCurrent(null);
      if (!attempt.right) void player.play(char, { charWpm });
      pause = lessonTimeout(
        () => {
          setFeedback(null);
          go();
        },
        attempt.right ? 450 : 1300,
      );
    };

    // If the sound can't start (the browser refused), the round ends with what was answered,
    // as the Koch Run does, instead of waiting for a letter that never plays.
    const go = () => {
      next().catch(() => {
        if (over) return;
        over = true;
        fuse();
        onDone(attempts);
      });
    };
    press.current = answer;
    void player.unlock().then(go, go);
    const timer = window.setInterval(
      () => setLeft(Math.max(0, Math.ceil(seconds - (lessonNow() - startedAt) / 1000))),
      250,
    );
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toUpperCase();
      if (!chars.includes(k)) return;
      e.preventDefault();
      answer(k);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      over = true;
      window.clearInterval(timer);
      fuse();
      pause();
      window.removeEventListener('keydown', onKey);
      player.close();
    };
    // The round runs once per mount; its inputs don't change while it plays.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="ir__round">
      <div className="ir__status">
        <span>
          Score <strong>{score}</strong>
        </span>
        <span>
          <strong>{left}</strong> s left
        </span>
      </div>
      <div className="lesson__card wood-board ir__stage">
        <span
          key={current?.n ?? 'idle'}
          className={`ir__lamp${current ? ' is-burning' : ''}${feedback ? (feedback.right ? ' is-right' : ' is-wrong') : ''}`}
          style={
            current
              ? { animationDelay: `${current.soundMs}ms`, animationDuration: `${FUSE_MS}ms` }
              : undefined
          }
          aria-live="polite"
        >
          {feedback ? feedback.char : ''}
        </span>
        <p className="ir__feedback">
          <span>
            {feedback
              ? feedback.right
                ? `${feedback.ms} ms`
                : `It was ${feedback.char}`
              : current
                ? 'Which letter?'
                : ' '}
          </span>
        </p>
        <ComboLine feedback={feedback} />
      </div>
      <div className="lesson__pad" role="group" aria-label="Letter keys">
        {chars.map((c) => (
          <button key={c} type="button" className="lesson__key" onClick={() => press.current(c)}>
            {c}
          </button>
        ))}
      </div>
    </div>
  );
}

function Summary({
  summary,
  best,
  isBest,
  xp,
  onAgain,
}: {
  summary: RoundSummary;
  best: number;
  isBest: boolean;
  xp: number;
  onAgain: () => void;
}) {
  const replay = usePlayingAgain() !== null;
  const slowest = [...summary.byChar.entries()].sort(
    (a, b) => (b[1].right ? b[1].avgMs : 1e9) - (a[1].right ? a[1].avgMs : 1e9),
  );
  return (
    <div className="lesson__result">
      <div className="lesson__card wood-board lesson__score">
        <p className="lesson__pct is-good">{summary.points}</p>
        <p className="lesson__kicker">points</p>
        {isBest && !replay && <p className="lesson__note">New personal best!</p>}
        <p>
          {summary.right} of {summary.answered} right
          {summary.avgMs > 0 && <> · {summary.avgMs} ms on average</>}
        </p>
        <p className="lesson__keys">
          {best > 0 && (
            <>
              Your best: {best}
              <span className="round-xp"> · </span>
            </>
          )}
          <Xp>{xp}</Xp>
        </p>
        <NextStep onHere={onAgain} />
        {/* Off the road, NextStep has its own “Play again”. */}
        {!replay && <Button onClick={onAgain}>Play again</Button>}
      </div>
      <div className="lesson__card wood-board lesson__review">
        <h3 className="lesson__subtitle">Slowest letters first</h3>
        <ul className="lesson__bars ir__bars">
          {slowest.map(([c, t]) => (
            <li key={c}>
              <span className="lesson__bar-char">{c}</span>
              <span className="lesson__bar">
                <span
                  style={{ width: `${t.right ? (100 * (FUSE_MS - t.avgMs)) / FUSE_MS : 0}%` }}
                />
              </span>
              <span className="lesson__bar-pct">
                {t.right ? `${Math.round(t.avgMs)} ms` : 'missed'}
              </span>
            </li>
          ))}
        </ul>
        <p className="lesson__keys">A fuller bar means a faster answer.</p>
      </div>
    </div>
  );
}
