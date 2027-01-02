import { useRound } from '../../../core/ui/leaveRound.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FitWord } from '../ArabicText.tsx';
import { lessonNow } from '../../../core/pause.ts';
import type { SubjectApi } from '../../../core/subject.ts';
import { formsOf, LESSONS, LETTERS, type Letter } from '../letters.ts';
import { marksOfLesson, marksUpTo, withMarks, type Mark } from '../marks.ts';
import {
  applyOnly,
  applySession,
  enoughAnswered,
  notBegun,
  parseProgress,
  PASSES_NEEDED,
  type ArabicProgress,
} from '../progress.ts';
import { DECK, readableWith, spokenHebrew, wordsFrom, type Word } from '../words.ts';
import {
  LATIN_AFTER,
  listenQuestions,
  readQuestions,
  seeded,
  type KnownChoices,
  type Question,
  sessionAudio,
} from './questions.ts';
import { ComboMark } from '../../../core/progress/ComboMark.tsx';
import { LESSON_BONUS, reportSession, scoreOf, xpFor, type Answer } from './report.ts';
import { useAudio } from './useAudio.ts';
import { SoundNotice } from './Sound.tsx';
import { useSound, type Play } from './useSound.ts';
import { NextStep } from '../../../core/road/NextStep.tsx';
import { REPLAY_NOT_SAVED, usePlayingAgain, useDoneBefore } from '../../../core/road/replay.ts';
import { ReplayEnd } from '../../../core/road/ReplayEnd.tsx';
import { guardPage, guardTap } from '../../../core/player/useDialogFocus.ts';
import { Button } from '../../../core/ui/Button.tsx';
import { FailedCard } from '../../../core/ui/FailedCard.tsx';
import { NoDeck } from '../NoDeck.tsx';
import { NotSaved } from '../../../core/ui/NotSaved.tsx';
import { useAfresh } from '../../../core/road/roadHere.ts';
import { isLost, moveFocus } from '../../../core/ui/screenFocus.ts';

type Stage =
  | { kind: 'meet'; index: number }
  | { kind: 'practice'; questions: Question[]; index: number; answers: Answer[]; startedAt: number }
  | {
      kind: 'result';
      answers: Answer[];
      passed: boolean;
      /** A second 90% on the same day: it passes only on a later day. */
      sameDay: boolean;
      next: ArabicProgress;
      skipped: number;
    };

const stripMarks = (w: string) => withMarks(w, []);
const secondsSince = (t: number) => (lessonNow() - t) / 1000;

/** What a lesson introduces, in order: its letters, then its vowel marks (#40). */
type Card = Letter | Mark;
const cardsOf = (lesson: number): Card[] => [
  ...(LESSONS[lesson - 1]?.letters ?? []),
  ...marksOfLesson(lesson),
];
const isMark = (c: Card): c is Mark => 'mark' in c;
/** What a choice shows: a letter to listen for, or a word in Hebrew or Latin letters. */
const choiceLabel = (c: string | { letter: string } | undefined) =>
  typeof c === 'string' ? c : (c?.letter ?? '');

/** An Arabic word, right to left, in the Arabic font. */
export function Ar({ children, className }: { children: string; className?: string }) {
  return (
    <bdi lang="ar" dir="rtl" className={className}>
      {children}
    </bdi>
  );
}

/** Practice of one kind only, from the courtyard: the fountain (listen), the storyteller (read). */
export type Only = 'listen' | 'read';

/** Questions in a fountain or storyteller round. */
export const ONLY_COUNT = 12;

/**
 * A script lesson (#38–#41): meet the new letters, then Listen and Read, then the result.
 * With `only`, a round of one kind over the letters you know: practice that feeds your reviews
 * and ratings but doesn't count toward passing a lesson.
 */
