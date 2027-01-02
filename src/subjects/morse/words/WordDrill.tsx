import { useRound } from '../../../core/ui/leaveRound.ts';
import { Xp } from '../../../core/player/Xp.tsx';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { SubjectApi } from '../../../core/subject.ts';
import { MorsePlayer } from '../player.ts';
import {
  charWpmOf,
  speedOf,
  parseProgress,
  unlockedChars,
  type MorseProgress,
} from '../lesson/progress.ts';
import { openWords, written, type MorseWord } from '../words.ts';
import {
  applyWords,
  isRight,
  pickRound,
  reportWords,
  ROUND_WORDS,
  scoreOf,
  wordsOpen,
  xpForWords,
  type WordAttempt,
  codebookLocked,
} from './drill.ts';
import { LongCopy } from './LongCopy.tsx';
import { Rush, RushSummaryCard } from './Rush.tsx';
import { MORSE_CHARS } from '../code.ts';
import {
  applyWatch,
  reportWatch,
  WATCH_PASS,
  WATCH_WORDS,
  watchWpm,
  WATCH_XP,
  watchOpen,
  watchPassed,
  watchResult,
  watchWords,
  type WatchResult,
} from './nightWatch.ts';
import {
  applyRush,
  reportRush,
  FIRST_DIGIT,
  rushOpen,
  RUSH_START_WPM,
  summarizeRush,
  type RushCall,
} from './rush.ts';
import { COPY_BEHIND_WPM } from './longCopy.ts';
import { NotSaved } from '../../../core/ui/NotSaved.tsx';
import '../lesson/lesson.css';
import './words.css';
import { ComboMark } from '../../../core/progress/ComboMark.tsx';
import { NextStep } from '../../../core/road/NextStep.tsx';
import { REPLAY_NOT_SAVED, usePlayingAgain, useDoneBefore } from '../../../core/road/replay.ts';
import { ReplayEnd } from '../../../core/road/ReplayEnd.tsx';
import { ChallengeOffer } from '../../../core/fellowship/ChallengeOffer.tsx';
import type { ScoredRound } from '../../../core/fellowship/challenges.ts';
import { Button } from '../../../core/ui/Button.tsx';
import { Status } from './Status.tsx';
import { FailedCard } from '../../../core/ui/FailedCard.tsx';
import { BookIcon } from '../../../core/player/icons.tsx';
import { lessonNow } from '../../../core/pause.ts';
import { useAfresh } from '../../../core/road/roadHere.ts';

// The Codebook (#154): head copy of whole words. A word plays once; you type it when the sound
// has ended. AGN plays it again, once, for half credit. Q-codes, abbreviations and prosigns show
// their meaning after you answer. Design: docs/game/morse-words.md.

const shortRun = () =>
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('run') === 'short';
/** `?run=short` makes a round 3 words, and the Night Watch too (for tests). */
const roundSize = () => (shortRun() ? 3 : ROUND_WORDS);
const watchSize = () => (shortRun() ? 3 : WATCH_WORDS);

const KIND_LABEL: Record<MorseWord['kind'], string> = {
  word: 'Word',
  'q-code': 'Q-code',
  abbreviation: 'Abbreviation',
  prosign: 'Prosign',
};

interface Round {
  words: MorseWord[];
  progress: MorseProgress;
  /** The Night Watch (#179): a full 20 wpm and no AGN. */
  watch?: boolean;
}

