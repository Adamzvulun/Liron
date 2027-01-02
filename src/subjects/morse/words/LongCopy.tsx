import { useRound } from '../../../core/ui/leaveRound.ts';
import { lessonNow } from '../../../core/pause.ts';
import { Xp } from '../../../core/player/Xp.tsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { NextStep } from '../../../core/road/NextStep.tsx';
import type { SubjectApi } from '../../../core/subject.ts';
import { Button } from '../../../core/ui/Button.tsx';
import { Status } from './Status.tsx';
import { speedOf, type MorseProgress } from '../lesson/progress.ts';
import { MorsePlayer } from '../player.ts';
import { choicesFor } from '../qso/fortyWinters.ts';
import { Ask } from '../qso/Ask.tsx';
import { openOperators, OPERATORS } from '../qso/onAir.ts';
import {
  answersScore,
  buildLine,
  copyBehind,
  copyScore,
  reportLong,
  xpForLong,
} from './longCopy.ts';
import { NotSaved } from '../../../core/ui/NotSaved.tsx';

// The Long Copy (#509): one line, heard once (below 28 wpm, once more for half credit), then three
// questions; from 28 wpm you type it a word behind. Design: docs/game/morse-speed.md §3.

export function LongCopy({
  api,
  progress,
  onAgain,
  onLeave,
  onScore,
  busy,
}: {
  api: SubjectApi;
  progress: MorseProgress;
  onAgain: () => void;
  onLeave: () => void;
  /** The milestone check's probe: hands over the score and saves nothing, rates nothing. */
  onScore?: (score: number) => void;
  /** The check's score is being saved. */
  busy?: boolean;
}) {
  const speed = speedOf(progress);
  const behind = copyBehind(speed.charWpm);
  // The check's probe (`onScore`) draws its wrong answers from everyone, as in the months before.
  const probe = !!onScore;
  const line = useMemo(
    () => buildLine(openOperators(progress.radio), Math.random, probe ? OPERATORS : undefined),
    [progress.radio, probe],
  );
  const choices = useMemo(() => line.questions.map((q) => choicesFor(q)), [line]);
  const [playing, setPlaying] = useState(true);
  const [again, setAgain] = useState(false);
  const [typed, setTyped] = useState('');
  const [score, setScore] = useState<number | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [picked, setPicked] = useState(false);
  const [answers, setAnswers] = useState<string[] | null>(null);
  useRound(score === null && (typed !== '' || picked));
  const player = useRef<MorsePlayer | null>(null);
  const started = useRef(0);

  const play = async () => {
    try {
      const pb = await (player.current ??= new MorsePlayer()).play(line.text, speed);
      await pb.done;
    } catch {
      // No sound (the browser refused it): the questions still open.
    }
  };
  useEffect(() => {
    let live = true;
    started.current = lessonNow();
    void play().then(() => live && setPlaying(false));
    return () => {
      live = false;
      player.current?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the line plays once, when it is built
  }, [line]);

  const finish = (raw: number) => {
    const s = again ? raw / 2 : raw;
    if (onScore) return onScore(s);
    setScore(s);
    reportLong(api, s, speed.charWpm, (lessonNow() - started.current) / 1000).then(
      () => setSaveFailed(false),
      () => setSaveFailed(true),
    );
  };

  const leave = () => {
    player.current?.close();
    onLeave();
  };
  const leaveButton = (
    <Button kind="plain" busy={busy} onClick={leave}>
      Leave
    </Button>
  );

  if (score !== null) {
    return (
      <div className="lesson__card wood-board words__result">
        <p className="lesson__kicker">The Long Copy · {speed.charWpm} wpm</p>
        <p className="lesson__score">
          {Math.round(score * 100)}%<Xp>{xpForLong(score)}</Xp>
        </p>
        <p className="lesson__note words__best">
          {answers
            ? `${line.questions.filter((q, i) => answers[i] === q.answer).length} of ${line.questions.length} right`
            : 'Scored on the words you copied right'}
          {again && ' · half credit for hearing it twice'}
        </p>
        <p className="words__played">{line.text}</p>
        {behind && <p className="lesson__note">You copied: {typed || 'nothing'}</p>}
        {answers && (
          <ul className="words__answers">
            {line.questions.map((q, i) => (
              <li key={q.ask}>
                {q.ask} You said <strong>{answers[i]}</strong>.{' '}
                {answers[i] === q.answer ? '✓ Right.' : `✕ It was ${q.answer}.`}
              </li>
            ))}
          </ul>
        )}
        {saveFailed && <NotSaved api={api} />}
        <div className="lesson__actions">
          <NextStep onHere={onAgain} />
          <Button onClick={onAgain}>Another line</Button>
          {leaveButton}
        </div>
      </div>
    );
  }

  if (behind) {
    return (
      <div className="lesson__card wood-board lesson__copy">
        <Status
          live="polite"
          start={`The Long Copy · ${speed.charWpm} wpm, once · `}
          ends={['copy one word behind', 'finish']}
          now={playing ? 'copy one word behind' : 'finish'}
        />
        <label className="words__behind">
          Your copy, word by word
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value.toUpperCase())}
            autoFocus
            readOnly={busy}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <div className="lesson__actions">
          <Button
            disabled={playing}
            busy={busy}
            onClick={() => finish(copyScore(line.text, typed))}
          >
            Done
          </Button>
          {leaveButton}
        </div>
      </div>
    );
  }

  if (playing)
    return (
      <div className="lesson__card wood-board lesson__copy">
        <p className="lesson__kicker">The Long Copy · {speed.charWpm} wpm · listening…</p>
        <p role="status">Listen to the whole line. Nothing shows until it ends.</p>
        <div className="lesson__actions">{leaveButton}</div>
      </div>
    );

  return (
    <Ask
      busy={busy}
      message={line}
      choices={choices}
      onDone={(given) => {
        setAnswers(given);
        finish(answersScore(line.questions, given));
      }}
      onPick={() => setPicked(true)}
    >
      {!again && !picked && (
        <Button
          kind="plain"
          onClick={() => {
            setAgain(true);
            setPlaying(true);
            void play().then(() => setPlaying(false));
          }}
        >
          Hear it again, for half credit
        </Button>
      )}
      {leaveButton}
    </Ask>
  );
}
