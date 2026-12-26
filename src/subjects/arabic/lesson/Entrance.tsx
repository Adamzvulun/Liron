// The entrance test (#1551): rounds that find where a player who already knows some Arabic should
// start, letters first and then words. Nothing is saved or sent until they take that start.

import { useEffect, useRef, useState } from 'react';
import { guardTap } from '../../../core/player/useDialogFocus.ts';
import type { SubjectApi } from '../../../core/subject.ts';
import { dropBackStep, useBackStep } from '../../../core/ui/backStep.ts';
import { Button } from '../../../core/ui/Button.tsx';
import { FailedCard } from '../../../core/ui/FailedCard.tsx';
import { isLost, moveFocus } from '../../../core/ui/screenFocus.ts';
import { coreWordsFrom, type CoreWord, type WordQuestion } from '../core/coreWords.ts';
import { WORD_CHAPTERS } from '../core/wordChapters.ts';
import { Ask } from '../core/WordLessons.tsx';
import { LESSON_COUNT, LESSONS } from '../letters.ts';
import { NoDeck } from '../NoDeck.tsx';
import { notBegun, parseProgress, place, skippedTrials, type ArabicProgress } from '../progress.ts';
import { DECK, wordsFrom, type Word } from '../words.ts';
import {
  earlierStarts,
  lettersRound,
  passes,
  ROUND_SIZE,
  search,
  wordsRound,
  type Part,
} from './entrance.ts';
import { sessionAudio, type Question } from './questions.ts';
import { Ar, Practice } from './ScriptLesson.tsx';
import { useAudio } from './useAudio.ts';

type Round =
  { part: 'letters'; questions: Question[] } | { part: 'words'; questions: WordQuestion[] };

/** While mounted, the phone’s Back closes this card rather than leaving the test. */
function BackStep({ onBack }: { onBack: () => void }) {
  useBackStep(() => {
    onBack();
    return false;
  });
  return null;
}

const chapterTitle = (chapter: number) => WORD_CHAPTERS[chapter - 1]?.title ?? '';

/** Where a player with `known` starts, as a way to choose it. */
const startName = (known: number) =>
  known < LESSON_COUNT
    ? `Lesson ${known + 1}: ${LESSONS[known]?.title ?? ''}`
    : `Word chapter ${known - LESSON_COUNT + 1}: ${chapterTitle(known - LESSON_COUNT + 1)}`;

