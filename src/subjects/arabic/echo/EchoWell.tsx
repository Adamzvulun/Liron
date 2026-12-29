import { useRound } from '../../../core/ui/leaveRound.ts';
import { useEffect, useRef, useState } from 'react';
import type { Item } from '../../../core/content/schema.ts';
import type { SubjectApi } from '../../../core/subject.ts';
import { Ar } from '../lesson/ScriptLesson.tsx';
import { seeded } from '../lesson/questions.ts';
import { useAudio } from '../lesson/useAudio.ts';
import { SoundNotice } from '../lesson/Sound.tsx';
import { useSound, type Play } from '../lesson/useSound.ts';
import { guardPage } from '../../../core/player/useDialogFocus.ts';
import { enoughAnswered, parseProgress, type ArabicProgress } from '../progress.ts';
import { DECK, ECHO_POOL, wordsFrom, type Word } from '../words.ts';
import {
  applyRound,
  audioOf,
  currentPair,
  HEARD_STREAK,
  PAIRS,
  roundQuestions,
  type PairQuestion,
  type Side,
  type SoundPair,
} from './pairs.ts';
import { reportRound, xpOfRound, type PairAnswer } from './report.ts';
import { HearIt } from './HearIt.tsx';
import { HEAR_MIN, hearable, hearOpen, hearPool, type HearSentence } from './hear.ts';
import { Shadowing } from './Shadowing.tsx';
import { NotSaved } from '../../../core/ui/NotSaved.tsx';
import './echo.css';
import { ComboMark } from '../../../core/progress/ComboMark.tsx';
import { NextStep } from '../../../core/road/NextStep.tsx';
import { REPLAY_NOT_SAVED, usePlayingAgain, useDoneBefore } from '../../../core/road/replay.ts';
import { ReplayEnd } from '../../../core/road/ReplayEnd.tsx';
import { Button } from '../../../core/ui/Button.tsx';
import { FailedCard } from '../../../core/ui/FailedCard.tsx';
import { lessonNow } from '../../../core/pause.ts';
import { NoDeck } from '../NoDeck.tsx';
import { useAfresh } from '../../../core/road/roadHere.ts';

type Stage =
  | { kind: 'start' }
  | { kind: 'shadow' }
  | { kind: 'hear' }
  | {
      kind: 'round';
      questions: PairQuestion[];
      index: number;
      answers: PairAnswer[];
      startedAt: number;
    }
  | {
      kind: 'result';
      answers: PairAnswer[];
      heard: SoundPair | null;
      next: ArabicProgress;
      /** More than half skipped: it isn’t counted as a round. */
      short: boolean;
    };

const secondsSince = (t: number) => (lessonNow() - t) / 1000;
const SIDES: readonly Side[] = ['a', 'b'];
/** A choice shows the word alone, without the plural the deck adds in brackets. */
const bare = (s: string) => s.replace(/\s*\(.*?\)/g, '');

/**
 * The echo well (#193, E14): "Hear the difference", ear training on the sounds a Hebrew
 * speaker mixes up, one pair at a time (docs/game/mic-practice.md §2).
 */