export function WordDrill({
  api,
  start: opening,
}: {
  api: SubjectApi;
  /** Open on the Night Watch's door, or straight into a rush (a challenge taken on, task 3.4). */
  start?: 'watch' | 'rush';
}) {
  const afresh = useAfresh();
  const replay = usePlayingAgain() !== null;
  const [progress, setProgress] = useState<MorseProgress | null>(null);
  const [failed, setFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [round, setRound] = useState<Round | null>(null);
  const [result, setResult] = useState<WordAttempt[] | null>(null);
  const [starting, setStarting] = useState(false);
  const [rushing, setRushing] = useState(opening === 'rush');
  /** The Long Copy: how many lines have been started; 0 is none, and each one is built afresh. */
  const [longLine, setLongLine] = useState(0);
  /** The last round as scored for challenges (task 3.4); null until it's recorded. */
  const [scored, setScored] = useState<ScoredRound | null>(null);
  const reports = useRef(0);
  const [rushResult, setRushResult] = useState<{ calls: RushCall[]; bestBefore: number } | null>(
    null,
  );
  const [watchIntro, setWatchIntro] = useState(opening === 'watch');
  const [watchDone, setWatchDone] = useState<{
    attempts: WordAttempt[];
    result: WatchResult;
    xp: number;
  } | null>(null);
  const latest = useRef<MorseProgress | null>(null);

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

  const start = useCallback(async () => {
    const p = latest.current;
    if (!p || afresh()) return;
    setStarting(true);
    const open = openWords(unlockedChars(p));
    const ids = open.map((w) => w.id);
    // Without the review records, a round still works: it just treats every word as new.
    const [due, status] = await Promise.all([
      api.dueItems({ limit: 100 }).catch(() => []),
      api.reviewStatus(ids).catch(() => new Map()),
    ]);
    setStarting(false);
    setResult(null);
    setRushResult(null);
    setRound({
      progress: p,
      words: pickRound(
        open,
        due.map((d) => d.itemId),
        new Set(status.keys()),
        Math.random,
        roundSize(),
      ),
    });
  }, [api, afresh]);

  const showScored = useCallback((report: Promise<ScoredRound | null>) => {
    const mine = ++reports.current;
    setScored(null);
    report.then(
      (round) => {
        setSaveFailed(false);
        // A reply that comes late must not show, or resend, under a newer round (#1377).
        if (mine === reports.current) setScored(round);
      },
      () => setSaveFailed(true),
    );
  }, []);

  const finish = useCallback(
    (attempts: WordAttempt[], seconds: number) => {
      const before = latest.current;
      if (!before) return;
      const next = applyWords(before, attempts);
      latest.current = next;
      setProgress(next);
      setRound(null);
      setResult(attempts);
      showScored(reportWords(api, next, attempts, seconds));
    },
    [api, showScored],
  );

  const beginWatch = useCallback(() => {
    const p = latest.current;
    if (!p || afresh()) return;
    setWatchIntro(false);
    setWatchDone(null);
    setResult(null);
    setRushResult(null);
    setRound({ progress: p, words: watchWords(Math.random, watchSize()), watch: true });
  }, [afresh]);

  const finishWatch = useCallback(
    (attempts: WordAttempt[], seconds: number) => {
      const before = latest.current;
      if (!before) return;
      const result = watchResult(attempts);
      const first = result.passed && !watchPassed(before);
      const next = applyWatch(before, result);
      setRound(null);
      setWatchDone({ attempts, result, xp: first ? WATCH_XP.pass : WATCH_XP.try });
      // At once: a save that fails is kept and sent again, with its event (#1698).
      latest.current = next;
      setProgress(next);
      reportWatch(api, before, next, result, seconds).then(
        () => setSaveFailed(false),
        () => setSaveFailed(true),
      );
    },
    [api],
  );

  const startRush = useCallback(() => {
    if (afresh()) return;
    setResult(null);
    setRushResult(null);
    setRushing(true);
  }, [afresh]);

  const finishRush = useCallback(
    (calls: RushCall[], seconds: number) => {
      const before = latest.current;
      if (!before) return;
      const next = applyRush(before, summarizeRush(calls));
      // A replay saves none of this, so no best it shows is beaten by it.
      if (!replay) {
        latest.current = next;
        setProgress(next);
      }
      setRushing(false);
      setRushResult({ calls, bestBefore: before.rush.best });
      showScored(reportRush(api, next, calls, before.rush.best, charWpmOf(before), seconds));
    },
    [api, replay, showScored],
  );

  if (failed) {
    return <FailedCard>The tower’s records couldn’t be read.</FailedCard>;
  }
  if (!progress) return <p className="lesson__loading">Opening the Codebook…</p>;

  const open = openWords(unlockedChars(progress));

  return (
    <section className="lesson words" aria-label="The Codebook">
      {saveFailed &&
        (replay ? (
          <p className="lesson__warning" role="alert">
            {REPLAY_NOT_SAVED}
          </p>
        ) : (
          <NotSaved api={api} />
        ))}
      {longLine > 0 ? (
        <LongCopy
          key={longLine}
          api={api}
          progress={progress}
          onAgain={() => afresh() || setLongLine((n) => n + 1)}
          onLeave={() => setLongLine(0)}
        />
      ) : round ? (
        <Copy round={round} onDone={round.watch ? finishWatch : finish} />
      ) : watchIntro ? (
        <WatchIntro
          ready={watchOpen(progress, MORSE_CHARS.length)}
          passed={watchPassed(progress)}
          wpm={watchWpm(progress)}
          onBegin={beginWatch}
          onPractice={() => setWatchIntro(false)}
        />
      ) : watchDone ? (
        <WatchResultCard
          {...watchDone}
          wpm={watchWpm(progress)}
          onAgain={beginWatch}
          onPractice={() => setWatchDone(null)}
        />
      ) : rushing && rushOpen(unlockedChars(progress)) ? (
        <Rush progress={progress} onDone={finishRush} />
      ) : rushResult ? (
        <RushSummaryCard
          calls={rushResult.calls}
          best={progress.rush.best}
          charWpm={charWpmOf(progress)}
          isBest={!replay && summarizeRush(rushResult.calls).score > rushResult.bestBefore}
          onAgain={startRush}
        >
          {scored && <ChallengeOffer rounds={api.rounds} round={scored} />}
        </RushSummaryCard>
      ) : result ? (
        <Summary attempts={result} onAgain={() => void start()}>
          {scored && <ChallengeOffer rounds={api.rounds} round={scored} />}
        </Summary>
      ) : (
        <div className="lesson__card wood-board lesson__start">
          <span className="lesson__lamp lesson__lamp--small" aria-hidden="true">
            <BookIcon />
          </span>
          <h2 className="lesson__title">The Codebook</h2>
          {wordsOpen(progress) ? (
            <>
              <p>
                Operators hear whole words, not letters. A word plays once. When the sound ends,
                type it. Ask for <strong>AGN</strong> to hear it again, for half credit.
              </p>
              <p className="lesson__note">
                {open.length} {open.length === 1 ? 'word' : 'words'} open · a round is{' '}
                {Math.min(open.length, ROUND_WORDS)} {open.length === 1 ? 'word' : 'words'}
                {progress.words.best > 0 && ` · your best: ${progress.words.best} of 10`}
              </p>
              <Button onClick={() => void start()} disabled={starting}>
                {starting ? 'Opening…' : 'Start a round'}
              </Button>
              {watchOpen(progress, MORSE_CHARS.length) && (
                <Button kind="plain" onClick={() => setWatchIntro(true)}>
                  {watchPassed(progress) ? 'The Night Watch · passed' : 'Trial · The Night Watch'}
                </Button>
              )}
              <h3 className="words__subtitle">Callsign rush</h3>
              {rushOpen(unlockedChars(progress)) ? (
                <>
                  <p>
                    Made-up callsigns, from {RUSH_START_WPM} wpm. Each one you copy makes the next
                    faster; a miss slows it down.
                    {progress.rush.best > 0 &&
                      ` Your best: ${progress.rush.best}, fastest ${progress.rush.topWpm} wpm.`}
                  </p>
                  <Button kind="plain" onClick={startRush}>
                    Start the rush
                  </Button>
                </>
              ) : (
                <p className="lesson__note">Opens with {FIRST_DIGIT}</p>
              )}
              <h3 className="words__subtitle">The Long Copy</h3>
              {watchOpen(progress, MORSE_CHARS.length) ? (
                <>
                  <p>
                    A line from the Radio Room, heard once at your speed. Nothing shows until it
                    ends, then three questions. From {COPY_BEHIND_WPM} wpm you type it one word
                    behind.
                  </p>
                  <Button kind="plain" onClick={() => afresh() || setLongLine(1)}>
                    Start a Long Copy
                  </Button>
                </>
              ) : (
                <p className="lesson__note">
                  Opens once you’ve learned all {MORSE_CHARS.length} characters.
                </p>
              )}
            </>
          ) : (
            <p>{codebookLocked()}</p>
          )}
        </div>
      )}
    </section>
  );
}

type Step = 'listening' | 'typing' | 'answered';

const ENDS = [' · listening…', ' · type what you heard'] as const;

function Copy({
  round,
  onDone,
}: {
  round: Round;
  onDone: (attempts: WordAttempt[], seconds: number) => void;
}) {
  const { words, progress, watch } = round;
  const { charWpm, effWpm } = watch
    ? { charWpm: watchWpm(progress), effWpm: watchWpm(progress) }
    : speedOf(progress);
  const keys = unlockedChars(progress).filter((c) => /^[A-Z0-9]$/.test(c));
  const [n, setN] = useState(0);
  const [step, setStep] = useState<Step>('listening');
  const [typed, setTypedState] = useState('');
  // What's typed, kept at once as well as in state: a letter and a quick Enter can both arrive
  // before React re-renders, and the key handler would then answer with the copy before the
  // letter (an empty one, ignored), losing the Enter (found under load, 2026-11-23).
  const typedNow = useRef('');
  const setTyped = useCallback((to: string | ((t: string) => string)) => {
    typedNow.current = typeof to === 'function' ? to(typedNow.current) : to;
    setTypedState(typedNow.current);
  }, []);
  const [again, setAgain] = useState(false);
  const [attempts, setAttempts] = useState<WordAttempt[]>([]);
  const player = useRef<MorsePlayer | null>(null);
  const started = useRef(0);
  const answeredAt = useRef(0);
  /** Counts plays, so only the latest one's end lets you type. */
  const plays = useRef(0);
  const word = words[n];

  /** Plays a word; the caller has set the step to 'listening'. */
  const play = useCallback(
    async (w: MorseWord) => {
      const p = (player.current ??= new MorsePlayer());
      const id = ++plays.current;
      try {
        const pb = await p.play(written(w), { charWpm, effWpm });
        await pb.done;
      } catch {
        // No sound (the browser refused it): the word can still be typed, or heard again.
      }
      if (id === plays.current) setStep((s) => (s === 'listening' ? 'typing' : s));
    },
    [charWpm, effWpm],
  );

  useEffect(() => {
    if (word) void play(word);
  }, [word, play]);

  useEffect(() => {
    started.current = lessonNow();
    return () => player.current?.close();
  }, []);

  const submit = useCallback(() => {
    const copy = typedNow.current;
    if (!word || step !== 'typing' || !copy) return;
    setAttempts((a) => [...a, { word, typed: copy, again }]);
    answeredAt.current = performance.now();
    setStep('answered');
  }, [word, step, again]);

  const next = useCallback(() => {
    if (n + 1 >= words.length) {
      onDone(attempts, (lessonNow() - started.current) / 1000);
      return;
    }
    setN(n + 1);
    setStep('listening');
    setTyped('');
    setAgain(false);
  }, [n, words.length, attempts, onDone, setTyped]);

  const repeat = useCallback(() => {
    if (!word || again || watch || step === 'answered') return;
    setAgain(true);
    setTyped('');
    setStep('listening');
    void play(word);
  }, [word, again, watch, step, play, setTyped]);

  const press = useCallback(
    (k: string) => {
      if (step === 'answered') {
        if (k === 'Enter') next();
        return;
      }
      if (step !== 'typing') return;
      if (k === 'Enter') submit();
      else if (k === '⌫') setTyped((t) => t.slice(0, -1));
      else if (keys.includes(k)) setTyped((t) => (t.length < 12 ? t + k : t));
    },
    [step, next, submit, keys, setTyped],
  );

  // Layout effect: a key can arrive as soon as typing is on screen, before a plain effect runs.
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // Enter on a focused button presses it, except a letter key: after tapping letters, Enter
      // answers rather than typing the last one again (review, 2026-11-15).
      if (
        e.target instanceof HTMLButtonElement &&
        e.key === 'Enter' &&
        !e.target.closest('.lesson__pad')
      ) {
        return;
      }
      const k = e.key === 'Backspace' ? '⌫' : e.key === 'Enter' ? 'Enter' : e.key.toUpperCase();
      if (k !== '⌫' && k !== 'Enter' && !keys.includes(k)) return;
      e.preventDefault();
      press(k);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [press, keys]);

  useRound(typed !== '' || attempts.length > 0);
  if (!word) return null;
  const last = attempts[attempts.length - 1];
  const answered = step === 'answered' && last;

  return (
    <div className="lesson__run">
      <div className="lesson__card wood-board lesson__copy">
        {/* Once answered, the keys are gone: no room to hold. */}
        <Status
          start={`${watch ? 'The Night Watch · ' : ''}Word ${n + 1} of ${words.length}`}
          ends={answered ? undefined : ENDS}
          now={step === 'answered' ? '' : ENDS[step === 'listening' ? 0 : 1]}
        />
        {/* On the page before the verdict, so it and a combo are announced. */}
        <div aria-live="polite">
          {answered && (
            <>
              <div className={`words__answer ${isRight(last) ? 'is-right' : 'is-wrong'}`}>
                <p className="words__played">{written(word)}</p>
                <p className="words__verdict">
                  {isRight(last)
                    ? scoreOf(last) < 1
                      ? 'Right, on the second hearing.'
                      : 'Right.'
                    : `You copied ${last.typed || 'nothing'}.`}
                </p>
                {word.meaning && (
                  <p className="words__meaning">
                    <span>{KIND_LABEL[word.kind]}</span> {word.meaning}
                  </p>
                )}
              </div>
              {!watch && isRight(last) && <ComboMark before={attempts.slice(0, -1).map(isRight)} />}
            </>
          )}
        </div>
        {!answered && (
          <div className="lesson__copied words__typed" aria-live="off" data-testid="copied">
            {typed ? (
              <span>{typed}</span>
            ) : (
              <span className="lesson__hint">
                {step === 'listening' ? 'Listen to the whole word…' : 'Your copy appears here'}
              </span>
            )}
          </div>
        )}
        <p className="lesson__keys">On a keyboard: type the word · Enter to answer</p>
      </div>
      {answered ? (
        <div className="lesson__actions">
          <Button
            onClick={(e) => {
              // As in Panel: a double tap's second tap on Answer can land here. Keys work at once.
              if (e.detail > 0 && e.timeStamp - answeredAt.current < 400) return;
              next();
            }}
          >
            {n + 1 >= words.length ? (watch ? 'End the watch' : 'See the round') : 'Next word'}
          </Button>
        </div>
      ) : (
        <>
          <div className="lesson__pad" role="group" aria-label="Letter keys">
            {keys.map((c) => (
              <button
                key={c}
                type="button"
                className="lesson__key"
                onClick={() => press(c)}
                disabled={step !== 'typing'}
              >
                {c}
              </button>
            ))}
          </div>
          <div className="lesson__aux">
            {!watch && (
              <button
                type="button"
                className="lesson__key lesson__key--aux words__agn"
                onClick={repeat}
                disabled={again || step === 'listening'}
                aria-label="AGN: hear it again"
              >
                AGN
              </button>
            )}
            <button
              type="button"
              className="lesson__key lesson__key--aux"
              onClick={() => press('⌫')}
              disabled={step !== 'typing'}
              aria-label="Delete"
            >
              ⌫
            </button>
            <button
              type="button"
              className="lesson__key lesson__key--aux words__send"
              onClick={submit}
              disabled={step !== 'typing' || !typed}
            >
              Answer
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function Summary({
  attempts,
  onAgain,
  children,
}: {
  attempts: WordAttempt[];
  onAgain: () => void;
  children?: ReactNode;
}) {
  const right = attempts.filter(isRight).length;
  return (
    <div className="lesson__card wood-board words__result">
      <p className="lesson__kicker">Round finished</p>
      <p className="lesson__score">
        {right} of {attempts.length} words
        <Xp>{xpForWords(attempts)}</Xp>
      </p>
      <ul className="words__list">
        {attempts.map((a, i) => (
          <li key={i} className={isRight(a) ? 'is-right' : 'is-wrong'}>
            <strong>{written(a.word)}</strong>
            {!isRight(a) && <span> you copied {a.typed}</span>}
            {isRight(a) && a.again && <span> after AGN</span>}
            {a.word.meaning && <small>{a.word.meaning}</small>}
          </li>
        ))}
      </ul>
      {children}
      <div className="lesson__actions">
        <NextStep onHere={onAgain} />
        <Button onClick={onAgain}>Another round</Button>
      </div>
    </div>
  );
}

/** The Night Watch's door (#179): what it asks, before you face it. */
function WatchIntro({
  ready,
  passed,
  wpm,
  onBegin,
  onPractice,
}: {
  ready: boolean;
  passed: boolean;
  wpm: number;
  onBegin: () => void;
  onPractice: () => void;
}) {
  const replay = useDoneBefore();
  return (
    <div className="lesson__card wood-board lesson__start">
      <p className="lesson__kicker">{replay ? 'Trial' : 'Trial · the Telegraphist’s rank'}</p>
      <h2 className="lesson__title">The Night Watch</h2>
      <p>
        All night the wire talks, and the watch copies it in their head. {WATCH_WORDS} common words
        at a full {wpm} wpm, each heard once. There is no AGN on the night wire.
        {!replay && ` Copy ${WATCH_PASS} of them.`}
      </p>
      {passed && !replay && (
        <p className="lesson__note">Passed. You can keep the watch again for practice.</p>
      )}
      {ready ? (
        <Button onClick={onBegin}>Keep the watch</Button>
      ) : (
        <p className="lesson__note">
          Opens once you’ve learned all {MORSE_CHARS.length} characters.
        </p>
      )}
      {!replay && (
        <div className="lesson__actions">
          <Button kind="plain" onClick={onPractice}>
            Practice in the Codebook
          </Button>
        </div>
      )}
    </div>
  );
}

function WatchResultCard({
  attempts,
  wpm,
  result,
  xp,
  onAgain,
  onPractice,
}: {
  attempts: WordAttempt[];
  wpm: number;
  result: WatchResult;
  xp: number;
  onAgain: () => void;
  onPractice: () => void;
}) {
  const list = (
    <ul className="words__list">
      {attempts.map((a, i) => (
        <li key={i} className={isRight(a) ? 'is-right' : 'is-wrong'}>
          <strong>{written(a.word)}</strong>
          {!isRight(a) && <span> you copied {a.typed}</span>}
        </li>
      ))}
    </ul>
  );
  if (usePlayingAgain())
    return (
      <div className="lesson__card wood-board words__result">
        <ReplayEnd
          kind="words"
          share={result.right / result.total}
          score={`${result.right} / ${result.total}`}
        >
          {list}
        </ReplayEnd>
      </div>
    );
  return (
    <div className="lesson__card wood-board words__result">
      <p className={`lesson__pct${result.passed ? ' is-good' : ''}`}>
        {result.right} / {result.total}
      </p>
      <p className="lesson__kicker">words copied · {wpm} wpm</p>
      <h2 className="lesson__title">
        {result.passed
          ? 'Dawn, and nothing missed'
          : `The watch needs ${WATCH_PASS} of ${WATCH_WORDS}`}
      </h2>
      {list}
      <p className="lesson__note round-xp">+{xp} XP</p>
      <div className="lesson__actions">
        <Button kind="plain" onClick={onPractice}>
          Practice in the Codebook
        </Button>
        <NextStep onHere={onAgain} />
        <Button onClick={onAgain}>{result.passed ? 'Keep it again' : 'Try again'}</Button>
      </div>
    </div>
  );
}
