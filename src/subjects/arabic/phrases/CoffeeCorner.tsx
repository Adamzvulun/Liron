import { useRound } from '../../../core/ui/leaveRound.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FitWord } from '../ArabicText.tsx';
import { MAX_DUE_ONLY, type ReviewGrade, type SubjectApi } from '../../../core/subject.ts';
import { parseProgress, type ArabicProgress } from '../progress.ts';
import { enoughAnswered } from '../progress.ts';
import { endsSentence, longChoices, seeded } from '../lesson/questions.ts';
import { useAudio } from '../lesson/useAudio.ts';
import { SoundNotice } from '../lesson/Sound.tsx';
import { useSound, type Play } from '../lesson/useSound.ts';
import { guardPage, guardTap } from '../../../core/player/useDialogFocus.ts';
import { DECK } from '../words.ts';
import {
  PHRASE_SETS,
  phrasesOf,
  SET_PASS,
  coffeeEvents,
  setPassed,
  coffeeXp,
  understandQuestions,
  type Phrase,
  type UnderstandQuestion,
} from './sets.ts';
import { Compare, type Saving } from './Compare.tsx';
import { countLine, notePhrase, type CheckedPhrases } from './takes.ts';
import { ComboMark } from '../../../core/progress/ComboMark.tsx';
import { NextStep } from '../../../core/road/NextStep.tsx';
import { REPLAY_NOT_SAVED, usePlayingAgain, useDoneBefore } from '../../../core/road/replay.ts';
import { ReplayEnd } from '../../../core/road/ReplayEnd.tsx';
import { Button } from '../../../core/ui/Button.tsx';
import { FailedCard } from '../../../core/ui/FailedCard.tsx';
import { lessonNow } from '../../../core/pause.ts';
import { NoDeck } from '../NoDeck.tsx';
import { NotSaved } from '../../../core/ui/NotSaved.tsx';
import { useAfresh } from '../../../core/road/roadHere.ts';

/** Due phrases from earlier sets mixed into a session. */
const REVIEWS = 5;

type Stage =
  | { kind: 'start' }
  | { kind: 'meet'; index: number }
  | {
      kind: 'understand';
      questions: UnderstandQuestion[];
      index: number;
      right: string[];
      /** Each answer by ear in order, right or not, for the combo. */
      marks: boolean[];
      skipped: string[];
    }
  | {
      kind: 'say';
      index: number;
      right: string[];
      marks: boolean[];
      said: string[];
      skipped: string[];
    }
  | {
      kind: 'result';
      right: string[];
      marks: boolean[];
      said: string[];
      /** Asked by ear and not understood. */
      missed: Phrase[];
      asked: number;
      short: boolean;
      passed: boolean;
      /** The set that comes after the one just passed, or null if it was the last. */
      nextTitle: string | null;
    };

/**
 * The coffee corner (#45): survival phrases from the deck. Meet a set's phrases (hear them,
 * record yourself and compare), then understand them by ear, then say each one and judge it
 * yourself. Understanding 90% of a set passes it; every phrase is reviewed with FSRS.
 */