export function EchoWell({
  api,
  shadowFirst = false,
}: {
  api: SubjectApi;
  /** Opened for a step about shadowing: its card comes first. */
  shadowFirst?: boolean;
}) {
  const replay = usePlayingAgain() !== null;
  const before = useDoneBefore();
  const afresh = useAfresh();
  const [progress, setProgress] = useState<ArabicProgress | null>(null);
  const [deck, setDeck] = useState<{
    words: Word[];
    items: Item[];
    hear: readonly HearSentence[];
  } | null>(null);
  const [failed, setFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [stage, setStage] = useState<Stage>({ kind: 'start' });
  const play = useAudio(api, stage.kind === 'round' ? stage.questions.map(audioOf) : []);

  useEffect(() => {
    let live = true;
    Promise.all([api.loadState(), api.privateContent(DECK)]).then(
      ([state, pack]) => {
        if (!live) return;
        setProgress(parseProgress(state));
        setDeck({
          words: wordsFrom(pack.items, ECHO_POOL),
          items: pack.items,
          hear: hearPool(pack.items).pool,
        });
      },
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [api]);

  if (failed) return <FailedCard>The well’s rope couldn’t be found.</FailedCard>;
  if (!progress || !deck) return <p className="arabic__loading">Lowering the bucket…</p>;
  // Every round and every sentence here is the deck's: without it, say so before the rope.
  if (deck.items.length === 0) return <NoDeck what="words" />;

  const start = () => {
    if (afresh()) return;
    setStage({
      kind: 'round',
      // A pair played again is that pair alone.
      questions: roundQuestions(progress, deck.words, deck.items, seeded(Date.now()), before),
      index: 0,
      answers: [],
      startedAt: lessonNow(),
    });
  };

  const finish = (answers: PairAnswer[], asked: number, startedAt: number) => {
    // Every question skipped: nothing is saved.
    if (!answers.length) {
      setStage({ kind: 'result', answers, heard: null, next: progress, short: true });
      return;
    }
    const counts = enoughAnswered(answers.length, asked);
    const { next, heard } = applyRound(progress, answers, counts);
    setProgress(next);
    setStage({ kind: 'result', answers, heard, next, short: !counts });
    const seconds = secondsSince(startedAt);
    reportRound(api, next, answers, heard, seconds, undefined, counts).then(
      () => setSaveFailed(false),
      () => setSaveFailed(true),
    );
  };

  const advance = (at: Extract<Stage, { kind: 'round' }>, answers: PairAnswer[]) => {
    if (at.index + 1 >= at.questions.length) finish(answers, at.questions.length, at.startedAt);
    else setStage({ ...at, index: at.index + 1, answers });
  };

  const current = stage.kind === 'round' ? stage.questions[stage.index] : undefined;
  const shadow = (
    <ShadowStart
      key="shadow"
      shadowed={progress.echo.shadowed}
      onStart={() => afresh() || setStage({ kind: 'shadow' })}
    />
  );
  return (
    <section className="lesson arabic echo" aria-label="The echo well">
      {saveFailed &&
        (replay ? (
          <p className="lesson__warning" role="alert">
            {REPLAY_NOT_SAVED}
          </p>
        ) : (
          <NotSaved api={api} />
        ))}
      {stage.kind === 'start' && before && <Start progress={progress} onStart={start} replay />}
      {stage.kind === 'start' && !before && (
        <>
          {shadowFirst && shadow}
          <Start progress={progress} onStart={start} />
          {!shadowFirst && shadow}
          <HearStart
            progress={progress}
            pool={deck.hear}
            onStart={() => setStage({ kind: 'hear' })}
          />
        </>
      )}
      {stage.kind === 'hear' && (
        <HearIt
          api={api}
          items={deck.items}
          progress={progress}
          onLeave={() => setStage({ kind: 'start' })}
        />
      )}
      {stage.kind === 'shadow' && (
        <Shadowing
          api={api}
          items={deck.items}
          progress={progress}
          onSaved={setProgress}
          onLeave={() => setStage({ kind: 'start' })}
        />
      )}
      {stage.kind === 'round' && stage.questions.length === 0 && <NoDeck what="words" says />}
      {stage.kind === 'round' && current && (
        <Ask
          key={stage.index}
          question={current}
          index={stage.index}
          count={stage.questions.length}
          before={stage.answers.map((a) => a.right)}
          play={play}
          onAnswered={(right) => advance(stage, [...stage.answers, { question: current, right }])}
          onSkip={() => advance(stage, stage.answers)}
        />
      )}
      {stage.kind === 'result' && <Result stage={stage} onAgain={start} />}
    </section>
  );
}

/** The two letters of a pair, big, with their labels. */
function PairLetters({ pair }: { pair: SoundPair }) {
  return (
    <p className="echo__pair">
      {SIDES.map((s) => (
        <span key={s} className="echo__side">
          <Ar className="arabic__chip">{pair[s].letter.letter}</Ar>
          <span>{pair[s].label}</span>
        </span>
      ))}
    </p>
  );
}

function Start({
  progress,
  onStart,
  replay = false,
}: {
  progress: ArabicProgress;
  onStart: () => void;
  replay?: boolean;
}) {
  const pair = currentPair(progress);
  return (
    <div className="lesson__card wood-board lesson__start">
      <p className="lesson__kicker">The echo well · Hear the difference</p>
      <h2 className="lesson__title">{pair ? pair.title : 'Every pair heard'}</h2>
      {pair ? (
        <>
          <PairLetters pair={pair} />
          <p>{pair.tip}</p>
          {!replay && (
            <p className="arabic__note">
              Right in a row: {progress.echo.streak} of {HEARD_STREAK}. At {HEARD_STREAK}, you hear
              them apart and the next pair opens.
            </p>
          )}
        </>
      ) : (
        <p>
          You hear all {PAIRS.length} pairs apart. A round now mixes them all, to keep them sharp.
        </p>
      )}
      {!replay && (
        <ol className="echo__ladder" aria-label="The pairs">
          {PAIRS.map((x) => {
            const heard = progress.echo.heard.includes(x.id);
            const now = x.id === pair?.id;
            return (
              <li key={x.id} className={heard ? 'is-heard' : now ? 'is-now' : ''}>
                <Ar>{`${x.a.letter.letter} ${x.b.letter.letter}`}</Ar> {x.title}
                {heard ? ' ✓' : now ? ' · now' : ''}
              </li>
            );
          })}
        </ol>
      )}
      <Button onClick={onStart}>Listen</Button>
    </div>
  );
}

function ShadowStart({ shadowed, onStart }: { shadowed: number; onStart: () => void }) {
  return (
    <div className="lesson__card wood-board lesson__start">
      <p className="lesson__kicker">The echo well · Shadowing</p>
      <h2 className="lesson__title">Speak along</h2>
      <p>
        Hear a short sentence, then say it at the same time as the speaker, slower first. Listen
        back to yours, theirs, and both together.
      </p>
      <p className="arabic__note">
        Your recordings stay on this device, unless you ask what was heard: then that one goes to
        Groq.
        {shadowed > 0 ? ` Sentences shadowed so far: ${shadowed}.` : ''}
      </p>
      <Button onClick={onStart}>Shadow sentences</Button>
    </div>
  );
}

function HearStart({
  progress,
  pool,
  onStart,
}: {
  progress: ArabicProgress;
  pool: readonly HearSentence[];
  onStart: () => void;
}) {
  const open = hearOpen(progress, pool);
  return (
    <div className="lesson__card wood-board lesson__start">
      <p className="lesson__kicker">The echo well · Hear it</p>
      <h2 className="lesson__title">Hear a sentence</h2>
      <p>
        A sentence plays with no text. Say what it meant, then put its words in the order you heard
        them.
      </p>
      {open ? (
        <Button onClick={onStart}>Hear sentences</Button>
      ) : (
        <p className="arabic__note" role="status">
          {progress.words.chapter <= 1
            ? 'Hear it opens when you pass the first chapter of the word path.'
            : `Hear it needs at least ${HEAR_MIN} sentences from your chapters, and it has ${hearable(progress, pool).length} so far. It grows as you pass chapters.`}
        </p>
      )}
    </div>
  );
}

function Ask({
  question,
  index,
  count,
  before,
  play: rawPlay,
  onAnswered,
  onSkip,
}: {
  question: PairQuestion;
  index: number;
  count: number;
  /** Whether each earlier answer was right, for the combo mark. */
  before: readonly boolean[];
  play: Play;
  onAnswered: (right: boolean) => void;
  onSkip: () => void;
}) {
  const sound = useSound(rawPlay);
  const { play } = sound;
  const [picked, setPicked] = useState<Side | null>(null);
  // “Next” takes the focus: not for the Enter that answered, still held (#1412).
  useEffect(() => {
    if (picked !== null) guardPage(true);
  }, [picked]);
  useRound(index > 0 || picked !== null);
  const audio = audioOf(question);
  const deaf = picked === null && sound.deaf([audio]);
  const played = useRef(false);
  useEffect(() => {
    if (!played.current) {
      played.current = true;
      play(audio);
    }
  }, [audio, play]);

  const { pair } = question;
  const one = question.kind === 'one';
  const said = one ? question[question.answer] : question.word;
  const state = (s: Side) =>
    picked === null ? '' : s === question.answer ? ' is-right' : s === picked ? ' is-wrong' : '';

  return (
    <div className="lesson__card wood-board arabic__question">
      <p className="lesson__kicker">
        {one ? 'Which one?' : 'Which sound?'} · {index + 1} of {count}
      </p>
      <div className="arabic__bar" aria-hidden="true">
        <span style={{ width: `${(index / count) * 100}%` }} />
      </div>
      <h2 className="lesson__subtitle">
        {one ? 'Which word did you hear?' : 'Which sound does it start with?'}
      </h2>
      <button type="button" className="arabic__listen" onClick={() => play(audio)}>
        ▶ Play it again
      </button>
      <SoundNotice sound={sound} onSkip={deaf ? onSkip : undefined} />
      <div className="arabic__choices is-words echo__choices" role="group" aria-label="Choices">
        {SIDES.map((s) => (
          <button
            key={s}
            type="button"
            className={`arabic__choice echo__choice${state(s)}`}
            disabled={picked !== null || !sound.heard(audio)}
            onClick={() => setPicked(s)}
          >
            <Ar className="echo__glyph">
              {question.kind === 'one' ? bare(question[s].arabic) : pair[s].letter.letter}
            </Ar>
            <span className="echo__label">
              {question.kind === 'one' ? question[s].gloss : pair[s].label}
            </span>
          </button>
        ))}
      </div>
      <div className="arabic__feedback" aria-live="polite">
        {picked !== null && (
          <>
            <p className={picked === question.answer ? 'arabic__good' : 'arabic__bad'}>
              {picked === question.answer
                ? 'Right!'
                : `Not quite: it was ${question.kind === 'one' ? question[question.answer].gloss : pair[question.answer].label}.`}
            </p>
            {picked === question.answer && <ComboMark before={before} />}
            <p>
              <Ar className="arabic__example">{said.arabic}</Ar> ·{' '}
              {'latin' in said ? said.latin : said.sound} ·{' '}
              {'gloss' in said ? said.gloss : said.meaning}
            </p>
            {question.kind === 'one' && (
              <p className="echo__both">
                {SIDES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className="arabic__play echo__hear"
                    onClick={() => play(question[s].audio)}
                  >
                    ▶ {question[s].gloss}
                  </button>
                ))}
              </p>
            )}
            <Button onClick={() => onAnswered(picked === question.answer)} autoFocus>
              Next
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

function Result({
  stage,
  onAgain,
}: {
  stage: Extract<Stage, { kind: 'result' }>;
  onAgain: () => void;
}) {
  const replay = usePlayingAgain() !== null;
  const { answers, heard, next } = stage;
  const right = answers.filter((a) => a.right).length;
  const pair = currentPair(next);
  if (!answers.length)
    return (
      <div className="lesson__card wood-board lesson__start">
        <p className="lesson__kicker">{replay ? 'Session done' : 'Round done'}</p>
        <p>Nothing was graded: every question was skipped. Your progress is as it was.</p>
        <NextStep onHere={onAgain} />
        {!replay && <Button onClick={onAgain}>Another round</Button>}
      </div>
    );
  if (replay)
    return (
      <div className="lesson__card wood-board lesson__start">
        <ReplayEnd
          kind="sounds"
          share={right / answers.length}
          score={`${right} / ${answers.length}`}
        >
          {right < answers.length && (
            <ul className="arabic__words">
              {answers
                .filter((a) => !a.right)
                .map(({ question: q }, i) => {
                  const said = q.kind === 'one' ? q[q.answer] : q.word;
                  return (
                    <li key={i} className="is-wrong">
                      <Ar>{said.arabic}</Ar> {'gloss' in said ? said.gloss : said.meaning}
                    </li>
                  );
                })}
            </ul>
          )}
        </ReplayEnd>
      </div>
    );
  return (
    <div className="lesson__card wood-board lesson__start">
      <p className="lesson__kicker">Round done</p>
      <p className="arabic__pct">
        {right} / {answers.length}
      </p>
      {stage.short && !heard && (
        <p>More than half were skipped, so this round counts only as practice.</p>
      )}
      {heard ? (
        <>
          <p className="echo__heard">You hear {heard.title} apart now!</p>
          <PairLetters pair={heard} />
          <p>
            {pair
              ? `Next: ${pair.title}. The pairs you’ve heard come back now and then.`
              : 'That was the last pair. Every sound is yours.'}
          </p>
        </>
      ) : pair ? (
        <p>
          {pair.title}: {next.echo.streak} of {HEARD_STREAK} right in a row.
          {next.echo.streak === 0 ? ' A miss starts the count again: listen for the tip.' : ''}
        </p>
      ) : (
        <p>Good listening. Every pair stays sharp this way.</p>
      )}
      <p className="arabic__xp">+{xpOfRound(answers)} XP</p>
      <NextStep onHere={onAgain} />
      <Button onClick={onAgain}>Another round</Button>
    </div>
  );
}