export function ScriptLesson({
  api,
  only,
  onTest,
}: {
  api: SubjectApi;
  only?: Only;
  /** The way to the entrance test (#1551), from lesson 1 before anything is done. */
  onTest?: () => void;
}) {
  const afresh = useAfresh();
  const replay = usePlayingAgain() !== null;
  const offers = !!onTest && !only && !replay;
  const [progress, setProgress] = useState<ArabicProgress | null>(null);
  const [words, setWords] = useState<Word[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [stage, setStage] = useState<Stage | null>(null);
  // Only once something would be lost: not the first card just opened, nor a practice of nothing.
  const inRound =
    (stage?.kind === 'meet' && stage.index > 0) ||
    (stage?.kind === 'practice' && stage.questions.length > 0);
  useEffect(() => (inRound ? api.holdRound() : undefined), [api, inRound]);
  const play = useAudio(api, stage?.kind === 'practice' ? sessionAudio(stage.questions) : []);
  // As in the word lessons: a card that takes its button with it hands the focus to the new title.
  const view =
    stage && 'index' in stage ? `${stage.kind} ${stage.index}` : (stage?.kind ?? 'start');
  const was = useRef(view);
  useEffect(() => {
    // A held key that changed the view presses nothing on the new one (#1412).
    if (view !== 'start') guardPage(true);
    // From the letters to the marks “Next” is a new button (another component): it keeps the focus.
    const paged = was.current === `meet ${Number(view.slice('meet '.length)) - 1}`;
    was.current = view;
    const to = paged ? '.arabic__meet > .btn:last-child' : 'section.lesson h2';
    if (isLost(document.activeElement)) moveFocus(document.querySelector(to));
  }, [view]);

  useEffect(() => {
    let live = true;
    Promise.all([api.loadState(), api.privateContent(DECK)]).then(
      ([state, pack]) => {
        if (!live) return;
        const p = parseProgress(state);
        setProgress(p);
        setWords(wordsFrom(pack.items));
        // Meet what you haven't met yet, from the first such card.
        const first = cardsOf(p.lesson).findIndex((c) => !p.met.includes(c.id));
        // A new player chooses on the start card before meeting anything.
        const choosing = offers && notBegun(p);
        setStage(first >= 0 && !only && !choosing ? { kind: 'meet', index: first } : null);
      },
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [api, only, offers]);

  if (failed) return <FailedCard>The inn’s ledger couldn’t be read.</FailedCard>;
  if (!progress || !words) return <p className="arabic__loading">Lighting the lamps…</p>;
  if (words.length === 0) return <NoDeck what="words" />;

  const lesson = LESSONS[progress.lesson - 1];
  if (!lesson) return null;

  // A fountain or storyteller round uses the letters you've met: this lesson's once you've
  // met them, the ones before it otherwise. None before the first lesson's are met, so a new
  // learner is sent to meet them rather than quizzed on letters never seen (review, 2026-11-15).
  const cards = cardsOf(lesson.order);
  const metAll = lesson.letters.every((l) => progress.met.includes(l.id));
  const knownLesson = progress.done || metAll ? lesson.order : lesson.order - 1;
  if (only && knownLesson < 1) {
    return (
      <p className="lesson__card wood-board">
        {ONLY_TEXT[only].place} waits for letters you’ve met. Meet the first ones at the scribe’s
        table first, then come back.
      </p>
    );
  }

  const startPractice = () => {
    if (afresh()) return;
    const rand = seeded(Date.now());
    setStage({
      kind: 'practice',
      questions:
        only === 'listen'
          ? listenQuestions(words, knownLesson, rand, ONLY_COUNT)
          : only === 'read'
            ? readQuestions(words, knownLesson, rand, ONLY_COUNT, progress.knownChoices)
            : [
                ...listenQuestions(words, lesson.order, rand),
                ...readQuestions(words, lesson.order, rand, undefined, progress.knownChoices),
              ],
      index: 0,
      answers: [],
      startedAt: lessonNow(),
    });
  };

  const finish = (answers: Answer[], asked: number, startedAt: number) => {
    const skipped = asked - answers.length;
    // Nothing graded: nothing is saved, and the pass stays where it was.
    if (!answers.length) {
      const next = progress;
      setStage({ kind: 'result', answers, passed: false, sameDay: false, next, skipped });
      return;
    }
    const counts = enoughAnswered(answers.length, asked);
    const { next, passed, sameDay } = only
      ? { next: applyOnly(progress, only, counts), passed: false, sameDay: false }
      : applySession(
          progress,
          scoreOf(answers),
          cards.map((c) => c.id),
          undefined,
          counts,
        );
    setProgress(next);
    setStage({ kind: 'result', answers, passed, sameDay, next, skipped });
    const bonus = passed ? LESSON_BONUS : 0;
    reportSession(api, next, answers, bonus, secondsSince(startedAt), undefined, counts).then(
      () => setSaveFailed(false),
      () => setSaveFailed(true),
    );
  };

  const advance = (at: Extract<Stage, { kind: 'practice' }>, answers: Answer[]) => {
    if (at.index + 1 >= at.questions.length) finish(answers, at.questions.length, at.startedAt);
    else setStage({ ...at, index: at.index + 1, answers });
  };

  const setKnownChoices = (knownChoices: KnownChoices) => {
    const next = { ...progress, knownChoices };
    setProgress(next);
    api.saveState(next).then(
      () => setSaveFailed(false),
      () => setSaveFailed(true),
    );
  };

  const meetIndex = stage?.kind === 'meet' ? stage.index : -1;
  const meetCard = cards[meetIndex];
  const nextCard = () => {
    // The second of a double press, by tap or key, turns no second card (#1412).
    guardTap();
    guardPage();
    if (meetIndex + 1 < cards.length) setStage({ kind: 'meet', index: meetIndex + 1 });
    else startPractice();
  };

  const current = stage?.kind === 'practice' ? stage.questions[stage.index] : undefined;
  return (
    <section
      className="lesson arabic"
      // The station’s name on its sign in the Courtyard.
      aria-label={
        only === 'listen'
          ? 'The fountain'
          : only === 'read'
            ? 'The storyteller'
            : 'The scribe’s table'
      }
    >
      {saveFailed &&
        (replay ? (
          <p className="lesson__warning" role="alert">
            {REPLAY_NOT_SAVED}
          </p>
        ) : (
          <NotSaved api={api} />
        ))}
      {!stage && only && (
        <OnlyStart
          only={only}
          lesson={knownLesson}
          onStart={startPractice}
          choices={only === 'read' ? progress.knownChoices : undefined}
          onChoices={setKnownChoices}
        />
      )}
      {!stage && !only && (
        <Start
          lesson={lesson.order}
          title={lesson.title}
          letters={lesson.letters}
          progress={progress}
          onMeet={() => afresh() || setStage({ kind: 'meet', index: 0 })}
          onStart={startPractice}
          onChoices={setKnownChoices}
          onTest={offers && notBegun(progress) ? onTest : undefined}
        />
      )}
      {/* “Next” keeps the focus, so the new card is told here. There before it has words. */}
      <p className="visually-hidden" role="status">
        {meetCard && meetIndex > 0 && (
          <>
            New card, {meetIndex + 1} of {cards.length}: <Ar>{meetCard.name}</Ar>
          </>
        )}
      </p>
      {meetCard && isMark(meetCard) && (
        <MeetMark
          mark={meetCard}
          index={meetIndex}
          count={cards.length}
          words={words}
          known={lesson.order}
          play={play}
          onNext={nextCard}
        />
      )}
      {meetCard && !isMark(meetCard) && (
        <Meet
          letter={meetCard}
          count={cards.length}
          index={meetIndex}
          words={words}
          known={lesson.order}
          play={play}
          onNext={nextCard}
        />
      )}
      {stage?.kind === 'practice' && stage.questions.length === 0 && (
        <p className="lesson__card wood-board">
          No words are ready for this yet: the deck has none that use only the letters you’ve met.
          Meet the next letters first.
        </p>
      )}
      {stage?.kind === 'practice' && current && (
        <Practice
          key={stage.index}
          question={current}
          index={stage.index}
          count={stage.questions.length}
          play={play}
          before={stage.answers.map((a) => a.right)}
          onAnswered={(answer) => advance(stage, [...stage.answers, answer])}
          onSkip={() => advance(stage, stage.answers)}
        />
      )}
      {stage?.kind === 'result' && (
        <Result
          stage={stage}
          only={only}
          onAgain={() => {
            if (afresh()) return;
            if (!only && cards.some((c) => !stage.next.met.includes(c.id)))
              setStage({ kind: 'meet', index: 0 });
            else startPractice();
          }}
        />
      )}
    </section>
  );
}

const ONLY_TEXT = {
  listen: {
    place: 'The fountain',
    title: 'Which letter?',
    text: 'Travelers call out words by the water. Name the first letter of each.',
  },
  read: {
    place: 'The storyteller',
    title: 'Short words',
    text: 'The storyteller points at words in her book. Say how each one sounds.',
  },
} as const;

/** Latin instead of recordings for well-known words: a choice, for readers who like it. */
function ChoicesToggle({
  choices,
  onChoices,
}: {
  choices: KnownChoices;
  onChoices: (c: KnownChoices) => void;
}) {
  return (
    <label className="arabic__toggle">
      <input
        type="checkbox"
        checked={choices === 'latin'}
        onChange={(e) => onChoices(e.target.checked ? 'latin' : 'sound')}
      />
      Words you know well: show Latin letters instead of recordings
    </label>
  );
}

function OnlyStart({
  only,
  lesson,
  onStart,
  choices,
  onChoices,
}: {
  only: Only;
  lesson: number;
  onStart: () => void;
  choices?: KnownChoices;
  onChoices: (c: KnownChoices) => void;
}) {
  const t = ONLY_TEXT[only];
  return (
    <div className="lesson__card wood-board lesson__start">
      <p className="lesson__kicker">
        {t.place} · letters up to lesson {lesson}
      </p>
      <h2 className="lesson__title">{t.title}</h2>
      <p>{t.text}</p>
      <p className="arabic__note">
        Practice: {ONLY_COUNT} questions. It sharpens your letters but doesn’t pass a lesson.
      </p>
      {choices && <ChoicesToggle choices={choices} onChoices={onChoices} />}
      <Button onClick={onStart}>Begin</Button>
    </div>
  );
}

function Start({
  lesson,
  title,
  letters,
  progress,
  onMeet,
  onStart,
  onChoices,
  onTest,
}: {
  lesson: number;
  title: string;
  letters: readonly Letter[];
  progress: ArabicProgress;
  onMeet: () => void;
  onStart: () => void;
  onChoices: (c: KnownChoices) => void;
  onTest?: (() => void) | undefined;
}) {
  const replay = useDoneBefore();
  return (
    <div className="lesson__card wood-board lesson__start">
      <p className="lesson__kicker">
        The scribe’s table · lesson {lesson} of {LESSONS.length}
      </p>
      <h2 className="lesson__title">{title}</h2>
      <p className="arabic__row">
        {letters.map((l) => (
          <Ar key={l.id} className="arabic__chip">
            {l.letter}
          </Ar>
        ))}
      </p>
      {replay && <p>Listen for each word’s first letter, then read short words.</p>}
      {!replay && !progress.done && (
        <p>
          Listen for each word’s first letter, then read short words. Score 90% in {PASSES_NEEDED}{' '}
          sessions in a row, on different days, to learn these letters
          {progress.streak > 0 ? ` (you have ${progress.streak} of ${PASSES_NEEDED})` : ''}.
        </p>
      )}
      {progress.done && (
        <p className="arabic__note">You’ve learned every letter. Keep them sharp.</p>
      )}
      {!replay && lesson > LATIN_AFTER && (
        <ChoicesToggle choices={progress.knownChoices} onChoices={onChoices} />
      )}
      {onTest ? (
        <>
          <Button onClick={onMeet}>Start from the beginning</Button>
          <Button
            kind="plain"
            onClick={() => {
              // The second tap of a double tap mustn’t start a round there.
              guardTap();
              onTest();
            }}
          >
            I already know some
          </Button>
        </>
      ) : (
        <div className="lesson__actions">
          {!replay && (
            <Button kind="plain" onClick={onMeet}>
              Meet the letters again
            </Button>
          )}
          <Button onClick={onStart}>Practice</Button>
        </div>
      )}
    </div>
  );
}

const FORM_NAMES = [
  ['isolated', 'Alone'],
  ['initial', 'Start'],
  ['medial', 'Middle'],
  ['final', 'End'],
] as const;

export function Meet({
  letter,
  index,
  count,
  words,
  known,
  play: rawPlay,
  onNext,
}: {
  letter: Letter;
  index: number;
  count: number;
  words: readonly Word[];
  known: number;
  play: Play;
  onNext: () => void;
}) {
  const sound = useSound(rawPlay, letter.id);
  const { play } = sound;
  const forms = formsOf(letter);
  const examples = useMemo(() => {
    const knownIds = new Set(LESSONS.slice(0, known).flatMap((l) => l.letters.map((x) => x.id)));
    const has = (w: Word) => w.letters.some((l) => l.id === letter.id) && w.letters.length <= 6;
    const readable = readableWith(words, knownIds).filter(has);
    const starts = words.filter((w) => w.letters[0]?.id === letter.id && w.letters.length <= 5);
    return [...new Set([...readable, ...starts, ...words.filter(has)])].slice(0, 3);
  }, [words, letter, known]);
  return (
    <div className="lesson__card wood-board arabic__meet">
      <h2 className="lesson__kicker">
        Meet a letter · {index + 1} of {count}
      </h2>
      <div className="arabic__hero">
        <Ar className="arabic__big">{letter.letter}</Ar>
        <div>
          <p className="arabic__bridge">
            Like <bdi lang="he">{letter.hebrew}</bdi>
          </p>
          <p className="arabic__name">
            <Ar>{letter.name}</Ar> · {letter.nameLatin}
          </p>
          <p className="arabic__sound">Sound: {letter.plainSound ?? `/${letter.sound}/`}</p>
        </div>
      </div>
      <div className="arabic__forms" role="list" aria-label="Its shapes">
        {FORM_NAMES.map(([key, name]) => {
          const shape = forms[key];
          return (
            <div key={key} className={`arabic__form${shape ? '' : ' is-none'}`} role="listitem">
              {shape ? (
                <Ar className="arabic__form-glyph">{shape}</Ar>
              ) : (
                <span className="arabic__form-glyph">–</span>
              )}
              <span>{name}</span>
            </div>
          );
        })}
      </div>
      <p className="arabic__joins">
        {letter.letter === 'ء'
          ? 'It stands alone: it never joins either side.'
          : letter.connectsForward
            ? 'It joins the next letter.'
            : 'It never joins the next letter: a small gap follows it.'}
      </p>
      {letter.note && <p className="arabic__note">{letter.note}</p>}
      {examples.length > 0 && (
        <ul className="arabic__examples">
          {examples.map((w) => (
            <li key={w.id}>
              <button
                type="button"
                className="arabic__play"
                onClick={() => play(w.audio)}
                aria-label={`Play ${w.meaning || w.sound}`}
              >
                ▶
              </button>
              <Ar className="arabic__example">{w.arabic}</Ar>
              <span>
                {w.sound} · {w.meaning}
              </span>
            </li>
          ))}
        </ul>
      )}
      <SoundNotice sound={sound} />
      <Button onClick={onNext}>{index + 1 < count ? 'Next' : 'Start practice'}</Button>
    </div>
  );
}

/** Meet a vowel mark (#40): on a letter you know, with its niqqud twin and deck words. */
function MeetMark({
  mark,
  index,
  count,
  words,
  known,
  play: rawPlay,
  onNext,
}: {
  mark: Mark;
  index: number;
  count: number;
  words: readonly Word[];
  known: number;
  play: Play;
  onNext: () => void;
}) {
  const sound = useSound(rawPlay, mark.id);
  const { play } = sound;
  const carriers = ['ب', 'ت', 'ن'];
  // Tanween sits on a final alif: بًا is how it looks in words like شكراً.
  const onLetter = (c: string) =>
    mark.id === 'mark:tanween' ? `${c}${mark.mark}ا` : `${c}${mark.mark}`;
  const examples = useMemo(() => {
    const knownIds = new Set(LESSONS.slice(0, known).flatMap((l) => l.letters.map((x) => x.id)));
    const has = (w: Word) => w.arabic.includes(mark.mark) && w.letters.length <= 6;
    const readable = readableWith(words, knownIds).filter(has);
    return [...new Set([...readable, ...words.filter(has)])].slice(0, 3);
  }, [words, mark, known]);
  return (
    <div className="lesson__card wood-board arabic__meet">
      <h2 className="lesson__kicker">
        Meet a vowel mark · {index + 1} of {count}
      </h2>
      <div className="arabic__hero">
        <Ar className="arabic__big">{onLetter('ب')}</Ar>
        <div>
          <p className="arabic__bridge">
            Like <bdi lang="he">{`בּ${mark.hebrew}`.normalize('NFC')}</bdi>
          </p>
          <p className="arabic__name">
            <Ar>{mark.name}</Ar> · {mark.nameLatin} · <bdi lang="he">{mark.hebrewName}</bdi>
          </p>
          <p className="arabic__sound">Sound: {mark.sound}</p>
        </div>
      </div>
      <div
        className="arabic__forms arabic__forms--marks"
        role="list"
        aria-label="On letters you know"
      >
        {carriers.map((c) => (
          <div key={c} className="arabic__form" role="listitem">
            <Ar className="arabic__form-glyph">{onLetter(c)}</Ar>
          </div>
        ))}
      </div>
      <p className="arabic__note">{mark.note}</p>
      {examples.length > 0 && (
        <ul className="arabic__examples">
          {examples.map((w) => (
            <li key={w.id}>
              <button
                type="button"
                className="arabic__play"
                onClick={() => play(w.audio)}
                aria-label={`Play ${w.meaning || w.sound}`}
              >
                ▶
              </button>
              <Ar className="arabic__example">{withMarks(w.arabic, marksUpTo(known))}</Ar>
              <span>
                {w.sound} · {w.meaning}
              </span>
            </li>
          ))}
        </ul>
      )}
      <SoundNotice sound={sound} />
      <Button onClick={onNext}>{index + 1 < count ? 'Next' : 'Start practice'}</Button>
    </div>
  );
}

/** 2, or 1 and 3, or 1, 2 and 3. */
const inWords = (n: readonly number[]) =>
  n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n.at(-1)}` : String(n[0]);

/** The deck's special Latin letters that appear in these choices, with their Arabic letters. */
function LatinKey({ choices }: { choices: readonly string[] }) {
  const used = LETTERS.filter((l) => l.latin && choices.some((c) => c.includes(l.latin ?? '')));
  if (!used.length) return null;
  return (
    <p className="arabic__key">
      Key:{' '}
      {used.map((l, i) => (
        <span key={l.id}>
          {i > 0 && ' · '}
          {l.latin} = <Ar>{l.letter}</Ar>
        </span>
      ))}
      . Accents mark the stressed vowel; ā ī ū are long.
    </p>
  );
}

export function Practice({
  question,
  index,
  count,
  play: rawPlay,
  before,
  onAnswered,
  onSkip,
  test,
}: {
  question: Question;
  index: number;
  count: number;
  play: Play;
  /** The answers so far, for the combo mark. */
  before: readonly boolean[];
  onAnswered: (a: Answer) => void;
  /** Leaves the question out, when its recording couldn't play. A trial has none. */
  onSkip?: () => void;
  /** The entrance test: an answer goes straight on, unmarked, and “I don’t know” is one. */
  test?: boolean;
}) {
  const clip = useSound(rawPlay);
  const { play } = clip;
  const [picked, setPicked] = useState<number | null>(null);
  /** The recording you last played, for a choice of recordings: answered with "This one". */
  const [heard, setHeard] = useState<number | null>(null);
  const word = question.word;
  const listen = question.kind === 'listen';
  const sound = question.kind === 'read' && question.script === 'sound';
  // The last fade: no choices. Read it aloud, hear it, and say whether you had it (index 0).
  const aloud = question.kind === 'read' && question.script === 'say';
  const [heardIt, setHeardIt] = useState(false);
  useRound(!test && (index > 0 || picked !== null)); // the entrance test says to leave any time
  // “Hear it again” takes the focus in its place: not for that press, still held.
  useEffect(() => {
    if (heardIt) guardPage(true);
  }, [heardIt]);
  // “Next” takes the focus: not for the Enter that answered, still held (#1412).
  useEffect(() => {
    if (picked !== null) guardPage(true);
  }, [picked]);
  const spoken = spokenHebrew(word);
  const right = aloud
    ? 0
    : listen
      ? question.choices.findIndex((c) => c.id === question.answer.id)
      : question.choices.indexOf(question.answer);
  // Asked by ear: nothing is graded until what has to be heard can be.
  const byEar =
    question.kind === 'listen' ? [word.audio] : question.script === 'sound' ? question.choices : [];
  // An answer once given stands, whatever plays after it.
  const deaf = picked === null && clip.deaf(byEar);
  /** Asked by ear and not heard yet: the choices wait. */
  const unheard = listen && !clip.heard(word.audio);
  // Where a choice of recordings has several, the notice says which are missing.
  const missing = sound ? question.choices.flatMap((c, i) => (clip.deaf([c]) ? [i + 1] : [])) : [];
  const played = useRef(false);
  useEffect(() => {
    if (listen && !played.current) {
      played.current = true;
      play(word.audio);
    }
  }, [listen, play, word.audio]);

  const give = (isRight: boolean) =>
    onAnswered({
      kind: question.kind,
      wordId: word.id,
      letters: listen
        ? [question.answer.id]
        : [...new Set(word.letters.map((l) => l.id)), ...question.marks.map((m) => m.id)],
      right: isRight,
    });
  const choose = (i: number) => {
    if (picked !== null) return;
    if (test) return give(i === right);
    setPicked(i);
    // A recording you picked was just heard; after a wrong one, hear the right one.
    if (!listen && (!sound || i !== right)) play(word.audio);
  };
  const next = () => give(picked === right);

  return (
    <div className="lesson__card wood-board arabic__question">
      <p className="lesson__kicker">
        {listen ? 'Listen' : 'Read'} · {index + 1} of {count}
      </p>
      <div className="arabic__bar" aria-hidden="true">
        <span style={{ width: `${(index / count) * 100}%` }} />
      </div>
      {listen ? (
        <>
          <h2 className="lesson__subtitle">Which letter does it start with?</h2>
          <button type="button" className="arabic__listen" onClick={() => play(word.audio)}>
            ▶ Play the word again
          </button>
        </>
      ) : (
        <>
          <h2 className="lesson__subtitle">
            {aloud ? 'Read it aloud' : sound ? 'Which recording says it?' : 'How does it sound?'}
          </h2>
          <bdi lang="ar" dir="rtl" className="arabic__word">
            <FitWord>{question.shown}</FitWord>
          </bdi>
          {question.shown === stripMarks(question.shown) && word.arabic !== question.shown && (
            <p className="arabic__note">No marks this time, the way real signs are written.</p>
          )}
        </>
      )}
      {byEar.length > 0 && (
        <SoundNotice
          sound={clip}
          onSkip={deaf ? onSkip : undefined}
          what={
            missing.length
              ? `Recording${missing.length > 1 ? 's' : ''} ${inWords(missing)}`
              : undefined
          }
        />
      )}
      {aloud ? (
        picked === null && (
          <div className="arabic__aloud">
            {!heardIt ? (
              <>
                <p className="arabic__note">
                  No choices this time: say it out loud, then hear how it’s said.
                </p>
                <Button
                  onClick={() => {
                    play(word.audio);
                    setHeardIt(true);
                  }}
                >
                  ▶ Hear it
                </Button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="arabic__listen"
                  onClick={() => play(word.audio)}
                  autoFocus
                >
                  ▶ Hear it again
                </button>
                <p className="arabic__note">
                  <bdi lang="he">{word.hebrew}</bdi> · {word.sound}
                  {word.meaning ? ` · ${word.meaning}` : ''}
                </p>
                <div
                  className="lesson__actions"
                  role="group"
                  aria-label="Did you read it right?"
                  data-answers
                >
                  <Button kind="plain" onClick={() => setPicked(1)}>
                    Not yet
                  </Button>
                  <Button onClick={() => setPicked(0)}>I read it right</Button>
                </div>
              </>
            )}
          </div>
        )
      ) : sound ? (
        <>
          <div className="arabic__choices is-sounds" role="group" aria-label="Recordings">
            {question.choices.map((c, i) => {
              const state =
                picked === null
                  ? i === heard
                    ? ' is-heard'
                    : ''
                  : i === right
                    ? ' is-right'
                    : i === picked
                      ? ' is-wrong'
                      : '';
              return (
                <button
                  key={c}
                  type="button"
                  className={`arabic__choice arabic__sound${state}`}
                  aria-pressed={picked === null ? i === heard : undefined}
                  onClick={() => {
                    play(c);
                    if (picked === null) setHeard(i);
                  }}
                >
                  ▶ {i + 1}
                  {picked !== null && i === right && <span className="arabic__mark"> ✓</span>}
                  {picked !== null && i === picked && i !== right && (
                    <span className="arabic__mark"> ✕</span>
                  )}
                </button>
              );
            })}
          </div>
          {picked === null && (
            <Button
              disabled={heard === null || deaf || !clip.heard(question.choices[heard] ?? '')}
              onClick={() => heard !== null && choose(heard)}
            >
              {heard === null ? 'Play the recordings' : `This one: ${heard + 1}`}
            </Button>
          )}
        </>
      ) : (
        <div
          className={`arabic__choices${listen ? '' : ' is-words'}`}
          role="group"
          aria-label="Choices"
        >
          {question.choices.map((c, i) => {
            const label = choiceLabel(c);
            const state =
              picked === null ? '' : i === right ? ' is-right' : i === picked ? ' is-wrong' : '';
            return (
              <button
                key={label}
                type="button"
                className={`arabic__choice${state}`}
                onClick={() => choose(i)}
                disabled={picked !== null || unheard}
                lang={listen ? 'ar' : question.script === 'latin' ? 'en' : 'he'}
                dir={!listen && question.script === 'latin' ? 'ltr' : 'rtl'}
              >
                <FitWord>{label}</FitWord>
              </button>
            );
          })}
        </div>
      )}
      {test && (
        <Button kind="plain" onClick={() => give(false)}>
          I don’t know
        </Button>
      )}
      {byEar.length === 0 && <SoundNotice sound={clip} />}
      {!listen && question.script === 'latin' && <LatinKey choices={question.choices} />}
      {picked !== null && (
        <div className="arabic__feedback" aria-live="polite">
          <p className={picked === right ? 'arabic__good' : 'arabic__bad'}>
            {aloud ? (
              picked === right ? (
                'Well read!'
              ) : (
                'It comes back soon. Read it again as you hear it.'
              )
            ) : picked === right ? (
              'Right!'
            ) : sound ? (
              `Not quite: it was ${right + 1}.`
            ) : (
              <>
                Not quite: it was{' '}
                <bdi
                  lang={listen ? 'ar' : question.script === 'latin' ? 'en' : 'he'}
                  dir={!listen && question.script === 'latin' ? 'ltr' : 'rtl'}
                >
                  {choiceLabel(question.choices[right])}
                </bdi>
                .
              </>
            )}
          </p>
          {picked === right && <ComboMark before={before} />}
          <p>
            <Ar className="arabic__example">{word.arabic}</Ar> ·{' '}
            <bdi lang="he">{listen || sound || aloud ? word.hebrew : question.answer}</bdi> ·{' '}
            {word.sound}
            {word.meaning ? ` · ${word.meaning}` : ''}
          </p>
          {spoken && (
            <p className="arabic__said">
              Said here: <bdi lang="he">{spoken}</bdi>
            </p>
          )}
          <Button onClick={next} autoFocus>
            Next
          </Button>
        </div>
      )}
    </div>
  );
}

const missedLetters = (answers: readonly Answer[]) => [
  ...new Set(answers.filter((a) => !a.right).flatMap((a) => a.letters)),
];

/** The letters of the answers missed. */
function Missed({ answers }: { answers: readonly Answer[] }) {
  const all = LESSONS.flatMap((l) => l.letters);
  return (
    <p className="arabic__note">
      {/* The Painted Sign is only read. */}
      {answers.some((a) => a.kind === 'listen') ? 'Listen again for' : 'Look again at'}:{' '}
      {missedLetters(answers).map((id) => {
        const letter = all.find((l) => l.id === id)?.letter;
        return (
          letter && (
            <Ar key={id} className="arabic__chip">
              {letter}
            </Ar>
          )
        );
      })}
    </p>
  );
}

/** The end of a letters lesson or the Painted Sign played again. */
export function LettersEnd({ answers }: { answers: readonly Answer[] }) {
  const pct = Math.round(scoreOf(answers) * 100);
  return (
    <div className="lesson__card wood-board lesson__start">
      {/* The share is of the printed percent, so the number and the line agree. */}
      <ReplayEnd kind="letters" share={pct / 100} score={`${pct}%`}>
        {/* A missed Read counts too, or “below” could have nothing under it. */}
        {answers.some((a) => !a.right) && <Missed answers={answers} />}
      </ReplayEnd>
    </div>
  );
}

function Result({
  stage,
  only,
  onAgain,
}: {
  stage: Extract<Stage, { kind: 'result' }>;
  only?: Only;
  onAgain: () => void;
}) {
  const { answers, passed, sameDay, next, skipped } = stage;
  const replay = usePlayingAgain() !== null;
  const score = scoreOf(answers);
  const pct = Math.round(score * 100);
  if (!answers.length)
    return (
      <div className="lesson__card wood-board lesson__start">
        <h2 className="lesson__kicker">Session done</h2>
        <p>Nothing was graded: every question was skipped. Your progress is as it was.</p>
        <NextStep onHere={onAgain} />
        {!replay && <Button onClick={onAgain}>Practice again</Button>}
      </div>
    );
  if (replay) return <LettersEnd answers={answers} />;
  const missed = missedLetters(answers.filter((a) => a.kind === 'listen'));
  return (
    <div className="lesson__card wood-board lesson__start">
      <h2 className="lesson__kicker">Session done</h2>
      <p className="arabic__pct">{pct}%</p>
      <p>
        {/* After the last lesson every session is practice: no pass is left to promise
            (review, 2026-11-19). */}
        {!enoughAnswered(answers.length, answers.length + skipped)
          ? only || next.done
            ? 'More than half were skipped, so this round counts only as practice.'
            : 'More than half were skipped, so this one doesn’t count toward passing.'
          : only || (next.done && !passed)
            ? score >= 0.9
              ? 'Sharp. Those letters are settling in.'
              : missed.length
                ? 'Good practice. The letters you missed are below.'
                : 'Good practice. Another session will sharpen it.'
            : passed
              ? next.done
                ? 'You’ve passed the last script lesson. Every letter is yours.'
                : `Lesson passed! Next: lesson ${next.lesson}, ${LESSONS[next.lesson - 1]?.title ?? ''}.`
              : sameDay
                ? '90% again! Come back tomorrow: one more like this on another day passes the lesson.'
                : score >= 0.9
                  ? '90% or better: one more like this on another day passes the lesson.'
                  : 'Under 90% this time. Another session will sharpen it.'}
      </p>
      {missed.length > 0 && <Missed answers={answers.filter((a) => a.kind === 'listen')} />}
      <p className="arabic__xp">+{xpFor(answers, passed ? LESSON_BONUS : 0)} XP</p>
      <NextStep onHere={onAgain} />
      <Button onClick={onAgain}>Practice again</Button>
    </div>
  );
}