export function CoffeeCorner({ api }: { api: SubjectApi }) {
  const replay = usePlayingAgain() !== null;
  const before = useDoneBefore();
  const afresh = useAfresh();
  const [progress, setProgress] = useState<ArabicProgress | null>(null);
  const [all, setAll] = useState<Phrase[][] | null>(null);
  const [due, setDue] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [stage, setStage] = useState<Stage>({ kind: 'start' });
  const [started, setStarted] = useState(0);
  useRound(
    (stage.kind === 'understand' && stage.index > 0) ||
      (stage.kind === 'say' && (stage.index > 0 || stage.marks.length > 0)),
  );
  // The set's recordings, signed together as soon as it's known (#124).
  const setAudio = (all?.[Math.min(progress?.phraseSet ?? 1, PHRASE_SETS.length) - 1] ?? []).map(
    (p) => p.audio,
  );
  const play = useAudio(api, setAudio);
  const savingRef = useRef<Promise<unknown>>(Promise.resolve());
  /** What this round’s Say it checks came to, for the line at its end only: nothing saved reads it. */
  const [checked, setChecked] = useState<CheckedPhrases>(new Map());

  useEffect(() => {
    let live = true;
    // Only the phrases' own cards: the first 50 due of the whole subject were often all words
    // and letters, and the phrases never came back for review (review, 2026-11-19).
    // Asked 200 at a time, the most dueItems takes (third review, 2026-11-19): there are 95
    // phrases today, and more sets mustn't stop the corner from opening.
    const only = PHRASE_SETS.flatMap((s) => s.items);
    const chunks = Array.from({ length: Math.ceil(only.length / MAX_DUE_ONLY) }, (_, i) =>
      only.slice(i * MAX_DUE_ONLY, (i + 1) * MAX_DUE_ONLY),
    );
    const dueAll = Promise.all(
      chunks.map((ids) => api.dueItems({ limit: ids.length, only: ids })),
    ).then((parts) => parts.flat());
    Promise.all([api.loadState(), api.privateContent(DECK), dueAll]).then(
      ([state, pack, dueItems]) => {
        if (!live) return;
        setProgress(parseProgress(state));
        setAll(PHRASE_SETS.map((s) => phrasesOf(s, pack.items)));
        setDue(dueItems.map((d) => d.itemId));
      },
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [api]);

  const setNo = Math.min(progress?.phraseSet ?? 1, PHRASE_SETS.length);
  const set = PHRASE_SETS[setNo - 1];
  const phrases = useMemo(() => all?.[setNo - 1] ?? [], [all, setNo]);
  const allDone = (progress?.phraseSet ?? 1) > PHRASE_SETS.length;
  // A set played again is that set alone.
  const reviews = useMemo(
    () =>
      (all ?? [])
        .slice(0, before ? 0 : setNo - 1)
        .flat()
        .filter((p) => due.includes(p.id))
        .slice(0, REVIEWS),
    [all, setNo, due, before],
  );

  if (failed) return <FailedCard>The coffee corner couldn’t load.</FailedCard>;
  if (!progress || !all || !set) return <p className="arabic__loading">Brewing the coffee…</p>;
  if (!phrases.length) return <NoDeck what="phrases" />;

  const pool = all.flat();
  const begin = (seed: number) => {
    if (afresh()) return;
    setStarted(lessonNow());
    setChecked(new Map());
    setStage({
      kind: 'understand',
      questions: understandQuestions([...phrases, ...reviews], pool, seeded(seed)),
      index: 0,
      right: [],
      marks: [],
      skipped: [],
    });
  };

  const finish = ({ right, marks, said, skipped }: Extract<Stage, { kind: 'say' }>) => {
    const passed = !allDone && setPassed(phrases, right, skipped);
    const next: ArabicProgress = {
      ...progress,
      phraseSet: passed ? progress.phraseSet + 1 : progress.phraseSet,
      phrasesMet: [...new Set([...progress.phrasesMet, ...phrases.map((p) => p.id)])],
      sessions: progress.sessions + 1,
    };
    setProgress(next);
    // Just reviewed: not due again for "Another round" (review, 2026-11-19).
    const heard = [...phrases, ...reviews].filter((p) => !skipped.includes(p.id));
    const asked = heard.length;
    setDue((d) => d.filter((id) => !reviews.some((p) => p.id === id && !skipped.includes(id))));
    // Read the next set's title now: after setProgress, setNo already points past this set.
    const nextTitle = PHRASE_SETS[progress.phraseSet]?.title ?? null;
    const short = !enoughAnswered(
      phrases.filter((p) => !skipped.includes(p.id)).length,
      phrases.length,
    );
    const missed = heard.filter((p) => !right.includes(p.id));
    setStage({ kind: 'result', right, marks, said, missed, asked, short, passed, nextTitle });
    const at = new Date();
    (async () => {
      const reviewGrades = heard.map((p) => {
        const ok = right.includes(p.id);
        // A due review is only understood, never said: understanding it is a good review.
        // A new phrase is good once you've also said it, hard if only understood.
        const review = !phrases.some((x) => x.id === p.id);
        const grade: ReviewGrade = !ok ? 'again' : review || said.includes(p.id) ? 'good' : 'hard';
        return { itemId: p.id, grade };
      });
      await api.saveSession({
        state: next,
        reviews: reviewGrades,
        results: heard.map((p) => ({
          skill: 'listen',
          itemId: p.id,
          score: right.includes(p.id) ? 1 : 0,
        })),
        xp: coffeeXp(marks, said.length, passed),
        minutes: (lessonNow() - started) / 60000,
        events: coffeeEvents(!short),
        at,
      });
    })().then(
      () => setSaveFailed(false),
      () => setSaveFailed(true),
    );
  };

  const advance = (
    at: Extract<Stage, { kind: 'understand' }>,
    right: string[],
    marks: boolean[],
    skipped: string[],
  ) => {
    if (at.index + 1 < at.questions.length)
      setStage({ ...at, index: at.index + 1, right, marks, skipped });
    else setStage({ kind: 'say', index: 0, right, marks, said: [], skipped });
  };

  const count = countLine(checked);
  const current = stage.kind === 'understand' ? stage.questions[stage.index] : undefined;
  return (
    <section className="lesson arabic" aria-label="Coffee corner">
      {saveFailed &&
        (replay ? (
          <p className="lesson__warning" role="alert">
            {REPLAY_NOT_SAVED}
          </p>
        ) : (
          <NotSaved api={api} />
        ))}
      {stage.kind === 'start' && (
        <div className="lesson__card wood-board lesson__start">
          <p className="lesson__kicker">
            Coffee corner · {allDone ? 'every set' : `set ${setNo} of ${PHRASE_SETS.length}`}
          </p>
          <h2 className="lesson__title">{allDone ? 'Keep them warm' : set.title}</h2>
          <p>
            {allDone
              ? 'You’ve passed every set. A round keeps the last set and your due phrases fresh.'
              : set.intro}
          </p>
          <p className="arabic__note">
            Hear each phrase, understand it by ear, then say it yourself.
            {!before && ` Understand ${Math.round(SET_PASS * 100)}% to pass the set.`}
            {reviews.length > 0 && ` ${reviews.length} earlier phrases are due for review too.`}
          </p>
          <div className="lesson__actions">
            {!(before && phrases.every((p) => progress.phrasesMet.includes(p.id))) && (
              <Button
                kind={phrases.every((p) => progress.phrasesMet.includes(p.id)) ? 'plain' : 'main'}
                onClick={() => {
                  // At large text the card’s “Next” comes under a second tap (#1412).
                  guardTap();
                  if (afresh()) return;
                  setStage({ kind: 'meet', index: 0 });
                }}
              >
                Meet the phrases
              </Button>
            )}
            {phrases.every((p) => progress.phrasesMet.includes(p.id)) && (
              <Button onClick={() => begin(Date.now())}>Practice</Button>
            )}
          </div>
        </div>
      )}
      {stage.kind === 'meet' && (
        <MeetPhrase
          key={stage.index}
          phrase={phrases[stage.index] as Phrase}
          index={stage.index}
          count={phrases.length}
          play={play}
          check={api}
          savingRef={savingRef}
          onNext={(now) =>
            stage.index + 1 < phrases.length
              ? setStage({ kind: 'meet', index: stage.index + 1 })
              : begin(now)
          }
        />
      )}
      {stage.kind === 'understand' && stage.questions.length === 0 && (
        <NoDeck what="phrases" says />
      )}
      {stage.kind === 'understand' && current && (
        <Understand
          key={stage.index}
          question={current}
          index={stage.index}
          count={stage.questions.length}
          before={stage.marks}
          play={play}
          onAnswered={(ok) =>
            advance(
              stage,
              ok ? [...stage.right, current.phrase.id] : stage.right,
              [...stage.marks, ok],
              stage.skipped,
            )
          }
          onSkip={() =>
            advance(stage, stage.right, stage.marks, [...stage.skipped, current.phrase.id])
          }
        />
      )}
      {stage.kind === 'say' && (
        <SayIt
          key={stage.index}
          phrase={phrases[stage.index] as Phrase}
          index={stage.index}
          count={phrases.length}
          play={play}
          check={api}
          savingRef={savingRef}
          onChecked={(understood) => {
            const id = phrases[stage.index]?.id ?? '';
            setChecked((c) => notePhrase(c, id, understood));
          }}
          onRated={(ok) => {
            const p = phrases[stage.index];
            const said = ok && p ? [...stage.said, p.id] : stage.said;
            if (stage.index + 1 < phrases.length)
              setStage({ ...stage, index: stage.index + 1, said });
            else finish({ ...stage, said });
          }}
        />
      )}
      {stage.kind === 'result' && replay && stage.asked > 0 && (
        <div className="lesson__card wood-board lesson__start">
          <ReplayEnd
            kind="words"
            share={stage.right.length / stage.asked}
            score={`${stage.right.length} / ${stage.asked}`}
          >
            {stage.missed.length > 0 && (
              <ul className="arabic__words">
                {stage.missed.map((p) => (
                  <li key={p.id} className="is-wrong">
                    <bdi lang="ar" dir="rtl">
                      <FitWord>{p.arabic}</FitWord>
                    </bdi>{' '}
                    {p.meaning}
                  </li>
                ))}
              </ul>
            )}
            {count && <p>{count}</p>}
          </ReplayEnd>
        </div>
      )}
      {stage.kind === 'result' && replay && stage.asked === 0 && (
        <div className="lesson__card wood-board lesson__start">
          <p className="lesson__kicker">Session done</p>
          <p>Nothing was graded by ear: every question was skipped.</p>
          {count && <p>{count}</p>}
          <NextStep />
        </div>
      )}
      {stage.kind === 'result' && !replay && (
        <div className="lesson__card wood-board lesson__start">
          <p className="lesson__kicker">Coffee corner · done</p>
          {stage.asked > 0 && (
            <p className="arabic__pct">
              {stage.right.length} / {stage.asked}
            </p>
          )}
          <p>
            {stage.asked === 0
              ? 'Nothing was graded by ear: every question was skipped.'
              : stage.passed
                ? stage.nextTitle
                  ? `Set passed! Next: ${stage.nextTitle}.`
                  : 'Set passed! That’s every set: your first week’s Arabic.'
                : allDone
                  ? 'Every set is passed already: this round was practice.'
                  : stage.short
                    ? 'More than half of this set’s phrases were skipped, so it doesn’t pass this time.'
                    : `Understood by ear. Reach ${Math.round(SET_PASS * 100)}% to pass the set.`}
          </p>
          {count && <p>{count}</p>}
          <p className="arabic__xp">+{coffeeXp(stage.marks, stage.said.length, stage.passed)} XP</p>
          <NextStep onHere={() => setStage({ kind: 'start' })} />
          <Button onClick={() => afresh() || setStage({ kind: 'start' })}>Another round</Button>
        </div>
      )}
    </section>
  );
}

/** A phrase's card: the Arabic, the Hebrew bridge, the deck's Latin and the meaning. */
function PhraseCard({ phrase, play }: { phrase: Phrase; play: Play }) {
  return (
    <div className="arabic__phrase">
      <button
        type="button"
        className="arabic__play"
        onClick={() => play(phrase.audio)}
        aria-label="Play the phrase"
      >
        ▶
      </button>
      <bdi lang="ar" dir="rtl" className="arabic__phrase-ar">
        <FitWord>{phrase.arabic}</FitWord>
      </bdi>
      <bdi lang="he" dir="rtl" className="arabic__phrase-he">
        {phrase.hebrew}
      </bdi>
      <span className="arabic__phrase-latin">{phrase.latin}</span>
      <span className="arabic__phrase-meaning">{phrase.meaning}</span>
    </div>
  );
}

function MeetPhrase({
  phrase,
  index,
  count,
  play: rawPlay,
  check,
  savingRef,
  onNext,
}: {
  phrase: Phrase;
  index: number;
  count: number;
  play: Play;
  check: SubjectApi;
  savingRef: Saving;
  onNext: (now: number) => void;
}) {
  const sound = useSound(rawPlay);
  const { play } = sound;
  useEffect(() => {
    play(phrase.audio);
  }, [play, phrase.audio]);
  return (
    <div className="lesson__card wood-board arabic__meet">
      <p className="lesson__kicker">
        Meet a phrase · {index + 1} of {count}
      </p>
      <PhraseCard phrase={phrase} play={play} />
      <SoundNotice sound={sound} />
      <Compare
        audio={phrase.audio}
        target={phrase.arabic}
        play={play}
        check={check}
        savingRef={savingRef}
      />
      <Button onClick={() => onNext(Date.now())}>
        {index + 1 < count ? 'Next' : 'Start practice'}
      </Button>
    </div>
  );
}

function Understand({
  question,
  index,
  count,
  before,
  play: rawPlay,
  onAnswered,
  onSkip,
}: {
  question: UnderstandQuestion;
  index: number;
  count: number;
  before: readonly boolean[];
  play: Play;
  onAnswered: (right: boolean) => void;
  onSkip: () => void;
}) {
  const sound = useSound(rawPlay);
  const { play } = sound;
  const [picked, setPicked] = useState<string | null>(null);
  // “Next” takes the focus: not for the Enter that answered, still held (#1412).
  useEffect(() => {
    if (picked !== null) guardPage(true);
  }, [picked]);
  useRound(picked !== null);
  const { phrase } = question;
  const deaf = picked === null && sound.deaf([phrase.audio]);
  useEffect(() => {
    play(phrase.audio);
  }, [play, phrase.audio]);
  return (
    <div className="lesson__card wood-board arabic__question">
      <p className="lesson__kicker">
        Understand · {index + 1} of {count}
      </p>
      <h2 className="lesson__subtitle">What does it mean?</h2>
      <button type="button" className="arabic__listen" onClick={() => play(phrase.audio)}>
        ▶ Play it again
      </button>
      <SoundNotice sound={sound} onSkip={deaf ? onSkip : undefined} />
      <div
        className={`arabic__choices is-meanings${longChoices(question.choices) ? ' is-long' : ''}`}
        role="group"
        aria-label="Choices"
      >
        {question.choices.map((c) => (
          <button
            key={c}
            type="button"
            className={`arabic__choice${picked === null ? '' : c === phrase.meaning ? ' is-right' : c === picked ? ' is-wrong' : ''}`}
            disabled={picked !== null || !sound.heard(phrase.audio)}
            onClick={() => setPicked(c)}
          >
            {c}
          </button>
        ))}
      </div>
      <div className="arabic__feedback" aria-live="polite">
        {picked !== null && (
          <>
            <p className={picked === phrase.meaning ? 'arabic__good' : 'arabic__bad'}>
              {picked === phrase.meaning
                ? 'Right!'
                : `Not quite: it was “${phrase.meaning}${endsSentence(phrase.meaning) ? '' : '.'}”`}
            </p>
            {picked === phrase.meaning && <ComboMark before={before} />}
            <PhraseCard phrase={phrase} play={play} />
            <Button onClick={() => onAnswered(picked === phrase.meaning)} autoFocus>
              Next
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

function SayIt({
  phrase,
  index,
  count,
  play: rawPlay,
  check,
  savingRef,
  onChecked,
  onRated,
}: {
  phrase: Phrase;
  index: number;
  count: number;
  play: Play;
  check: SubjectApi;
  savingRef: Saving;
  onChecked: (understood: boolean) => void;
  onRated: (said: boolean) => void;
}) {
  const sound = useSound(rawPlay);
  const { play } = sound;
  return (
    <div className="lesson__card wood-board arabic__question">
      <p className="lesson__kicker">
        Say it · {index + 1} of {count}
      </p>
      <h2 className="lesson__subtitle">Say “{phrase.meaning}”</h2>
      <PhraseCard phrase={phrase} play={play} />
      <SoundNotice sound={sound} />
      <Compare
        audio={phrase.audio}
        target={phrase.arabic}
        play={play}
        check={check}
        savingRef={savingRef}
        onChecked={onChecked}
      />
      <p className="arabic__note">Did yours sound like the speaker?</p>
      <div className="lesson__actions" data-answers>
        <Button kind="plain" onClick={() => onRated(false)}>
          Not yet
        </Button>
        <Button onClick={() => onRated(true)}>Close enough</Button>
      </div>
    </div>
  );
}