export function Entrance({ api, onLeave }: { api: SubjectApi; onLeave: () => void }) {
  const [progress, setProgress] = useState<ArabicProgress | null>(null);
  const [deck, setDeck] = useState<{ words: Word[]; chapters: CoreWord[][] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState<'before' | 'run' | 'between' | 'end' | 'earlier'>('before');
  /** Each part's rounds so far, passed or not. */
  const [passed, setPassed] = useState<Record<Part, boolean[]>>({ letters: [], words: [] });
  const [round, setRound] = useState<Round | null>(null);
  const [index, setIndex] = useState(0);
  /** This round's answers; a skipped question leaves none. */
  const [answers, setAnswers] = useState<boolean[]>([]);
  /** “Stop here”: the letters are done, and the words are left to the lessons. */
  const [stopped, setStopped] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const saving = useRef(false);
  // A save that ends after the player left moves nothing.
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const play = useAudio(
    api,
    view !== 'run' || !round
      ? []
      : round.part === 'letters'
        ? sessionAudio(round.questions)
        : round.questions.map((q) => q.word.audio),
  );

  useEffect(() => {
    let live = true;
    Promise.all([api.loadState(), api.privateContent(DECK)]).then(
      ([state, pack]) => {
        if (!live) return;
        setProgress(parseProgress(state));
        setDeck({ words: wordsFrom(pack.items), chapters: coreWordsFrom(pack.items) });
      },
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [api]);

  const underWay = view !== 'before';
  useEffect(() => (underWay ? api.holdRound() : undefined), [api, underWay]);
  const begun = progress !== null && !notBegun(progress);
  // As in the lessons: a card that takes its button with it hands the focus to the new title.
  useEffect(() => {
    if (isLost(document.activeElement)) moveFocus(document.querySelector('section.lesson h2'));
  }, [view, index, begun]);

  if (failed) return <FailedCard>The inn’s ledger couldn’t be read.</FailedCard>;
  if (!progress || !deck) return <p className="arabic__loading">Lighting the lamps…</p>;
  if (deck.words.length === 0) return <NoDeck what="words" />;

  const go = (to: typeof view) => {
    // The second tap of a double tap presses nothing that came under the finger.
    guardTap();
    setView(to);
  };
  const next = search(passed.letters, passed.words);

  const startRound = () => {
    if (!('part' in next)) return;
    const questions: Round =
      next.part === 'letters'
        ? {
            part: 'letters',
            questions: lettersRound(deck.words, next, Math.random, progress.knownChoices),
          }
        : { part: 'words', questions: wordsRound(deck.chapters, next, Math.random) };
    // shortcut: a deck with no words to ask ends the test where it got; no real deck is that thin.
    if (!questions.questions.length) {
      setStopped(true);
      return go('end');
    }
    setRound(questions);
    setIndex(0);
    setAnswers([]);
    go('run');
  };

  /** `null`: skipped. */
  const answer = (right: boolean | null) => {
    if (!round) return;
    // Nor does it answer the next question.
    guardTap();
    const all = right === null ? answers : [...answers, right];
    setAnswers(all);
    if (index + 1 < round.questions.length) return setIndex(index + 1);
    const pass = passes(round.part, all.filter(Boolean).length, all.length);
    const now = { ...passed, [round.part]: [...passed[round.part], pass] };
    setPassed(now);
    setIndex(0);
    setView('part' in search(now.letters, now.words) ? 'between' : 'end');
  };

  const start = async (known: number) => {
    if (saving.current) return;
    saving.current = true;
    guardTap();
    setBusy(true);
    setSaveFailed(false);
    try {
      // Read again: Arabic may have been begun since, in another tab or on another device.
      const now = parseProgress(await api.loadState());
      if (!notBegun(now)) {
        setProgress(now);
      } else {
        await api.saveState(place(now, known), { keep: false });
        // “Start earlier” has a history entry open: taken out first, or leaving lands back here.
        if (here.current) dropBackStep(onLeave);
      }
    } catch (e) {
      console.error(e);
      setSaveFailed(true);
    }
    saving.current = false;
    setBusy(false);
  };

  const card = () => {
    if (begun) {
      return (
        <div key="begun" className="lesson__card wood-board lesson__start">
          <h2 className="lesson__title">You’ve already started</h2>
          <p>This test is only for the start. Your place stays as it is.</p>
          <Button onClick={onLeave}>Back to the Caravanserai</Button>
        </div>
      );
    }
    if (view === 'before') {
      return (
        <div key="before" className="lesson__card wood-board lesson__start">
          <h2 className="lesson__title">Show what you know</h2>
          <p>
            Up to 3 rounds of {ROUND_SIZE.letters} questions on letters. Know them all, and up to 3
            rounds of {ROUND_SIZE.words} on words follow. Some you answer by ear.
          </p>
          <p className="arabic__note">
            Nothing is saved until the end, and you can leave at any time.
          </p>
          <Button onClick={startRound}>Start the test</Button>
        </div>
      );
    }
    if (view === 'run' && round) {
      const key = `${passed.letters.length + passed.words.length}:${index}`;
      return round.part === 'letters' ? (
        <Practice
          key={key}
          test
          question={round.questions[index] as Question}
          index={index}
          count={round.questions.length}
          play={play}
          before={[]}
          onAnswered={(a) => answer(a.right)}
          onSkip={() => answer(null)}
        />
      ) : (
        <Ask
          key={key}
          test
          question={round.questions[index] as WordQuestion}
          index={index}
          count={round.questions.length}
          play={play}
          pool={[]}
          before={[]}
          onAnswered={answer}
          onSkip={() => answer(null)}
        />
      );
    }
    if (view === 'between' && 'part' in next) {
      const number = passed[next.part].length + 1;
      if (next.part === 'words' && number === 1) {
        return (
          <div key="words" className="lesson__card wood-board lesson__start">
            <h2 className="lesson__title">The letters are done: words come next</h2>
            <p>
              Up to 3 rounds of {ROUND_SIZE.words} words find your word chapter. Or stop here and
              start at the first one.
            </p>
            <Button onClick={startRound}>Start the words</Button>
            <Button
              kind="plain"
              onClick={() => {
                setStopped(true);
                go('end');
              }}
            >
              Stop here
            </Button>
          </div>
        );
      }
      return (
        <div
          key={`between ${next.part} ${number}`}
          className="lesson__card wood-board lesson__start"
        >
          <h2 className="lesson__title">Round {number} is next</h2>
          <p>Take a breath, and start when you’re ready.</p>
          <Button onClick={startRound}>Start round {number}</Button>
        </div>
      );
    }
    return end('known' in next && !stopped ? next.known : LESSON_COUNT);
  };

  const end = (known: number) => {
    const skipped = skippedTrials(place(progress, known)).length;
    const chapter = known - LESSON_COUNT + 1;
    const warning = saveFailed && (
      <p className="lesson__warning" role="alert">
        Your start couldn’t be saved. Check your connection and try again.
      </p>
    );
    if (view === 'earlier') {
      return (
        <div key="earlier" className="lesson__card wood-board lesson__start">
          <BackStep onBack={() => go('end')} />
          <h2 className="lesson__title">Start earlier</h2>
          <p>Choose where your lessons start.</p>
          <div className="lesson__earlier">
            {earlierStarts(known).map((n) => (
              <Button key={n} kind="plain" busy={busy} onClick={() => void start(n)}>
                {startName(n)}
              </Button>
            ))}
            <Button kind="plain" busy={busy} onClick={() => void start(0)}>
              The very beginning
            </Button>
            <Button kind="quiet" busy={busy} onClick={() => go('end')}>
              Back to your result
            </Button>
          </div>
          {warning}
        </div>
      );
    }
    const letter = LESSONS[known]?.letters[0]?.letter;
    return (
      <div key="end" className="lesson__card wood-board lesson__start">
        {known > 0 && letter && (
          <p className="arabic__row" aria-hidden="true">
            <Ar className="arabic__chip">{letter}</Ar>
          </p>
        )}
        <h2 className="lesson__title">
          {known < LESSON_COUNT
            ? `You start at lesson ${known + 1}`
            : `You start at word chapter ${chapter}: ${chapterTitle(chapter)}`}
        </h2>{' '}
        {!known ? (
          <p>That’s a good place to begin. Lesson 1 takes the first letters one at a time.</p>
        ) : known < LESSON_COUNT ? (
          <p>
            You read the letters of{' '}
            {known === 1 ? 'lesson 1' : `lessons 1 ${known === 2 ? 'and' : 'to'} ${known}`}.
          </p>
        ) : (
          <p>
            You read all the letters
            {chapter > 1 &&
              ` and knew the words of ${chapter === 2 ? 'word chapter 1' : `word chapters 1 ${chapter === 3 ? 'and' : 'to'} ${chapter - 1}`}`}
            .
          </p>
        )}
        {skipped > 0 && (
          <p className="arabic__note">
            {skipped === 1
              ? 'The trial you skipped waits in Your journey. It pays its reward when you pass it.'
              : `The ${skipped} trials you skipped wait in Your journey. Each pays its reward when you pass it.`}
          </p>
        )}
        {warning}
        <div className="lesson__actions">
          {known > 0 && (
            <Button kind="plain" busy={busy} onClick={() => go('earlier')}>
              Start earlier
            </Button>
          )}
          <Button busy={busy} onClick={() => void start(known)}>
            Start here
          </Button>
        </div>
      </div>
    );
  };

  return (
    <section className="lesson arabic" aria-label="Entrance test">
      {card()}
    </section>
  );
}
